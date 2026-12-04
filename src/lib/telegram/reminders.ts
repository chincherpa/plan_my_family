import { mapsDirectionsUrl } from "@/lib/appointments/location";
import type { AppointmentOccurrence } from "@/lib/utils/recurrence";

/** Zeitzone der Familie: Anzeige der Uhrzeiten und Aufklappen der Serien. */
export const APP_TIME_ZONE = "Europe/Berlin";

/** Erlaubter Vorlauf in Minuten (wie der Check in Migration 031). */
export const MIN_REMINDER_MINUTES = 1;
export const MAX_REMINDER_MINUTES = 1440;

/**
 * Wie lange nach dem Erinnerungszeitpunkt noch nachgeschickt wird, falls ein
 * Cron-Lauf ausfällt oder sich verspätet. Danach lieber gar nicht mehr — und
 * nie nach dem Beginn bzw. der Abfahrt.
 */
export const CATCH_UP_MINUTES = 15;

export function isValidReminderMinutes(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_REMINDER_MINUTES &&
    value <= MAX_REMINDER_MINUTES
  );
}

/** Bot-Token von @BotFather: "<bot-id>:<geheimnis>". */
export function isValidBotToken(token: string): boolean {
  return /^[0-9]+:[A-Za-z0-9_-]{20,}$/.test(token);
}

/** Chat-ID: Ganzzahl, bei Gruppen negativ. */
export function isValidChatId(chatId: string): boolean {
  return /^-?[0-9]{1,20}$/.test(chatId);
}

/** Zeigt nur Bot-ID und die letzten vier Zeichen, z. B. "123456:…abcd". */
export function maskBotToken(token: string): string {
  const [botId, secret = ""] = token.split(":");
  return `${botId}:…${secret.slice(-4)}`;
}

/**
 * Bezugszeitpunkt: bei einer Erinnerung (is_reminder) ihr Zeitpunkt, sonst die
 * Abfahrt, falls es eine Anfahrt gibt, sonst der Beginn.
 */
export function reminderReference(occ: AppointmentOccurrence): Date {
  if (occ.appointment.is_reminder) return occ.occurrenceStart;
  return occ.appointment.travel_before_min > 0 ? occ.travelStart : occ.occurrenceStart;
}

/** Wann die Nachricht rausgeht. Erinnerungen kommen pünktlich, ohne Vorlauf. */
export function reminderTime(occ: AppointmentOccurrence, leadMinutes: number): Date {
  const lead = occ.appointment.is_reminder ? 0 : leadMinutes;
  return new Date(reminderReference(occ).getTime() - lead * 60_000);
}

/**
 * Bekommt dieses Vorkommen jetzt eine Telegram-Nachricht?
 * Nur mit Hauptteilnehmer und eingeschalteter Benachrichtigung (telegram_notify).
 *
 * Erinnerungen (is_reminder): fällig ab ihrem Zeitpunkt bis höchstens
 * CATCH_UP_MINUTES danach — unabhängig vom Familien-Vorlauf.
 *
 * Termine: nur mit Vorlauf (leadMinutes, null = aus), keine ganztägigen und
 * keine Ereignisse (Geburtstage, Feiertage). Fällig ab dem
 * Erinnerungszeitpunkt bis höchstens CATCH_UP_MINUTES danach, aber nur
 * solange Beginn bzw. Abfahrt noch bevorsteht.
 */
export function isReminderDue(
  occ: AppointmentOccurrence,
  leadMinutes: number | null,
  now: Date
): boolean {
  const appt = occ.appointment;
  if (!appt.owner_id || appt.is_deleted || appt.telegram_notify === false) return false;
  const t = now.getTime();

  if (appt.is_reminder) {
    const at = occ.occurrenceStart.getTime();
    return t >= at && t - at <= CATCH_UP_MINUTES * 60_000;
  }

  if (leadMinutes == null || appt.is_all_day || appt.is_event) return false;
  const reference = reminderReference(occ).getTime();
  const at = reference - leadMinutes * 60_000;
  return t >= at && t < reference && t - at <= CATCH_UP_MINUTES * 60_000;
}

export function dueReminders(
  occurrences: AppointmentOccurrence[],
  leadMinutes: number | null,
  now: Date
): AppointmentOccurrence[] {
  return occurrences.filter((occ) => isReminderDue(occ, leadMinutes, now));
}

function formatTime(date: Date): string {
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: APP_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/** "Mi., 10.06." */
function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: APP_TIME_ZONE,
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  }).format(date);
}

/** "in 5 Minuten", "in 1 Stunde 30 Minuten" — gerundet auf volle Minuten. */
export function formatIn(ms: number): string {
  const total = Math.max(0, Math.round(ms / 60_000));
  if (total === 0) return "jetzt";
  const h = Math.floor(total / 60);
  const m = total % 60;
  const parts: string[] = [];
  if (h > 0) parts.push(`${h} ${h === 1 ? "Stunde" : "Stunden"}`);
  if (m > 0) parts.push(`${m} ${m === 1 ? "Minute" : "Minuten"}`);
  return `in ${parts.join(" ")}`;
}

/** Nachrichtentext (Klartext, kein Markdown — Titel werden nicht escaped). */
export function reminderMessage(
  occ: AppointmentOccurrence,
  now: Date,
  extra: { vehicleName?: string | null } = {}
): string {
  const appt = occ.appointment;
  if (appt.is_reminder) {
    return [`🔔 Erinnerung: ${appt.title}`, `${formatDate(occ.occurrenceStart)} · ${formatTime(occ.occurrenceStart)} Uhr`].join("\n");
  }
  const hasTravel = appt.travel_before_min > 0;
  const reference = reminderReference(occ);
  const lines = [
    hasTravel
      ? `🚗 Abfahrt ${formatIn(reference.getTime() - now.getTime())}: ${appt.title}`
      : `⏰ ${formatIn(reference.getTime() - now.getTime())}: ${appt.title}`,
  ];
  if (hasTravel) lines.push(`Abfahrt ${formatTime(occ.travelStart)} · Beginn ${formatTime(occ.occurrenceStart)}`);
  else lines.push(`Beginn ${formatTime(occ.occurrenceStart)} · Ende ${formatTime(occ.occurrenceEnd)}`);
  if (extra.vehicleName) lines.push(`Fahrzeug: ${extra.vehicleName}`);
  const location = appt.location?.trim();
  if (location) lines.push(`📍 ${location}`, mapsDirectionsUrl(location));
  const notes = appt.notes?.trim();
  if (notes) lines.push("", notes.length > 500 ? `${notes.slice(0, 500)}…` : notes);
  return lines.join("\n");
}
