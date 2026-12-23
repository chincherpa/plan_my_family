import "server-only";
import type { getAdminClient } from "@/lib/supabase/admin";
import type { AppointmentWithParticipants, Family, FamilyMember, TodoWithItems, Voucher } from "@/lib/supabase/types";
import { localDateStr, startOfDay } from "@/lib/utils";
import { expandAppointments } from "@/lib/utils/recurrence";
import { VOUCHER_REMINDER_DAYS, VOUCHER_REMINDER_TIME, voucherReminderMessage, voucherReminderRecipients } from "@/lib/vouchers/reminders";
import { sendMessage } from "./api";
import { digestMessage, isDailyMessageDue } from "./digest";

type Db = ReturnType<typeof getAdminClient>;

export interface Recipient {
  member_id: string;
  bot_token: string;
  chat_id: string | null;
}

export interface SendCounts {
  sent: number;
  skipped: number;
  failed: number;
}

/** Schickt eine Nachricht pro Person und Schlüssel höchstens einmal. */
async function sendOnce(db: Db, to: Recipient, key: string, text: string, counts: SendCounts) {
  if (!to.chat_id) return;
  // Erst eintragen, dann senden: Läuft der Cron doppelt, gewinnt nur einer.
  const { data: claimed, error } = await db
    .from("telegram_messages_sent")
    .upsert({ member_id: to.member_id, message_key: key }, { onConflict: "member_id,message_key", ignoreDuplicates: true })
    .select("member_id");
  if (error) {
    console.error("Telegram-Nachricht konnte nicht vorgemerkt werden.", error);
    counts.failed++;
    return;
  }
  if (!claimed?.length) {
    counts.skipped++;
    return;
  }
  try {
    await sendMessage(to.bot_token, to.chat_id, text);
    counts.sent++;
  } catch (e) {
    // Vormerkung zurücknehmen, damit der nächste Lauf es noch einmal versucht.
    await db.from("telegram_messages_sent").delete().eq("member_id", to.member_id).eq("message_key", key);
    console.error(`Telegram-Nachricht an Mitglied ${to.member_id} fehlgeschlagen:`, e instanceof Error ? e.message : e);
    counts.failed++;
  }
}

/** Empfänger, die `key` noch nicht bekommen haben — spart im Nachversand-Fenster das Laden. */
async function pending(db: Db, recipients: Recipient[], key: string): Promise<Recipient[]> {
  const { data, error } = await db.from("telegram_messages_sent").select("member_id").eq("message_key", key);
  if (error) throw error;
  const done = new Set((data ?? []).map((r) => r.member_id));
  return recipients.filter((r) => !done.has(r.member_id));
}

async function loadMembers(db: Db, familyId: string): Promise<FamilyMember[]> {
  const { data, error } = await db.from("family_members").select("*").eq("family_id", familyId).order("sort_order");
  if (error) throw error;
  return (data ?? []) as FamilyMember[];
}

export async function sendDigests(
  db: Db,
  family: Family,
  recipients: Recipient[],
  loadAppointments: (from: Date, to: Date) => Promise<AppointmentWithParticipants[]>,
  now: Date,
  counts: SendCounts
) {
  if (!isDailyMessageDue(family.telegram_digest_time, now)) return;
  const dayKey = localDateStr(now);
  const key = `digest:${dayKey}`;
  const open = await pending(db, recipients, key);
  if (open.length === 0) return;

  const from = startOfDay(now);
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  const [members, appointments, todosRes, mealRes, holidaysRes] = await Promise.all([
    loadMembers(db, family.id),
    loadAppointments(from, to),
    db
      .from("todos")
      .select("*, items:todo_items(*)")
      .eq("family_id", family.id)
      .eq("is_done", false)
      .lte("due_date", dayKey),
    db.from("meals").select("lunch, dinner").eq("family_id", family.id).eq("date", dayKey).maybeSingle(),
    db.from("school_holidays").select("name, start_date, end_date").eq("family_id", family.id),
  ]);
  const error = todosRes.error ?? mealRes.error ?? holidaysRes.error;
  if (error) throw error;

  const holidays = holidaysRes.data ?? [];
  const data = {
    occurrences: expandAppointments(appointments, from, to, holidays),
    todos: (todosRes.data ?? []) as unknown as TodoWithItems[],
    meal: mealRes.data,
    holidays,
    members,
  };
  for (const recipient of open) {
    const member = members.find((m) => m.id === recipient.member_id);
    if (member) await sendOnce(db, recipient, key, digestMessage(member, data, now), counts);
  }
}

export async function sendVoucherReminders(
  db: Db,
  family: Family,
  recipients: Recipient[],
  now: Date,
  counts: SendCounts
) {
  // Ausdrücklich true: Vor Migration 036 fehlt die Spalte, dann passiert nichts.
  if (family.telegram_voucher_reminders !== true || !isDailyMessageDue(VOUCHER_REMINDER_TIME, now)) return;
  const dates = VOUCHER_REMINDER_DAYS.map((days) => {
    const d = startOfDay(now);
    d.setDate(d.getDate() + days);
    return localDateStr(d);
  });
  const { data, error } = await db
    .from("vouchers")
    .select("*")
    .eq("family_id", family.id)
    .is("redeemed_on", null)
    .in("valid_until", dates);
  if (error) throw error;
  const vouchers = (data ?? []) as Voucher[];
  if (vouchers.length === 0) return;

  const members = await loadMembers(db, family.id);
  for (const voucher of vouchers) {
    const text = voucherReminderMessage(voucher, members, now);
    for (const recipient of voucherReminderRecipients(voucher, recipients)) {
      await sendOnce(db, recipient, `voucher:${voucher.id}:${localDateStr(now)}`, text, counts);
    }
  }
}
