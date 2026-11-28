import { localDateStr } from "@/lib/utils";
import { ALL_COLUMN_ID } from "@/components/calendar/model";
import { formatDueTime, priorityRank } from "@/lib/todos/logic";
import type { FamilyMember, TodoWithItems } from "@/lib/supabase/types";

/**
 * Open todos whose due date ("Frist") falls on `day`, grouped by the
 * calendar column they belong to: the assignee's column (Bearbeiter) when the
 * todo is assigned to a known family member, otherwise the "Alle" column.
 *
 * When `today` is given and `day` is that day, overdue todos (due earlier)
 * are added as well — nothing slips out of sight just because its day passed.
 *
 * Done todos are dropped — a completed deadline no longer needs a reminder.
 * Within a column: timed todos by time first, then by priority.
 */
export function todosDueByColumn(
  todos: TodoWithItems[],
  day: Date,
  members: FamilyMember[],
  today?: Date
): Map<string, TodoWithItems[]> {
  const dayKey = localDateStr(day);
  const includeOverdue = today !== undefined && localDateStr(today) === dayKey;
  const memberIds = new Set(members.map((m) => m.id));
  const byColumn = new Map<string, TodoWithItems[]>();

  for (const todo of todos) {
    if (todo.is_done || !todo.due_date) continue;
    if (todo.due_date !== dayKey && !(includeOverdue && todo.due_date < dayKey)) continue;
    const columnId =
      todo.assignee_id && memberIds.has(todo.assignee_id)
        ? todo.assignee_id
        : ALL_COLUMN_ID;
    const list = byColumn.get(columnId) ?? [];
    list.push(todo);
    byColumn.set(columnId, list);
  }

  for (const list of byColumn.values()) {
    list.sort((a, b) => {
      const ta = a.due_date === dayKey ? formatDueTime(a.due_time) ?? "99" : "";
      const tb = b.due_date === dayKey ? formatDueTime(b.due_time) ?? "99" : "";
      if (ta !== tb) return ta < tb ? -1 : 1;
      return priorityRank(b.priority) - priorityRank(a.priority);
    });
  }

  return byColumn;
}
