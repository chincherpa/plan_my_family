/**
 * Orte von Terminen: Google-Maps-Links, Vorschläge aus früheren Terminen und
 * automatische Übernahme des Orts beim Anlegen eines Termins mit bekanntem Titel.
 */

/** Maximale Länge (wie der Check-Constraint in Migration 034). */
export const MAX_LOCATION_LENGTH = 300;

/** Minimal, was die Funktionen hier von einem Termin brauchen. */
export interface LocatedAppointment {
  title: string;
  location?: string | null;
  start_time: string;
  is_deleted?: boolean;
}

/** Leerzeichen zusammenfassen, kürzen; leer → null. */
export function normalizeLocation(value: string | null | undefined): string | null {
  const v = (value ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_LOCATION_LENGTH).trim();
  return v || null;
}

const titleKey = (title: string) => title.replace(/\s+/g, " ").trim().toLocaleLowerCase("de");
const locationKey = (location: string) => location.replace(/\s+/g, " ").trim().toLocaleLowerCase("de");

/** Google Maps: Ort suchen und anzeigen. */
export function mapsSearchUrl(location: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location.trim())}`;
}

/** Google Maps: Route von der aktuellen Position zum Ort. */
export function mapsDirectionsUrl(location: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(location.trim())}`;
}

/** Eingebettete Kartenvorschau (ohne API-Schlüssel). */
export function mapsEmbedUrl(location: string): string {
  return `https://maps.google.com/maps?q=${encodeURIComponent(location.trim())}&z=15&output=embed`;
}

/**
 * Ort des letzten Termins mit gleichem Titel (Groß-/Kleinschreibung und
 * Leerzeichen egal). „Letzter“ = jüngster Start; gelöschte Zeilen zählen nicht.
 */
export function lastLocationForTitle(
  title: string,
  appointments: readonly LocatedAppointment[]
): { location: string; from: LocatedAppointment } | null {
  const key = titleKey(title);
  if (!key) return null;
  let best: LocatedAppointment | null = null;
  for (const a of appointments) {
    if (a.is_deleted || !a.location?.trim() || titleKey(a.title) !== key) continue;
    if (!best || a.start_time > best.start_time) best = a;
  }
  return best ? { location: normalizeLocation(best.location)!, from: best } : null;
}

export interface LocationSuggestion {
  location: string;
  /** Wie oft der Ort verwendet wurde */
  count: number;
  /** Titel der Termine an diesem Ort (häufigste zuerst, höchstens drei) */
  titles: string[];
}

/**
 * Bekannte Orte zur Eingabe: Treffer am Wortanfang vor Treffern mittendrin,
 * dann nach Häufigkeit. Ohne Eingabe die meistgenutzten Orte.
 * Der exakt eingegebene Ort wird nicht noch einmal vorgeschlagen.
 */
export function locationSuggestions(
  query: string,
  appointments: readonly LocatedAppointment[],
  limit = 6
): LocationSuggestion[] {
  const byLocation = new Map<
    string,
    { location: string; latest: string; count: number; titles: Map<string, number> }
  >();
  for (const a of appointments) {
    const loc = normalizeLocation(a.location);
    if (a.is_deleted || !loc) continue;
    const key = locationKey(loc);
    const entry = byLocation.get(key) ?? { location: loc, latest: "", count: 0, titles: new Map() };
    entry.count++;
    // Schreibweise des jüngsten Termins gewinnt
    if (a.start_time > entry.latest) {
      entry.latest = a.start_time;
      entry.location = loc;
    }
    const t = a.title.trim();
    if (t) entry.titles.set(t, (entry.titles.get(t) ?? 0) + 1);
    byLocation.set(key, entry);
  }

  const q = locationKey(query);
  const rank = (loc: string) => {
    if (!q) return 0;
    const l = locationKey(loc);
    if (l === q) return -1;
    if (l.startsWith(q)) return 0;
    if (l.split(/[\s,.\-/]+/).some((w) => w.startsWith(q))) return 1;
    if (l.includes(q)) return 2;
    return -1;
  };

  return [...byLocation.values()]
    .map((e) => ({ e, r: rank(e.location) }))
    .filter(({ r }) => r >= 0)
    .sort(
      (a, b) =>
        a.r - b.r ||
        b.e.count - a.e.count ||
        b.e.latest.localeCompare(a.e.latest) ||
        a.e.location.localeCompare(b.e.location, "de")
    )
    .slice(0, limit)
    .map(({ e }) => ({
      location: e.location,
      count: e.count,
      titles: [...e.titles.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "de"))
        .slice(0, 3)
        .map(([t]) => t),
    }));
}
