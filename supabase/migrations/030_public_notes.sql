-- Notizen in zwei Bereichen: öffentlich (ganze Familie) und privat (PIN, siehe 025).
--
-- notes.is_private unterscheidet die Bereiche. Bestehende Notizen stammen aus
-- dem PIN-Bereich und bleiben privat (Default true).
--
-- Öffentliche Notizen: normaler Tabellenzugriff, RLS-Policies wie bei den
-- übrigen Familientabellen, aber nur für Zeilen mit is_private = false. Private
-- Zeilen sind über die API weiterhin unsichtbar und nur über die RPCs aus 025
-- erreichbar. Die Policies erlauben auch kein Umschalten einer Zeile auf
-- privat oder zurück (USING und WITH CHECK verlangen beide is_private = false).
--
-- Die RPCs aus 025 werden auf private Notizen beschränkt, damit die PIN-Seite
-- keine öffentlichen Notizen anzeigt oder verändert.
--
-- Realtime: notes kommt in die Publication, damit öffentliche Notizen auf
-- allen Geräten sofort erscheinen. Bewusst OHNE replica identity full: Supabase
-- wendet RLS auf DELETE-Events nicht an; mit der Default-Identity enthält der
-- alte Datensatz nur die id, so dass das Löschen einer privaten Notiz keinen
-- Inhalt verrät. Der Client lädt bei jedem Event neu.

alter table notes add column is_private boolean not null default true;

create index notes_family_private_idx on notes (family_id, is_private);

create policy notes_public_select on notes
  for select using (not is_private and family_id in (select get_my_family_ids()));

create policy notes_public_insert on notes
  for insert with check (not is_private and family_id in (select get_my_family_ids()));

create policy notes_public_update on notes
  for update using (not is_private and family_id in (select get_my_family_ids()))
  with check (not is_private and family_id in (select get_my_family_ids()));

create policy notes_public_delete on notes
  for delete using (not is_private and family_id in (select get_my_family_ids()));

grant select, insert, update, delete on notes to authenticated;
revoke all on notes from anon;

alter publication supabase_realtime add table notes;

-- RPCs aus 025, nur noch für private Notizen.

create or replace function notes_list(pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  fid uuid := notes_caller_family();
  check_result text := notes_check_pin(fid, pin);
begin
  if check_result <> 'ok' then
    return jsonb_build_object('error', check_result);
  end if;

  return jsonb_build_object('notes', coalesce(
    (select jsonb_agg(to_jsonb(n) order by n.is_important desc, n.updated_at desc)
     from notes n where n.family_id = fid and n.is_private),
    '[]'::jsonb
  ));
end;
$$;

create or replace function notes_save(pin text, note_data jsonb, note_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  fid uuid := notes_caller_family();
  check_result text := notes_check_pin(fid, pin);
  saved notes%rowtype;
  new_title text := btrim(coalesce(note_data ->> 'title', ''));
  new_body text := coalesce(note_data ->> 'body', '');
  new_important boolean := coalesce((note_data ->> 'is_important')::boolean, false);
begin
  if check_result <> 'ok' then
    return jsonb_build_object('error', check_result);
  end if;

  if char_length(new_title) = 0 and char_length(btrim(new_body)) = 0 then
    return jsonb_build_object('error', 'empty');
  end if;
  if char_length(new_title) > 200 or char_length(new_body) > 20000 then
    return jsonb_build_object('error', 'too_long');
  end if;

  if note_id is null then
    insert into notes (family_id, title, body, is_important, is_private)
    values (fid, new_title, new_body, new_important, true)
    returning * into saved;
  else
    update notes
    set title = new_title, body = new_body, is_important = new_important, updated_at = now()
    where id = note_id and family_id = fid and is_private
    returning * into saved;
    if not found then
      return jsonb_build_object('error', 'not_found');
    end if;
  end if;

  return jsonb_build_object('note', to_jsonb(saved));
end;
$$;

create or replace function notes_set_important(pin text, note_id uuid, important boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  fid uuid := notes_caller_family();
  check_result text := notes_check_pin(fid, pin);
  saved notes%rowtype;
begin
  if check_result <> 'ok' then
    return jsonb_build_object('error', check_result);
  end if;

  update notes set is_important = coalesce(important, false)
  where id = note_id and family_id = fid and is_private
  returning * into saved;
  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;

  return jsonb_build_object('note', to_jsonb(saved));
end;
$$;

create or replace function notes_delete(pin text, note_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  fid uuid := notes_caller_family();
  check_result text := notes_check_pin(fid, pin);
begin
  if check_result <> 'ok' then
    return jsonb_build_object('error', check_result);
  end if;

  delete from notes where id = note_id and family_id = fid and is_private;
  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;

  return jsonb_build_object('ok', true);
end;
$$;
