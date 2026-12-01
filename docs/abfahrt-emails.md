# E-Mail 5 Minuten vor Abfahrt

Im Terminformular gibt es das Häkchen **„Sende E-Mail 5 Min. vor Abfahrt“**. Ist es gesetzt,
bekommt jeder Teilnehmer des Termins (Besitzer + weitere Teilnehmer, bei „Alle“ alle bzw. die
ausgewählten Mitglieder) 5 Minuten vor der Abfahrt eine E-Mail über [Resend](https://resend.com).

- **Abfahrt** = Beginn − Anfahrt (min). Ohne Anfahrt kommt die Mail 5 Minuten vor Beginn.
- Ganztägige Termine und Ereignisse haben keine Abfahrt — das Häkchen wird dort nicht angeboten.
- Serientermine: jedes Vorkommen (Schulferien-Ausnahmen, gelöschte und verschobene Vorkommen
  werden wie im Kalender berücksichtigt).
- Mitglieder ohne E-Mail-Adresse werden übersprungen; das Formular weist darauf hin.
- Fällt ein Lauf aus oder wird der Termin erst kurz vor der Abfahrt angelegt, wird die Mail bis zur
  Abfahrt nachgeholt. Jede Mail geht pro Vorkommen und Empfänger nur einmal raus
  (`departure_email_log`).

## Einstellungen in der App

- **Einstellungen → E-Mail vor Abfahrt**
  - *Bei neuen Terminen vorausgewählt* — Vorbelegung des Häkchens (`families.departure_email_default`).
  - *Resend-API-Key* — wird in `family_secrets` gespeichert (RLS ohne Policies) und nie wieder an
    den Browser ausgeliefert; angezeigt werden nur die letzten 4 Zeichen. Alternativ
    `RESEND_API_KEY` in Vercel setzen (siehe unten). Ist beides gesetzt, gilt der Key aus den
    Einstellungen; die Einstellungen zeigen an, ob der Vercel-Key verwendet wird.
  - *Absender* — z. B. `Familienplaner <planer@deine-domain.de>`. Die Domain muss bei Resend
    verifiziert sein. Leer bedeutet `onboarding@resend.dev`; damit stellt Resend nur an die
    Adresse des eigenen Resend-Kontos zu.
  - *Test-Mail senden* — prüft Key und Absender.
- **Einstellungen → Familienmitglieder** — E-Mail-Adresse je Mitglied.

## Einrichtung (einmalig)

1. **Migration** `supabase/migrations/031_departure_emails.sql` ausführen.
2. **Vercel → Settings → Environment Variables** (nur Server), danach neu deployen:

   | Variable | Wert |
   | --- | --- |
   | `SUPABASE_SECRET_KEY` | Supabase → Project Settings → API Keys → Secret Key (`sb_secret_…`) |
   | `CRON_SECRET` | beliebige lange Zufallszeichenkette, z. B. `openssl rand -hex 32` |
   | `RESEND_API_KEY` | optional: Resend → API Keys (`re_…`, Berechtigung „Sending access“ genügt); entfällt, wenn der Key in den Einstellungen steht |

   Der Secret Key wird nur in den Routen `/api/cron/departure-emails` und
   `/api/notifications/test-email` verwendet (`src/lib/supabase/admin.ts`).
3. **Minütlicher Aufruf** — Vercel-Cron läuft im Hobby-Tarif nur täglich, deshalb ruft Supabase
   die Route über `pg_cron` + `pg_net` auf. Im SQL-Editor (URL und Secret anpassen):

   ```sql
   create extension if not exists pg_cron;
   create extension if not exists pg_net;

   select vault.create_secret('https://<deine-app>.vercel.app/api/cron/departure-emails', 'departure_email_url');
   select vault.create_secret('<CRON_SECRET>', 'departure_email_cron_secret');

   select cron.schedule(
     'departure-emails',
     '* * * * *',
     $$
     select net.http_post(
       url := (select decrypted_secret from vault.decrypted_secrets where name = 'departure_email_url'),
       headers := jsonb_build_object(
         'Content-Type', 'application/json',
         'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'departure_email_cron_secret')
       ),
       body := '{}'::jsonb,
       timeout_milliseconds := 30000
     );
     $$
   );
   ```

   Prüfen: `select * from cron.job_run_details order by start_time desc limit 5;` und
   `select status_code, content from net._http_response order by created desc limit 5;`
   (erwartet: `200 {"sent":0,"failed":0,"skipped":0,...}`). Abschalten:
   `select cron.unschedule('departure-emails');`

   Ist im Vercel-Projekt *Deployment Protection* für Production aktiv, muss die Route erreichbar
   bleiben (Production-Domain ist standardmäßig nicht geschützt). Statt pg_cron funktioniert auch
   jeder andere minütliche Cron-Dienst, der `Authorization: Bearer <CRON_SECRET>` mitschickt.

## Route

`GET|POST /api/cron/departure-emails` mit `Authorization: Bearer <CRON_SECRET>`.
Antwort `200 { sent, failed, skipped, errors }`, `401` bei falschem Secret, `500` wenn
`SUPABASE_SECRET_KEY` fehlt. Fehlgeschlagene Sendungen werden im nächsten Lauf wiederholt,
solange die Abfahrt noch nicht erreicht ist. Logik: `src/lib/notifications/departure.ts`.
