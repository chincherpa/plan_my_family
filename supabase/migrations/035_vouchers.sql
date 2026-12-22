-- Gutscheine der Familie (Seite /vouchers).
--
--   title            wofür (z. B. „Kletterhalle“)
--   given_by         wer hat ihn geschenkt — Freitext, meist jemand außerhalb der Familie
--   recipient_ids    wer hat ihn bekommen (Familienmitglieder)
--   participant_ids  wer darf mit (Familienmitglieder); leer = nicht festgelegt
--   valid_until      letzter gültiger Tag (einschließlich); null = kein Ablaufdatum
--   redeemed_on      Tag der Einlösung; null = noch offen
--
-- Mitglieder als uuid[] wie todo_items.assignee_ids (029), inklusive Trigger,
-- der gelöschte Mitglieder austrägt.
--
-- Realtime ohne replica identity full (wie notes, 030): RLS gilt nicht für
-- DELETE-Events, so verraten sie nur die id. Der Client lädt bei jedem Event neu.

create table vouchers (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  title text not null,
  given_by text,
  recipient_ids uuid[] not null default '{}',
  participant_ids uuid[] not null default '{}',
  valid_until date,
  notes text,
  redeemed_on date,
  created_at timestamptz not null default now(),
  constraint vouchers_title_length check (char_length(btrim(title)) between 1 and 200),
  constraint vouchers_given_by_length check (char_length(given_by) <= 100),
  constraint vouchers_notes_length check (char_length(notes) <= 2000)
);

create index vouchers_family_id_idx on vouchers (family_id);

alter table vouchers enable row level security;

create policy vouchers_all on vouchers
  for all using (family_id in (select get_my_family_ids()))
  with check (family_id in (select get_my_family_ids()));

grant select, insert, update, delete on vouchers to authenticated;
revoke all on vouchers from anon;

alter publication supabase_realtime add table vouchers;

create function remove_member_from_vouchers()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  update vouchers
  set recipient_ids = array_remove(recipient_ids, old.id),
      participant_ids = array_remove(participant_ids, old.id)
  where family_id = old.family_id
    and (old.id = any(recipient_ids) or old.id = any(participant_ids));
  return old;
end;
$$;

create trigger family_members_remove_from_vouchers
  after delete on family_members
  for each row execute function remove_member_from_vouchers();
