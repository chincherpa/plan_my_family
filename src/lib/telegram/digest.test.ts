import { describe, expect, it } from "vitest";
import type { TodoWithItems } from "@/lib/supabase/types";
import { appointment, d, member, occurrence, participant } from "@/lib/utils/__fixtures__/calendar";
import { digestMessage, isDailyMessageDue, type DigestData } from "./digest";

const now = d("2026-12-22 07:00");
const mama = member({ id: "m1", name: "Mama" });
const lena = member({ id: "m2", name: "Lena" });

const todo = (title: string, extra: Partial<TodoWithItems>): TodoWithItems =>
  ({
    id: title,
    title,
    due_date: "2026-12-22",
    due_time: null,
    assignee_id: "m1",
    priority: "low",
    is_done: false,
    sort_order: 0,
    created_at: "2026-12-01T00:00:00Z",
    items: [],
    ...extra,
  }) as unknown as TodoWithItems;

const data = (extra: Partial<DigestData> = {}): DigestData => ({
  occurrences: [],
  todos: [],
  meal: null,
  holidays: [],
  members: [mama, lena],
  ...extra,
});

describe("isDailyMessageDue", () => {
  it("ist ab der Uhrzeit eine Stunde lang fällig", () => {
    expect(isDailyMessageDue("07:00:00", d("2026-12-22 06:59"))).toBe(false);
    expect(isDailyMessageDue("07:00:00", now)).toBe(true);
    expect(isDailyMessageDue("07:00", d("2026-12-22 07:59"))).toBe(true);
    expect(isDailyMessageDue("07:00", d("2026-12-22 08:00"))).toBe(false);
  });

  it("ist ohne Uhrzeit nie fällig", () => {
    expect(isDailyMessageDue(null, now)).toBe(false);
    expect(isDailyMessageDue(undefined, now)).toBe(false);
  });
});

describe("digestMessage", () => {
  it("fasst Termine, Todos und Essen zusammen", () => {
    const at = (title: string, start: string, end: string, extra = {}) =>
      occurrence(appointment({ title, start: `2026-12-22 ${start}`, end: `2026-12-22 ${end}`, ...extra }));
    const text = digestMessage(
      mama,
      data({
        occurrences: [
          at("Zahnarzt", "15:00", "15:30", { owner_id: "m2", participants: [participant("m1")] }),
          at("Müll raus", "08:00", "08:15", { owner_id: "m1", is_reminder: true }),
          at("Markt", "10:00", "12:00", { is_all_family: true, is_tentative: true }),
          occurrence(appointment({ title: "Morgen", start: "2026-12-23 00:00", end: "2026-12-23 01:00" })),
        ],
        todos: [
          todo("Geschenke", { due_time: "18:00:00" }),
          todo("Steuer", { due_date: "2026-12-20" }),
          todo("Einkaufen", { assignee_id: null }),
          todo("Lenas Sache", { assignee_id: "m2" }),
        ],
        meal: { lunch: "Suppe", dinner: " " },
        holidays: [{ name: "Weihnachtsferien", start_date: "2026-12-21", end_date: "2027-01-05" }],
      }),
      now
    );
    expect(text).toBe(
      [
        "☀️ Guten Morgen, Mama! Heute ist Dienstag, 22. Dezember.",
        "🏖️ Weihnachtsferien",
        "",
        "📅 Termine",
        "• 08:00 🔔 Müll raus (Mama)",
        "• 10:00–12:00 Markt (Alle) – noch nicht zugesagt",
        "• 15:00–15:30 Zahnarzt (Mama, Lena)",
        "",
        "✅ Todos",
        "• überfällig: Steuer",
        "• Geschenke (bis 18:00)",
        "• Einkaufen – noch offen, wer",
        "",
        "🍽 Mittag: Suppe",
      ].join("\n")
    );
  });

  it("meldet einen leeren Tag und nennt Jahrestage", () => {
    const text = digestMessage(
      mama,
      data({
        occurrences: [
          occurrence(
            appointment({
              title: "Oma",
              start: "1950-12-22 00:00",
              end: "1950-12-22 23:59",
              is_event: true,
              is_all_day: true,
              anniversary_kind: "birthday",
            }),
            { occurrenceStart: d("2026-12-22"), occurrenceEnd: d("2026-12-22 23:59") }
          ),
        ],
      }),
      now
    );
    expect(text).toContain("🎂 Oma (76)");
    expect(text).toContain("Keine Termine, keine fälligen Todos.");
  });

  it("kürzt mehrtägige Termine auf den Tag und überlange Nachrichten", () => {
    const text = digestMessage(
      mama,
      data({
        occurrences: [
          occurrence(appointment({ title: "Reise", start: "2026-12-21 18:00", end: "2026-12-22 14:00" })),
          occurrence(appointment({ title: "x".repeat(5000), start: "2026-12-22 20:00", end: "2026-12-23 02:00" })),
        ],
      }),
      now
    );
    expect(text).toContain("• bis 14:00 Reise");
    expect(text).toContain("• ab 20:00 x");
    expect(text.length).toBeLessThanOrEqual(4096);
  });
});
