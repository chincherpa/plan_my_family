-- Telegram-Erinnerungen vor Terminen.
--
-- families.telegram_reminder_minutes: Vorlauf in Minuten (null = aus). So viele
-- Minuten vor Beginn eines Termins — bzw. vor der Abfahrt, wenn der Termin eine
-- Anfahrtszeit hat — bekommt der Hauptteilnehmer (appointments.owner_id) eine
-- Telegram-Nachricht. Versendet wird serverseitig von
-- /api/cron/telegram-reminders, das ein Cron-Dienst minütlich aufruft
-- (siehe docs/telegram-erinnerungen.md).
--
-- member_telegram: Bot-Token und Chat-ID je Familienmitglied. Der Bot-Token ist
-- ein Geheimnis (wer ihn hat, steuert den Bot). Die App nutzt ein gemeinsames
-- Login, deshalb hat die Tabelle RLS ohne Policies: über die API mit dem
-- Publishable Key ist sie weder les- noch schreibbar. Zugriff nur serverseitig
-- mit dem Secret Key (Server Actions in src/lib/telegram/actions.ts prüfen
-- vorher die Familien-Session; der Cron-Endpunkt ein eigenes Secret).
--
-- telegram_reminders_sent: welche Erinnerung schon raus ist. Der Primärschlüssel
-- sorgt dafür, dass jedes Terminvorkommen pro Person nur einmal erinnert wird,
-- auch wenn sich zwei Cron-Läufe überschneiden.

alter table families
  add column telegram_reminder_minutes integer;

alter table families
  add constraint families_telegram_reminder_minutes_range
  check (telegram_reminder_minutes is null or telegram_reminder_minutes between 1 and 1440);

create table member_telegram (
  member_id uuid primary key references family_members(id) on delete cascade,
  family_id uuid not null references families(id) on delete cascade,
  bot_token text not null,
  chat_id text,
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint member_telegram_token_format check (bot_token ~ '^[0-9]+:[A-Za-z0-9_-]{20,}$'),
  constraint member_telegram_chat_id_format check (chat_id is null or chat_id ~ '^-?[0-9]{1,20}$')
);

create index member_telegram_family_idx on member_telegram (family_id);

alter table member_telegram enable row level security;
revoke all on member_telegram from anon, authenticated;

create table telegram_reminders_sent (
  appointment_id uuid not null references appointments(id) on delete cascade,
  occurrence_start timestamptz not null,
  member_id uuid not null references family_members(id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (appointment_id, occurrence_start, member_id)
);

create index telegram_reminders_sent_at_idx on telegram_reminders_sent (sent_at);

alter table telegram_reminders_sent enable row level security;
revoke all on telegram_reminders_sent from anon, authenticated;
