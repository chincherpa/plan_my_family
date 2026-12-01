-- WhatsApp-Nachricht 5 Minuten vor Abfahrt (Versand über CallMeBot).
--
--   * appointments.send_departure_notification — Häkchen im Terminformular.
--   * families.departure_notification_default  — Vorbelegung bei neuen Terminen.
--   * family_members.whatsapp_phone            — Nummer im internationalen Format (+49…).
--   * member_secrets.callmebot_api_key         — CallMeBot vergibt pro Empfänger einen
--                                                eigenen Key. RLS ohne Policies: für
--                                                Clients nicht lesbar, setzen nur über
--                                                callmebot_set_api_key, lesen nur der Server
--                                                mit dem Secret Key (Cron-Route).
--   * departure_notification_log               — verhindert doppelten Versand je Vorkommen
--                                                und Empfänger. RLS ohne Policies.
--
-- Die Abfahrt ist start_time − travel_before_min. Versendet wird von
-- /api/cron/departure-notifications, das minütlich angestoßen wird (pg_cron +
-- pg_net, siehe docs/abfahrt-whatsapp.md).
--
-- Idempotent geschrieben: räumt auch die Objekte der früheren E-Mail-Variante
-- (Resend) dieser Migration auf, falls sie schon eingespielt war.

-- Aufräumen der E-Mail-Variante ---------------------------------------------

do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'appointments' and column_name = 'send_departure_email') then
    alter table appointments rename column send_departure_email to send_departure_notification;
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'families' and column_name = 'departure_email_default') then
    alter table families rename column departure_email_default to departure_notification_default;
  end if;
end $$;

-- Cron-Job und Vault-Einträge der E-Mail-Variante (von Hand im SQL-Editor
-- angelegt, siehe frühere docs/abfahrt-emails.md). Nur wenn vorhanden; ohne
-- pg_cron bzw. Vault (lokales Supabase) wird der Schritt übersprungen.
do $$
begin
  if to_regclass('cron.job') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'departure-emails';
  end if;
exception when others then
  raise notice 'Cron-Job departure-emails nicht entfernt: %', sqlerrm;
end $$;

do $$
begin
  if to_regclass('vault.secrets') is not null then
    delete from vault.secrets where name in ('departure_email_url', 'departure_email_cron_secret');
  end if;
exception when others then
  raise notice 'Vault-Einträge der E-Mail-Variante nicht entfernt: %', sqlerrm;
end $$;

drop function if exists resend_api_key_status();
drop function if exists resend_set_api_key(text);
drop table if exists departure_email_log;
alter table families drop constraint if exists families_email_from_length;
alter table families drop column if exists email_from;
alter table family_members drop constraint if exists family_members_email_format;
alter table family_members drop column if exists email;
alter table family_secrets drop column if exists resend_api_key;

-- Schema ---------------------------------------------------------------------

alter table appointments
  add column if not exists send_departure_notification boolean not null default false;

alter table families
  add column if not exists departure_notification_default boolean not null default false;

alter table family_members
  add column if not exists whatsapp_phone text;

alter table family_members drop constraint if exists family_members_whatsapp_phone_format;
alter table family_members
  add constraint family_members_whatsapp_phone_format
  check (whatsapp_phone is null or whatsapp_phone ~ '^\+[1-9][0-9]{6,14}$');

create table if not exists member_secrets (
  member_id uuid primary key references family_members(id) on delete cascade,
  callmebot_api_key text
);

alter table member_secrets enable row level security;

create table if not exists departure_notification_log (
  appointment_id uuid not null references appointments(id) on delete cascade,
  occurrence_start timestamptz not null,
  member_id uuid not null references family_members(id) on delete cascade,
  family_id uuid not null references families(id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (appointment_id, occurrence_start, member_id)
);

create index if not exists departure_notification_log_sent_at_idx on departure_notification_log (sent_at);

alter table departure_notification_log enable row level security;

-- RPCs -----------------------------------------------------------------------

-- Für die Einstellungen: je Mitglied der eigenen Familie, ob ein Key
-- hinterlegt ist. Der Key selbst verlässt die DB nie Richtung Client.
create or replace function callmebot_key_status()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_object_agg(m.id, s.callmebot_api_key is not null), '{}'::jsonb)
  from family_members m
  left join member_secrets s on s.member_id = m.id
  where m.family_id = notes_caller_family();
$$;

-- Key eines Mitglieds der eigenen Familie setzen; null oder leer löscht ihn.
create or replace function callmebot_set_api_key(member uuid, api_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  cleaned text := nullif(btrim(coalesce(api_key, '')), '');
begin
  if not exists (select 1 from family_members where id = member and family_id = notes_caller_family()) then
    return jsonb_build_object('error', 'not_found');
  end if;
  if cleaned is not null and (char_length(cleaned) > 100 or cleaned ~ '\s') then
    return jsonb_build_object('error', 'invalid_key');
  end if;

  insert into member_secrets (member_id, callmebot_api_key)
  values (member, cleaned)
  on conflict (member_id) do update set callmebot_api_key = excluded.callmebot_api_key;

  return jsonb_build_object('configured', cleaned is not null);
end;
$$;

revoke execute on function callmebot_key_status() from public, anon;
grant execute on function callmebot_key_status() to authenticated;
revoke execute on function callmebot_set_api_key(uuid, text) from public, anon;
grant execute on function callmebot_set_api_key(uuid, text) to authenticated;

-- Wie 026, zusätzlich mit send_departure_notification.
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
      is_important, send_departure_notification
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
      coalesce((appointment_data ->> 'send_departure_notification')::boolean, false)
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
      send_departure_notification = coalesce((appointment_data ->> 'send_departure_notification')::boolean, false)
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
