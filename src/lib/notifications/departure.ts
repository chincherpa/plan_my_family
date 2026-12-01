import type { AppointmentWithParticipants, FamilyMember, Vehicle } from "@/lib/supabase/types";
import { expandAppointments, type AppointmentOccurrence } from "@/lib/utils/recurrence";
import type { HolidayRange } from "@/lib/utils/schoolHolidays";
import { APP_TIME_ZONE } from "@/lib/voice/appointmentFromText";

/** Minuten vor der Abfahrt, zu denen die E-Mail rausgeht. */
export const DEPARTURE_LEAD_MIN = 5;

/**
 * Wie lange eine fällige Erinnerung nachgeholt wird, falls ein Cron-Lauf
 * ausfällt oder der Termin erst kurz vor der Abfahrt angelegt wurde.
 * Spätestens zur Abfahrt selbst — danach wäre die Mail sinnlos.
 */
export const DEPARTURE_GRACE_MIN = DEPARTURE_LEAD_MIN;

const MIN = 60_000;

export interface DepartureReminder {
  occurrence: AppointmentOccurrence;
  /** start − Anfahrt */
  departure: Date;
  /** Wann die Mail fällig war (departure − DEPARTURE_LEAD_MIN) */
  dueAt: Date;
  recipients: FamilyMember[];
}

/**
 * Wer bekommt die Mail: bei „Alle“ jedes Mitglied (bzw. die eingeschränkte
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
 * ebenso Empfänger ohne E-Mail-Adresse.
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
    if (!appt.send_departure_email || appt.is_deleted || appt.is_all_day || appt.is_event) continue;
    const departure = occurrence.travelStart;
    const dueAt = new Date(departure.getTime() - leadMin * MIN);
    if (dueAt.getTime() <= windowStart || dueAt > now) continue;
    const recipients = departureRecipients(appt, members).filter((m) => !!m.email?.trim());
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
  weekday: "long",
  day: "numeric",
  month: "long",
});

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface DepartureEmail {
  subject: string;
  text: string;
  html: string;
}

/** Inhalt der Erinnerung für ein Mitglied. */
export function departureEmail(
  reminder: DepartureReminder,
  recipient: FamilyMember,
  members: FamilyMember[],
  vehicles: Vehicle[] = []
): DepartureEmail {
  const { occurrence, departure } = reminder;
  const appt = occurrence.appointment;
  const travel = appt.travel_before_min;
  const others = departureRecipients(appt, members)
    .filter((m) => m.id !== recipient.id)
    .map((m) => m.name);
  const vehicle = vehicles.find((v) => v.id === appt.vehicle_id);

  const lines: [string, string][] = [
    ["Abfahrt", `${TIME_FMT.format(departure)} Uhr`],
    ["Beginn", `${TIME_FMT.format(occurrence.occurrenceStart)} Uhr (${DATE_FMT.format(occurrence.occurrenceStart)})`],
  ];
  if (travel > 0) lines.push(["Fahrzeit", `${travel} Min.`]);
  if (vehicle) lines.push(["Fahrzeug", `${vehicle.icon_emoji} ${vehicle.name}`]);
  if (others.length > 0) lines.push(["Mit dabei", others.join(", ")]);
  const notes = appt.notes?.trim();

  const subject =
    travel > 0
      ? `Abfahrt um ${TIME_FMT.format(departure)}: ${appt.title}`
      : `Gleich geht's los (${TIME_FMT.format(departure)}): ${appt.title}`;

  const text = [
    `Hallo ${recipient.name},`,
    "",
    travel > 0
      ? `in ${DEPARTURE_LEAD_MIN} Minuten geht es los zu „${appt.title}“.`
      : `„${appt.title}“ beginnt in ${DEPARTURE_LEAD_MIN} Minuten.`,
    "",
    ...lines.map(([label, value]) => `${label}: ${value}`),
    ...(notes ? ["", "Notizen:", notes] : []),
    "",
    "— Familienplaner",
  ].join("\n");

  const html = `<!doctype html>
<html lang="de"><body style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111;line-height:1.5">
<p>Hallo ${escapeHtml(recipient.name)},</p>
<p>${
    travel > 0
      ? `in ${DEPARTURE_LEAD_MIN} Minuten geht es los zu <strong>${escapeHtml(appt.title)}</strong>.`
      : `<strong>${escapeHtml(appt.title)}</strong> beginnt in ${DEPARTURE_LEAD_MIN} Minuten.`
  }</p>
<table style="border-collapse:collapse">${lines
    .map(
      ([label, value]) =>
        `<tr><td style="padding:2px 12px 2px 0;color:#666">${escapeHtml(label)}</td><td style="padding:2px 0">${escapeHtml(value)}</td></tr>`
    )
    .join("")}</table>
${notes ? `<p style="white-space:pre-wrap;margin-top:12px">${escapeHtml(notes)}</p>` : ""}
<p style="color:#888;font-size:12px;margin-top:24px">Familienplaner</p>
</body></html>`;

  return { subject, text, html };
}
