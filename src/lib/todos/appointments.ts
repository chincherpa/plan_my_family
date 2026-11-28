import { expandAppointments, type AppointmentOccurrence } from "@/lib/utils/recurrence";
import { formatTime, startOfDay } from "@/lib/utils";
import type { HolidayRange } from "@/lib/utils/schoolHolidays";
import type { AppointmentWithParticipants, TodoWithItems } from "@/lib/supabase/types";

const DAY_MS = 86_400_000;

/**
 * Das Vorkommen eines verknüpften Termins, auf das sich ein Todo bezieht: bei
 * einer Serie das nächste ab heute (sonst das letzte), bei einem Einzeltermin
 * der Termin selbst. null, wenn der Termin nicht (mehr) existiert.
 */
export function linkedOccurrence(
  appointmentId: string | null,
  appointments: AppointmentWithParticipants[],
  holidays: HolidayRange[],
  now: Date
): AppointmentOccurrence | null {
  if (!appointmentId) return null;
  const appt = appointments.find((a) => a.id === appointmentId);
  if (!appt || appt.is_deleted) return null;
  const related = appointments.filter((a) => a.id === appt.id || a.recurrence_parent_id === appt.id);
  const today = startOfDay(now);
  if (appt.recurrence_rule) {
    const upcoming = expandAppointments(related, today, new Date(today.getTime() + 400 * DAY_MS), holidays);
    if (upcoming.length > 0) return upcoming[0];
    const past = expandAppointments(related, new Date(today.getTime() - 400 * DAY_MS), today, holidays);
    if (past.length > 0) return past[past.length - 1];
  }
  const start = new Date(appt.start_time);
  const occurrences = expandAppointments([appt], new Date(start.getTime() - DAY_MS), new Date(start.getTime() + 2 * DAY_MS));
  return occurrences[0] ?? null;
}

export function occurrenceLabel(occ: AppointmentOccurrence): string {
  const date = occ.occurrenceStart.toLocaleDateString("de-DE", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  return occ.appointment.is_all_day ? date : `${date}, ${formatTime(occ.occurrenceStart)}`;
}

/** Todos, die mit diesem Termin (oder der Serie, zu der er gehört) verknüpft sind. */
export function todosForAppointment(
  todos: TodoWithItems[],
  appointment: Pick<AppointmentWithParticipants, "id" | "recurrence_parent_id">
): TodoWithItems[] {
  const ids = new Set([appointment.id, appointment.recurrence_parent_id].filter(Boolean));
  return todos.filter((t) => t.appointment_id !== null && ids.has(t.appointment_id));
}
