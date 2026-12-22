import "server-only";
import { getAdminClient } from "@/lib/supabase/admin";
import type { AppointmentWithParticipants, Family } from "@/lib/supabase/types";
import { expandAppointments } from "@/lib/utils/recurrence";
import { sendMessage } from "./api";
import { sendDigests, sendVoucherReminders } from "./daily";
import { APP_TIME_ZONE, CATCH_UP_MINUTES, dueReminders, isValidReminderMinutes, reminderMessage } from "./reminders";

export type ReminderRunResult = {
  families: number;
  due: number;
  sent: number;
  skipped: number;
  failed: number;
};

const PAGE = 1000;
/** Versandprotokoll so lange aufheben (danach kann ohnehin nichts mehr doppelt gehen). */
const KEEP_SENT_DAYS = 30;

/**
 * Serien werden mit lokalen Uhrzeiten aufgeklappt (expandAppointments nutzt
 * getHours/setHours und lokale Datumsschlüssel). Auf Vercel läuft der Server in
 * UTC — ohne die Familien-Zeitzone landeten Serientermine nach der
 * Zeitumstellung eine Stunde daneben. Node übernimmt eine Änderung von
 * process.env.TZ zur Laufzeit.
 */
function applyAppTimeZone() {
  if (process.env.TZ !== APP_TIME_ZONE) process.env.TZ = APP_TIME_ZONE;
}

type Db = ReturnType<typeof getAdminClient>;

async function loadAppointments(db: Db, familyId: string, from: Date, to: Date) {
  // Einzeltermine im Fenster plus alle Serien und deren Ausnahmen (die Serie
  // kann lange vor dem Fenster begonnen haben).
  const rows: AppointmentWithParticipants[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await db
      .from("appointments")
      .select("*, participants:appointment_participants(*)")
      .eq("family_id", familyId)
      .or(
        `recurrence_rule.not.is.null,recurrence_parent_id.not.is.null,and(start_time.lte."${to.toISOString()}",end_time.gte."${from.toISOString()}")`
      )
      .order("id")
      .range(offset, offset + PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as unknown as AppointmentWithParticipants[]));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

export async function runTelegramReminders(now = new Date()): Promise<ReminderRunResult> {
  applyAppTimeZone();
  const db = getAdminClient();
  const result: ReminderRunResult = { families: 0, due: 0, sent: 0, skipped: 0, failed: 0 };

  // Alle Familien: Erinnerungen (is_reminder) gehen auch ohne Vorlauf für
  // Termine raus. Ohne Empfänger wird die Familie gleich übersprungen.
  const { data: families, error: famError } = await db
    .from("families")
    // Alle Spalten: Fehlt eine neue noch (Migration nicht angewendet), laufen die Erinnerungen trotzdem.
    .select("*");
  if (famError) throw famError;

  for (const family of families ?? []) {
    // null = keine Nachrichten vor Terminen, Erinnerungen trotzdem
    const lead = isValidReminderMinutes(family.telegram_reminder_minutes) ? family.telegram_reminder_minutes : null;

    const { data: recipients, error: recError } = await db
      .from("member_telegram")
      .select("member_id, bot_token, chat_id")
      .eq("family_id", family.id)
      .eq("enabled", true)
      .not("chat_id", "is", null);
    if (recError) throw recError;
    if (!recipients?.length) continue;
    result.families++;
    const byMember = new Map(recipients.map((r) => [r.member_id, r]));

    // Fenster: alles, dessen Erinnerung jetzt fällig sein kann. Die Anfahrt
    // kann vor dem Beginn liegen, deshalb großzügig einen Tag drauf.
    // Erinnerungen werden bis CATCH_UP_MINUTES nach ihrem Zeitpunkt
    // nachgeschickt, deshalb so weit zurück.
    const from = new Date(now.getTime() - CATCH_UP_MINUTES * 60_000);
    const to = new Date(now.getTime() + ((lead ?? 0) + 24 * 60) * 60_000);
    const [appointments, holidaysRes, vehiclesRes] = await Promise.all([
      loadAppointments(db, family.id, from, to),
      db.from("school_holidays").select("name, start_date, end_date").eq("family_id", family.id),
      db.from("vehicles").select("id, name").eq("family_id", family.id),
    ]);
    const vehicles = new Map((vehiclesRes.data ?? []).map((v) => [v.id, v.name]));

    const due = dueReminders(expandAppointments(appointments, from, to, holidaysRes.data ?? []), lead, now);
    for (const occ of due) {
      const recipient = occ.appointment.owner_id ? byMember.get(occ.appointment.owner_id) : undefined;
      if (!recipient?.chat_id) continue;
      result.due++;

      // Erst eintragen, dann senden: Läuft der Cron doppelt, gewinnt nur einer.
      const occurrenceStart = occ.occurrenceStart.toISOString();
      const { data: claimed, error: claimError } = await db
        .from("telegram_reminders_sent")
        .upsert(
          { appointment_id: occ.appointment.id, occurrence_start: occurrenceStart, member_id: recipient.member_id },
          { onConflict: "appointment_id,occurrence_start,member_id", ignoreDuplicates: true }
        )
        .select("appointment_id");
      if (claimError) {
        console.error("Telegram-Erinnerung konnte nicht vorgemerkt werden.", claimError);
        result.failed++;
        continue;
      }
      if (!claimed?.length) {
        result.skipped++;
        continue;
      }

      try {
        await sendMessage(
          recipient.bot_token,
          recipient.chat_id,
          reminderMessage(occ, now, { vehicleName: occ.appointment.vehicle_id ? vehicles.get(occ.appointment.vehicle_id) : null })
        );
        result.sent++;
      } catch (e) {
        // Vormerkung zurücknehmen, damit der nächste Lauf es noch einmal versucht.
        await db
          .from("telegram_reminders_sent")
          .delete()
          .eq("appointment_id", occ.appointment.id)
          .eq("occurrence_start", occurrenceStart)
          .eq("member_id", recipient.member_id);
        console.error(
          `Telegram-Erinnerung an Mitglied ${recipient.member_id} fehlgeschlagen:`,
          e instanceof Error ? e.message : e
        );
        result.failed++;
      }
    }

    // Tägliche Nachrichten zuletzt und getrennt abgesichert: Ein Fehler hier
    // darf die Termin-Erinnerungen nicht aufhalten.
    const daily = [
      () =>
        sendDigests(
          db,
          family as Family,
          recipients,
          (dayStart, dayEnd) => loadAppointments(db, family.id, dayStart, dayEnd),
          now,
          result
        ),
      () => sendVoucherReminders(db, family as Family, recipients, now, result),
    ];
    for (const send of daily) {
      try {
        await send();
      } catch (error) {
        console.error("Tägliche Telegram-Nachricht fehlgeschlagen.", error);
        result.failed++;
      }
    }
  }

  const keepSince = new Date(now.getTime() - KEEP_SENT_DAYS * 86_400_000).toISOString();
  await db.from("telegram_reminders_sent").delete().lt("sent_at", keepSince);
  await db.from("telegram_messages_sent").delete().lt("sent_at", keepSince);

  return result;
}
