import "server-only";

const CALLMEBOT_URL = "https://api.callmebot.com/whatsapp.php";
const TIMEOUT_MS = 20_000;

/** Anleitung, wie ein Empfänger seinen persönlichen API-Key bekommt. */
export const CALLMEBOT_HELP_URL = "https://www.callmebot.com/blog/free-api-whatsapp-messages/";

export type SendResult =
  | { ok: true }
  /** retry: vorübergehender Fehler (Netzwerk, 5xx) — ein späterer Lauf darf es erneut versuchen */
  | { ok: false; retry: boolean; message: string };

/**
 * Schickt eine WhatsApp-Nachricht über CallMeBot. Jeder Empfänger hat einen
 * eigenen API-Key, mit dem sich nur an seine Nummer senden lässt.
 *
 * CallMeBot antwortet mit einer kurzen HTML-Seite, auch bei manchen Fehlern
 * mit Status 200. Eindeutige Fehlermeldungen (z. B. ungültiger Key) werden
 * erkannt; nicht wiederholt wird alles außer Netzwerk- und Serverfehlern,
 * damit niemand dieselbe Erinnerung mehrfach bekommt.
 */
export async function sendWhatsapp(phone: string, apiKey: string, text: string): Promise<SendResult> {
  const url = new URL(CALLMEBOT_URL);
  url.searchParams.set("phone", phone);
  url.searchParams.set("text", text);
  url.searchParams.set("apikey", apiKey);
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    const body = (await response.text().catch(() => "")).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    if (response.status >= 500) return { ok: false, retry: true, message: `HTTP ${response.status}` };
    if (!response.ok) return { ok: false, retry: false, message: `HTTP ${response.status}: ${body.slice(0, 200)}` };
    if (/apikey is invalid|invalid api ?key|wrong api ?key|not (?:yet )?(?:activated|allowed)/i.test(body)) {
      return { ok: false, retry: false, message: body.slice(0, 200) };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, retry: true, message: error instanceof Error ? error.message : String(error) };
  }
}
