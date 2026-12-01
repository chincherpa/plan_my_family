import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendWhatsapp } from "@/lib/notifications/callmebot";

/**
 * POST /api/notifications/test-whatsapp
 *
 * Schickt eine Test-Nachricht über CallMeBot an ein Familienmitglied, um
 * Nummer und API-Key aus den Einstellungen zu prüfen.
 *
 * Body:    { "memberId": "<uuid>" }
 * Antwort: 200 { ok: true } · 400 Eingabe/keine Nummer · 401 nicht angemeldet
 *          409 kein API-Key · 502 CallMeBot-Fehler (message)
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ memberId: z.uuid() });

function error(status: number, code: string, message: string) {
  return NextResponse.json({ error: code, message }, { status });
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return error(401, "unauthorized", "Nicht angemeldet.");

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return error(400, "invalid_input", "Ungültige Anfrage.");

  // Über die Nutzer-Sitzung lesen: RLS stellt sicher, dass das Mitglied zur
  // eigenen Familie gehört.
  const { data: member } = await supabase
    .from("family_members")
    .select("id, name, whatsapp_phone")
    .eq("id", parsed.data.memberId)
    .maybeSingle();
  if (!member) return error(400, "not_found", "Mitglied nicht gefunden.");
  if (!member.whatsapp_phone) return error(400, "no_phone", `Für ${member.name} ist keine WhatsApp-Nummer hinterlegt.`);

  let apiKey: string | null = null;
  try {
    const { data } = await createAdminClient()
      .from("member_secrets")
      .select("callmebot_api_key")
      .eq("member_id", member.id)
      .maybeSingle();
    apiKey = data?.callmebot_api_key ?? null;
  } catch (e) {
    console.error(e);
    return error(500, "not_configured", "Server nicht konfiguriert: SUPABASE_SECRET_KEY fehlt.");
  }
  if (!apiKey) return error(409, "no_api_key", `Für ${member.name} ist kein CallMeBot-API-Key hinterlegt.`);

  const sent = await sendWhatsapp(
    member.whatsapp_phone,
    apiKey,
    `✅ Test vom Familienplaner: Hallo ${member.name}, die Erinnerungen 5 Minuten vor Abfahrt kommen an.`
  );
  if (!sent.ok) return error(502, "send_failed", `CallMeBot: ${sent.message}`);
  return NextResponse.json({ ok: true });
}
