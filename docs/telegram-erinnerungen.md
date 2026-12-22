# Telegram-Erinnerungen

Eine einstellbare Anzahl Minuten vor einem Termin bekommt der **Hauptteilnehmer**
(`appointments.owner_id`) eine Telegram-Nachricht. Hat der Termin eine Anfahrtszeit,
zählt die **Abfahrt** (Beginn − Anfahrt) statt des Beginns.

- Ausgenommen: ganztägige Termine, Ereignisse (Geburtstage, Feiertage) und Termine ohne
  Hauptteilnehmer (z. B. reine „Alle“-Termine).
- **Schalter „Telegram“** im Termin-Dialog (`appointments.telegram_notify`, Standard an):
  aus = für diesen Termin bzw. diese Erinnerung keine Nachricht.
- **Erinnerungen** (Schalter „Erinnerung“ im Termin-Dialog, `appointments.is_reminder`): nur
  Titel, Person, Datum und Uhrzeit. Die Nachricht kommt **genau zum eingestellten Zeitpunkt**
  (kein Vorlauf, bis zu 15 Minuten Nachversand) — auch wenn der familienweite Schalter
  „Erinnerung vor Terminen“ aus ist. Im Kalender erscheinen sie als 15-Minuten-Block mit Glocke.
- Serientermine werden wie im Kalender aufgeklappt (Ausnahmen, Schulferien).
- Jede Erinnerung geht pro Terminvorkommen und Person nur einmal raus
  (`telegram_reminders_sent`). Fällt ein Cron-Lauf aus, wird bis zu 15 Minuten
  nachgeschickt, aber nie nach Beginn bzw. Abfahrt.

## Tägliche Nachrichten

Beide laufen über denselben Cron-Aufruf, gehen an alle Personen mit eingeschaltetem Telegram und
sind unabhängig vom Schalter „Erinnerung vor Terminen“. Fällt der Cron aus, wird bis zu 60 Minuten
nachgeschickt. `telegram_messages_sent` verhindert doppelte Nachrichten.

- **Morgenübersicht** (`families.telegram_digest_time`, Standard aus): alle Termine der Familie an
  diesem Tag, Jahrestage und Ferien, die eigenen und noch nicht verteilten Todos (fällig oder
  überfällig) sowie Mittag- und Abendessen.
- **Ablaufende Gutscheine** (`families.telegram_voucher_reminders`, Standard an): genau 60 und
  14 Tage vor Ablauf um 10 Uhr an die Beschenkten. Hat davon niemand Telegram, an alle
  eingerichteten Personen. Eingelöste Gutscheine sind ausgenommen.

## Einrichtung

1. **Migrationen** `supabase/migrations/031_telegram_reminders.sql`,
   `032_appointment_reminders.sql` und `036_gift_ideas_voucher_plan_digest.sql` ausführen.
2. **Server-Variablen** (Vercel → Settings → Environment Variables, danach Redeploy):
   - `SUPABASE_SECRET_KEY` — Secret Key (`sb_secret_…`) des Familienplaner-Projekts.
     Bot-Tokens liegen in einer für den Browser gesperrten Tabelle; lesen/schreiben kann sie
     nur der Server.
   - `CRON_SECRET` — beliebige lange Zufallszeichenkette, z. B. `openssl rand -hex 32`.
3. **Bots anlegen**: Pro Person in Telegram bei [@BotFather](https://t.me/BotFather)
   `/newbot` → Token kopieren.
4. **Einstellungen → Telegram-Erinnerungen**:
   - Schalter „Erinnerung vor Terminen“ an, Minuten eintragen (1–1440, gilt für die ganze Familie).
   - Bei der Person den Bot-Token eintragen → **Speichern** (der Token wird bei Telegram geprüft).
   - Die Person schreibt ihrem Bot in Telegram `/start`.
   - **Chat-ID ermitteln** → **Test senden**.
   - Der Schalter in der Zeile pausiert die Erinnerungen für diese Person.
5. **Cron einrichten** (siehe unten): `/api/cron/telegram-reminders` jede Minute aufrufen.

## Cron: jede Minute

Der Endpunkt erwartet `Authorization: Bearer <CRON_SECRET>` (GET oder POST) und antwortet
mit `{ families, due, sent, skipped, failed }`.

### Variante A: Supabase pg_cron (empfohlen, kostenlos)

Im Supabase-Dashboard unter Integrations die Extensions **pg_cron** und **pg_net**
aktivieren, dann im SQL-Editor (URL und Secret einsetzen):

```sql
select vault.create_secret('<CRON_SECRET>', 'telegram_cron_secret');

select cron.schedule(
  'telegram-reminders',
  '* * * * *',
  $job$
  -- Ruft nur auf, wenn das Secret im Vault liegt (Name: telegram_cron_secret).
  select net.http_post(
    url := 'https://<deine-app>.vercel.app/api/cron/telegram-reminders',
    headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret),
    timeout_milliseconds := 30000
  )
  from vault.decrypted_secrets s
  where s.name = 'telegram_cron_secret';
  $job$
);
```

Kontrolle: `select * from cron.job_run_details order by start_time desc limit 10;` und
`select * from net._http_response order by created desc limit 10;`.
Abschalten: `select cron.unschedule('telegram-reminders');`

pg_cron schreibt jeden Lauf nach `cron.job_run_details` (abschalten ließe sich das nur über
`cron.log_run`, das Supabase nicht freigibt). Aufräumen per zweitem Job, stündlich alles älter
als einen Tag:

```sql
select cron.schedule(
  'cleanup-cron-run-details',
  '17 * * * *',
  $job$ delete from cron.job_run_details where end_time < now() - interval '1 day' $job$
);
```

Die Antworten in `net._http_response` löscht pg_net selbst nach 6 Stunden.

Hinweis: Ist Vercel Deployment Protection für Production aktiv, kommt der Aufruf dort nicht an.

### Variante B: Vercel Cron

Nur mit Vercel **Pro** — im Hobby-Plan laufen Cron-Jobs höchstens einmal am Tag. Vercel
schickt `CRON_SECRET` automatisch als Bearer-Token mit. `vercel.json`:

```json
{ "crons": [{ "path": "/api/cron/telegram-reminders", "schedule": "* * * * *" }] }
```

### Variante C: externer Dienst

Z. B. cron-job.org: jede Minute GET auf die URL, Header `Authorization: Bearer <CRON_SECRET>`.

## Zeitzone

Serien werden in `Europe/Berlin` aufgeklappt (`APP_TIME_ZONE` in
`src/lib/telegram/reminders.ts`); der Cron-Lauf setzt dafür `process.env.TZ`, weil der
Server auf Vercel in UTC läuft.

## Code

| Datei | Inhalt |
| --- | --- |
| `src/lib/telegram/reminders.ts` | Fälligkeit, Nachrichtentext, Validierung (getestet) |
| `src/lib/telegram/run.ts` | Ein Cron-Lauf: laden, aufklappen, vormerken, senden |
| `src/lib/telegram/digest.ts` | Text und Fälligkeit der Morgenübersicht (getestet) |
| `src/lib/telegram/daily.ts` | Tägliche Nachrichten laden, vormerken, senden (getestet) |
| `src/lib/vouchers/reminders.ts` | Text und Empfänger der Gutschein-Hinweise |
| `src/lib/telegram/api.ts` | Telegram-Bot-API (`getMe`, `getUpdates`, `sendMessage`) |
| `src/lib/telegram/actions.ts` | Server Actions für die Einstellungsseite |
| `src/app/api/cron/telegram-reminders/route.ts` | Cron-Endpunkt |
| `src/components/settings/TelegramSettings.tsx` | Einstellungsseite `/settings/telegram` |
