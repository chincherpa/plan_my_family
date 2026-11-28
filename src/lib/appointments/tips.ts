import { z } from "zod";

/**
 * Tipps zu einem Termin („Versichertenkarte mitnehmen“): Claude schlägt kurze
 * Punkte vor, die Familie hakt an, was in die Notizen soll.
 */

export const MAX_TIPS = 5;
const MAX_TIP_LENGTH = 80;

export const TipsRequestSchema = z.object({
  title: z.string().trim().min(1, "Titel fehlt.").max(200),
  notes: z.string().max(2000).optional(),
  person: z.string().trim().max(100).optional(),
});

export type TipsRequest = z.infer<typeof TipsRequestSchema>;

export const TipsSchema = z.object({
  tips: z
    .array(z.string().describe("Kurzer Punkt auf Deutsch, höchstens 6 Wörter, z. B. 'Versichertenkarte mitnehmen'."))
    .describe(`0 bis ${MAX_TIPS} Punkte; leer, wenn es nichts Sinnvolles gibt.`),
});

const BULLET = /^\s*(?:[-–•*·]|\d+[.)])\s*/;

function key(text: string): string {
  return text.toLocaleLowerCase("de").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/**
 * Säubert Claudes Liste: Aufzählungszeichen weg, leere und zu lange Punkte raus,
 * keine Doppelungen und nichts, was schon in den Notizen steht. Höchstens MAX_TIPS.
 */
export function cleanTips(tips: string[], notes = ""): string[] {
  const existing = key(notes);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tips) {
    const tip = raw.replace(BULLET, "").replace(/\s+/g, " ").trim().replace(/[.!]+$/, "");
    if (!tip || tip.length > MAX_TIP_LENGTH) continue;
    const k = key(tip);
    if (!k || seen.has(k) || (existing && existing.includes(k))) continue;
    seen.add(k);
    result.push(tip);
    if (result.length === MAX_TIPS) break;
  }
  return result;
}

/** Hängt die gewählten Tipps als Aufzählung an die Notizen an; vorhandener Text bleibt. */
export function appendTips(notes: string, tips: string[]): string {
  const lines = cleanTips(tips, notes).map((t) => `• ${t}`);
  if (lines.length === 0) return notes;
  const base = notes.trimEnd();
  return base ? `${base}\n${lines.join("\n")}` : lines.join("\n");
}
