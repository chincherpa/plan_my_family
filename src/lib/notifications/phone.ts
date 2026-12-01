/**
 * WhatsApp-Nummer ins internationale Format bringen, wie CallMeBot es erwartet
 * und der CHECK-Constraint family_members_whatsapp_phone_format (Migration 031)
 * verlangt: „+“ und 7–15 Ziffern.
 *
 * Leerzeichen, Bindestriche, Klammern und Punkte werden entfernt, „00“ wird zu
 * „+“. Eine nationale Nummer mit führender 0 (0170 …) gilt als deutsch (+49).
 * Liefert null, wenn das Ergebnis keine gültige Nummer ist.
 */
export function normalizeWhatsappPhone(input: string, defaultCountryCode = "49"): string | null {
  let value = input.trim().replace(/[\s\-().\/]/g, "");
  if (!value) return null;
  if (value.startsWith("00")) value = `+${value.slice(2)}`;
  else if (/^0[1-9]/.test(value)) value = `+${defaultCountryCode}${value.slice(1)}`;
  return /^\+[1-9]\d{6,14}$/.test(value) ? value : null;
}
