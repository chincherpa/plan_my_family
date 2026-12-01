import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { MAX_IMPORT_BYTES } from "@/lib/import/appointmentImport";
import { looksLikeIcal, normalizeIcalUrl } from "@/lib/import/ical";
import { isPublicAddress } from "@/lib/import/publicAddress";

/**
 * POST /api/import/ical
 *
 * Lädt einen iCal-Link serverseitig (im Browser scheitert das an CORS) und gibt den
 * Text unverändert zurück. Gespeichert wird hier nichts — Vorschau und Import laufen
 * wie beim Datei-Import im Browser.
 *
 * Body:    { "url": "https://… oder webcal://…" }
 * Antwort: 200 { text: string, url: string }
 *          400 Link ungültig · 401 nicht angemeldet · 403 keine Familie
 *          422 kein iCal · 502 Abruf fehlgeschlagen
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;

function error(status: number, code: string, message: string) {
  return NextResponse.json({ error: code, message }, { status });
}

class FetchError extends Error {}

/** Nur öffentliche Ziele — sonst ließe sich über die App das interne Netz abfragen. */
async function assertPublicHost(url: URL) {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
  if (addresses.length === 0) throw new FetchError(`Der Server „${url.hostname}“ wurde nicht gefunden.`);
  if (!addresses.every(isPublicAddress)) throw new FetchError("Dieser Link zeigt auf eine interne Adresse.");
}

async function readLimited(response: Response): Promise<string> {
  const declared = Number(response.headers.get("content-length"));
  if (declared > MAX_IMPORT_BYTES) throw new FetchError("Der Kalender ist zu groß (maximal 2 MB).");
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_IMPORT_BYTES) {
      await reader.cancel();
      throw new FetchError("Der Kalender ist zu groß (maximal 2 MB).");
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    all.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8").decode(all);
}

async function fetchCalendar(start: URL): Promise<{ text: string; url: URL }> {
  let url = start;
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicHost(url);
    const response = await fetch(url, {
      redirect: "manual",
      signal,
      headers: { Accept: "text/calendar, text/plain;q=0.9, */*;q=0.5", "User-Agent": "Familienplaner-iCal-Import" },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      const next = location ? normalizeIcalUrl(new URL(location, url).toString()) : null;
      if (!next) throw new FetchError("Der Link leitet auf eine ungültige Adresse weiter.");
      url = next;
      continue;
    }
    if (!response.ok) throw new FetchError(`Der Server antwortet mit Fehler ${response.status}.`);
    return { text: await readLimited(response), url };
  }
  throw new FetchError("Zu viele Weiterleitungen.");
}

export async function POST(request: NextRequest) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return error(400, "invalid_json", "Der Body muss gültiges JSON sein.");
  }
  const rawUrl = typeof json === "object" && json !== null ? (json as { url?: unknown }).url : undefined;
  const url = typeof rawUrl === "string" && rawUrl.length <= 4000 ? normalizeIcalUrl(rawUrl) : null;
  if (!url) return error(400, "invalid_url", "Bitte einen gültigen Link (https:// oder webcal://) angeben.");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return error(401, "unauthorized", "Nicht angemeldet.");
  const { data: member } = await supabase.from("family_members").select("id").eq("user_id", user.id).maybeSingle();
  if (!member) return error(403, "no_family", "Kein Familienkonto gefunden.");

  try {
    const { text, url: finalUrl } = await fetchCalendar(url);
    if (!looksLikeIcal(text)) {
      return error(422, "not_ical", "Unter diesem Link liegt kein iCal-Kalender (BEGIN:VCALENDAR fehlt).");
    }
    return NextResponse.json({ text, url: finalUrl.toString() });
  } catch (e) {
    if (e instanceof FetchError) return error(502, "fetch_failed", e.message);
    if (e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError")) {
      return error(502, "timeout", "Der Server hat nicht rechtzeitig geantwortet.");
    }
    console.error("iCal-Abruf fehlgeschlagen", e);
    return error(502, "fetch_failed", "Der Kalender konnte nicht geladen werden.");
  }
}
