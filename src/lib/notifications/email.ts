/** Grobe Prüfung wie der CHECK-Constraint family_members_email_format (Migration 031). */
export function isValidEmail(value: string): boolean {
  return value.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
}
