import { anniversaryBadge } from "@/lib/anniversaries";
import { familyParticipants } from "@/lib/dashboard";
import type { FamilyMember, Meal, TodoWithItems } from "@/lib/supabase/types";
import { formatDueTime, isOverdue, matchesAssignee, todosForDay } from "@/lib/todos/logic";
import { formatTime, localDateStr, startOfDay } from "@/lib/utils";
import type { AppointmentOccurrence } from "@/lib/utils/recurrence";
import { holidaysOn, type HolidayRange } from "@/lib/utils/schoolHolidays";

/**
 * Tägliche Nachrichten zu einer festen Uhrzeit (Morgenübersicht, Gutscheine).
 * Rechnet in lokaler Zeit — der Cron-Lauf setzt dafür TZ=Europe/Berlin.
 */

/** So lange nach der eingestellten Uhrzeit wird nachgeschickt, danach entfällt die Nachricht. */
export const DAILY_CATCH_UP_MINUTES = 60;

/** Telegram erlaubt 4096 Zeichen je Nachricht. */
const MAX_MESSAGE_LENGTH = 4000;

/** Ist die tägliche Nachricht um `time` ("HH:MM" oder "HH:MM:SS") jetzt fällig? */
export function isDailyMessageDue(time: string | null | undefined, now: Date): boolean {
  const hhmm = formatDueTime(time);
  if (!hhmm) return false;
  const [h, m] = hhmm.split(":").map(Number);
  const at = new Date(now);
  at.setHours(h, m, 0, 0);
  const late = now.getTime() - at.getTime();
  return late >= 0 && late < DAILY_CATCH_UP_MINUTES * 60_000;
}

export interface DigestData {
  occurrences: AppointmentOccurrence[];
  todos: TodoWithItems[];
  meal: Pick<Meal, "lunch" | "dinner"> | null;
  holidays: HolidayRange[];
  members: FamilyMember[];
}

function timeLabel(occ: AppointmentOccurrence, dayStart: Date, dayEnd: Date): string {
  if (occ.appointment.is_all_day) return "ganztägig";
  if (occ.appointment.is_reminder) return formatTime(occ.occurrenceStart);
  const startsToday = occ.occurrenceStart >= dayStart;
  const endsToday = occ.occurrenceEnd <= dayEnd;
  if (startsToday && endsToday) return `${formatTime(occ.occurrenceStart)}–${formatTime(occ.occurrenceEnd)}`;
  if (startsToday) return `ab ${formatTime(occ.occurrenceStart)}`;
  return endsToday ? `bis ${formatTime(occ.occurrenceEnd)}` : "ganztägig";
}

function whoLabel(occ: AppointmentOccurrence, members: FamilyMember[]): string {
  const appt = occ.appointment;
  if (appt.is_all_family) {
    const taking = familyParticipants(appt, members);
    return taking ? taking.map((m) => m.name).join(", ") : "Alle";
  }
  const ids = new Set([appt.owner_id, ...appt.participants.map((p) => p.member_id)]);
  return members
    .filter((m) => ids.has(m.id))
    .map((m) => m.name)
    .join(", ");
}

/**
 * Übersicht für einen Tag: alle Termine der Familie, die eigenen und noch
 * nicht verteilten Todos (fällig oder überfällig) und das Essen. Klartext.
 */
export function digestMessage(member: FamilyMember, data: DigestData, now: Date): string {
  const { members } = data;
  const dayStart = startOfDay(now);
  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);
  const dayKey = localDateStr(now);

  const sections: string[] = [];
  const date = now.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
  const head = [`☀️ Guten Morgen, ${member.name}! Heute ist ${date}.`];
  for (const h of holidaysOn(dayKey, data.holidays)) head.push(`🏖️ ${h.name}`);

  const today = data.occurrences
    .filter((o) => o.occurrenceStart < dayEnd && o.occurrenceEnd > dayStart)
    .sort(
      (a, b) =>
        Number(b.appointment.is_all_day) - Number(a.appointment.is_all_day) ||
        a.occurrenceStart.getTime() - b.occurrenceStart.getTime()
    );
  for (const o of today.filter((x) => x.appointment.is_event)) {
    const badge = anniversaryBadge(o.appointment, o.occurrenceStart);
    head.push(`${badge?.emoji ?? "🎉"} ${o.appointment.title}${badge?.count ? ` (${badge.count})` : ""}`);
  }
  sections.push(head.join("\n"));

  const appointments = today.filter((o) => !o.appointment.is_event);
  if (appointments.length > 0) {
    sections.push(
      [
        "📅 Termine",
        ...appointments.map((o) => {
          const who = whoLabel(o, members);
          const flags = `${o.appointment.is_important ? "❗ " : ""}${o.appointment.is_reminder ? "🔔 " : ""}`;
          return `• ${timeLabel(o, dayStart, dayEnd)} ${flags}${o.appointment.title}${who ? ` (${who})` : ""}${
            o.appointment.is_tentative ? " – noch nicht zugesagt" : ""
          }`;
        }),
      ].join("\n")
    );
  }

  const todos = todosForDay(data.todos, dayKey, true, now).filter(
    (t) => matchesAssignee(t, member.id) || t.assignee_id === null
  );
  if (todos.length > 0) {
    sections.push(
      [
        "✅ Todos",
        ...todos.map((t) => {
          const time = t.due_date === dayKey ? formatDueTime(t.due_time) : null;
          return `• ${isOverdue(t, now) ? "überfällig: " : ""}${t.title}${time ? ` (bis ${time})` : ""}${
            t.assignee_id === null ? " – noch offen, wer" : ""
          }`;
        }),
      ].join("\n")
    );
  }

  const meals = [
    data.meal?.lunch?.trim() && `🍽 Mittag: ${data.meal.lunch.trim()}`,
    data.meal?.dinner?.trim() && `🌙 Abend: ${data.meal.dinner.trim()}`,
  ].filter(Boolean);
  if (meals.length > 0) sections.push(meals.join("\n"));

  if (appointments.length === 0 && todos.length === 0) sections.splice(1, 0, "Keine Termine, keine fälligen Todos.");
  const text = sections.join("\n\n");
  return text.length > MAX_MESSAGE_LENGTH ? `${text.slice(0, MAX_MESSAGE_LENGTH)}…` : text;
}
