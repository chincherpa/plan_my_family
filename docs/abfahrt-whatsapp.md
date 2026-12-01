# WhatsApp 5 Minuten vor Abfahrt

Im Terminformular gibt es das Häkchen **„Sende WhatsApp 5 Min. vor Abfahrt“**. Ist es gesetzt,
bekommt jeder Teilnehmer des Termins (Besitzer + weitere Teilnehmer, bei „Alle“ alle bzw. die
ausgewählten Mitglieder) 5 Minuten vor der Abfahrt eine WhatsApp-Nachricht über
[CallMeBot](https://www.callmebot.com/blog/free-api-whatsapp-messages/).

- **Abfahrt** = Beginn − Anfahrt (min). Ohne Anfahrt kommt die Nachricht 5 Minuten vor Beginn.
- Ganztägige Termine und Ereignisse haben keine Abfahrt — das Häkchen wird dort nicht angeboten.
- Serientermine: jedes Vorkommen (Schulferien-Ausnahmen, gelöschte und verschobene Vorkommen
  werden wie im Kalender berücksichtigt).
- Mitglieder ohne WhatsApp-Nummer oder ohne CallMeBot-Key werden übersprungen; das Formular weist
  auf fehlende Nummern hin.
- Fällt ein Lauf aus oder wird der Termin erst kurz vor der Abfahrt angelegt, wird die Nachricht bis
  zur Abfahrt nachgeholt. Jede Nachricht geht pro Vorkommen und Empfänger nur einmal raus
  (`departure_notification_log`). Wiederholt wird nur bei Netzwerk- oder Serverfehlern, damit
  niemand dieselbe Erinnerung mehrfach bekommt.

## CallMeBot: Key je Person

CallMeBot ist kostenlos, vergibt aber **pro Empfänger einen eigenen API-Key**, mit dem sich nur an
dessen eigene Nummer senden lässt. Jede Person, die Nachrichten bekommen soll, macht einmalig:

1. Die CallMeBot-Nummer von der [Anleitungsseite](https://www.callmebot.com/blog/free-api-whatsapp-messages/)
   in den Kontakten speichern (die Nummer wechselt gelegentlich, deshalb steht sie nicht hier).
2. Ihr per WhatsApp schreiben: `I allow callmebot to send me messages`
3. Die Antwort enthält den API-Key (z. B. `123456`).

CallMeBot ist ein privater Dienst ohne Zustellgarantie; Nachrichten werden in einer Warteschlange
verschickt und können sich verzögern.

## Einstellungen in der App

- **Einstellungen → Familienmitglieder** — je Person *WhatsApp-Nummer* (international, `0170…`
  wird als `+49170…` gespeichert) und *CallMeBot-API-Key*. Der Key liegt in `member_secrets`
  (RLS ohne Policies) und wird nie wieder an den Browser ausgeliefert; die App zeigt nur
  „hinterlegt“ an.
- **Einstellungen → WhatsApp vor Abfahrt** — *Bei neuen Terminen vorausgewählt*
  (`families.departure_notification_default`), Übersicht, wer eingerichtet ist, und
  *Test*-Button je Person.

## Einrichtung (einmalig)

1. **Migration** `supabase/migrations/031_departure_whatsapp.sql` ausführen. Sie räumt auch die
   Objekte der früheren E-Mail-Variante auf, falls die schon eingespielt war.
2. **Vercel → Settings → Environment Variables** (nur Server), danach neu deployen:

   | Variable | Wert |
   | --- | --- |
   | `SUPABASE_SECRET_KEY` | Supabase → Project Settings → API Keys → Secret Key (`sb_secret_…`) |
   | `CRON_SECRET` | beliebige lange Zufallszeichenkette, z. B. `openssl rand -hex 32` |

   Der Secret Key wird nur in `/api/cron/departure-notifications` und
   `/api/notifications/test-whatsapp` verwendet (`src/lib/supabase/admin.ts`): Der Cron-Job läuft
   ohne Nutzer-Sitzung und muss die CallMeBot-Keys aus `member_secrets` lesen.
3. **Minütlicher Aufruf** — Vercel-Cron läuft im Hobby-Tarif nur täglich, deshalb ruft Supabase
   die Route über `pg_cron` + `pg_net` auf. Im SQL-Editor (URL und Secret anpassen):

   ```sql
   create extension if not exists pg_cron;
   create extension if not exists pg_net;

   select vault.create_secret('https://<deine-app>.vercel.app/api/cron/departure-notifications', 'departure_notification_url');
   select vault.create_secret('<CRON_SECRET>', 'departure_notification_cron_secret');

   select cron.schedule(
     'departure-notifications',
     '* * * * *',
     $$
     select net.http_post(
       url := (select decrypted_secret from vault.decrypted_secrets where name = 'departure_notification_url'),
       headers := jsonb_build_object(
         'Content-Type', 'application/json',
         'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'departure_notification_cron_secret')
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
   `select cron.unschedule('departure-notifications');`

   **Umstieg von der E-Mail-Variante:** Migration 031 entfernt den alten Cron-Job
   `departure-emails` und die Vault-Einträge `departure_email_url` / `departure_email_cron_secret`
   automatisch (falls vorhanden). Danach nur den neuen Job wie oben anlegen.

## Route

`GET|POST /api/cron/departure-notifications` mit `Authorization: Bearer <CRON_SECRET>`.
Antwort `200 { sent, failed, skipped, errors }`, `401` bei falschem Secret, `500` wenn
`SUPABASE_SECRET_KEY` fehlt. Logik: `src/lib/notifications/departure.ts`,
Versand: `src/lib/notifications/callmebot.ts`.
