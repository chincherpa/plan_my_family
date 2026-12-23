import { localDateStr } from "@/lib/utils";
import type { AppointmentPrefill } from "@/lib/store/calendarStore";
import { parseLocalDate } from "@/lib/todos/logic";
import type { Voucher } from "@/lib/supabase/types";

/** Längen wie die Check-Constraints in Migration 035. */
export const VOUCHER_TITLE_MAX = 200;
export const VOUCHER_GIVEN_BY_MAX = 100;
export const VOUCHER_NOTES_MAX = 2000;

/** Ab so vielen Tagen vor Ablauf gilt ein Gutschein als „läuft bald ab“. */
export const VOUCHER_SOON_DAYS = 60;

export type VoucherStatus = "soon" | "valid" | "expired" | "redeemed";

/** Volle Tage bis zum letzten gültigen Tag (0 = heute); null ohne Ablaufdatum. */
export function voucherDaysLeft(voucher: Pick<Voucher, "valid_until">, today: Date): number | null {
  if (!voucher.valid_until) return null;
  const todayStart = parseLocalDate(localDateStr(today));
  // Gerundet, damit Tage mit Zeitumstellung (23/25 h) nicht stören
  return Math.round((parseLocalDate(voucher.valid_until).getTime() - todayStart.getTime()) / 86_400_000);
}

export function voucherStatus(
  voucher: Pick<Voucher, "valid_until" | "redeemed_on">,
  today: Date
): VoucherStatus {
  if (voucher.redeemed_on) return "redeemed";
  const days = voucherDaysLeft(voucher, today);
  if (days === null) return "valid";
  if (days < 0) return "expired";
  return days <= VOUCHER_SOON_DAYS ? "soon" : "valid";
}

/** "2027-03-31" → "31.03.2027" */
export function formatVoucherDate(dateStr: string): string {
  return parseLocalDate(dateStr).toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/** Kurzangabe zur Restlaufzeit, z. B. "noch 12 Tage"; null, wenn nichts zu sagen ist. */
export function formatDaysLeft(daysLeft: number | null): string | null {
  if (daysLeft === null) return null;
  if (daysLeft < 0) return "abgelaufen";
  if (daysLeft === 0) return "nur noch heute";
  return daysLeft === 1 ? "noch 1 Tag" : `noch ${daysLeft} Tage`;
}

const GROUPS: { status: VoucherStatus; label: string }[] = [
  { status: "soon", label: "Läuft bald ab" },
  { status: "valid", label: "Gültig" },
  { status: "expired", label: "Abgelaufen" },
  { status: "redeemed", label: "Eingelöst" },
];

export interface VoucherGroup {
  status: VoucherStatus;
  label: string;
  vouchers: Voucher[];
}

/**
 * Nach Status gruppiert, leere Gruppen fallen weg. Offene: frühester Ablauf
 * zuerst, ohne Ablaufdatum ans Ende. Abgelaufene und eingelöste: neueste zuerst.
 */
export function groupVouchers(vouchers: Voucher[], today: Date): VoucherGroup[] {
  const byTitle = (a: Voucher, b: Voucher) => a.title.localeCompare(b.title, "de");
  const byExpiry = (a: Voucher, b: Voucher) =>
    (a.valid_until ?? "9999-12-31").localeCompare(b.valid_until ?? "9999-12-31") || byTitle(a, b);
  const compare: Record<VoucherStatus, (a: Voucher, b: Voucher) => number> = {
    soon: byExpiry,
    valid: byExpiry,
    expired: (a, b) => byExpiry(b, a),
    redeemed: (a, b) => (b.redeemed_on ?? "").localeCompare(a.redeemed_on ?? "") || byTitle(a, b),
  };
  return GROUPS.map((g) => ({
    ...g,
    vouchers: vouchers.filter((v) => voucherStatus(v, today) === g.status).sort(compare[g.status]),
  })).filter((g) => g.vouchers.length > 0);
}

/** Vorschläge für „Geschenkt von“: bisherige Schenkende, dann die Familienmitglieder. */
export function giverSuggestions(vouchers: Pick<Voucher, "given_by">[], memberNames: string[]): string[] {
  const seen = new Map<string, string>();
  const earlier = vouchers.map((v) => v.given_by?.trim() ?? "").sort((a, b) => a.localeCompare(b, "de"));
  for (const name of [...earlier, ...memberNames]) {
    const key = name.toLocaleLowerCase("de");
    if (name && !seen.has(key)) seen.set(key, name);
  }
  return [...seen.values()];
}

export interface VoucherInput {
  title: string;
  given_by: string | null;
  recipient_ids: string[];
  participant_ids: string[];
  valid_until: string | null;
  notes: string | null;
}

/** Formularwerte bereinigen: Ränder weg, leere Texte → null. */
export function normalizeVoucherInput(input: VoucherInput): VoucherInput {
  return {
    ...input,
    title: input.title.trim(),
    given_by: input.given_by?.trim() || null,
    valid_until: input.valid_until || null,
    notes: input.notes?.trim() || null,
  };
}

/** Fehlermeldung für bereinigte Eingaben, oder null wenn alles passt. */
export function validateVoucher(input: VoucherInput): string | null {
  if (!input.title) return "Bitte eintragen, wofür der Gutschein ist.";
  if (input.title.length > VOUCHER_TITLE_MAX) return `„Wofür“ ist zu lang (maximal ${VOUCHER_TITLE_MAX} Zeichen).`;
  if ((input.given_by?.length ?? 0) > VOUCHER_GIVEN_BY_MAX)
    return `„Geschenkt von“ ist zu lang (maximal ${VOUCHER_GIVEN_BY_MAX} Zeichen).`;
  if ((input.notes?.length ?? 0) > VOUCHER_NOTES_MAX)
    return `Die Notizen sind zu lang (maximal ${VOUCHER_NOTES_MAX} Zeichen).`;
  if (input.recipient_ids.length === 0) return "Bitte auswählen, wer den Gutschein bekommen hat.";
  return null;
}

/**
 * Neuer Termin aus einem Gutschein. Dabei sind alle, die mitdürfen, sonst die
 * Beschenkten; Inhaber ist nach Möglichkeit eine beschenkte Person.
 */
export function voucherPrefill(voucher: Voucher, memberIds: string[]): AppointmentPrefill {
  const known = (ids: string[]) => memberIds.filter((id) => ids.includes(id));
  const recipients = known(voucher.recipient_ids);
  const participants = known(voucher.participant_ids);
  const going = participants.length > 0 ? participants : recipients;
  const isAllFamily = memberIds.length > 1 && going.length === memberIds.length;
  const ownerId = recipients.find((id) => going.includes(id)) ?? going[0] ?? null;
  const source = [
    voucher.given_by ? `Gutschein von ${voucher.given_by}` : "Gutschein",
    voucher.valid_until && `gültig bis ${formatVoucherDate(voucher.valid_until)}`,
  ];
  return {
    title: voucher.title,
    notes: [`🎁 ${source.filter(Boolean).join(", ")}`, voucher.notes].filter(Boolean).join("\n"),
    ownerId,
    isAllFamily,
    participantIds: isAllFamily ? going : going.filter((id) => id !== ownerId),
  };
}
