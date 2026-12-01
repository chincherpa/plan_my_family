import type { AppointmentWithParticipants, FamilyMember, Vehicle } from "@/lib/supabase/types";
import { expandAppointments, type AppointmentOccurrence } from "@/lib/utils/recurrence";
import type { HolidayRange } from "@/lib/utils/schoolHolidays";
import { APP_TIME_ZONE } from "@/lib/voice/appointmentFromText";

/** Minuten vor der Abfahrt, zu denen die Nachricht rausgeht. */
export const DEPARTURE_LEAD_MIN = 5;

/**
 * Wie lange eine fällige Erinnerung nachgeholt wird, falls ein Cron-Lauf
 * ausfällt oder der Termin erst kurz vor der Abfahrt angelegt wurde.
 * Spätestens zur Abfahrt selbst — danach wäre die Nachricht sinnlos.
 */
export const DEPARTURE_GRACE_MIN = DEPARTURE_LEAD_MIN;

const MIN = 60_000;

export interface DepartureReminder {
  occurrence: AppointmentOccurrence;
  /** start − Anfahrt */
  departure: Date;
  /** Wann die Nachricht fällig war (departure − DEPARTURE_LEAD_MIN) */
  dueAt: Date;
  recipients: FamilyMember[];
}

/**
 * Wer bekommt die Nachricht: bei „Alle“ jedes Mitglied (bzw. die eingeschränkte
 * Teilnehmerliste), sonst Besitzer plus weitere Teilnehmer — wie im Kalender.
 */
export function departureRecipients(
  appt: AppointmentWithParticipants,
  members: FamilyMember[]
): FamilyMember[] {
  const ids = new Set(appt.participants.map((p) => p.member_id));
  if (appt.is_all_family && ids.size === 0) return members;
  if (appt.owner_id) ids.add(appt.owner_id);
  return members.filter((m) => ids.has(m.id));
}

/**
 * Vorkommen, deren Erinnerung jetzt fällig ist: dueAt ∈ (now − grace, now].
 * Ganztägige Termine und Ereignisse haben keine Abfahrt und werden übersprungen,
 * ebenso Empfänger ohne WhatsApp-Nummer (der API-Key wird erst beim Versand geprüft).
 */
export function dueDepartureReminders(
  appointments: AppointmentWithParticipants[],
  members: FamilyMember[],
  holidays: HolidayRange[],
  now: Date,
  { leadMin = DEPARTURE_LEAD_MIN, graceMin = DEPARTURE_GRACE_MIN } = {}
): DepartureReminder[] {
  // Großzügiger Suchbereich; exakt gefiltert wird unten über dueAt.
  const rangeStart = new Date(now.getTime() - 6 * 60 * MIN);
  const rangeEnd = new Date(now.getTime() + 6 * 60 * MIN);
  const windowStart = now.getTime() - graceMin * MIN;

  const reminders: DepartureReminder[] = [];
  for (const occurrence of expandAppointments(appointments, rangeStart, rangeEnd, holidays)) {
    const appt = occurrence.appointment;
    if (!appt.send_departure_notification || appt.is_deleted || appt.is_all_day || appt.is_event) continue;
    const departure = occurrence.travelStart;
    const dueAt = new Date(departure.getTime() - leadMin * MIN);
    if (dueAt.getTime() <= windowStart || dueAt > now) continue;
    const recipients = departureRecipients(appt, members).filter((m) => !!m.whatsapp_phone?.trim());
    if (recipients.length === 0) continue;
    reminders.push({ occurrence, departure, dueAt, recipients });
  }
  return reminders.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
}

const TIME_FMT = new Intl.DateTimeFormat("de-DE", {
  timeZone: APP_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
});

const DATE_FMT = new Intl.DateTimeFormat("de-DE", {
  timeZone: APP_TIME_ZONE,
  weekday: "short",
  day: "numeric",
  month: "numeric",
});

/** Längere Notizen kürzen — die Nachricht wird als URL-Parameter verschickt. */
const MAX_NOTES = 500;

/** WhatsApp-Text der Erinnerung für ein Mitglied (*fett* ist WhatsApp-Formatierung). */
export function departureMessage(
  reminder: DepartureReminder,
  recipient: FamilyMember,
  members: FamilyMember[],
  vehicles: Vehicle[] = []
): string {
  const { occurrence, departure } = reminder;
  const appt = occurrence.appointment;
  const travel = appt.travel_before_min;
  const others = departureRecipients(appt, members)
    .filter((m) => m.id !== recipient.id)
    .map((m) => m.name);
  const vehicle = vehicles.find((v) => v.id === appt.vehicle_id);
  const notes = appt.notes?.trim();

  const lines = [
    travel > 0
      ? `🚗 *Abfahrt um ${TIME_FMT.format(departure)}*: ${appt.title}`
      : `⏰ *Gleich geht's los (${TIME_FMT.format(departure)})*: ${appt.title}`,
    "",
    `Beginn: ${TIME_FMT.format(occurrence.occurrenceStart)} Uhr (${DATE_FMT.format(occurrence.occurrenceStart)})`,
  ];
  if (travel > 0) lines.push(`Fahrzeit: ${travel} Min.`);
  if (vehicle) lines.push(`Fahrzeug: ${vehicle.icon_emoji} ${vehicle.name}`);
  if (others.length > 0) lines.push(`Mit dabei: ${others.join(", ")}`);
  if (notes) lines.push("", notes.length > MAX_NOTES ? `${notes.slice(0, MAX_NOTES)}…` : notes);
  return lines.join("\n");
}
