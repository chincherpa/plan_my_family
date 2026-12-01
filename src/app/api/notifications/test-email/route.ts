import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_EMAIL_FROM, resolveResendApiKey, sendEmail } from "@/lib/notifications/resend";

/**
 * POST /api/notifications/test-email
 *
 * Schickt eine Test-Mail über Resend an ein Familienmitglied, um API-Key und
 * Absender aus den Einstellungen zu prüfen.
 *
 * Body:    { "memberId": "<uuid>" }
 * Antwort: 200 { ok: true } · 400 Eingabe/keine Adresse · 401 nicht angemeldet
 *          409 kein API-Key · 502 Resend-Fehler (message)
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
    .select("id, name, email, family_id")
    .eq("id", parsed.data.memberId)
    .maybeSingle();
  if (!member) return error(400, "not_found", "Mitglied nicht gefunden.");
  if (!member.email?.trim()) return error(400, "no_email", `Für ${member.name} ist keine E-Mail-Adresse hinterlegt.`);

  const { data: family } = await supabase.from("families").select("email_from").eq("id", member.family_id).single();

  let storedKey: string | null = null;
  try {
    const { data } = await createAdminClient()
      .from("family_secrets")
      .select("resend_api_key")
      .eq("family_id", member.family_id)
      .maybeSingle();
    storedKey = data?.resend_api_key ?? null;
  } catch (e) {
    console.error(e);
    return error(500, "not_configured", "Server nicht konfiguriert: SUPABASE_SECRET_KEY fehlt.");
  }
  // Key aus den Einstellungen, sonst RESEND_API_KEY aus der Vercel-Umgebung
  const apiKey = resolveResendApiKey(storedKey);
  if (!apiKey) return error(409, "no_api_key", "Kein Resend-API-Key: weder in den Einstellungen noch als RESEND_API_KEY in Vercel.");

  const sent = await sendEmail(apiKey, {
    from: family?.email_from?.trim() || DEFAULT_EMAIL_FROM,
    to: member.email.trim(),
    subject: "Test: Abfahrts-Erinnerungen vom Familienplaner",
    text: `Hallo ${member.name},\n\ndiese Test-Mail zeigt: Die Erinnerungen 5 Minuten vor Abfahrt kommen an.\n\n— Familienplaner`,
    html: `<p>Hallo ${member.name.replace(/[<>&"]/g, "")},</p><p>diese Test-Mail zeigt: Die Erinnerungen 5&nbsp;Minuten vor Abfahrt kommen an.</p><p style="color:#888;font-size:12px">Familienplaner</p>`,
  });
  if (!sent.ok) return error(502, "send_failed", `Resend: ${sent.message}`);
  return NextResponse.json({ ok: true });
}
