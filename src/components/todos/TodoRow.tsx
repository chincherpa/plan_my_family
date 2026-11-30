"use client";
import { useEffect, useRef, useState } from "react";
import {
  CalendarClock,
  CheckCheck,
  ChevronDown,
  Link2,
  ListChecks,
  NotebookText,
  Repeat,
  Trash2,
  X,
} from "lucide-react";
import { useDataStore } from "@/lib/store/dataStore";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import LinkifiedText from "@/components/ui/linkified-text";
import {
  PRIORITIES,
  RECURRENCES,
  allItemsDone,
  formatDue,
  formatDueTime,
  isOverdue,
  itemProgress,
  priorityInfo,
  recurrenceLabel,
} from "@/lib/todos/logic";
import { linkedOccurrence, occurrenceLabel } from "@/lib/todos/appointments";
import { addTodoItem, deleteTodos, patchTodo, setTodoDone } from "@/lib/todos/mutations";
import type { AppointmentOccurrence } from "@/lib/utils/recurrence";
import { cn, formatTime, localDateStr } from "@/lib/utils";
import type { TodoPriority, TodoRecurrence, TodoWithItems } from "@/lib/supabase/types";
import InlineEditText from "./InlineEditText";
import AssigneeSelect from "./AssigneeSelect";
import TodoItemRow from "./TodoItemRow";
import AppointmentPicker from "./AppointmentPicker";
import { PriorityFlag } from "./PriorityFlag";

const NO_RECURRENCE = "none";

export default function TodoRow({
  todo,
  now,
  expanded,
  highlighted = false,
  onToggleExpand,
  onOpenAppointment,
  onNotice,
  onError,
  dragHandle,
}: {
  todo: TodoWithItems;
  /** Griff zum Verschieben (nur bei manueller Sortierung) */
  dragHandle?: React.ReactNode;
  now: Date;
  expanded: boolean;
  highlighted?: boolean;
  onToggleExpand: () => void;
  onOpenAppointment: (occ: AppointmentOccurrence) => void;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}) {
  const { members, appointments, schoolHolidays } = useDataStore();
  const [askParentDone, setAskParentDone] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [newItem, setNewItem] = useState("");
  // Entwurf nur während der Bearbeitung; sonst zeigt das Feld den gespeicherten Stand (auch per Realtime)
  const [notesDraft, setNotesDraft] = useState<string | null>(null);
  const notes = notesDraft ?? todo.notes ?? "";
  // Gespeicherte Notizen werden als Text mit klickbaren Links angezeigt; Klick daneben öffnet den Editor
  const [editingNotes, setEditingNotes] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (highlighted) rowRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlighted]);

  const items = [...todo.items].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
  const progress = itemProgress(items);
  const overdue = isOverdue(todo, now);
  const due = formatDue(todo, now);
  const prio = priorityInfo(todo.priority);
  const occ = linkedOccurrence(todo.appointment_id, appointments, schoolHolidays, now);
  const assignee = members.find((m) => m.id === todo.assignee_id);

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
    } catch (e) {
      onError((e as Error).message);
    }
  }

  function toggleDone(done: boolean) {
    run(async () => {
      const next = await setTodoDone(todo, done);
      if (next) onNotice(`„${next.title}“ ist wieder eingeplant: ${formatDue(next, new Date())}.`);
    });
  }

  function handleItemToggled(checked: boolean) {
    if (!checked) return;
    const fresh = useDataStore.getState().todos.find((t) => t.id === todo.id);
    if (fresh && !fresh.is_done && allItemsDone(fresh.items)) setAskParentDone(true);
  }

  async function handleAddItem() {
    const title = newItem.trim();
    if (!title) return;
    setNewItem("");
    await run(() => addTodoItem(todo, title));
  }

  function linkAppointment(picked: AppointmentOccurrence) {
    run(() => patchTodo(todo.id, { appointment_id: picked.appointment.id }));
  }

  function dueFromAppointment(source: AppointmentOccurrence) {
    run(() =>
      patchTodo(todo.id, {
        due_date: localDateStr(source.occurrenceStart),
        due_time: source.appointment.is_all_day ? null : formatTime(source.occurrenceStart),
      })
    );
  }

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <div
      ref={rowRef}
      className={cn(
        "overflow-hidden rounded-xl border bg-[var(--card)] transition-shadow",
        expanded ? "border-[var(--primary)]/50 shadow-sm" : "border-[var(--border)]",
        highlighted && "ring-2 ring-[var(--primary)]",
        todo.is_done && "opacity-60"
      )}
      style={{ borderLeft: todo.priority !== "low" && !todo.is_done ? `4px solid ${prio.color}` : undefined }}
    >
      {/* Kopfzeile: Klick klappt die Details auf */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onClick={onToggleExpand}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggleExpand();
          }
        }}
        className="flex cursor-pointer items-start gap-2.5 px-3 py-2.5 hover:bg-[var(--accent)]/40"
      >
        {dragHandle && (
          <span onClick={stop} className="-ml-1.5 pt-0.5">
            {dragHandle}
          </span>
        )}
        <span onClick={stop} className="pt-0.5">
          <Checkbox checked={todo.is_done} onCheckedChange={toggleDone} aria-label={`${todo.title} abhaken`} />
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "flex items-center gap-1.5 break-words font-medium leading-snug",
              todo.is_done && "line-through text-[var(--muted-foreground)]"
            )}
          >
            <PriorityFlag priority={todo.priority} />
            <span className="min-w-0">{todo.title}</span>
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--muted-foreground)]">
            {due && (
              <span
                className={cn(
                  "flex items-center gap-1 tabular",
                  overdue && "font-semibold text-[var(--destructive)]"
                )}
              >
                <CalendarClock className="h-3 w-3" />
                {overdue ? `überfällig · ${due}` : due}
              </span>
            )}
            {todo.recurrence && (
              <span className="flex items-center gap-1">
                <Repeat className="h-3 w-3" />
                {recurrenceLabel(todo.recurrence)}
              </span>
            )}
            {progress.total > 0 && (
              <span className={cn("flex items-center gap-1 tabular", progress.done === progress.total && "text-emerald-600")}>
                <ListChecks className="h-3 w-3" />
                {progress.done}/{progress.total}
              </span>
            )}
            {occ && (
              <span className="flex min-w-0 items-center gap-1">
                <Link2 className="h-3 w-3 shrink-0" />
                <span className="truncate">{occ.appointment.title}</span>
              </span>
            )}
            {todo.notes?.trim() && <NotebookText className="h-3 w-3" aria-label="Hat Notizen" />}
          </span>
        </span>
        <span onClick={stop} className="flex shrink-0 items-center gap-1 pt-0.5">
          {!expanded && assignee && (
            <span
              className="hidden max-w-24 truncate rounded-full px-2 py-0.5 text-[11px] font-semibold sm:inline"
              style={{ backgroundColor: `${assignee.color}33`, color: "var(--foreground)" }}
            >
              {assignee.name}
            </span>
          )}
          <AssigneeSelect
            compact
            value={todo.assignee_id}
            onChange={(assignee_id) => run(() => patchTodo(todo.id, { assignee_id }))}
          />
        </span>
        <ChevronDown
          className={cn(
            "mt-1 h-4 w-4 shrink-0 text-[var(--muted-foreground)] transition-transform",
            expanded && "rotate-180"
          )}
        />
      </div>

      {expanded && (
        <div className="space-y-4 border-t border-[var(--border)] px-3 pb-3 pt-3">
          <div>
            <FieldLabel>Titel</FieldLabel>
            <InlineEditText
              value={todo.title}
              onSave={(title) => run(() => patchTodo(todo.id, { title }))}
              className="block w-full text-base font-semibold"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel>Bearbeiter</FieldLabel>
              <div className="[&>button]:w-full">
                <AssigneeSelect
                  value={todo.assignee_id}
                  onChange={(assignee_id) => run(() => patchTodo(todo.id, { assignee_id }))}
                />
              </div>
            </div>
            <div>
              <FieldLabel>Priorität</FieldLabel>
              <Select
                value={todo.priority}
                onValueChange={(v) => run(() => patchTodo(todo.id, { priority: v as TodoPriority }))}
              >
                <SelectTrigger className="h-8 w-full text-xs">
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
            <div>
              <FieldLabel>Frist</FieldLabel>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={todo.due_date ?? ""}
                  onChange={(e) =>
                    run(() =>
                      patchTodo(todo.id, e.target.value ? { due_date: e.target.value } : { due_date: null, due_time: null })
                    )
                  }
                  aria-label="Frist (Datum)"
                  className={fieldClass("min-w-0 flex-1")}
                />
                <input
                  type="time"
                  step={300}
                  value={formatDueTime(todo.due_time) ?? ""}
                  disabled={!todo.due_date}
                  onChange={(e) => run(() => patchTodo(todo.id, { due_time: e.target.value || null }))}
                  aria-label="Frist (Uhrzeit, optional)"
                  title={todo.due_date ? "Uhrzeit (optional)" : "Erst ein Datum wählen"}
                  className={fieldClass("w-24 shrink-0 disabled:opacity-40")}
                />
                {todo.due_date && (
                  <button
                    type="button"
                    onClick={() => run(() => patchTodo(todo.id, { due_date: null, due_time: null }))}
                    className="shrink-0 text-[var(--muted-foreground)] hover:text-[var(--destructive)]"
                    title="Frist entfernen"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
            <div>
              <FieldLabel>Wiederholen</FieldLabel>
              <Select
                value={todo.recurrence ?? NO_RECURRENCE}
                onValueChange={(v) =>
                  run(() =>
                    patchTodo(todo.id, { recurrence: v === NO_RECURRENCE ? null : (v as TodoRecurrence) })
                  )
                }
              >
                <SelectTrigger className="h-8 w-full text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_RECURRENCE}>Nicht wiederholen</SelectItem>
                  {RECURRENCES.map((r) => (
                    <SelectItem key={r.value} value={r.value}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {todo.recurrence && (
            <p className="-mt-2 text-xs text-[var(--muted-foreground)]">
              Beim Abhaken wird automatisch das nächste Todo angelegt — mit allen Unterpunkten.
            </p>
          )}

          <div>
            <FieldLabel>Termin</FieldLabel>
            {occ ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenAppointment(occ)}
                  className="flex min-w-0 items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-left text-sm hover:bg-[var(--accent)]"
                  title="Termin öffnen"
                >
                  <Link2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate font-medium">{occ.appointment.title}</span>
                  <span className="shrink-0 text-xs text-[var(--muted-foreground)]">{occurrenceLabel(occ)}</span>
                </button>
                <Button variant="ghost" size="sm" onClick={() => dueFromAppointment(occ)}>
                  Als Frist übernehmen
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => run(() => patchTodo(todo.id, { appointment_id: null }))}
                  title="Verknüpfung lösen"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <Button variant="outline" size="sm" onClick={() => setPickerOpen(true)}>
                <Link2 className="mr-1.5 h-3.5 w-3.5" />
                Mit Termin verknüpfen
              </Button>
            )}
          </div>

          <div>
            <FieldLabel>
              Unterpunkte
              {progress.total > 0 && (
                <span className="ml-2 font-normal normal-case tracking-normal tabular">
                  {progress.done} von {progress.total} erledigt
                </span>
              )}
            </FieldLabel>
            {progress.total > 0 && (
              <div className="mb-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--muted)]">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${(progress.done / progress.total) * 100}%` }}
                />
              </div>
            )}
            <div className="space-y-0.5">
              {items.map((item) => (
                <TodoItemRow
                  key={item.id}
                  todoId={todo.id}
                  item={item}
                  onToggled={handleItemToggled}
                  onError={onError}
                />
              ))}
            </div>
            <Input
              value={newItem}
              onChange={(e) => setNewItem(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleAddItem()}
              onBlur={() => newItem.trim() && handleAddItem()}
              placeholder="+ Unterpunkt hinzufügen …"
              className="mt-1 h-8 text-sm"
            />
          </div>

          <div>
            <FieldLabel>Notizen</FieldLabel>
            {notes.trim() && !editingNotes && notesDraft === null ? (
              <div
                role="button"
                tabIndex={0}
                title="Zum Bearbeiten klicken"
                onClick={() => setEditingNotes(true)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setEditingNotes(true);
                  }
                }}
                className="min-h-[3.25rem] w-full cursor-text whitespace-pre-wrap break-words rounded-md border border-[var(--input)] px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)]"
              >
                <LinkifiedText text={notes} />
              </div>
            ) : (
              <textarea
                autoFocus={editingNotes}
                value={notes}
                onChange={(e) => setNotesDraft(e.target.value)}
                onBlur={() => {
                  setEditingNotes(false);
                  if (notesDraft === null) return;
                  const value = notesDraft.trim() ? notesDraft : null;
                  if (value !== (todo.notes ?? null)) run(() => patchTodo(todo.id, { notes: value })).then(() => setNotesDraft(null));
                  else setNotesDraft(null);
                }}
                placeholder="Telefonnummer, Größe, Link, Absprache …"
                rows={2}
                className="w-full resize-y rounded-md border border-[var(--input)] bg-transparent px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)]"
              />
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-xs text-[var(--muted-foreground)]">
              Angelegt am {new Date(todo.created_at).toLocaleDateString("de-DE")}
              {todo.completed_at && ` · erledigt am ${new Date(todo.completed_at).toLocaleDateString("de-DE")}`}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmDelete(true)}
              className="text-[var(--destructive)] hover:text-[var(--destructive)]"
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" />
              Löschen
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={askParentDone}
        onOpenChange={setAskParentDone}
        title="Alle Unterpunkte erledigt 🎉"
        description={`Ist „${todo.title}“ damit auch erledigt?`}
        confirmLabel="Ja, erledigt"
        cancelLabel="Noch nicht"
        confirmVariant="default"
        icon={<CheckCheck className="h-5 w-5" />}
        onConfirm={() => toggleDone(true)}
      />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`„${todo.title}“ löschen?`}
        description={
          items.length === 0
            ? "Das Todo wird dauerhaft gelöscht."
            : `Das Todo und ${items.length === 1 ? "sein Unterpunkt" : `seine ${items.length} Unterpunkte`} werden dauerhaft gelöscht.`
        }
        onConfirm={() => run(() => deleteTodos([todo.id]))}
      />
      <AppointmentPicker open={pickerOpen} onOpenChange={setPickerOpen} onPick={linkAppointment} />
    </div>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">{children}</p>
  );
}

function fieldClass(extra: string) {
  return cn(
    "h-8 rounded-md border border-[var(--input)] bg-transparent px-2 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)]",
    extra
  );
}
