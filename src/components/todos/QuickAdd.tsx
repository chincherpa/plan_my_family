"use client";
import { useMemo, useState } from "react";
import { CalendarClock, CircleHelp, Plus, Repeat, User } from "lucide-react";
import { useDataStore } from "@/lib/store/dataStore";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PRIORITIES, formatDue, parseQuickAdd, recurrenceLabel } from "@/lib/todos/logic";
import { createTodo } from "@/lib/todos/mutations";
import type { TodoPriority } from "@/lib/supabase/types";
import AssigneeSelect from "./AssigneeSelect";
import { PriorityFlag } from "./PriorityFlag";

const AUTO = "auto";

/**
 * Eingabezeile für neue Todos. Kurzschreibweisen im Text („@Lena morgen 7:30 !!“)
 * werden live erkannt und als Vorschau angezeigt; die Felder darunter
 * überschreiben das Erkannte.
 */
export default function QuickAdd({
  now,
  defaultAssignee,
  onCreated,
  onError,
}: {
  now: Date;
  /** Bei aktivem Personenfilter wird neuen Todos diese Person zugewiesen */
  defaultAssignee: string | null;
  onCreated: (title: string) => void;
  onError: (message: string) => void;
}) {
  const members = useDataStore((s) => s.members);
  const [text, setText] = useState("");
  const [assignee, setAssignee] = useState<string | null | undefined>(undefined);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [priority, setPriority] = useState<TodoPriority | typeof AUTO>(AUTO);
  const [saving, setSaving] = useState(false);

  const parsed = useMemo(() => parseQuickAdd(text, members, now), [text, members, now]);
  const effective = {
    title: parsed.title,
    assignee_id: assignee !== undefined ? assignee : parsed.assignee_id ?? defaultAssignee,
    due_date: date || parsed.due_date,
    due_time: date ? time || null : time || parsed.due_time,
    priority: priority === AUTO ? parsed.priority : priority,
    recurrence: parsed.recurrence,
  };
  const assigneeMember = members.find((m) => m.id === effective.assignee_id);
  const due = formatDue(effective, now);

  async function submit() {
    if (!text.trim() || saving) return;
    setSaving(true);
    try {
      await createTodo({ ...effective, due_time: effective.due_date ? effective.due_time : null });
      onCreated(effective.title);
      setText("");
      setAssignee(undefined);
      setDate("");
      setTime("");
      setPriority(AUTO);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 shadow-sm">
      <div className="flex items-center gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder="Was muss erledigt werden? z. B. „Turnbeutel packen @Lena morgen 7:30 !!“"
          className="h-10 flex-1 text-base"
          aria-label="Neues Todo"
        />
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="icon" title="Kurzschreibweisen" aria-label="Kurzschreibweisen">
              <CircleHelp className="h-5 w-5" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72 text-sm">
            <p className="mb-2 font-semibold">Kurzschreibweisen</p>
            <ul className="space-y-1 text-[var(--muted-foreground)]">
              <li><code>@Name</code> — wer kümmert sich</li>
              <li><code>heute</code>, <code>morgen</code>, <code>Freitag</code>, <code>24.12.</code> — Frist</li>
              <li><code>14:30</code> oder <code>14 Uhr</code> — Uhrzeit</li>
              <li><code>!</code> mittel, <code>!!</code> hoch, <code>!!!</code> sehr hoch</li>
              <li><code>wöchentlich</code>, <code>monatlich</code> … — wiederholen</li>
            </ul>
          </PopoverContent>
        </Popover>
        <Button onClick={submit} disabled={!text.trim() || saving} className="h-10">
          <Plus className="h-4 w-4 sm:mr-1.5" />
          <span className="hidden sm:inline">Hinzufügen</span>
        </Button>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <div className="w-36 [&>button]:w-full">
          <AssigneeSelect value={effective.assignee_id} onChange={(v) => setAssignee(v)} />
        </div>
        <input
          type="date"
          value={effective.due_date ?? ""}
          onChange={(e) => setDate(e.target.value)}
          aria-label="Frist"
          className="h-8 rounded-md border border-[var(--input)] bg-transparent px-2 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)]"
        />
        <input
          type="time"
          step={300}
          value={effective.due_time ?? ""}
          onChange={(e) => setTime(e.target.value)}
          disabled={!effective.due_date}
          aria-label="Uhrzeit (optional)"
          className="h-8 w-24 rounded-md border border-[var(--input)] bg-transparent px-2 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)] disabled:opacity-40"
        />
        <Select value={effective.priority} onValueChange={(v) => setPriority(v as TodoPriority)}>
          <SelectTrigger className="h-8 w-32 text-xs" aria-label="Priorität">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PRIORITIES.map((p) => (
              <SelectItem key={p.value} value={p.value}>
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                  {p.label}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {text.trim() && (
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted-foreground)]">
          <span className="flex items-center gap-1 font-medium text-[var(--foreground)]">
            <PriorityFlag priority={effective.priority} />
            {effective.title}
          </span>
          {assigneeMember && (
            <span className="flex items-center gap-1">
              <User className="h-3 w-3" />
              {assigneeMember.name}
            </span>
          )}
          {due && (
            <span className="flex items-center gap-1">
              <CalendarClock className="h-3 w-3" />
              {due}
            </span>
          )}
          {effective.recurrence && (
            <span className="flex items-center gap-1">
              <Repeat className="h-3 w-3" />
              {recurrenceLabel(effective.recurrence)}
            </span>
          )}
        </p>
      )}
    </div>
  );
}
