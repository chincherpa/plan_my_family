import "server-only";

const RESEND_URL = "https://api.resend.com/emails";
const TIMEOUT_MS = 10_000;

/**
 * Fallback-Absender, solange keiner eingestellt ist. Resend stellt von
 * onboarding@resend.dev nur an die eigene Konto-Adresse zu — für echte
 * Empfänger muss eine Domain bei Resend verifiziert und als Absender
 * eingetragen sein.
 */
export const DEFAULT_EMAIL_FROM = "Familienplaner <onboarding@resend.dev>";

/**
 * Wirksamer API-Key: der in den Einstellungen hinterlegte (family_secrets),
 * sonst RESEND_API_KEY aus der Server-Umgebung (Vercel).
 */
export function resolveResendApiKey(storedKey: string | null | undefined): string | null {
  return storedKey?.trim() || process.env.RESEND_API_KEY?.trim() || null;
}

export function hasEnvResendApiKey(): boolean {
  return !!process.env.RESEND_API_KEY?.trim();
}

export interface OutgoingEmail {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Resend verwirft Wiederholungen mit gleichem Key (24 h) */
  idempotencyKey?: string;
}

export type SendResult = { ok: true; id: string | null } | { ok: false; status: number; message: string };

export async function sendEmail(apiKey: string, email: OutgoingEmail): Promise<SendResult> {
  const { idempotencyKey, ...body } = email;
  try {
    const response = await fetch(RESEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        ...(idempotencyKey && { "Idempotency-Key": idempotencyKey.slice(0, 256) }),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const payload = (await response.json().catch(() => null)) as { id?: string; message?: string } | null;
    if (!response.ok) {
      return { ok: false, status: response.status, message: payload?.message ?? response.statusText };
    }
    return { ok: true, id: payload?.id ?? null };
  } catch (error) {
    return { ok: false, status: 0, message: error instanceof Error ? error.message : String(error) };
  }
}
