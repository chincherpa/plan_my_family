import { describe, it, expect } from "vitest";
import {
  allItemsDone,
  compareTodos,
  dueAt,
  filterTodos,
  formatDue,
  groupTodos,
  isOverdue,
  loadByMember,
  nextDueDate,
  parseQuickAdd,
  todosForDay,
  todoComparator,
  movedSortOrder,
  nextSortOrder,
} from "./logic";
import type { FamilyMember, TodoItem, TodoWithItems } from "@/lib/supabase/types";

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
    is_done: false,
    completed_at: null,
    sort_order: 0,
    created_at: "2026-01-01T00:00:00Z",
    items: [],
    ...overrides,
  };
}

function item(overrides: Partial<TodoItem> & { id: string }): TodoItem {
  return {
    todo_id: "t",
    family_id: "family-1",
    title: "Item",
    assignee_id: null,
    assignee_ids: [],
    is_done: false,
    sort_order: 0,
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function member(id: string, name = id): FamilyMember {
  return { id, family_id: "family-1", name, color: "#000000" } as FamilyMember;
}

// Mittwoch, 25.11.2026, 10:00 Uhr (lokal)
const now = new Date(2026, 10, 25, 10, 0);

describe("dueAt / isOverdue", () => {
  it("uses the end of the day without a time", () => {
    expect(dueAt({ due_date: "2026-11-25", due_time: null })).toEqual(new Date(2026, 10, 25, 23, 59, 59, 999));
    expect(isOverdue(todo({ id: "a", due_date: "2026-11-25" }), now)).toBe(false);
    expect(isOverdue(todo({ id: "a", due_date: "2026-11-24" }), now)).toBe(true);
  });

  it("is overdue once the due time has passed", () => {
    expect(isOverdue(todo({ id: "a", due_date: "2026-11-25", due_time: "09:00:00" }), now)).toBe(true);
    expect(isOverdue(todo({ id: "a", due_date: "2026-11-25", due_time: "11:00" }), now)).toBe(false);
  });

  it("never marks done todos overdue", () => {
    expect(isOverdue(todo({ id: "a", due_date: "2020-01-01", is_done: true }), now)).toBe(false);
  });
});

describe("formatDue", () => {
  it("speaks relative days and appends the time", () => {
    expect(formatDue({ due_date: "2026-11-25", due_time: "14:00:00" }, now)).toBe("Heute 14:00");
    expect(formatDue({ due_date: "2026-11-26", due_time: null }, now)).toBe("Morgen");
    expect(formatDue({ due_date: "2026-11-24", due_time: null }, now)).toBe("Gestern");
    expect(formatDue({ due_date: "2026-11-27", due_time: null }, now)).toBe("Freitag");
    expect(formatDue({ due_date: null, due_time: null }, now)).toBeNull();
  });
});

describe("compareTodos", () => {
  it("sorts by priority, then due date, then creation", () => {
    const list = [
      todo({ id: "plain", created_at: "2026-01-01T00:00:00Z" }),
      todo({ id: "dueLate", due_date: "2026-12-01" }),
      todo({ id: "dueSoon", due_date: "2026-11-26" }),
      todo({ id: "urgent", priority: "urgent" }),
      todo({ id: "high", priority: "high", due_date: "2027-01-01" }),
    ];
    expect([...list].sort(compareTodos).map((t) => t.id)).toEqual([
      "urgent",
      "high",
      "dueSoon",
      "dueLate",
      "plain",
    ]);
  });
});

describe("groupTodos", () => {
  const members = [member("mama"), member("papa")];

  it("buckets by due date, drops empty groups, keeps done last", () => {
    const groups = groupTodos(
      [
        todo({ id: "overdue", due_date: "2026-11-20" }),
        todo({ id: "today", due_date: "2026-11-25" }),
        todo({ id: "tomorrow", due_date: "2026-11-26" }),
        todo({ id: "week", due_date: "2026-12-02" }),
        todo({ id: "later", due_date: "2026-12-03" }),
        todo({ id: "someday" }),
        todo({ id: "done1", is_done: true, completed_at: "2026-11-01T00:00:00Z" }),
        todo({ id: "done2", is_done: true, completed_at: "2026-11-20T00:00:00Z" }),
      ],
      now,
      { groupBy: "due", sort: "priority", members }
    );
    expect(groups.map((g) => [g.id, g.todos.map((t) => t.id)])).toEqual([
      ["due:overdue", ["overdue"]],
      ["due:today", ["today"]],
      ["due:tomorrow", ["tomorrow"]],
      ["due:week", ["week"]],
      ["due:later", ["later"]],
      ["due:someday", ["someday"]],
      ["done", ["done2", "done1"]],
    ]);
  });

  it("groups by priority, highest first", () => {
    const groups = groupTodos(
      [todo({ id: "a" }), todo({ id: "b", priority: "urgent" }), todo({ id: "c", priority: "medium" })],
      now,
      { groupBy: "priority", sort: "priority", members }
    );
    expect(groups.map((g) => g.id)).toEqual(["priority:urgent", "priority:medium", "priority:low"]);
  });

  it("groups by person in family order, unassigned last", () => {
    const groups = groupTodos(
      [todo({ id: "a" }), todo({ id: "b", assignee_id: "papa" }), todo({ id: "c", assignee_id: "mama" })],
      now,
      { groupBy: "assignee", sort: "priority", members }
    );
    expect(groups.map((g) => [g.id, g.todos.map((t) => t.id)])).toEqual([
      ["assignee:mama", ["c"]],
      ["assignee:papa", ["b"]],
      ["assignee:none", ["a"]],
    ]);
  });

  it("puts all open todos into one group without grouping", () => {
    const groups = groupTodos([todo({ id: "a" }), todo({ id: "b" })], now, { groupBy: null, sort: "priority", members });
    expect(groups.map((g) => g.id)).toEqual(["all"]);
  });
});

describe("todoComparator", () => {
  const members = [member("mama"), member("papa")];
  const list = [
    todo({ id: "a", sort_order: 3000, created_at: "2026-01-01T00:00:00Z", due_date: "2026-12-01", assignee_id: "papa" }),
    todo({ id: "b", sort_order: 1000, created_at: "2026-01-03T00:00:00Z", assignee_id: "mama" }),
    todo({ id: "c", sort_order: 2000, created_at: "2026-01-02T00:00:00Z", due_date: "2026-11-26" }),
  ];
  const ids = (sort: Parameters<typeof todoComparator>[0]) =>
    [...list].sort(todoComparator(sort, members)).map((t) => t.id);

  it("sorts manually, by due date, by creation and by person", () => {
    expect(ids("manual")).toEqual(["b", "c", "a"]);
    expect(ids("due")).toEqual(["c", "a", "b"]);
    expect(ids("created")).toEqual(["b", "c", "a"]);
    expect(ids("assignee")).toEqual(["b", "a", "c"]);
  });
});

describe("movedSortOrder", () => {
  const list = [{ sort_order: 1000 }, { sort_order: 2000 }, { sort_order: 3000 }];

  it("lands between the new neighbours", () => {
    expect(movedSortOrder(list, 2, 1)).toBe(1500);
    expect(movedSortOrder(list, 0, 1)).toBe(2500);
  });

  it("steps past the ends", () => {
    expect(movedSortOrder(list, 2, 0)).toBe(0);
    expect(movedSortOrder(list, 0, 2)).toBe(4000);
  });

  it("gives the end of the list to new todos", () => {
    expect(nextSortOrder(list)).toBe(4000);
    expect(nextSortOrder([])).toBe(1000);
  });
});

describe("filterTodos", () => {
  const list = [
    todo({ id: "mine", assignee_id: "mama" }),
    todo({ id: "sub", assignee_id: "papa", items: [item({ id: "i", assignee_ids: ["mama"] })] }),
    todo({ id: "nobody", title: "Geschenk kaufen", priority: "high" }),
  ];

  it("matches a person via the todo or an open sub-item", () => {
    expect(filterTodos(list, { assignee: "mama", search: "", onlyImportant: false }).map((t) => t.id)).toEqual([
      "mine",
      "sub",
    ]);
    expect(filterTodos(list, { assignee: "none", search: "", onlyImportant: false }).map((t) => t.id)).toEqual([
      "nobody",
    ]);
  });

  it("searches titles and filters important todos", () => {
    expect(filterTodos(list, { assignee: null, search: "geschenk", onlyImportant: false }).map((t) => t.id)).toEqual([
      "nobody",
    ]);
    expect(filterTodos(list, { assignee: null, search: "", onlyImportant: true }).map((t) => t.id)).toEqual([
      "nobody",
    ]);
  });
});

describe("allItemsDone", () => {
  it("needs at least one item, all checked", () => {
    expect(allItemsDone([])).toBe(false);
    expect(allItemsDone([item({ id: "a", is_done: true }), item({ id: "b" })])).toBe(false);
    expect(allItemsDone([item({ id: "a", is_done: true }), item({ id: "b", is_done: true })])).toBe(true);
  });
});

describe("loadByMember with several helpers", () => {
  it("counts every helper of a sub-item, but each person once per todo", () => {
    const loads = loadByMember(
      [
        todo({
          id: "a",
          assignee_id: "mama",
          items: [
            item({ id: "i1", assignee_ids: ["papa", "lena", "mama"] }),
            item({ id: "i2", assignee_ids: ["papa"] }),
            item({ id: "i3", assignee_ids: ["oma"], is_done: true }),
          ],
        }),
      ],
      [member("mama"), member("papa"), member("lena")],
      now
    );
    expect(loads.map((l) => [l.memberId, l.open])).toEqual([
      ["mama", 1],
      ["papa", 1],
      ["lena", 1],
      [null, 0],
    ]);
  });
});

describe("loadByMember", () => {
  it("counts open todos and delegated sub-items per person", () => {
    const loads = loadByMember(
      [
        todo({ id: "a", assignee_id: "mama", due_date: "2026-11-01" }),
        todo({ id: "b", assignee_id: "mama", items: [item({ id: "i", assignee_ids: ["papa"] })] }),
        todo({ id: "c" }),
        todo({ id: "d", assignee_id: "papa", is_done: true }),
      ],
      [member("mama"), member("papa")],
      now
    );
    expect(loads).toEqual([
      { memberId: "mama", open: 2, overdue: 1 },
      { memberId: "papa", open: 1, overdue: 0 },
      { memberId: null, open: 1, overdue: 0 },
    ]);
  });
});

describe("nextDueDate", () => {
  it("moves one period ahead of the old due date", () => {
    expect(nextDueDate("2026-11-25", "weekly", now)).toBe("2026-12-02");
    expect(nextDueDate("2026-11-25", "daily", now)).toBe("2026-11-26");
    expect(nextDueDate("2026-11-30", "monthly", now)).toBe("2026-12-30");
    expect(nextDueDate("2026-12-24", "yearly", now)).toBe("2027-12-24");
  });

  it("skips periods that already lie in the past", () => {
    expect(nextDueDate("2026-11-02", "weekly", now)).toBe("2026-11-30");
  });

  it("starts from today without a due date", () => {
    expect(nextDueDate(null, "weekly", now)).toBe("2026-12-02");
  });

  it("caps month ends", () => {
    expect(nextDueDate("2027-01-31", "monthly", now)).toBe("2027-02-28");
  });
});

describe("parseQuickAdd", () => {
  const members = [member("m1", "Mama"), member("p1", "Papa"), member("l1", "Lena")];

  it("reads assignee, priority, date and time", () => {
    expect(parseQuickAdd("Turnbeutel packen @lena morgen um 7:30 !!", members, now)).toEqual({
      title: "Turnbeutel packen",
      assignee_id: "l1",
      due_date: "2026-11-26",
      due_time: "07:30",
      priority: "high",
      recurrence: null,
    });
  });

  it("understands weekdays, dates and 'Uhr'", () => {
    expect(parseQuickAdd("Elternabend bis Freitag", members, now).due_date).toBe("2026-11-27");
    expect(parseQuickAdd("Elternabend bis Freitag", members, now).title).toBe("Elternabend");
    // Heute ist Mittwoch: „Mittwoch“ meint den nächsten
    expect(parseQuickAdd("Müll Mittwoch", members, now).due_date).toBe("2026-12-02");
    expect(parseQuickAdd("Geschenk 24.12.", members, now).due_date).toBe("2026-12-24");
    expect(parseQuickAdd("Steuer 31.5.", members, now).due_date).toBe("2027-05-31");
    const zahnarzt = parseQuickAdd("Zahnarzt anrufen 14 Uhr", members, now);
    expect([zahnarzt.title, zahnarzt.due_date, zahnarzt.due_time]).toEqual(["Zahnarzt anrufen", "2026-11-25", "14:00"]);
  });

  it("reads recurrences", () => {
    expect(parseQuickAdd("Mülltonne raus wöchentlich", members, now).recurrence).toBe("weekly");
  });

  it("keeps unknown mentions and invalid dates in the title", () => {
    const r = parseQuickAdd("Mail an @oma 31.2.", members, now);
    expect(r.title).toBe("Mail an @oma 31.2.");
    expect(r.assignee_id).toBeNull();
    expect(r.due_date).toBeNull();
  });
});

describe("todosForDay", () => {
  const list = [
    todo({ id: "later", due_date: "2026-11-25", due_time: "18:00" }),
    todo({ id: "past", due_date: "2026-11-20" }),
    todo({ id: "urgent", due_date: "2026-11-25", priority: "urgent" }),
    todo({ id: "tomorrow", due_date: "2026-11-26" }),
    todo({ id: "done", due_date: "2026-11-25", is_done: true }),
  ];

  it("lists overdue first, then by priority and time", () => {
    expect(todosForDay(list, "2026-11-25", true, now).map((t) => t.id)).toEqual(["past", "urgent", "later"]);
  });

  it("leaves out overdue todos for other days", () => {
    expect(todosForDay(list, "2026-11-26", false, now).map((t) => t.id)).toEqual(["tomorrow"]);
  });
});
