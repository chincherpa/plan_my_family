import type { UpcomingAnniversary } from "@/lib/anniversaries";
import type { GiftIdea, GiftStatus } from "@/lib/supabase/types";

/** Längen wie die Check-Constraints in Migration 036. */
export const GIFT_TITLE_MAX = 200;
export const GIFT_PERSON_MAX = 200;
export const GIFT_NOTES_MAX = 2000;

export const GIFT_STATUSES: { value: GiftStatus; label: string }[] = [
  { value: "idea", label: "Idee" },
  { value: "bought", label: "Besorgt" },
  { value: "given", label: "Verschenkt" },
];

/** Sortiert Personen ohne Jahrestag ans Ende (nicht Infinity: ∞ − ∞ ist NaN). */
const NO_DATE = 9999;

const STATUS_RANK: Record<GiftStatus, number> = { idea: 0, bought: 1, given: 2 };

/** Offene zuerst (Idee, dann besorgt), zuletzt Verschenktes — neuestes zuerst. */
export function compareGiftIdeas(a: GiftIdea, b: GiftIdea): number {
  return (
    STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
    (b.given_on ?? "").localeCompare(a.given_on ?? "") ||
    a.created_at.localeCompare(b.created_at)
  );
}

export interface GiftGroup {
  key: string;
  person: string;
  /** Verknüpfter Jahrestag mit nächstem Vorkommen, null für Personen ohne Jahrestag */
  upcoming: UpcomingAnniversary | null;
  ideas: GiftIdea[];
}

/**
 * Ideen je Person: zuerst die mit dem nächsten Jahrestag, danach Personen ohne
 * Jahrestag alphabetisch. `upcoming` ist bereits nach Datum sortiert.
 */
export function groupGiftIdeas(ideas: GiftIdea[], upcoming: UpcomingAnniversary[]): GiftGroup[] {
  const byAnniversary = new Map(upcoming.map((u) => [u.anniversary.appointment.id, u]));
  const groups = new Map<string, GiftGroup>();
  for (const idea of ideas) {
    const linked = (idea.anniversary_id && byAnniversary.get(idea.anniversary_id)) || null;
    const person = linked?.anniversary.title ?? idea.person.trim();
    const key = linked ? `anniversary:${idea.anniversary_id}` : `person:${person.toLocaleLowerCase("de")}`;
    const group = groups.get(key) ?? { key, person, upcoming: linked, ideas: [] };
    group.ideas.push(idea);
    groups.set(key, group);
  }
  for (const group of groups.values()) group.ideas.sort(compareGiftIdeas);
  return [...groups.values()].sort(
    (a, b) =>
      (a.upcoming?.daysUntil ?? NO_DATE) - (b.upcoming?.daysUntil ?? NO_DATE) ||
      a.person.localeCompare(b.person, "de")
  );
}

/** Noch nicht verschenkte Ideen je Jahrestag (appointments.id). */
export function openIdeaCounts(ideas: GiftIdea[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { anniversary_id: id, status } of ideas) {
    if (id && status !== "given") counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/** Statuswechsel samt Datum des Verschenkens. */
export function giftStatusUpdate(status: GiftStatus, todayStr: string): { status: GiftStatus; given_on: string | null } {
  return { status, given_on: status === "given" ? todayStr : null };
}
