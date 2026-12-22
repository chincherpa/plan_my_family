import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Family, TodoWithItems } from "@/lib/supabase/types";

type Op = "insert" | "update" | "delete";
const db = vi.hoisted(() => ({ ops: [] as string[], failOn: null as string | null }));

// Minimaler Supabase-Ersatz: protokolliert Schreibzugriffe, `failOn` lässt eine Art scheitern.
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: () => {
      const run = (op: Op, values?: Record<string, unknown>) => {
        db.ops.push(op);
        const error = db.failOn === op ? { message: "kaputt" } : null;
        const result = { data: error ? null : { id: op === "insert" ? "neu" : "alt", ...values }, error };
        const query = {
          eq: () => query,
          in: () => query,
          select: () => query,
          single: () => Promise.resolve(result),
          then: (resolve: (r: typeof result) => unknown) => Promise.resolve(result).then(resolve),
        };
        return query;
      };
      return {
        insert: (v: Record<string, unknown>) => run("insert", v),
        update: (v: Record<string, unknown>) => run("update", v),
        delete: () => run("delete"),
      };
    },
  }),
}));
vi.mock("./celebrate", () => ({ celebrate: vi.fn() }));

import { useDataStore } from "@/lib/store/dataStore";
import { celebrate } from "./celebrate";
import { setTodoDone } from "./mutations";

const todo = {
  id: "alt",
  family_id: "f",
  title: "Müll",
  due_date: "2026-12-22",
  due_time: null,
  recurrence: "weekly",
  is_done: false,
  sort_order: 1000,
  items: [],
} as unknown as TodoWithItems;

const stored = () => useDataStore.getState().todos;

beforeEach(() => {
  db.ops = [];
  db.failOn = null;
  vi.mocked(celebrate).mockClear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  useDataStore.setState({ family: { id: "f" } as Family, todos: [todo] });
});

describe("setTodoDone mit Wiederholung", () => {
  it("legt erst das Folge-Todo an und hakt dann ab", async () => {
    const next = await setTodoDone(todo, true);
    expect(next).toMatchObject({ id: "neu", recurrence: "weekly" });
    expect(db.ops).toEqual(["insert", "update"]);
    expect(stored().find((t) => t.id === "alt")).toMatchObject({ is_done: true, recurrence: null });
    expect(celebrate).toHaveBeenCalledOnce();
  });

  it("lässt das Todo samt Wiederholung unverändert, wenn das Folge-Todo scheitert", async () => {
    db.failOn = "insert";
    await expect(setTodoDone(todo, true)).rejects.toThrow("angelegt");
    expect(db.ops).toEqual(["insert"]);
    expect(stored()).toEqual([todo]);
    expect(celebrate).not.toHaveBeenCalled();
  });

  it("nimmt das Folge-Todo zurück, wenn das Abhaken scheitert", async () => {
    db.failOn = "update";
    await expect(setTodoDone(todo, true)).rejects.toThrow("gespeichert");
    expect(db.ops).toEqual(["insert", "update", "delete"]);
    expect(stored()).toEqual([todo]);
  });

  it("legt bei einem Doppeltipp nur ein Folge-Todo an", async () => {
    await Promise.all([setTodoDone(todo, true), setTodoDone(todo, true)]);
    expect(db.ops.filter((op) => op === "insert")).toHaveLength(1);
  });
});

it("hakt Todos ohne Wiederholung nur ab", async () => {
  expect(await setTodoDone({ ...todo, recurrence: null }, true)).toBeNull();
  expect(db.ops).toEqual(["update"]);
});
