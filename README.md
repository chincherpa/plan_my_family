# Familienplaner

Ein Familienkalender: eine vertikal scrollende Tagesliste mit einer Spalte pro
Familienmitglied, plus die Spalten „Alle" (Familienausflüge) und „Ereignisse"
(Geburtstage, Feiertage).

Über einen gewöhnlichen Kalender hinaus:

- **Dashboard (Startseite)** — Termine eines Tages je Familienmitglied (in dessen
  Farbe, Mitglieder ohne Termin werden ausgeblendet); Familientermine stehen einmal ganz vorn in der
  Karte „Alle“, mit den Teilnehmern, falls jemand ausgenommen ist. Notizen der Termine direkt darunter. Vergangene Termine sind ausgegraut und
  durchgestrichen, als **wichtig** markierte Termine rot umrahmt (Migration 026). Darunter das
  Mittag- und Abendessen des Tages. Der Tag lässt sich wie im Kalender wechseln (Pfeile, „Heute“,
  Datumsauswahl, Tasten ←/→/T/D); gestartet wird immer mit heute.
- **Aufsichtsprüfung** — Mitglieder mit „kann nicht alleine sein" werden markiert,
  sobald kein erziehungsberechtigtes Mitglied verfügbar ist. Termine mit „Findet zuhause statt“
  (Migration 033) zählen dabei nicht als Abwesenheit — Kinder ohne eigenen Termin gelten als beaufsichtigt.
- **Orte** — Termine haben ein optionales Feld „Ort“ (Migration 034). Ein Klick darauf öffnet den
  Ort in Google Maps, daneben startet ein Pfeil die Route; im Formular gibt es zusätzlich eine
  aufklappbare Kartenvorschau. Beim Anlegen wird der Ort vom letzten Termin mit gleichem Titel
  übernommen („Zahnarzt“ → Praxisadresse, mit „Rückgängig“), beim Tippen werden bekannte Orte
  nach Häufigkeit vorgeschlagen. Auch Telegram-Erinnerungen, iCal-/CSV-Import (`LOCATION` bzw.
  `location`) und Termine per Sprache kennen den Ort.
- **Fahrzeugkonflikte** — Doppelbuchungen eines Fahrzeugs werden inklusive
  Anfahrts- und Rückfahrtszeiten erkannt.
- **Konflikt-Banner** — Konflikte gebündelt für die nächsten 14 Tage, mit Sprunglinks.
- **Serientermine** — wiederkehrende Termine (RRULE), einzeln oder als ganze
  Serie bearbeit- und löschbar.
- **Schulferien** — Ferienzeiträume in den Einstellungen pflegen; sie erscheinen im Kalender als
  ganztägiger Hinweis. Serientermine mit „Findet nicht in Schulferien statt“ entfallen in den Ferien
  und zählen bei „Nach Anzahl“ nicht mit. Wiederholung „Benutzerdefiniert“ erlaubt beliebige
  Wochentage (z. B. Mo, Mi, Fr).
- **Jahrestage** — Geburtstage, Hochzeits-, Kennenlern- und Gedenktage auf einer
  Übersichtsseite (demnächst anstehend, nach Monaten gruppiert, mit Alter bzw.
  Jubiläum). Sie werden als jährliche Ereignis-Serie gespeichert und erscheinen
  dadurch automatisch im Kalender.
- **Geschenkideen** — Reiter auf der Seite Jahrestage (Migration 036): Ideen je Person mit Notiz und
  Status (Idee, besorgt, verschenkt), verknüpft mit dem Jahrestag oder für eine frei eingetragene
  Person. Im Dialog eines Jahrestags lassen sich Ideen direkt ergänzen.
- **Essensplanung** — Mittag- und Abendessen pro Tag als freier Text oder aus der Rezepte-App.
  Pro Wochentag lässt sich in den Einstellungen eine Kategorie festlegen (z. B. Montag = Pasta);
  beim Planen werden dann zuerst nur Gerichte dieser Kategorie angeboten, ein Schalter zeigt alle.
- **Notizen** — zwei Bereiche mit beliebig vielen Text-Notizen (anlegen, bearbeiten, als wichtig
  markieren, löschen, durchsuchen): **Familie** ist für alle sichtbar und synchronisiert sich live,
  **Privat** ist PIN-geschützt (Standard-PIN `0000`). Die PIN ändern nur Erwachsene
  (erziehungsberechtigte Mitglieder) in den Einstellungen. Die Datenbank prüft die PIN bei jedem
  Zugriff auf private Notizen (Migrationen 025/030), nach 5 Fehlversuchen ist sie 5 Minuten
  gesperrt; der private Bereich sperrt sich beim Verlassen der Seite und nach 5 Minuten ohne Eingabe.
- **Gutscheine** — Seite `/vouchers` (Taste `6`, auf dem Handy ggf. unter „Mehr“): wofür, geschenkt von,
  bekommen von, wer darf mit, gültig bis und Notizen (Migration 035). Gruppiert nach „Läuft bald ab“
  (60 Tage), gültig, abgelaufen und eingelöst. Bald ablaufende stehen auch auf dem Dashboard.
  „Einplanen“ öffnet einen neuen Termin mit den Personen, die mitdürfen, und verknüpft ihn mit dem
  Gutschein (Migration 036).
- **Todos** — eigene Seite (`/todos`, Taste `L`), gebaut gegen den Mental Load (Migration 027):
  - **Schnelleingabe** mit Kurzschreibweisen: `Turnbeutel packen @Lena morgen 7:30 !!` setzt
    Bearbeiter, Frist, Uhrzeit und Priorität; `wöchentlich`/`monatlich` … macht daraus eine Wiederholung.
  - **Prioritäten** Niedrig (Standard), Mittel, Hoch, Sehr hoch; Filter „Wichtig“.
  - **Frist** mit optionaler Uhrzeit; erscheint im Kalender in der Spalte des Bearbeiters (sonst „Alle“),
    Überfälliges zusätzlich rot am heutigen Tag. Ein Klick auf den Chip öffnet das Todo.
  - **Unterpunkte** abhakbar, optional mit einem oder mehreren Bearbeitern (Migration 029), mit Fortschritt. Sind alle erledigt, fragt die App,
    ob das Todo selbst erledigt ist.
  - **Termin-Verknüpfung** — Todo mit einem Kalendertermin verbinden, Frist auf Wunsch vom Termin
    übernehmen. Im Terminformular stehen die zugehörigen Todos („Geschenk besorgen“) und lassen sich dort
    direkt anlegen.
  - **Wiederkehrende Todos** — beim Abhaken entsteht das nächste mit verschobener Frist und allen Unterpunkten.
  - **„Wer trägt was?“** — offene und überfällige Todos je Person auf einen Blick, zugleich Personenfilter;
    „Niemand“ zeigt, was noch verteilt werden kann.
  - **Sortierung**: manuell per Drag & Drop (Migration 028), nach Priorität, Fälligkeit, Erstellung oder
    zuständiger Person. **Gruppierung** abschaltbar, wählbar nach Fälligkeit (Überfällig / Heute / Morgen /
    Nächste 7 Tage / Später / Ohne Frist), Priorität oder zuständiger Person. Die Wahl merkt sich das Gerät.
  - Suche, Notizen und „Erledigte löschen“.
  - **Dashboard**: fällige und überfällige Todos des Tages oder alle offenen, sortiert und gruppiert wie auf
    der Todo-Seite, direkt abhakbar.
- **Navigationsleiste anpassen** — in den Einstellungen lässt sich pro Seite der Button in der Leiste
  ausblenden (gilt für das jeweilige Gerät). Seite, Shortcut und Erinnerungen funktionieren weiter;
  „Einstellungen“ bleibt immer sichtbar. Passt auf dem Handy alles in die Leiste, entfällt „Mehr“.
- **Termin-Import** — Termine (auch Serien, mit Besitzer und weiteren Teilnehmern) aus einer
  CSV-Datei (Vorlage zum Download in den Einstellungen) übernehmen, oder aus einem **iCal-Link** bzw. einer
  `.ics`-Datei (z. B. Abfallkalender); vor dem Import zeigt eine Vorschau alle Termine zur Bestätigung,
  siehe [docs/termin-import.md](docs/termin-import.md).
- **Telegram-Erinnerungen** — eine einstellbare Zahl Minuten vor Beginn (bzw. vor der Abfahrt,
  wenn eine Anfahrt eingetragen ist) bekommt der Hauptteilnehmer eine Telegram-Nachricht. Pro
  Person ein eigener Bot-Token in den Einstellungen (Migration 031), Versand über einen minütlichen
  Cron-Aufruf, siehe [docs/telegram-erinnerungen.md](docs/telegram-erinnerungen.md). Dazu auf Wunsch
  eine **Morgenübersicht** (Termine, fällige Todos, Essen) und Hinweise 60 und 14 Tage vor Ablauf eines
  Gutscheins (Migration 036).
- **Erinnerungen** — Schalter „Erinnerung“ im Termin-Dialog: nur Titel, Person, Datum und Uhrzeit;
  die Telegram-Nachricht kommt genau zu diesem Zeitpunkt. Termine und Erinnerungen haben einen
  Schalter „Telegram“ (Standard an), um die Benachrichtigung einzeln abzuschalten (Migration 032).
  Beim Import lassen sich iCal-Kalender (z. B. Abfuhrtermine) direkt als Erinnerungen übernehmen.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 ·
Supabase (Postgres, Auth, Realtime) · Zustand · dnd-kit · rrule

## Einrichtung

```bash
pnpm install
cp .env.example .env.local   # und die beiden Werte eintragen
pnpm dev
```

Die App läuft auf http://localhost:3000 und leitet auf `/calendar` weiter.

### Datenbank

Das Schema liegt in `supabase/migrations/`. Gegen ein lokales Supabase:

```bash
supabase start
supabase db reset
```

`docs/live-schema-reference.sql` ist ein Abzug des Live-Schemas zum Nachschlagen
und **keine** Migration — die Datei wird nicht ausgeführt.

Nach Schemaänderungen die Typen neu generieren, statt `src/lib/supabase/types.ts`
von Hand zu pflegen:

```bash
npx supabase gen types typescript --project-id <project-ref> > src/lib/supabase/types.ts
```

### Rezepte-App-Anbindung

Die Mahlzeiten-Liste (Auswahl im Essensplan, Einstellungen → Mahlzeiten) kommt aus der
separaten Rezepte-App, einem eigenen Supabase-Projekt (Tabellen `recipes`, `ingredients`,
`categories`). Zugriff nur serverseitig über Server Actions (`src/lib/recipes/`), nach Prüfung,
dass der angemeldete Nutzer Familienmitglied ist. In `.env.local` bzw. als Server-Env-Variablen
des Hostings eintragen:

```
RECIPES_NEXT_PUBLIC_SUPABASE_URL=https://<rezepte-ref>.supabase.co
RECIPES_NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
```

Der Service-Role-Key umgeht RLS — nie mit `NEXT_PUBLIC_` beginnen lassen. Die Rezept-DB erlaubt
dem Anon-Key nur Lesen, deshalb wird der Service-Role-Key gebraucht. Ist die Rezept-DB nicht
erreichbar, läuft der Planer weiter; im Essensplan ist dann nur Freitext möglich.

Der Tab **Essen → Gerichte** übernimmt den Funktionsumfang der Rezepte-App: Gerichte mit Zutaten
anlegen, bearbeiten, löschen; Kategorien (Icon, Farbe) verwalten – Umbenennen/Löschen zieht die
Gerichte mit; Gerichte auswählen und als PDF-Rezeptkärtchen exportieren (A4 quer, 4 Karten à
120×90 mm, Layout identisch zur Rezepte-App, `src/lib/recipes/pdf.ts`).

## Deployment

Die App läuft auf **Vercel**.
Die Umgebungsvariablen stehen im Vercel-Projekt unter **Settings → Environment Variables**
(Vorlage: `.env.example`):

| Variable | Wofür |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase (werden in den Build eingebettet) |
| `FAMILY_LOGIN_EMAIL` | gemeinsames Familien-Login (nur Server) |
| `RECIPES_NEXT_PUBLIC_SUPABASE_URL`, `RECIPES_NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY` | Rezepte-App (nur Server) |
| `ANTHROPIC_API_KEY` | Termin per Sprache, `docs/termin-per-sprache.md` (nur Server) |
| `SUPABASE_SECRET_KEY`, `CRON_SECRET` | Telegram-Erinnerungen, `docs/telegram-erinnerungen.md` (nur Server) |

Nach dem Ändern einer Variable neu deployen (Deployments → Redeploy), sonst greift sie nicht.

## Prüfen

```bash
pnpm lint        # ESLint
pnpm typecheck   # tsc --noEmit
pnpm build       # Produktionsbuild
```

Alle drei laufen in der CI (`.github/workflows/ci.yml`) bei jedem Push auf
`master` und jedem Pull Request, zusammen mit einer Prüfung auf offene
Merge-Konfliktmarker.

## Offene Punkte

`CODE_REVIEW.md` enthält die aktuelle Bestandsaufnahme des Projekts —
Befunde nach Priorität, mit Status (erledigt/offen).
