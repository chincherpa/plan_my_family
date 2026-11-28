"use client";
import Link from "next/link";
import { CalendarClock, ListChecks } from "lucide-react";
import { useDataStore } from "@/lib/store/dataStore";
import { Checkbox } from "@/components/ui/checkbox";
import { formatDue, isOverdue, itemProgress } from "@/lib/todos/logic";
import { setTodoDone } from "@/lib/todos/mutations";
import { cn } from "@/lib/utils";
import type { TodoWithItems } from "@/lib/supabase/types";
import { PriorityFlag } from "./PriorityFlag";

/** Kompakte Todo-Zeile (Dashboard, Terminformular): abhaken oder auf der Todo-Seite öffnen. */
export default function TodoMiniRow({
  todo,
  now,
  onNavigate,
  onError,
}: {
  todo: TodoWithItems;
  now: Date;
  /** Vor dem Wechsel auf die Todo-Seite, z. B. um einen Dialog zu schließen */
  onNavigate?: () => void;
  onError?: (message: string) => void;
}) {
  const assignee = useDataStore((s) => s.members.find((m) => m.id === todo.assignee_id));
  const overdue = isOverdue(todo, now);
  const due = formatDue(todo, now);
  const progress = itemProgress(todo.items);

  return (
    <div
      className={cn(
        "flex items-center gap-2.5 rounded-xl border bg-[var(--card)] px-2.5 py-2",
        overdue ? "border-[var(--destructive)]/50" : "border-[var(--border)]",
        todo.is_done && "opacity-60"
      )}
    >
      <Checkbox
        checked={todo.is_done}
        aria-label={`${todo.title} abhaken`}
        onCheckedChange={(done) =>
          setTodoDone(todo, done).catch((e: Error) => onError?.(e.message))
        }
      />
      <Link href={`/todos?todo=${todo.id}`} onClick={onNavigate} className="min-w-0 flex-1 hover:underline">
        <span className={cn("flex items-center gap-1.5 text-sm font-medium", todo.is_done && "line-through")}>
          <PriorityFlag priority={todo.priority} />
          <span className="truncate">{todo.title}</span>
        </span>
        {(due || progress.total > 0) && (
          <span className="flex items-center gap-2.5 text-xs text-[var(--muted-foreground)]">
            {due && (
              <span className={cn("flex items-center gap-1 tabular", overdue && "font-semibold text-[var(--destructive)]")}>
                <CalendarClock className="h-3 w-3" />
                {overdue ? `überfällig · ${due}` : due}
              </span>
            )}
            {progress.total > 0 && (
              <span className="flex items-center gap-1 tabular">
                <ListChecks className="h-3 w-3" />
                {progress.done}/{progress.total}
              </span>
            )}
          </span>
        )}
      </Link>
      {assignee && (
        <span
          className="max-w-24 shrink-0 truncate rounded-full px-2 py-0.5 text-[11px] font-semibold"
          style={{ backgroundColor: `${assignee.color}33` }}
          title={`Zuständig: ${assignee.name}`}
        >
          {assignee.name}
        </span>
      )}
    </div>
  );
}
