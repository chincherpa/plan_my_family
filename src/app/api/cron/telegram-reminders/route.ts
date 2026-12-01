import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { runTelegramReminders } from "@/lib/telegram/run";

/**
 * GET|POST /api/cron/telegram-reminders
 *
 * Verschickt fällige Telegram-Erinnerungen. Soll jede Minute aufgerufen werden
 * (Supabase pg_cron, Vercel Cron oder ein externer Cron-Dienst, siehe
 * docs/telegram-erinnerungen.md).
 *
 * Header: Authorization: Bearer <CRON_SECRET>
 * Antwort: 200 { families, due, sent, skipped, failed }
 *          401 falsches/fehlendes Secret · 500 Fehler · 503 CRON_SECRET nicht gesetzt
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: NextRequest, secret: string): boolean {
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function handle(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  if (!authorized(request, secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  try {
    return NextResponse.json(await runTelegramReminders());
  } catch (error) {
    console.error("Telegram-Erinnerungen fehlgeschlagen", error);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
