# Hinweise für Claude

## Pull Requests
- Nach dem Erstellen eines Pull Requests immer den vollständigen Link zum PR auf GitHub
  in der Antwort anzeigen (z. B. https://github.com/chincherpa/plan_my_family/pull/20).

## Datenbank-Migrationen
- Neue Migrationen in `supabase/migrations/` immer direkt über Supabase (Projekt `familienplaner`)
  anwenden, sobald sie geschrieben sind — nicht nur im Repo ablegen.
- Vorher prüfen, ob die Funktionen/Tabellen in der Datenbank dem erwarteten Vorgängerstand
  entsprechen; danach verifizieren (Spalten, Funktionen, Rechte) und das Ergebnis in der Antwort nennen.
