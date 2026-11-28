import { describe, it, expect } from "vitest";
import { todosDueByColumn } from "@/lib/utils/todoCalendar";
import { ALL_COLUMN_ID } from "@/components/calendar/model";
import type { FamilyMember, TodoWithItems } from "@/lib/supabase/types";

function member(id: string): FamilyMember {
  return { id, family_id: "family-1", name: id, color: "#000000" } as FamilyMember;
}

function todo(overrides: Partial<TodoWithItems> & { id: string }): TodoWithItems {
  return {
    family_id: "family-1",
    title: "Todo",
    assignee_id: null,
    due_date: null,
    due_time: null,
    priority: "low",
    appointment_id: null,
    notes: null,
    recurrence: null,
    completed_at: null,
    sort_order: 0,
    is_done: false,
    created_at: "2026-01-01T00:00:00Z",
    items: [],
    ...overrides,
  };
}

const members = [member("alice"), member("bob")];
const day = new Date(2026, 0, 15); // local 2026-01-15

describe("todosDueByColumn", () => {
  it("places an assigned todo in its assignee's column", () => {
    const result = todosDueByColumn(
      [todo({ id: "t1", assignee_id: "alice", due_date: "2026-01-15" })],
      day,
      members
    );
    expect(result.get("alice")?.map((t) => t.id)).toEqual(["t1"]);
    expect(result.has(ALL_COLUMN_ID)).toBe(false);
  });

  it("places an unassigned todo in the 'Alle' column", () => {
    const result = todosDueByColumn(
      [todo({ id: "t1", assignee_id: null, due_date: "2026-01-15" })],
      day,
      members
    );
    expect(result.get(ALL_COLUMN_ID)?.map((t) => t.id)).toEqual(["t1"]);
  });

  it("falls back to 'Alle' when the assignee is no longer a family member", () => {
    const result = todosDueByColumn(
      [todo({ id: "t1", assignee_id: "ghost", due_date: "2026-01-15" })],
      day,
      members
    );
    expect(result.get(ALL_COLUMN_ID)?.map((t) => t.id)).toEqual(["t1"]);
  });

  it("ignores todos due on another day", () => {
    const result = todosDueByColumn(
      [todo({ id: "t1", due_date: "2026-01-16" })],
      day,
      members
    );
    expect(result.size).toBe(0);
  });

  it("ignores todos without a due date", () => {
    const result = todosDueByColumn([todo({ id: "t1", due_date: null })], day, members);
    expect(result.size).toBe(0);
  });

  it("ignores completed todos", () => {
    const result = todosDueByColumn(
      [todo({ id: "t1", due_date: "2026-01-15", is_done: true })],
      day,
      members
    );
    expect(result.size).toBe(0);
  });

  it("adds overdue todos on today, but not on other days", () => {
    const list = [todo({ id: "late", due_date: "2026-01-10" }), todo({ id: "now", due_date: "2026-01-15" })];
    expect(todosDueByColumn(list, day, members, day).get(ALL_COLUMN_ID)?.map((t) => t.id)).toEqual([
      "late",
      "now",
    ]);
    const tomorrow = new Date(2026, 0, 16);
    expect(todosDueByColumn(list, tomorrow, members, day).size).toBe(0);
    expect(todosDueByColumn(list, day, members, tomorrow).get(ALL_COLUMN_ID)?.map((t) => t.id)).toEqual(["now"]);
  });

  it("orders timed todos by time, then the rest by priority", () => {
    const list = [
      todo({ id: "low", due_date: "2026-01-15" }),
      todo({ id: "urgent", due_date: "2026-01-15", priority: "urgent" }),
      todo({ id: "at14", due_date: "2026-01-15", due_time: "14:00:00" }),
      todo({ id: "at09", due_date: "2026-01-15", due_time: "09:30:00" }),
    ];
    expect(todosDueByColumn(list, day, members).get(ALL_COLUMN_ID)?.map((t) => t.id)).toEqual([
      "at09",
      "at14",
      "urgent",
      "low",
    ]);
  });
});
