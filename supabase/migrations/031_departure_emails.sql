-- E-Mail-Erinnerung 5 Minuten vor Abfahrt (Versand über Resend).
--
--   * appointments.send_departure_email — Häkchen im Terminformular.
--   * families.departure_email_default  — Vorbelegung des Häkchens bei neuen Terminen.
--   * families.email_from               — Absender, z. B. „Familienplaner <planer@example.com>“
--                                         (Domain muss bei Resend verifiziert sein).
--   * family_members.email              — Empfängeradresse je Mitglied.
--   * family_secrets.resend_api_key     — API-Key. family_secrets hat RLS ohne Policies
--                                         (025), der Key ist für Clients also nicht lesbar;
--                                         setzen nur über resend_set_api_key, lesen nur der
--                                         Server mit dem Secret Key (Cron-Route).
--   * departure_email_log               — verhindert doppelten Versand je Vorkommen und
--                                         Empfänger. Ebenfalls RLS ohne Policies.
--
-- Die Abfahrt ist start_time − travel_before_min. Versendet wird von
-- /api/cron/departure-emails, das minütlich angestoßen wird (pg_cron + pg_net,
-- siehe docs/abfahrt-emails.md).

alter table appointments
  add column send_departure_email boolean not null default false;

alter table families
  add column departure_email_default boolean not null default false,
  add column email_from text,
  add constraint families_email_from_length check (email_from is null or char_length(email_from) <= 200);

alter table family_members
  add column email text,
  add constraint family_members_email_format check (
    email is null or (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
  );

alter table family_secrets
  add column resend_api_key text;

-- family_secrets.notes_pin_hash ist not null; für Familien ohne Zeile (vor dem
-- ersten Notizen-Zugriff) legen die RPCs unten die Zeile mit Default-PIN an —
-- genau wie notes_check_pin.

create table departure_email_log (
  appointment_id uuid not null references appointments(id) on delete cascade,
  occurrence_start timestamptz not null,
  member_id uuid not null references family_members(id) on delete cascade,
  family_id uuid not null references families(id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (appointment_id, occurrence_start, member_id)
);

create index departure_email_log_sent_at_idx on departure_email_log (sent_at);

alter table departure_email_log enable row level security;

-- Status für die Einstellungen: ist ein Key hinterlegt, und die letzten
-- 4 Zeichen zur Wiedererkennung. Der Key selbst verlässt die DB nie Richtung Client.
create or replace function resend_api_key_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  fid uuid := notes_caller_family();
  api_key text;
begin
  if fid is null then
    return jsonb_build_object('error', 'no_family');
  end if;
  select resend_api_key into api_key from family_secrets where family_id = fid;
  return jsonb_build_object(
    'configured', api_key is not null,
    'hint', case when api_key is null then null else right(api_key, 4) end
  );
end;
$$;

-- Key setzen; null oder leer löscht ihn.
create or replace function resend_set_api_key(api_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  fid uuid := notes_caller_family();
  cleaned text := nullif(btrim(coalesce(api_key, '')), '');
begin
  if fid is null then
    return jsonb_build_object('error', 'no_family');
  end if;
  if cleaned is not null and (char_length(cleaned) > 200 or cleaned ~ '\s') then
    return jsonb_build_object('error', 'invalid_key');
  end if;

  insert into family_secrets (family_id, notes_pin_hash, resend_api_key)
  values (fid, extensions.crypt('0000', extensions.gen_salt('bf')), cleaned)
  on conflict (family_id) do update set resend_api_key = excluded.resend_api_key;

  return jsonb_build_object(
    'configured', cleaned is not null,
    'hint', case when cleaned is null then null else right(cleaned, 4) end
  );
end;
$$;

revoke execute on function resend_api_key_status() from public, anon;
grant execute on function resend_api_key_status() to authenticated;
revoke execute on function resend_set_api_key(text) from public, anon;
grant execute on function resend_set_api_key(text) to authenticated;

-- Wie 026, zusätzlich mit send_departure_email.
create or replace function save_appointment_with_participants(
  appointment_data jsonb,
  participant_data jsonb,
  existing_appointment_id uuid default null
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  saved appointments%rowtype;
begin
  if existing_appointment_id is null then
    insert into appointments (
      family_id, title, notes, owner_id, is_all_family, is_event, is_all_day,
      start_time, end_time, travel_before_min, travel_after_min, vehicle_id, recurrence_rule,
      recurrence_parent_id, exception_date, skip_school_holidays, is_tentative,
      is_important, send_departure_email
    ) values (
      (appointment_data ->> 'family_id')::uuid,
      appointment_data ->> 'title',
      appointment_data ->> 'notes',
      (appointment_data ->> 'owner_id')::uuid,
      coalesce((appointment_data ->> 'is_all_family')::boolean, false),
      coalesce((appointment_data ->> 'is_event')::boolean, false),
      coalesce((appointment_data ->> 'is_all_day')::boolean, false),
      (appointment_data ->> 'start_time')::timestamptz,
      (appointment_data ->> 'end_time')::timestamptz,
      coalesce((appointment_data ->> 'travel_before_min')::integer, 0),
      coalesce((appointment_data ->> 'travel_after_min')::integer, 0),
      (appointment_data ->> 'vehicle_id')::uuid,
      appointment_data ->> 'recurrence_rule',
      (appointment_data ->> 'recurrence_parent_id')::uuid,
      (appointment_data ->> 'exception_date')::date,
      coalesce((appointment_data ->> 'skip_school_holidays')::boolean, false),
      coalesce((appointment_data ->> 'is_tentative')::boolean, false),
      coalesce((appointment_data ->> 'is_important')::boolean, false),
      coalesce((appointment_data ->> 'send_departure_email')::boolean, false)
    ) returning * into saved;
  else
    update appointments
    set
      title = appointment_data ->> 'title',
      notes = appointment_data ->> 'notes',
      owner_id = (appointment_data ->> 'owner_id')::uuid,
      is_all_family = coalesce((appointment_data ->> 'is_all_family')::boolean, false),
      is_event = coalesce((appointment_data ->> 'is_event')::boolean, false),
      is_all_day = coalesce((appointment_data ->> 'is_all_day')::boolean, false),
      start_time = (appointment_data ->> 'start_time')::timestamptz,
      end_time = (appointment_data ->> 'end_time')::timestamptz,
      travel_before_min = coalesce((appointment_data ->> 'travel_before_min')::integer, 0),
      travel_after_min = coalesce((appointment_data ->> 'travel_after_min')::integer, 0),
      vehicle_id = (appointment_data ->> 'vehicle_id')::uuid,
      recurrence_rule = appointment_data ->> 'recurrence_rule',
      skip_school_holidays = coalesce((appointment_data ->> 'skip_school_holidays')::boolean, false),
      is_tentative = coalesce((appointment_data ->> 'is_tentative')::boolean, false),
      is_important = coalesce((appointment_data ->> 'is_important')::boolean, false),
      send_departure_email = coalesce((appointment_data ->> 'send_departure_email')::boolean, false)
    where id = existing_appointment_id
    returning * into saved;

    if not found then
      raise exception 'appointment_not_found';
    end if;

    delete from appointment_participants where appointment_id = saved.id;
  end if;

  insert into appointment_participants (appointment_id, member_id, is_supervisor)
  select
    saved.id,
    (participant ->> 'member_id')::uuid,
    coalesce((participant ->> 'is_supervisor')::boolean, false)
  from jsonb_array_elements(participant_data) participant;

  return (
    select to_jsonb(saved) || jsonb_build_object(
      'participants', coalesce(jsonb_agg(to_jsonb(participant)), '[]'::jsonb)
    )
    from appointment_participants participant
    where participant.appointment_id = saved.id
  );
end;
$$;

revoke execute on function save_appointment_with_participants(jsonb, jsonb, uuid) from public, anon;
grant execute on function save_appointment_with_participants(jsonb, jsonb, uuid) to authenticated, service_role;
