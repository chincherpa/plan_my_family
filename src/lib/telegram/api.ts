import "server-only";

/**
 * Minimaler Telegram-Bot-API-Client (https://core.telegram.org/bots/api).
 * Der Token steckt im Pfad der URL — URLs deshalb nie loggen.
 */

const TIMEOUT_MS = 10_000;

type TelegramResponse<T> = { ok: true; result: T } | { ok: false; error_code?: number; description?: string };

export class TelegramError extends Error {
  constructor(message: string, readonly code?: number) {
    super(message);
  }
}

async function call<T>(token: string, method: string, body?: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new TelegramError("Telegram ist nicht erreichbar.");
  }
  const json = (await res.json().catch(() => null)) as TelegramResponse<T> | null;
  if (!json) throw new TelegramError(`Telegram antwortet mit HTTP ${res.status}.`, res.status);
  if (!json.ok) {
    const code = json.error_code ?? res.status;
    if (code === 401 || code === 404) throw new TelegramError("Der Bot-Token ist ungültig.", code);
    if (code === 409) {
      // getUpdates geht nicht, solange ein Webhook gesetzt ist oder ein anderes
      // Programm gleichzeitig mit demselben Token abfragt.
      throw new TelegramError(
        "Dieser Bot wird schon von einem anderen Programm benutzt (Webhook oder zweite Abfrage). " +
          "Bitte einen eigenen Bot nur für den Familienplaner anlegen oder die Chat-ID von Hand eintragen.",
        code
      );
    }
    throw new TelegramError(json.description ?? `Telegram-Fehler ${code}.`, code);
  }
  return json.result;
}

export async function getBotName(token: string): Promise<string> {
  const me = await call<{ username?: string; first_name: string }>(token, "getMe");
  return me.username ? `@${me.username}` : me.first_name;
}

export async function sendMessage(token: string, chatId: string, text: string): Promise<void> {
  await call(token, "sendMessage", { chat_id: chatId, text, disable_web_page_preview: true });
}

type Update = {
  message?: { chat: { id: number; type: string; first_name?: string; title?: string } };
  my_chat_member?: { chat: { id: number; type: string; first_name?: string; title?: string } };
};

/**
 * Chat-ID aus den letzten Nachrichten an den Bot: Der Nutzer schreibt dem Bot
 * vorher z. B. /start. Funktioniert nicht, wenn für den Bot ein Webhook gesetzt ist.
 */
export async function findLatestChat(token: string): Promise<{ id: string; name: string } | null> {
  const updates = await call<Update[]>(token, "getUpdates", { limit: 100, allowed_updates: ["message", "my_chat_member"] });
  for (let i = updates.length - 1; i >= 0; i--) {
    const chat = updates[i].message?.chat ?? updates[i].my_chat_member?.chat;
    if (chat) return { id: String(chat.id), name: chat.first_name ?? chat.title ?? String(chat.id) };
  }
  return null;
}
