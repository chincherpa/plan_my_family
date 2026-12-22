import type { FamilyMember, Voucher } from "@/lib/supabase/types";
import { formatDaysLeft, formatVoucherDate, voucherDaysLeft } from "./logic";

/** So viele Tage vor Ablauf kommt ein Telegram-Hinweis. */
export const VOUCHER_REMINDER_DAYS = [60, 14];
/** Uhrzeit der Hinweise (Europe/Berlin). */
export const VOUCHER_REMINDER_TIME = "10:00";

/** Die Beschenkten; hat davon niemand Telegram, alle Empfänger der Familie. */
export function voucherReminderRecipients<T extends { member_id: string }>(
  voucher: Pick<Voucher, "recipient_ids">,
  recipients: T[]
): T[] {
  const own = recipients.filter((r) => voucher.recipient_ids.includes(r.member_id));
  return own.length > 0 ? own : recipients;
}

export function voucherReminderMessage(voucher: Voucher, members: FamilyMember[], now: Date): string {
  const names = (ids: string[]) =>
    members
      .filter((m) => ids.includes(m.id))
      .map((m) => m.name)
      .join(", ");
  const lines = [`🎁 Gutschein läuft bald ab: ${voucher.title}`];
  if (voucher.valid_until) {
    lines.push(`Gültig bis ${formatVoucherDate(voucher.valid_until)} (${formatDaysLeft(voucherDaysLeft(voucher, now))})`);
  }
  if (voucher.given_by) lines.push(`Von: ${voucher.given_by}`);
  const recipients = names(voucher.recipient_ids);
  if (recipients) lines.push(`Für: ${recipients}`);
  const participants = names(voucher.participant_ids);
  if (participants) lines.push(`Darf mit: ${participants}`);
  return lines.join("\n");
}
