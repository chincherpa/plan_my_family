import { localDateStr, startOfDay } from "@/lib/utils";
import type {
  FamilyMember,
  TodoItem,
  TodoPriority,
  TodoRecurrence,
  TodoWithItems,
} from "@/lib/supabase/types";

/* ------------------------------------------------------------------ */
/* Prioritäten und Wiederholungen                                      */
/* ------------------------------------------------------------------ */

export const PRIORITIES: { value: TodoPriority; label: string; color: string }[] = [
  { value: "low", label: "Niedrig", color: "#94a3b8" },
  { value: "medium", label: "Mittel", color: "#eab308" },
  { value: "high", label: "Hoch", color: "#f97316" },
  { value: "urgent", label: "Sehr hoch", color: "#dc2626" },
];

const PRIORITY_RANK: Record<TodoPriority, number> = { low: 0, medium: 1, high: 2, urgent: 3 };

export function priorityRank(priority: TodoPriority | null | undefined): number {
  return PRIORITY_RANK[priority ?? "low"] ?? 0;
}

export function priorityInfo(priority: TodoPriority | null | undefined) {
  return PRIORITIES.find((p) => p.value === priority) ?? PRIORITIES[0];
}

export const RECURRENCES: { value: TodoRecurrence; label: string }[] = [
  { value: "daily", label: "Täglich" },
  { value: "weekly", label: "Wöchentlich" },
  { value: "monthly", label: "Monatlich" },
  { value: "yearly", label: "Jährlich" },
];

export function recurrenceLabel(recurrence: TodoRecurrence | null | undefined): string | null {
  return RECURRENCES.find((r) => r.value === recurrence)?.label ?? null;
}

/* ------------------------------------------------------------------ */
/* Datum und Frist                                                     */
/* ------------------------------------------------------------------ */

/** "YYYY-MM-DD" als lokales Datum (Mitternacht). */
export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** "14:00:00" (Postgres) oder "14:00" (Eingabe) → "14:00"; null bleibt null. */
export function formatDueTime(time: string | null | undefined): string | null {
  if (!time) return null;
  const match = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!match) return null;
  return `${match[1].padStart(2, "0")}:${match[2]}`;
}

/** Zeitpunkt der Frist: Datum + Uhrzeit, ohne Uhrzeit das Ende des Tages. */
export function dueAt(todo: Pick<TodoWithItems, "due_date" | "due_time">): Date | null {
  if (!todo.due_date) return null;
  const d = parseLocalDate(todo.due_date);
  const time = formatDueTime(todo.due_time);
  if (time) {
    const [h, m] = time.split(":").map(Number);
    d.setHours(h, m, 0, 0);
  } else {
    d.setHours(23, 59, 59, 999);
  }
  return d;
}

export function isOverdue(todo: TodoWithItems, now: Date): boolean {
  if (todo.is_done) return false;
  const at = dueAt(todo);
  return at !== null && at.getTime() < now.getTime();
}

/** Frist als kurze, relative Angabe: „Heute 14:00“, „Morgen“, „Freitag“, „3. Dez.“ */
export function formatDue(todo: Pick<TodoWithItems, "due_date" | "due_time">, now: Date): string | null {
  if (!todo.due_date) return null;
  const today = startOfDay(now);
  const day = parseLocalDate(todo.due_date);
  const diff = Math.round((day.getTime() - today.getTime()) / 86_400_000);
  let label: string;
  if (diff === 0) label = "Heute";
  else if (diff === 1) label = "Morgen";
  else if (diff === -1) label = "Gestern";
  else if (diff > 1 && diff < 7) label = day.toLocaleDateString("de-DE", { weekday: "long" });
  else
    label = day.toLocaleDateString("de-DE", {
      weekday: "short",
      day: "numeric",
      month: "short",
      ...(day.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}),
    });
  const time = formatDueTime(todo.due_time);
  return time ? `${label} ${time}` : label;
}

/* ------------------------------------------------------------------ */
/* Sortierung und Gruppen                                              */
/* ------------------------------------------------------------------ */

/** Wichtigstes zuerst, dann früheste Frist (ohne Frist ans Ende), dann Anlagereihenfolge. */
export function compareTodos(a: TodoWithItems, b: TodoWithItems): number {
  const prio = priorityRank(b.priority) - priorityRank(a.priority);
  if (prio !== 0) return prio;
  const da = dueAt(a)?.getTime() ?? Infinity;
  const db = dueAt(b)?.getTime() ?? Infinity;
  if (da !== db) return da < db ? -1 : 1;
  return a.created_at.localeCompare(b.created_at);
}

/** Zuletzt abgehakt zuerst. */
function compareDone(a: TodoWithItems, b: TodoWithItems): number {
  return (b.completed_at ?? b.created_at).localeCompare(a.completed_at ?? a.created_at);
}

export type TodoGroupId = "overdue" | "today" | "tomorrow" | "week" | "later" | "someday" | "done";

export interface TodoGroup {
  id: TodoGroupId;
  label: string;
  todos: TodoWithItems[];
}

const GROUP_LABELS: Record<TodoGroupId, string> = {
  overdue: "Überfällig",
  today: "Heute",
  tomorrow: "Morgen",
  week: "Nächste 7 Tage",
  later: "Später",
  someday: "Ohne Frist",
  done: "Erledigt",
};

export function todoGroupOf(todo: TodoWithItems, now: Date): TodoGroupId {
  if (todo.is_done) return "done";
  if (!todo.due_date) return "someday";
  if (isOverdue(todo, now)) return "overdue";
  const todayKey = localDateStr(now);
  if (todo.due_date === todayKey) return "today";
  const today = startOfDay(now);
  if (todo.due_date === localDateStr(addDays(today, 1))) return "tomorrow";
  if (todo.due_date <= localDateStr(addDays(today, 7))) return "week";
  return "later";
}

/** Todos nach Dringlichkeit gruppiert; leere Gruppen fallen weg. */
export function groupTodos(todos: TodoWithItems[], now: Date): TodoGroup[] {
  const buckets = new Map<TodoGroupId, TodoWithItems[]>();
  for (const todo of todos) {
    const id = todoGroupOf(todo, now);
    const list = buckets.get(id) ?? [];
    list.push(todo);
    buckets.set(id, list);
  }
  const order: TodoGroupId[] = ["overdue", "today", "tomorrow", "week", "later", "someday", "done"];
  return order
    .filter((id) => buckets.has(id))
    .map((id) => ({
      id,
      label: GROUP_LABELS[id],
      todos: [...buckets.get(id)!].sort(id === "done" ? compareDone : compareTodos),
    }));
}

/* ------------------------------------------------------------------ */
/* Filter                                                              */
/* ------------------------------------------------------------------ */

/** Filter nach Person: Mitglieds-ID, "none" (niemand zugewiesen) oder null (alle). */
export type AssigneeFilter = string | "none" | null;

export interface TodoFilter {
  assignee: AssigneeFilter;
  search: string;
  onlyImportant: boolean;
}

/**
 * Ein Todo passt zu einer Person, wenn es ihr zugewiesen ist oder sie
 * mindestens einen offenen Unterpunkt hat.
 */
export function matchesAssignee(todo: TodoWithItems, assignee: AssigneeFilter): boolean {
  if (assignee === null) return true;
  if (assignee === "none") return todo.assignee_id === null;
  return (
    todo.assignee_id === assignee ||
    todo.items.some((i) => i.assignee_id === assignee && !i.is_done)
  );
}

export function filterTodos(todos: TodoWithItems[], filter: TodoFilter): TodoWithItems[] {
  const query = filter.search.trim().toLowerCase();
  return todos.filter((todo) => {
    if (!matchesAssignee(todo, filter.assignee)) return false;
    if (filter.onlyImportant && priorityRank(todo.priority) < PRIORITY_RANK.high) return false;
    if (!query) return true;
    return (
      todo.title.toLowerCase().includes(query) ||
      (todo.notes ?? "").toLowerCase().includes(query) ||
      todo.items.some((i) => i.title.toLowerCase().includes(query))
    );
  });
}

/* ------------------------------------------------------------------ */
/* Unterpunkte                                                         */
/* ------------------------------------------------------------------ */

export function itemProgress(items: TodoItem[]): { done: number; total: number } {
  return { done: items.filter((i) => i.is_done).length, total: items.length };
}

/** true, wenn es Unterpunkte gibt und alle abgehakt sind. */
export function allItemsDone(items: TodoItem[]): boolean {
  return items.length > 0 && items.every((i) => i.is_done);
}

/* ------------------------------------------------------------------ */
/* Lastverteilung                                                      */
/* ------------------------------------------------------------------ */

export interface MemberLoad {
  /** null = niemand zugewiesen */
  memberId: string | null;
  open: number;
  overdue: number;
}

/**
 * Offene Todos je Person — wer trägt gerade wie viel? Gezählt werden Todos
 * nach Bearbeiter sowie offene Unterpunkte, die jemand anderem als dem
 * Bearbeiter des Todos zugewiesen sind.
 */
export function loadByMember(todos: TodoWithItems[], members: FamilyMember[], now: Date): MemberLoad[] {
  const known = new Set(members.map((m) => m.id));
  const loads = new Map<string | null, MemberLoad>();
  const bump = (memberId: string | null, overdue: boolean) => {
    const key = memberId && known.has(memberId) ? memberId : null;
    const load = loads.get(key) ?? { memberId: key, open: 0, overdue: 0 };
    load.open += 1;
    if (overdue) load.overdue += 1;
    loads.set(key, load);
  };
  for (const todo of todos) {
    if (todo.is_done) continue;
    const overdue = isOverdue(todo, now);
    bump(todo.assignee_id, overdue);
    for (const item of todo.items) {
      if (item.is_done || !item.assignee_id || item.assignee_id === todo.assignee_id) continue;
      bump(item.assignee_id, overdue);
    }
  }
  return [
    ...members.map((m) => loads.get(m.id) ?? { memberId: m.id, open: 0, overdue: 0 }),
    loads.get(null) ?? { memberId: null, open: 0, overdue: 0 },
  ];
}

/* ------------------------------------------------------------------ */
/* Wiederholung                                                        */
/* ------------------------------------------------------------------ */

function addPeriod(date: Date, recurrence: TodoRecurrence, anchorDay: number): Date {
  const d = new Date(date);
  switch (recurrence) {
    case "daily":
      d.setDate(d.getDate() + 1);
      return d;
    case "weekly":
      d.setDate(d.getDate() + 7);
      return d;
    case "monthly":
    case "yearly": {
      const months = recurrence === "monthly" ? 1 : 12;
      const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
      const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
      target.setDate(Math.min(anchorDay, lastDay));
      return target;
    }
  }
}

/**
 * Frist des nächsten Todos einer Serie: ab der bisherigen Frist (ohne Frist
 * ab heute) um eine Periode weiter — so oft, bis sie nach heute liegt. Wer
 * die Mülltonne drei Wochen zu spät abhakt, bekommt die nächste Frist also
 * nicht in der Vergangenheit. Monatsende wird gekappt (31. → 30./28.), der
 * Ursprungstag bleibt der Anker.
 */
export function nextDueDate(dueDate: string | null, recurrence: TodoRecurrence, now: Date): string {
  const today = startOfDay(now);
  let d = dueDate ? parseLocalDate(dueDate) : today;
  const anchorDay = d.getDate();
  do {
    d = addPeriod(d, recurrence, anchorDay);
  } while (d.getTime() <= today.getTime());
  return localDateStr(d);
}

/* ------------------------------------------------------------------ */
/* Schnelleingabe                                                      */
/* ------------------------------------------------------------------ */

export interface QuickAddResult {
  title: string;
  assignee_id: string | null;
  due_date: string | null;
  due_time: string | null;
  priority: TodoPriority;
  recurrence: TodoRecurrence | null;
}

const WEEKDAYS = ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"];
const RECURRENCE_WORDS: Record<string, TodoRecurrence> = {
  täglich: "daily",
  taeglich: "daily",
  wöchentlich: "weekly",
  woechentlich: "weekly",
  monatlich: "monthly",
  jährlich: "yearly",
  jaehrlich: "yearly",
};
const PRIORITY_MARKS: Record<string, TodoPriority> = { "!": "medium", "!!": "high", "!!!": "urgent" };
/** Füllwörter vor Datum/Uhrzeit, die mit entfernt werden („bis Freitag“, „um 14 Uhr“). */
const CONNECTORS = new Set(["am", "bis", "um", "ab", "zum"]);

/**
 * Liest Kurzschreibweisen aus einer Todo-Eingabe:
 *   `@Name` Bearbeiter · `heute`/`morgen`/`übermorgen`/Wochentag/`24.12.` Frist ·
 *   `14:30` oder `14 Uhr` Uhrzeit · `!` `!!` `!!!` Priorität ·
 *   `täglich`/`wöchentlich`/`monatlich`/`jährlich` Wiederholung.
 * Erkanntes wird aus dem Titel entfernt.
 */
export function parseQuickAdd(text: string, members: FamilyMember[], now: Date): QuickAddResult {
  const today = startOfDay(now);
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  const kept: string[] = [];
  const result: QuickAddResult = {
    title: "",
    assignee_id: null,
    due_date: null,
    due_time: null,
    priority: "low",
    recurrence: null,
  };

  const dropConnector = () => {
    const last = kept[kept.length - 1];
    if (last && CONNECTORS.has(last.toLowerCase())) kept.pop();
  };
  const setTime = (h: number, m: number) => {
    if (h > 23 || m > 59) return false;
    result.due_time = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    dropConnector();
    return true;
  };

  for (let i = 0; i < tokens.length; i++) {
    const raw = tokens[i];
    const word = raw.toLowerCase().replace(/[,;]$/, "");

    if (word in PRIORITY_MARKS) {
      result.priority = PRIORITY_MARKS[word];
      continue;
    }

    if (word.startsWith("@") && word.length > 1 && !result.assignee_id) {
      const name = word.slice(1);
      const member =
        members.find((m) => m.name.toLowerCase() === name) ??
        members.find((m) => m.name.toLowerCase().startsWith(name));
      if (member) {
        result.assignee_id = member.id;
        continue;
      }
    }

    if (word in RECURRENCE_WORDS) {
      result.recurrence = RECURRENCE_WORDS[word];
      continue;
    }

    if (!result.due_date) {
      const relative = { heute: 0, morgen: 1, übermorgen: 2, uebermorgen: 2 }[word];
      if (relative !== undefined) {
        result.due_date = localDateStr(addDays(today, relative));
        dropConnector();
        continue;
      }
      const weekday = WEEKDAYS.indexOf(word);
      if (weekday >= 0) {
        // Nächster solcher Wochentag; der heutige zählt als „in einer Woche“
        const ahead = ((weekday - today.getDay() + 7) % 7) || 7;
        result.due_date = localDateStr(addDays(today, ahead));
        dropConnector();
        continue;
      }
      const date = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})?$/.exec(word);
      if (date) {
        const day = Number(date[1]);
        const month = Number(date[2]) - 1;
        let year = date[3] ? Number(date[3]) : today.getFullYear();
        if (year < 100) year += 2000;
        let candidate = new Date(year, month, day);
        if (!date[3] && candidate < today) candidate = new Date(year + 1, month, day);
        if (candidate.getMonth() === month && candidate.getDate() === day) {
          result.due_date = localDateStr(candidate);
          dropConnector();
          continue;
        }
      }
    }

    if (!result.due_time) {
      const clock = /^(\d{1,2}):(\d{2})(uhr)?$/.exec(word);
      if (clock && setTime(Number(clock[1]), Number(clock[2]))) continue;
      const hourUhr = /^(\d{1,2})uhr$/.exec(word);
      if (hourUhr && setTime(Number(hourUhr[1]), 0)) continue;
      const next = tokens[i + 1]?.toLowerCase();
      const hour = /^(\d{1,2})(?::(\d{2}))?$/.exec(word);
      if (hour && next === "uhr" && setTime(Number(hour[1]), Number(hour[2] ?? 0))) {
        i++;
        continue;
      }
    }

    kept.push(raw);
  }

  // Uhrzeit ohne Datum meint heute
  if (result.due_time && !result.due_date) result.due_date = localDateStr(today);
  result.title = kept.join(" ").trim() || text.trim();
  return result;
}

/* ------------------------------------------------------------------ */
/* Tagesansicht (Dashboard)                                            */
/* ------------------------------------------------------------------ */

/**
 * Offene Todos mit Frist an `dayKey`; mit `includeOverdue` (für heute) auch
 * alle überfälligen. Überfällige zuerst, sonst nach {@link compareTodos}.
 */
export function todosForDay(
  todos: TodoWithItems[],
  dayKey: string,
  includeOverdue: boolean,
  now: Date
): TodoWithItems[] {
  return todos
    .filter(
      (t) =>
        !t.is_done &&
        t.due_date !== null &&
        (t.due_date === dayKey || (includeOverdue && (t.due_date < dayKey || isOverdue(t, now))))
    )
    .sort((a, b) => Number(isOverdue(b, now)) - Number(isOverdue(a, now)) || compareTodos(a, b));
}
