-- Todos ausgebaut (eigene Seite /todos):
--   due_time       optionale Uhrzeit zur Frist (nur zusammen mit due_date)
--   priority       low (Standard) | medium | high | urgent
--   appointment_id optionale Verknüpfung mit einem Kalendertermin; wird der
--                  Termin gelöscht, bleibt das Todo ohne Verknüpfung bestehen
--   notes          freie Notiz zum Todo
--   recurrence     daily | weekly | monthly | yearly — beim Abhaken legt die App
--                  das nächste Todo mit verschobener Frist an
--   completed_at   Zeitpunkt des Abhakens (Sortierung der erledigten Todos)

alter table todos
  add column due_time time,
  add column priority text not null default 'low',
  add column appointment_id uuid references appointments(id) on delete set null,
  add column notes text,
  add column recurrence text,
  add column completed_at timestamptz;

alter table todos
  add constraint todos_priority_check
    check (priority in ('low', 'medium', 'high', 'urgent')),
  add constraint todos_recurrence_check
    check (recurrence is null or recurrence in ('daily', 'weekly', 'monthly', 'yearly')),
  add constraint todos_due_time_needs_date
    check (due_time is null or due_date is not null);

create index todos_appointment_id_idx on todos (appointment_id) where appointment_id is not null;

-- Bestehende erledigte Todos bekommen einen Abhak-Zeitpunkt, damit die Liste
-- der erledigten sinnvoll sortiert werden kann.
update todos set completed_at = created_at where is_done and completed_at is null;
