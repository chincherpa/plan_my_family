import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AppointmentWithParticipants } from "@/lib/supabase/types";
import { departureEmail, dueDepartureReminders } from "@/lib/notifications/departure";
import { DEFAULT_EMAIL_FROM, resolveResendApiKey, sendEmail } from "@/lib/notifications/resend";
import { APP_TIME_ZONE } from "@/lib/voice/appointmentFromText";

/**
 * GET/POST /api/cron/departure-emails
 *
 * Verschickt die E-Mails „5 Minuten vor Abfahrt“. Soll jede Minute aufgerufen
 * werden (pg_cron + pg_net in Supabase, siehe docs/abfahrt-emails.md).
 *
 * Auth:    Authorization: Bearer <CRON_SECRET>
 * Antwort: 200 { sent, failed, skipped } · 401 falsches Secret · 500 nicht konfiguriert
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Serien werden wie im Browser in Ortszeit expandiert (Regeln sind auf lokalen
// Mittag verankert, Uhrzeit per setHours). Die Server-Zeitzone ist auf Vercel
// UTC und lässt sich dort nicht per Env-Variable setzen — Node übernimmt eine
// Zuweisung zur Laufzeit.
process.env.TZ = APP_TIME_ZONE;

const PAGE = 1000;
const LOG_RETENTION_DAYS = 7;

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

type Admin = ReturnType<typeof createAdminClient>;

async function loadAppointments(admin: Admin, familyId: string): Promise<AppointmentWithParticipants[]> {
  const rows: AppointmentWithParticipants[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("appointments")
      .select("*, participants:appointment_participants(*)")
      .eq("family_id", familyId)
      .eq("is_event", false)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as unknown as AppointmentWithParticipants[]));
    if (!data || data.length < PAGE) return rows;
  }
}

async function run() {
  const admin = createAdminClient();
  const now = new Date();
  const result = { sent: 0, failed: 0, skipped: 0, errors: [] as string[] };

  const [{ data: families, error: famError }, { data: secrets, error: secError }] = await Promise.all([
    admin.from("families").select("id, email_from"),
    admin.from("family_secrets").select("family_id, resend_api_key"),
  ]);
  if (famError || secError) throw famError ?? secError;

  for (const family of families ?? []) {
    // Key aus den Einstellungen, sonst RESEND_API_KEY aus der Vercel-Umgebung
    const apiKey = resolveResendApiKey(secrets?.find((s) => s.family_id === family.id)?.resend_api_key);
    if (!apiKey) continue;

    const [appointments, membersRes, vehiclesRes, holidaysRes] = await Promise.all([
      loadAppointments(admin, family.id),
      admin.from("family_members").select("*").eq("family_id", family.id).order("sort_order"),
      admin.from("vehicles").select("*").eq("family_id", family.id),
      admin.from("school_holidays").select("*").eq("family_id", family.id),
    ]);
    if (membersRes.error) throw membersRes.error;
    const members = membersRes.data ?? [];
    const vehicles = vehiclesRes.data ?? [];
    const holidays = holidaysRes.data ?? [];

    const reminders = dueDepartureReminders(appointments, members, holidays, now);
    for (const reminder of reminders) {
      const appt = reminder.occurrence.appointment;
      const occurrenceStart = reminder.occurrence.occurrenceStart.toISOString();
      for (const recipient of reminder.recipients) {
        // Erst den Versand „reservieren“: gleichzeitige oder spätere Läufe
        // finden die Zeile und schicken nicht doppelt.
        const { data: claimed, error: claimError } = await admin
          .from("departure_email_log")
          .upsert(
            { appointment_id: appt.id, occurrence_start: occurrenceStart, member_id: recipient.id, family_id: family.id },
            { onConflict: "appointment_id,occurrence_start,member_id", ignoreDuplicates: true }
          )
          .select("member_id");
        if (claimError) {
          result.failed++;
          result.errors.push(claimError.message);
          continue;
        }
        if (!claimed || claimed.length === 0) {
          result.skipped++;
          continue;
        }

        const content = departureEmail(reminder, recipient, members, vehicles);
        const sent = await sendEmail(apiKey, {
          from: family.email_from?.trim() || DEFAULT_EMAIL_FROM,
          to: recipient.email!.trim(),
          ...content,
          idempotencyKey: `departure/${appt.id}/${occurrenceStart}/${recipient.id}`,
        });
        if (sent.ok) {
          result.sent++;
        } else {
          // Reservierung freigeben → der nächste Lauf versucht es erneut,
          // solange die Erinnerung noch im Zeitfenster liegt.
          await admin
            .from("departure_email_log")
            .delete()
            .eq("appointment_id", appt.id)
            .eq("occurrence_start", occurrenceStart)
            .eq("member_id", recipient.id);
          result.failed++;
          result.errors.push(`Resend ${sent.status}: ${sent.message}`);
          console.error("Abfahrts-E-Mail fehlgeschlagen", sent);
        }
      }
    }
  }

  await admin
    .from("departure_email_log")
    .delete()
    .lt("sent_at", new Date(now.getTime() - LOG_RETENTION_DAYS * 86_400_000).toISOString());

  return result;
}

async function handle(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await run());
  } catch (error) {
    console.error("Cron Abfahrts-E-Mails fehlgeschlagen", error);
    const message = error instanceof Error ? error.message : "unknown";
    return NextResponse.json({ error: "failed", message }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
