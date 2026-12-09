import type { AppointmentOccurrence } from "@/lib/utils/recurrence";
import type { GuardianWarning } from "@/lib/utils/guardianCheck";
import type { SchoolHoliday } from "@/lib/supabase/types";
import { anniversaryBadge } from "@/lib/anniversaries";
import { localDateStr } from "@/lib/utils";
import { holidaysOn } from "@/lib/utils/schoolHolidays";

export const ALL_COLUMN_ID = "all";
export const EVENTS_COLUMN_ID = "events";
export const ALL_COLUMN_COLOR = "#6366f1";
export const EVENT_COLOR = "#8b5cf6";
/** Schulferien-Hinweis im Tagesbanner */
export const HOLIDAY_COLOR = "#0d9488";

/** Opacity of appointments that are not confirmed yet ("Noch nicht zugesagt") */
export const TENTATIVE_OPACITY = 0.45;
export const TENTATIVE_HINT = "Noch nicht zugesagt";

export interface Column {
  id: string;
  name: string;
  color: string;
}

/** Everything one day needs to render, pre-sorted by start time. */
export interface DayData {
  day: Date;
  /** Timed, non-event occurrences overlapping the day (incl. travel). */
  timed: AppointmentOccurrence[];
  /** All-day appointments and events (Geburtstage, Feiertage, …). */
  banner: AppointmentOccurrence[];
  warnings: GuardianWarning[];
  /** Klassenarbeiten der nächsten Tage, auf die an diesem Tag gelernt wird (nächste zuerst). */
  study: StudyBeam[];
}

/** So viele Tage vor einer Klassenarbeit beginnt die Lernzeit. */
export const STUDY_LEAD_DAYS = 7;
/** Farbe des Lernstrahls — bewusst keine Personenfarbe. */
export const STUDY_COLOR = "#f59e0b";
/** Deckkraft des Strahls direkt vor der Klassenarbeit. */
const STUDY_MAX_ALPHA = 0.42;

/** Titel „KA …“ (Groß-/Kleinschreibung egal) = Klassenarbeit. */
export function isExamTitle(title: string): boolean {
  return /^ka\s+\S/i.test(title.trimStart());
}

/** „KA Mathe“ → „Mathe“. */
export function examSubject(title: string): string {
  return title.trimStart().replace(/^ka\s+/i, "").trim();
}

/** Eine Klassenarbeit aus Sicht eines Tages ihrer Lernzeit. */
export interface StudyBeam {
  occ: AppointmentOccurrence;
  subject: string;
  /** Ganze Kalendertage bis zur Klassenarbeit (0 = heute ist die KA). */
  daysLeft: number;
}

/** Ganze Kalendertage von `from` bis `to` (beide lokal, Sommerzeit-fest). */
export function calendarDaysBetween(from: Date, to: Date): number {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

/** Klassenarbeiten, deren Lernzeit `day` einschließt — nächste zuerst. */
export function studyBeamsOn(day: Date, occurrences: AppointmentOccurrence[]): StudyBeam[] {
  const beams: StudyBeam[] = [];
  for (const occ of occurrences) {
    const appt = occ.appointment;
    if (appt.is_event || !isExamTitle(appt.title)) continue;
    const daysLeft = calendarDaysBetween(day, occ.occurrenceStart);
    if (daysLeft < 0 || daysLeft > STUDY_LEAD_DAYS) continue;
    beams.push({ occ, subject: examSubject(appt.title), daysLeft });
  }
  return beams.sort((a, b) => a.occ.occurrenceStart.getTime() - b.occ.occurrenceStart.getTime());
}

/**
 * Deckkraft des Strahls `daysLeft` Tage vor der Klassenarbeit (Bruchteile
 * erlaubt): blass am Anfang der Lernzeit, kräftig direkt davor.
 */
export function studyAlpha(daysLeft: number): number {
  const x = Math.min(Math.max(daysLeft, 0), STUDY_LEAD_DAYS + 1);
  return STUDY_MAX_ALPHA * (1 - x / (STUDY_LEAD_DAYS + 1));
}

/** Countdown-Text: „heute“, „morgen“, „in 3 Tagen“. */
export function studyCountdown(daysLeft: number): string {
  if (daysLeft <= 0) return "heute";
  if (daysLeft === 1) return "morgen";
  return `in ${daysLeft} Tagen`;
}

/** Kurzform für schmale Spalten: „heute“, „morgen“, „3 T.“ */
export function studyCountdownShort(daysLeft: number): string {
  return daysLeft <= 1 ? studyCountdown(daysLeft) : `${daysLeft} T.`;
}

/**
 * Columns an occurrence shows up in, and whether it's the owner's copy there.
 * An all-family appointment owns the "Alle" column and appears in every
 * member column too (`columns` also holds "Alle" and is filtered here).
 */
export function placementsFor(
  occ: AppointmentOccurrence,
  columns: Column[]
): { columnId: string; isOwner: boolean }[] {
  const appt = occ.appointment;
  if (appt.is_all_family) {
    return [
      { columnId: ALL_COLUMN_ID, isOwner: true },
      ...columns
        .filter((c) => c.id !== ALL_COLUMN_ID)
        // Legacy all-family rows have no participants → everyone takes part
        .filter(
          (c) =>
            appt.participants.length === 0 ||
            appt.participants.some((p) => p.member_id === c.id)
        )
        .map((c) => ({ columnId: c.id, isOwner: false })),
    ];
  }
  const result: { columnId: string; isOwner: boolean }[] = appt.owner_id
    ? [{ columnId: appt.owner_id, isOwner: true }]
    : [];
  for (const p of appt.participants) {
    if (p.member_id !== appt.owner_id) result.push({ columnId: p.member_id, isOwner: false });
  }
  return result;
}

/** At most this many side bars per day; more are folded into a "+n" bar. */
export const MAX_SIDE_BARS = 3;
/** Width of one side bar slot in px (bar + gap). */
export const SIDE_BAR_SLOT_PX = 26;
/** Slot width in the readable view: wide enough for sideways (rotated) labels. */
export const READABLE_SIDE_SLOT_PX = 36;

/** One vertical bar at the right edge of a day: a school holiday or an Ereignis. */
export interface SideBarItem {
  key: string;
  label: string;
  title: string;
  color: string;
  /** Set for Ereignisse — tapping the bar opens it */
  occ?: AppointmentOccurrence;
}

export function eventEmoji(title: string): string {
  return /geburtstag|bday|birthday/i.test(title) ? "🎂" : "🎉";
}

/** Holidays first, then Ereignisse (Geburtstage, Jahrestage, …) of the day. */
export function sideBarItems(data: DayData, schoolHolidays: SchoolHoliday[]): SideBarItem[] {
  const items: SideBarItem[] = holidaysOn(localDateStr(data.day), schoolHolidays).map((h) => ({
    key: `holiday-${h.id}`,
    label: h.name,
    title: `Schulferien: ${h.name}`,
    color: HOLIDAY_COLOR,
  }));
  for (const occ of data.banner) {
    const appt = occ.appointment;
    if (!appt.is_event) continue;
    const badge = anniversaryBadge(appt, occ.occurrenceStart);
    const count = badge?.count != null ? ` (${badge.count})` : "";
    items.push({
      key: occ.key,
      label: `${badge?.emoji ?? eventEmoji(appt.title)} ${appt.title}${count}`,
      title: `${appt.title}${count}`,
      color: EVENT_COLOR,
      occ,
    });
  }
  return items;
}

/** Gutter width for `slots` side bars; 0 when no day in view needs one. */
export function sideGutterWidth(slots: number, slotPx: number = SIDE_BAR_SLOT_PX): number {
  return slots > 0 ? slots * slotPx + 2 : 0;
}

/** Mindestbreite einer Personen-Spalte in der lesbaren Ansicht. */
export const READABLE_COLUMN_PX = 96;
/** Abstand zwischen den Spalten (Tailwind gap-1). */
const COLUMN_GAP_PX = 4;

/** "readable": Spalten haben eine Mindestbreite, notfalls wird quer gescrollt. */
export type ColumnMode = "readable" | "compact";

/** Serialised form for localStorage; unknown input → "readable". */
export function parseColumnMode(value: string | null | undefined): ColumnMode {
  return value === "compact" ? "compact" : "readable";
}

/** Breite, die Spalten samt Ereignis-Leiste in der lesbaren Ansicht mindestens brauchen (ohne Zeitachse/Ränder). */
export function readableGridWidth(columnCount: number, sideSlots: number): number {
  const side = sideGutterWidth(sideSlots, READABLE_SIDE_SLOT_PX);
  if (columnCount <= 0) return side;
  return columnCount * READABLE_COLUMN_PX + (columnCount - 1) * COLUMN_GAP_PX + side;
}

export function dayBounds(day: Date): [Date, Date] {
  const end = new Date(day);
  end.setDate(end.getDate() + 1);
  return [day, end];
}

export function buildDayData(
  day: Date,
  occurrences: AppointmentOccurrence[],
  warnings: GuardianWarning[]
): DayData {
  const [start, end] = dayBounds(day);
  const timed: AppointmentOccurrence[] = [];
  const banner: AppointmentOccurrence[] = [];
  for (const occ of occurrences) {
    const appt = occ.appointment;
    if (appt.is_all_day || appt.is_event) {
      if (occ.occurrenceStart < end && (occ.occurrenceEnd > start || occ.occurrenceStart >= start)) {
        banner.push(occ);
      }
      continue;
    }
    if (occ.travelStart < end && occ.travelEnd > start) timed.push(occ);
  }
  timed.sort((a, b) => a.occurrenceStart.getTime() - b.occurrenceStart.getTime());
  banner.sort((a, b) => a.occurrenceStart.getTime() - b.occurrenceStart.getTime());
  return {
    day,
    timed,
    banner,
    warnings: warnings.filter((w) => w.startTime < end && w.endTime > start),
    study: studyBeamsOn(day, occurrences),
  };
}

/**
 * Filter for the "Kommende Tage" list: all days, weekends only, or a single
 * weekday (JS `getDay()`: 0 = Sonntag … 6 = Samstag).
 */
export type DayFilter = "all" | "weekend" | 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const DAY_FILTER_OPTIONS: { value: DayFilter; label: string }[] = [
  { value: "all", label: "Alle Tage" },
  { value: "weekend", label: "Nur Wochenenden" },
  { value: 1, label: "Nur Montage" },
  { value: 2, label: "Nur Dienstage" },
  { value: 3, label: "Nur Mittwoche" },
  { value: 4, label: "Nur Donnerstage" },
  { value: 5, label: "Nur Freitage" },
  { value: 6, label: "Nur Samstage" },
  { value: 0, label: "Nur Sonntage" },
];

export function matchesDayFilter(day: Date, filter: DayFilter): boolean {
  if (filter === "all") return true;
  const wd = day.getDay();
  if (filter === "weekend") return wd === 0 || wd === 6;
  return wd === filter;
}

/** Serialised form for <select>/localStorage; unknown input → "all". */
export function parseDayFilter(value: string | null | undefined): DayFilter {
  if (value === "all" || value === "weekend") return value;
  const n = Number(value);
  return value != null && value !== "" && Number.isInteger(n) && n >= 0 && n <= 6 ? (n as DayFilter) : "all";
}

/**
 * The next `count` days after `from` that pass `filter`, never looking further
 * than `maxDays` calendar days ahead.
 */
export function upcomingDays(from: Date, count: number, filter: DayFilter, maxDays: number): Date[] {
  const days: Date[] = [];
  for (let i = 1; i <= maxDays && days.length < count; i++) {
    const d = new Date(from);
    d.setDate(d.getDate() + i);
    if (matchesDayFilter(d, filter)) days.push(d);
  }
  return days;
}

/** Lernstrahlen eines Tages je Spalte (Kind), über {@link placementsFor}. */
export function studyByColumn(study: StudyBeam[], columns: Column[]): Map<string, StudyBeam[]> {
  const map = new Map<string, StudyBeam[]>();
  for (const beam of study) {
    for (const { columnId } of placementsFor(beam.occ, columns)) {
      const list = map.get(columnId) ?? [];
      list.push(beam);
      map.set(columnId, list);
    }
  }
  return map;
}
