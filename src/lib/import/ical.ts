/**
 * iCalendar (RFC 5545) → rohe Import-Einträge in der Form, die `normalizeEntry` prüft.
 *
 * Unterstützt: Zeilenfaltung, Escapes, DTSTART/DTEND/DURATION als Datum (ganztägig) oder
 * Datum+Uhrzeit (UTC „Z“, mit TZID oder „floating“), RRULE, EXDATE und geänderte
 * Einzeltermine einer Serie (RECURRENCE-ID). Verschachtelte Komponenten (VALARM) werden
 * übersprungen. Personen kennt iCal nicht — die Zuordnung (Alle / Ereignis / Mitglied)
 * wählt der Nutzer vor der Vorschau, siehe `withTarget`.
 */
import { MAX_IMPORT_ENTRIES, type ParsedFile } from "@/lib/import/appointmentImport";

interface Property {
  name: string;
  params: Record<string, string>;
  value: string;
}

/** Zeilen entfalten (CRLF + Leerzeichen/Tab = Fortsetzung) und in Eigenschaften zerlegen. */
function readProperties(text: string): Property[] {
  const unfolded = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n[ \t]/g, "");
  const props: Property[] = [];
  for (const line of unfolded.split("\n")) {
    if (!line.trim()) continue;
    // Name und Parameter enden am ersten Doppelpunkt außerhalb von Anführungszeichen.
    let inQuotes = false;
    let colon = -1;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === ":" && !inQuotes) {
        colon = i;
        break;
      }
    }
    if (colon < 0) continue;
    const head = line.slice(0, colon);
    const value = line.slice(colon + 1);
    const [name, ...paramParts] = head.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/);
    const params: Record<string, string> = {};
    for (const part of paramParts) {
      const eq = part.indexOf("=");
      if (eq < 0) continue;
      params[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1).replace(/^"|"$/g, "");
    }
    props.push({ name: name.toUpperCase(), params, value });
  }
  return props;
}

/** TEXT-Werte: \n, \, \; \\ zurückwandeln. */
function unescapeText(value: string): string {
  return value.replace(/\\([nN,;\\])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c));
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Versatz der Zeitzone `tz` zum Zeitpunkt `utcMs` in Minuten (z. B. +60 für MEZ). */
function zoneOffsetMinutes(utcMs: number, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - utcMs) / 60000);
}

function isKnownZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Wandzeit in `tz` → UTC-Millisekunden (zweimal korrigiert wegen Sommerzeitwechsel). */
function zonedToUtc(y: number, m: number, d: number, h: number, mi: number, s: number, tz: string): number {
  const wall = Date.UTC(y, m - 1, d, h, mi, s);
  let utc = wall - zoneOffsetMinutes(wall, tz) * 60000;
  utc = wall - zoneOffsetMinutes(utc, tz) * 60000;
  return utc;
}

const ICAL_DATE = /^(\d{4})(\d{2})(\d{2})$/;
const ICAL_DATETIME = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/;

interface IcalMoment {
  /** Für `normalizeEntry`: "JJJJ-MM-TT", "JJJJ-MM-TTTHH:MM:SS" (lokal) oder "…Z". */
  text: string;
  dateOnly: boolean;
  /** Lokales Datum (Anzeige-Tag) als "JJJJ-MM-TT". */
  dayKey: string;
}

function parseIcalMoment(prop: Property | undefined): IcalMoment | null {
  if (!prop) return null;
  const value = prop.value.trim().split(",")[0];
  const dateOnlyMatch = ICAL_DATE.exec(value);
  if (dateOnlyMatch || prop.params.VALUE === "DATE") {
    if (!dateOnlyMatch) return null;
    const [, y, m, d] = dateOnlyMatch;
    const text = `${y}-${m}-${d}`;
    return { text, dateOnly: true, dayKey: text };
  }
  const match = ICAL_DATETIME.exec(value);
  if (!match) return null;
  const [y, m, d, h, mi, s] = match.slice(1, 7).map(Number);
  let utcMs: number | null = null;
  if (match[7] === "Z") utcMs = Date.UTC(y, m - 1, d, h, mi, s);
  else if (prop.params.TZID && isKnownZone(prop.params.TZID)) {
    utcMs = zonedToUtc(y, m, d, h, mi, s, prop.params.TZID);
  }
  if (utcMs === null) {
    // floating (oder unbekannte Zeitzone): als lokale Zeit lesen
    const text = `${y}-${pad(m)}-${pad(d)}T${pad(h)}:${pad(mi)}:${pad(s)}`;
    return { text, dateOnly: false, dayKey: `${y}-${pad(m)}-${pad(d)}` };
  }
  const local = new Date(utcMs);
  const iso = new Date(Math.floor(utcMs / 1000) * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
  return {
    text: iso,
    dateOnly: false,
    dayKey: `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}`,
  };
}

/** Alle Daten einer EXDATE-Zeile (kommagetrennt) als lokale Tage. */
function exdateKeys(prop: Property): string[] {
  return prop.value
    .split(",")
    .map((v) => parseIcalMoment({ ...prop, value: v })?.dayKey)
    .filter((k): k is string => !!k);
}

/** "P1D", "PT1H30M", "P2W" → Millisekunden. */
function parseDuration(value: string): number | null {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value.trim());
  if (!m || value.trim() === "P" || value.trim().endsWith("T")) return null;
  const [, sign, w, d, h, mi, s] = m;
  const ms =
    ((Number(w ?? 0) * 7 + Number(d ?? 0)) * 86400 + Number(h ?? 0) * 3600 + Number(mi ?? 0) * 60 + Number(s ?? 0)) *
    1000;
  return sign === "-" ? -ms : ms;
}

function addDays(dayKey: string, days: number): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

interface RawEvent {
  props: Property[];
}

const first = (ev: RawEvent, name: string) => ev.props.find((p) => p.name === name);

/** Ein VEVENT → roher Eintrag für `normalizeEntry` (oder `null`, wenn abgesagt). */
function eventToItem(ev: RawEvent, extraSkip: string[]): Record<string, unknown> | null {
  if (first(ev, "STATUS")?.value.trim().toUpperCase() === "CANCELLED") return null;

  const item: Record<string, unknown> = {};
  const summary = first(ev, "SUMMARY");
  item.title = summary ? unescapeText(summary.value).trim() : "";

  const textOf = (name: string) => {
    const prop = first(ev, name);
    return prop ? unescapeText(prop.value).trim() : "";
  };
  const location = textOf("LOCATION");
  const notes = [textOf("DESCRIPTION"), location && `Ort: ${location}`].filter(Boolean).join("\n\n");
  if (notes) item.notes = notes;

  const start = parseIcalMoment(first(ev, "DTSTART"));
  if (!start) return item; // normalizeEntry meldet „start fehlt“
  item.start = start.text;

  const endProp = first(ev, "DTEND") ?? first(ev, "DUE");
  const end = parseIcalMoment(endProp);
  const durationProp = first(ev, "DURATION");
  if (start.dateOnly) {
    item.allDay = true;
    // DTEND ist bei ganztägigen Terminen exklusiv, die App erwartet den letzten Tag.
    const lastDay = end?.dateOnly ? addDays(end.text, -1) : null;
    if (lastDay && lastDay > start.text) item.end = lastDay;
    else if (!end && durationProp) {
      const ms = parseDuration(durationProp.value);
      const days = ms !== null ? Math.round(ms / 86400000) : 0;
      if (days > 1) item.end = addDays(start.text, days - 1);
    }
  } else if (end && !end.dateOnly) {
    item.end = end.text;
  } else if (durationProp) {
    const ms = parseDuration(durationProp.value);
    if (ms !== null && ms > 0) item.duration = Math.max(1, Math.round(ms / 60000));
  } else {
    // RFC 5545: ohne DTEND/DURATION dauert ein Termin mit Uhrzeit null Minuten — kleinste sinnvolle Dauer.
    item.duration = 15;
  }

  const rrule = first(ev, "RRULE");
  const skip = [...ev.props.filter((p) => p.name === "EXDATE").flatMap(exdateKeys), ...extraSkip];
  if (rrule) {
    // WKST und Zeitzonen-UNTIL kann buildRecurrence nicht; WKST ist für die App bedeutungslos.
    const rule = rrule.value
      .trim()
      .split(";")
      .filter((part) => part && !/^WKST=/i.test(part))
      .join(";");
    item.repeat = skip.length > 0 ? { rrule: rule, skip: [...new Set(skip)] } : rule;
  }
  return item;
}

/**
 * Liest eine iCal-Datei. Geänderte Einzeltermine einer Serie (RECURRENCE-ID) werden
 * als eigene Termine übernommen und an ihrem ursprünglichen Tag aus der Serie genommen.
 */
export function parseIcal(raw: string): ParsedFile {
  const text = raw.replace(/^﻿/, "");
  if (!/BEGIN:VCALENDAR/i.test(text)) {
    return { items: [], fileErrors: ["Das ist keine iCal-Datei (BEGIN:VCALENDAR fehlt)."] };
  }

  const events: RawEvent[] = [];
  const stack: string[] = [];
  let current: RawEvent | null = null;
  for (const prop of readProperties(text)) {
    if (prop.name === "BEGIN") {
      const comp = prop.value.trim().toUpperCase();
      stack.push(comp);
      if (comp === "VEVENT" && stack.length === 2) current = { props: [] };
      continue;
    }
    if (prop.name === "END") {
      const comp = stack.pop();
      if (comp === "VEVENT" && current) {
        events.push(current);
        current = null;
      }
      continue;
    }
    // Nur Eigenschaften direkt im VEVENT, nicht aus VALARM o. Ä.
    if (current && stack.length === 2) current.props.push(prop);
  }

  // RECURRENCE-ID: Tag aus der Serie mit gleicher UID nehmen
  const overriddenDays = new Map<string, string[]>();
  for (const ev of events) {
    const rid = parseIcalMoment(first(ev, "RECURRENCE-ID"));
    const uid = first(ev, "UID")?.value.trim();
    if (rid && uid) overriddenDays.set(uid, [...(overriddenDays.get(uid) ?? []), rid.dayKey]);
  }

  const items: Record<string, unknown>[] = [];
  for (const ev of events) {
    const uid = first(ev, "UID")?.value.trim();
    const isMaster = !!first(ev, "RRULE") && !first(ev, "RECURRENCE-ID");
    const item = eventToItem(ev, isMaster && uid ? (overriddenDays.get(uid) ?? []) : []);
    if (item) items.push(item);
  }

  items.sort((a, b) => String(a.start ?? "").localeCompare(String(b.start ?? "")));

  if (items.length === 0) return { items: [], fileErrors: ["Der Kalender enthält keine Termine."] };
  if (items.length > MAX_IMPORT_ENTRIES) {
    return {
      items: [],
      fileErrors: [`Zu viele Termine (${items.length}). Maximal ${MAX_IMPORT_ENTRIES} pro Import.`],
    };
  }
  return { items, fileErrors: [] };
}

export const looksLikeIcal = (text: string) => /^﻿?\s*BEGIN:VCALENDAR/i.test(text);

/** Wohin die Termine eines Kalenders gehören — iCal kennt keine Familienmitglieder. */
export type IcalTarget = { kind: "everyone" } | { kind: "event" } | { kind: "member"; name: string };

export function withTarget(items: unknown[], target: IcalTarget): unknown[] {
  const fields =
    target.kind === "everyone" ? { everyone: true } : target.kind === "event" ? { event: true } : { owner: target.name };
  return items.map((item) => (typeof item === "object" && item !== null ? { ...item, ...fields } : item));
}

/** "webcal://…" → "https://…"; sonst nur http(s). `null` bei ungültigem Link. */
export function normalizeIcalUrl(input: string): URL | null {
  const trimmed = input.trim().replace(/^webcals?:\/\//i, "https://");
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}
