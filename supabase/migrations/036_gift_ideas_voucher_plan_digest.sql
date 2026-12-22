-- Gutscheine einplanen, Geschenkideen, Telegram-Morgenübersicht und
-- Telegram-Hinweis auf ablaufende Gutscheine. Nur neue Spalten und Tabellen.

-- Termin, an dem der Gutschein eingelöst werden soll. Wird der Termin gelöscht,
-- bleibt der Gutschein ungeplant bestehen.
alter table vouchers
  add column appointment_id uuid references appointments(id) on delete set null;

create index vouchers_appointment_id_idx on vouchers (appointment_id) where appointment_id is not null;

-- telegram_digest_time: Uhrzeit (Europe/Berlin) der Morgenübersicht, null = aus.
-- telegram_voucher_reminders: Hinweis 60 und 14 Tage vor Ablauf eines Gutscheins.
alter table families
  add column telegram_digest_time time,
  add column telegram_voucher_reminders boolean not null default true;

-- Versandprotokoll für Nachrichten ohne Termin, Gegenstück zu
-- telegram_reminders_sent (031). message_key z. B. "digest:2026-12-22".
-- RLS ohne Policies: nur der Server (Secret Key) greift zu.
create table telegram_messages_sent (
  member_id uuid not null references family_members(id) on delete cascade,
  message_key text not null,
  sent_at timestamptz not null default now(),
  primary key (member_id, message_key)
);

create index telegram_messages_sent_at_idx on telegram_messages_sent (sent_at);

alter table telegram_messages_sent enable row level security;
revoke all on telegram_messages_sent from anon, authenticated;

-- Geschenkideen je Person. anniversary_id verknüpft mit einem Jahrestag
-- (appointments, siehe 016); person hält den Namen fest, für Personen ohne
-- Jahrestag und falls der Jahrestag gelöscht wird.
create table gift_ideas (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  person text not null,
  anniversary_id uuid references appointments(id) on delete set null,
  title text not null,
  notes text,
  status text not null default 'idea',
  given_on date,
  created_at timestamptz not null default now(),
  constraint gift_ideas_person_length check (char_length(btrim(person)) between 1 and 200),
  constraint gift_ideas_title_length check (char_length(btrim(title)) between 1 and 200),
  constraint gift_ideas_notes_length check (char_length(notes) <= 2000),
  constraint gift_ideas_status_check check (status in ('idea', 'bought', 'given'))
);

create index gift_ideas_family_id_idx on gift_ideas (family_id);
create index gift_ideas_anniversary_id_idx on gift_ideas (anniversary_id) where anniversary_id is not null;

alter table gift_ideas enable row level security;

create policy gift_ideas_all on gift_ideas
  for all using (family_id in (select get_my_family_ids()))
  with check (family_id in (select get_my_family_ids()));

grant select, insert, update, delete on gift_ideas to authenticated;
revoke all on gift_ideas from anon;

-- Ohne replica identity full, wie vouchers (035): Der Client lädt bei jedem Event neu.
alter publication supabase_realtime add table gift_ideas;
