import { describe, expect, it, vi } from "vitest";
import { PAGE_SIZE, fetchAll } from "./fetchAll";

/** Tabelle mit `total` Zeilen, die wie Supabase höchstens PAGE_SIZE liefert. */
const table = (total: number) =>
  vi.fn(async (from: number, to: number) => ({
    data: Array.from({ length: Math.max(0, Math.min(total, to + 1, from + PAGE_SIZE) - from) }, (_, i) => from + i),
    error: null,
  }));

describe("fetchAll", () => {
  it.each([
    [0, 1],
    [247, 1],
    [PAGE_SIZE, 2],
    [2 * PAGE_SIZE + 500, 3],
  ])("lädt %i Zeilen vollständig mit %i Anfragen", async (total, requests) => {
    const page = table(total);
    const { data } = await fetchAll(page);
    expect(data).toEqual(Array.from({ length: total }, (_, i) => i));
    expect(page).toHaveBeenCalledTimes(requests);
  });

  it("gibt bei einem Fehler auf einer späteren Seite keine Teilmenge zurück", async () => {
    const ok = table(PAGE_SIZE * 2);
    const result = await fetchAll<number, string>(async (from, to) =>
      from === 0 ? ok(from, to) : { data: null, error: "kaputt" }
    );
    expect(result).toEqual({ data: null, error: "kaputt" });
  });
});
