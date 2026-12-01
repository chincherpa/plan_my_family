"use server";

import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { findLatestChat, getBotName, sendMessage, TelegramError } from "./api";
import { isValidBotToken, isValidChatId, maskBotToken } from "./reminders";

// Server Actions für die Telegram-Einstellungen. member_telegram ist für den
// Browser gesperrt (Migration 031), deshalb läuft alles über den Admin-Client —
// nach Prüfung, dass der Aufrufer zur Familie des Mitglieds gehört. Server
// Actions sind per POST von außen aufrufbar, die Prüfung ist also Pflicht.

export type TelegramMemberStatus = {
  member_id: string;
  /** Maskierter Token, der echte verlässt den Server nie. */
  token_hint: string;
  chat_id: string | null;
  enabled: boolean;
};

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

const NOT_ALLOWED = "Nicht angemeldet oder kein Familienmitglied.";
const NOT_CONFIGURED =
  "Telegram ist auf dem Server nicht eingerichtet (SUPABASE_SECRET_KEY fehlt).";

async function callerFamilyId(): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    const member = await supabase
      .from("family_members")
      .select("family_id")
      .eq("user_id", data.user.id)
      .limit(1)
      .maybeSingle();
    return member.data?.family_id ?? null;
  } catch {
    return null;
  }
}

function admin() {
  try {
    return getAdminClient();
  } catch {
    return null;
  }
}

/** Prüft, dass das Mitglied zur Familie des Aufrufers gehört. */
async function authorize(memberId: string) {
  const familyId = await callerFamilyId();
  if (!familyId) return { error: NOT_ALLOWED } as const;
  const db = admin();
  if (!db) return { error: NOT_CONFIGURED } as const;
  const { data } = await db
    .from("family_members")
    .select("id, name")
    .eq("id", memberId)
    .eq("family_id", familyId)
    .maybeSingle();
  if (!data) return { error: "Familienmitglied nicht gefunden." } as const;
  return { db, familyId, memberName: data.name } as const;
}

function telegramError(e: unknown, fallback: string): string {
  return e instanceof TelegramError ? e.message : fallback;
}

export async function getTelegramStatus(): Promise<ActionResult<TelegramMemberStatus[]>> {
  const familyId = await callerFamilyId();
  if (!familyId) return { ok: false, error: NOT_ALLOWED };
  const db = admin();
  if (!db) return { ok: false, error: NOT_CONFIGURED };
  const { data, error } = await db
    .from("member_telegram")
    .select("member_id, bot_token, chat_id, enabled")
    .eq("family_id", familyId);
  if (error) {
    console.error("Telegram-Einstellungen konnten nicht geladen werden.", error);
    return { ok: false, error: "Telegram-Einstellungen konnten nicht geladen werden." };
  }
  return {
    ok: true,
    data: (data ?? []).map((row) => ({
      member_id: row.member_id,
      token_hint: maskBotToken(row.bot_token),
      chat_id: row.chat_id,
      enabled: row.enabled,
    })),
  };
}

/**
 * Speichert Token (optional, leer = bisherigen behalten), Chat-ID und Schalter.
 * Ein neuer Token wird bei Telegram geprüft, bevor er gespeichert wird.
 */
export async function saveMemberTelegram(
  memberId: string,
  input: { token: string; chatId: string; enabled: boolean }
): Promise<ActionResult<TelegramMemberStatus & { bot_name: string | null }>> {
  const auth = await authorize(memberId);
  if ("error" in auth) return { ok: false, error: auth.error! };
  const { db, familyId } = auth;

  const token = input.token.trim();
  const chatId = input.chatId.trim() || null;
  if (token && !isValidBotToken(token)) {
    return { ok: false, error: "Das sieht nicht nach einem Bot-Token aus (Format 123456789:ABC…)." };
  }
  if (chatId && !isValidChatId(chatId)) {
    return { ok: false, error: "Die Chat-ID ist eine Zahl (bei Gruppen mit Minus davor)." };
  }

  let botToken = token;
  if (!botToken) {
    const { data: existing } = await db
      .from("member_telegram")
      .select("bot_token")
      .eq("member_id", memberId)
      .maybeSingle();
    if (!existing) return { ok: false, error: "Bitte einen Bot-Token eintragen." };
    botToken = existing.bot_token;
  }

  let botName: string | null = null;
  if (token) {
    try {
      botName = await getBotName(token);
    } catch (e) {
      return { ok: false, error: telegramError(e, "Der Bot-Token konnte nicht geprüft werden.") };
    }
  }

  const { error } = await db.from("member_telegram").upsert({
    member_id: memberId,
    family_id: familyId,
    bot_token: botToken,
    chat_id: chatId,
    enabled: input.enabled,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    console.error("Telegram-Einstellung konnte nicht gespeichert werden.", error);
    return { ok: false, error: "Konnte nicht gespeichert werden." };
  }
  return {
    ok: true,
    data: {
      member_id: memberId,
      token_hint: maskBotToken(botToken),
      chat_id: chatId,
      enabled: input.enabled,
      bot_name: botName,
    },
  };
}

/** Holt die Chat-ID aus der letzten Nachricht an den Bot und speichert sie. */
export async function detectTelegramChat(
  memberId: string
): Promise<ActionResult<{ chat_id: string; chat_name: string }>> {
  const auth = await authorize(memberId);
  if ("error" in auth) return { ok: false, error: auth.error! };
  const { db } = auth;
  const { data: row } = await db
    .from("member_telegram")
    .select("bot_token")
    .eq("member_id", memberId)
    .maybeSingle();
  if (!row) return { ok: false, error: "Zuerst den Bot-Token speichern." };

  let chat: Awaited<ReturnType<typeof findLatestChat>>;
  let botName: string;
  try {
    botName = await getBotName(row.bot_token);
    chat = await findLatestChat(row.bot_token);
  } catch (e) {
    return { ok: false, error: telegramError(e, "Chat-ID konnte nicht ermittelt werden.") };
  }
  if (!chat) {
    return {
      ok: false,
      error:
        `Keine Nachricht an ${botName} gefunden. Bitte genau diesem Bot in Telegram /start schreiben ` +
        "und dann erneut „Chat-ID ermitteln“ tippen. Nachrichten, die älter als 24 Stunden sind, kennt Telegram nicht mehr.",
    };
  }
  const { error } = await db
    .from("member_telegram")
    .update({ chat_id: chat.id, updated_at: new Date().toISOString() })
    .eq("member_id", memberId);
  if (error) return { ok: false, error: "Chat-ID konnte nicht gespeichert werden." };
  // Rückmeldung im Chat, damit man in Telegram sieht, dass es geklappt hat.
  await sendMessage(
    row.bot_token,
    chat.id,
    `✅ Verbunden mit dem Familienplaner (${auth.memberName}). Hier kommen ab jetzt die Termin-Erinnerungen.`
  ).catch(() => undefined);
  return { ok: true, data: { chat_id: chat.id, chat_name: chat.name } };
}

export async function sendTelegramTest(memberId: string): Promise<ActionResult<null>> {
  const auth = await authorize(memberId);
  if ("error" in auth) return { ok: false, error: auth.error! };
  const { db, memberName } = auth;
  const { data: row } = await db
    .from("member_telegram")
    .select("bot_token, chat_id")
    .eq("member_id", memberId)
    .maybeSingle();
  if (!row?.chat_id) return { ok: false, error: "Es fehlt noch die Chat-ID." };
  try {
    await sendMessage(
      row.bot_token,
      row.chat_id,
      `✅ Hallo ${memberName}! Ab jetzt kommen hier die Termin-Erinnerungen aus dem Familienplaner.`
    );
  } catch (e) {
    return { ok: false, error: telegramError(e, "Testnachricht konnte nicht gesendet werden.") };
  }
  return { ok: true, data: null };
}

export async function removeMemberTelegram(memberId: string): Promise<ActionResult<null>> {
  const auth = await authorize(memberId);
  if ("error" in auth) return { ok: false, error: auth.error! };
  const { error } = await auth.db.from("member_telegram").delete().eq("member_id", memberId);
  if (error) return { ok: false, error: "Konnte nicht entfernt werden." };
  return { ok: true, data: null };
}
