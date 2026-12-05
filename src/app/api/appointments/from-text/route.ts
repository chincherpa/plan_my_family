import Anthropic from "@anthropic-ai/sdk";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { lastLocationForTitle } from "@/lib/appointments/location";
import type { AppointmentWithParticipants, FamilyMember } from "@/lib/supabase/types";
import { RequestBodySchema, checkExtraction, checkQuery } from "@/lib/voice/appointmentFromText";
import { ExtractionFailedError, interpretText } from "@/lib/voice/extractAppointment";

/**
 * POST /api/appointments/from-text
 *
 * Body:    { "text": "Morgen um 15 Uhr Zahnarzt mit Ben", "preview"?: boolean }
 * Antwort: 201 { appointment, extracted, warnings }
 *          200 { preview: { appointment, extracted, warnings } }  (nur mit preview: true, nichts gespeichert;
 *              `appointment` ist die Zeile im Format der RPC save_appointment_with_participants)
 *          200 { query }  der Satz war eine Frage nach Terminen; nichts gespeichert, `query` beschreibt,
 *              was der Client im Kalender suchen soll (siehe VoiceQuery)
 *          400 Body ungültig · 401 nicht angemeldet · 422 Angaben fehlen
 *          502 Claude nicht erreichbar oder nicht eingerichtet · 500 Laden/Speichern fehlgeschlagen
 *
 * Gespeichert wird mit der Sitzung des angemeldeten Nutzers (Publishable Key +
 * Cookies), nicht mit einem Service-Key: Die Row Level Security entscheidet,
 * in welche Familie geschrieben werden darf.
 */

// Das SDK braucht Node (nicht Edge); Antworten nie cachen.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function error(status: number, code: string, message: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: code, message, ...extra }, { status });
}

let anthropic: Anthropic | null = null;
function getAnthropic(): Anthropic {
  // Liest ANTHROPIC_API_KEY aus der Umgebung (nur Server).
  anthropic ??= new Anthropic();
  return anthropic;
}

export async function POST(request: NextRequest) {
  // 1. Body prüfen
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return error(400, "invalid_json", "Der Body muss gültiges JSON sein.");
  }
  const body = RequestBodySchema.safeParse(json);
  if (!body.success) {
    return error(400, "invalid_body", "Erwartet wird { \"text\": string }.", {
      issues: body.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
  }

  // 2. Anmeldung und Familie
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return error(401, "unauthorized", "Nicht angemeldet.");

  const { data: meRaw, error: meError } = await supabase
    .from("family_members")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();
  if (meError) {
    console.error("Familienmitglied konnte nicht geladen werden.", meError);
    return error(500, "load_failed", "Familiendaten konnten nicht geladen werden.");
  }
  const me = meRaw as FamilyMember | null;
  if (!me) return error(403, "no_family", "Kein Familienkonto gefunden.");

  const { data: membersRaw, error: membersError } = await supabase
    .from("family_members")
    .select("*")
    .eq("family_id", me.family_id)
    .order("sort_order");
  if (membersError) {
    console.error("Familienmitglieder konnten nicht geladen werden.", membersError);
    return error(500, "load_failed", "Familiendaten konnten nicht geladen werden.");
  }
  const members = (membersRaw ?? []) as FamilyMember[];

  // 3. Claude extrahiert die Termindaten
  let extracted;
  try {
    extracted = await interpretText(
      getAnthropic(),
      body.data.text,
      members.map((m) => m.name)
    );
  } catch (e) {
    if (e instanceof ExtractionFailedError) {
      return error(502, "extraction_failed", e.message);
    }
    if (e instanceof Anthropic.RateLimitError) {
      return error(503, "ai_rate_limited", "Die Texterkennung ist gerade ausgelastet. Bitte gleich nochmal versuchen.");
    }
    if (e instanceof Anthropic.APIError) {
      console.error("Anthropic-API-Fehler", e.status, e.message);
      return error(502, "ai_unavailable", "Die Texterkennung ist nicht erreichbar.");
    }
    // z. B. fehlender ANTHROPIC_API_KEY oder eine nicht auswertbare Antwort
    console.error("Texterkennung fehlgeschlagen", e);
    return error(502, "ai_unavailable", "Die Texterkennung ist nicht eingerichtet oder nicht erreichbar.");
  }

  // 4a. Frage an den Kalender: nichts speichern, die geprüfte Frage geht an den Client,
  // der sie gegen seine geladenen Termine auswertet (Serien, Ausnahmen, Ferien inklusive).
  if (extracted.intent === "query") {
    const checkedQuery = checkQuery(extracted.query, members);
    if (!checkedQuery.ok) {
      return error(422, "invalid_query", "Die Frage ließ sich nicht auswerten.", { invalid: checkedQuery.invalid });
    }
    return NextResponse.json({ query: checkedQuery.query });
  }
  if (extracted.intent === "unclear") {
    return error(
      422,
      "not_understood",
      "Das habe ich nicht verstanden. Sag einen Termin an („Morgen um 15 Uhr Zahnarzt“) oder frag nach Terminen („Wann ist der nächste Geburtstag?“)."
    );
  }

  // 4b. Termin: Pflichtfelder und Formate prüfen
  const checked = checkExtraction(extracted);
  if (!checked.ok) {
    return error(422, "incomplete_appointment", "Aus dem Text ließ sich kein vollständiger Termin ablesen.", {
      missing: checked.missing,
      invalid: checked.invalid,
      extracted,
    });
  }
  const appt = checked.appointment;

  // 5. Person zuordnen — ohne Person landet der Termin in der Spalte „Alle“
  const warnings: string[] = [];
  const owner = appt.person
    ? members.find((m) => m.name.localeCompare(appt.person!, "de", { sensitivity: "base" }) === 0)
    : undefined;
  if (appt.person && !owner) {
    warnings.push(`"${appt.person}" ist kein Familienmitglied; der Termin wurde für alle angelegt.`);
  }

  // 5b. Kein Ort genannt → Ort vom letzten Termin mit gleichem Titel („Zahnarzt“)
  let location = appt.location;
  if (!location) {
    const { data: known } = await supabase
      .from("appointments")
      .select("title, location, start_time, is_deleted")
      .eq("family_id", me.family_id)
      .not("location", "is", null)
      // ohne Platzhalter = Gleichheit ohne Groß-/Kleinschreibung
      .ilike("title", appt.title.replace(/[\\%_]/g, (c) => `\\${c}`))
      .order("start_time", { ascending: false })
      .limit(20);
    location = lastLocationForTitle(appt.title, known ?? [])?.location ?? null;
  }

  const extractedOut = {
    title: appt.title,
    date: appt.date,
    start_time: appt.startTime,
    end_time: appt.endTime,
    all_day: appt.allDay,
    person: owner?.name ?? null,
    location,
    notes: appt.notes,
  };
  const appointmentData = {
    family_id: me.family_id,
    title: appt.title,
    notes: appt.notes,
    location,
    owner_id: owner?.id ?? null,
    is_all_family: !owner,
    is_event: false,
    is_all_day: appt.allDay,
    start_time: appt.start.toISOString(),
    end_time: appt.end.toISOString(),
    travel_before_min: 0,
    travel_after_min: 0,
    vehicle_id: null,
    recurrence_rule: null,
  };

  // 6. Nur Vorschau: nichts speichern, der Client bestätigt danach selbst
  if (body.data.preview) {
    return NextResponse.json({
      preview: { appointment: appointmentData, extracted: extractedOut, warnings },
    });
  }

  // 7. Speichern über dieselbe RPC wie Formular und Import
  const { data: saved, error: saveError } = await supabase.rpc("save_appointment_with_participants", {
    appointment_data: appointmentData,
    participant_data: [],
  });
  if (saveError || !saved) {
    console.error("Termin konnte nicht gespeichert werden.", saveError);
    return error(500, "save_failed", "Termin konnte nicht gespeichert werden.");
  }

  return NextResponse.json(
    {
      appointment: saved as unknown as AppointmentWithParticipants,
      extracted: extractedOut,
      warnings,
    },
    { status: 201 }
  );
}
