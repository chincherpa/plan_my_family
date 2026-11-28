import Anthropic from "@anthropic-ai/sdk";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { TipsRequestSchema } from "@/lib/appointments/tips";
import { TipsFailedError, suggestTips } from "@/lib/appointments/suggestTips";

/**
 * POST /api/appointments/tips
 *
 * Body:    { "title": "Zahnarzt", "notes"?: string, "person"?: string }
 * Antwort: 200 { tips: string[] }  (kann leer sein; nichts wird gespeichert)
 *          400 Body ungültig · 401 nicht angemeldet · 403 keine Familie
 *          502 Claude nicht erreichbar · 503 ausgelastet
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function error(status: number, code: string, message: string) {
  return NextResponse.json({ error: code, message }, { status });
}

let anthropic: Anthropic | null = null;
function getAnthropic(): Anthropic {
  anthropic ??= new Anthropic();
  return anthropic;
}

export async function POST(request: NextRequest) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return error(400, "invalid_json", "Der Body muss gültiges JSON sein.");
  }
  const body = TipsRequestSchema.safeParse(json);
  if (!body.success) return error(400, "invalid_body", "Erwartet wird { \"title\": string }.");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return error(401, "unauthorized", "Nicht angemeldet.");
  const { data: member } = await supabase.from("family_members").select("id").eq("user_id", user.id).maybeSingle();
  if (!member) return error(403, "no_family", "Kein Familienkonto gefunden.");

  try {
    return NextResponse.json({ tips: await suggestTips(getAnthropic(), body.data) });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) {
      return error(503, "ai_rate_limited", "Der Assistent ist gerade ausgelastet. Bitte gleich nochmal versuchen.");
    }
    if (e instanceof TipsFailedError) return error(502, "tips_failed", "Der Assistent hat keine Tipps geliefert.");
    if (e instanceof Anthropic.APIError) console.error("Anthropic-API-Fehler", e.status, e.message);
    else console.error("Tipps fehlgeschlagen", e);
    return error(502, "ai_unavailable", "Der Assistent ist nicht eingerichtet oder nicht erreichbar.");
  }
}
