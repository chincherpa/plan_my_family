"use client";
import { useEffect, useMemo, useState } from "react";
import { ArrowUpDown, ChevronRight, Flag, GripVertical, Layers, ListTodo, Search, Trash2, X } from "lucide-react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useTodoViewStore } from "@/lib/store/todoViewStore";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDataStore } from "@/lib/store/dataStore";
import { useCalendarStore } from "@/lib/store/calendarStore";
import { useNow } from "@/lib/useNow";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import AppointmentForm from "@/components/appointments/AppointmentForm";
import {
  GROUP_OPTIONS,
  SORT_OPTIONS,
  filterTodos,
  groupTodos,
  isOverdue,
  loadByMember,
  movedSortOrder,
  type AssigneeFilter,
  type TodoGroup,
  type TodoGroupBy,
  type TodoSort,
} from "@/lib/todos/logic";
import { deleteTodos, patchTodo } from "@/lib/todos/mutations";
import type { TodoWithItems } from "@/lib/supabase/types";
import type { AppointmentOccurrence } from "@/lib/utils/recurrence";
import QuickAdd from "./QuickAdd";
import TodoRow from "./TodoRow";

const NOTICE_MS = 4000;

const TONE_CLASS: Record<NonNullable<TodoGroup["tone"]>, string> = {
  danger: "text-[var(--destructive)]",
  accent: "text-[var(--primary)]",
};

/** Eigene Todo-Seite: Schnelleingabe, Lastverteilung, nach Dringlichkeit gruppierte Liste. */
export default function TodosView({ focusId }: { focusId?: string }) {
  const { todos, members, isLoading } = useDataStore();
  const { isFormOpen, openForm, closeForm } = useCalendarStore();
  const now = useNow();

  const [assignee, setAssignee] = useState<AssigneeFilter>(null);
  const [search, setSearch] = useState("");
  const [onlyImportant, setOnlyImportant] = useState(false);
  // null = Standard: zugeklappt, außer das angesprungene Todo ist erledigt
  const [showDoneChoice, setShowDone] = useState<boolean | null>(null);
  const showDone = showDoneChoice ?? (todos.find((t) => t.id === focusId)?.is_done ?? false);
  const [expandedId, setExpandedId] = useState<string | null>(focusId ?? null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(id);
  }, [notice]);

  const loads = useMemo(() => loadByMember(todos, members, now), [todos, members, now]);
  const totalOpen = todos.filter((t) => !t.is_done).length;
  const totalOverdue = todos.filter((t) => isOverdue(t, now)).length;
  const maxLoad = Math.max(1, ...loads.map((l) => l.open));

  const { sort, groupingEnabled, groupBy, setSort, setGroupingEnabled, setGroupBy } = useTodoViewStore();
  const manual = sort === "manual";

  const groups = useMemo(
    () =>
      groupTodos(filterTodos(todos, { assignee, search, onlyImportant }), now, {
        groupBy: groupingEnabled ? groupBy : null,
        sort,
        members,
      }),
    [todos, assignee, search, onlyImportant, now, groupingEnabled, groupBy, sort, members]
  );
  const doneGroup = groups.find((g) => g.id === "done");
  const openGroups = groups.filter((g) => g.id !== "done");
  const filtered = assignee !== null || search.trim() !== "" || onlyImportant;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  /** Verschieben nur innerhalb einer Gruppe; nur das gezogene Todo bekommt einen neuen sort_order. */
  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const groupId = active.data.current?.groupId as string | undefined;
    if (groupId !== over.data.current?.groupId) {
      setNotice("Verschieben geht nur innerhalb einer Gruppe.");
      return;
    }
    const list = openGroups.find((g) => g.id === groupId)?.todos ?? [];
    const from = list.findIndex((t) => t.id === active.id);
    const to = list.findIndex((t) => t.id === over.id);
    if (from < 0 || to < 0) return;
    const moved = list[from];
    const sortOrder = movedSortOrder(list, from, to);
    const { updateTodo } = useDataStore.getState();
    updateTodo(moved.id, { sort_order: sortOrder }); // sofort sichtbar
    try {
      await patchTodo(moved.id, { sort_order: sortOrder });
    } catch (e) {
      updateTodo(moved.id, { sort_order: moved.sort_order });
      setError((e as Error).message);
    }
  }

  function openAppointment(occ: AppointmentOccurrence) {
    openForm({ appointmentId: occ.appointment.id, occurrenceStart: occ.occurrenceStart });
  }

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--primary)]" />
      </div>
    );
  }

  const rowProps = {
    now,
    onOpenAppointment: openAppointment,
    onNotice: setNotice,
    onError: setError,
  };

  return (
    <div className="h-full overflow-y-auto overflow-x-hidden">
      <div className="mx-auto max-w-3xl space-y-4 px-4 pb-24 pt-3">
        {/* pr-11 lässt Platz für den schwebenden Theme-Schalter */}
        <header className="pr-11">
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
            <ListTodo className="h-7 w-7" />
            Todos
          </h1>
          <p className="mt-0.5 text-sm text-[var(--muted-foreground)]">
            {totalOpen === 0 ? (
              "Alles erledigt — Zeit für eine Pause."
            ) : (
              <>
                {totalOpen} offen
                {totalOverdue > 0 && (
                  <span className="font-semibold text-[var(--destructive)]"> · {totalOverdue} überfällig</span>
                )}
              </>
            )}
          </p>
        </header>

        <QuickAdd
          now={now}
          defaultAssignee={assignee && assignee !== "none" ? assignee : null}
          onCreated={(title) => setNotice(`„${title}“ hinzugefügt.`)}
          onError={setError}
        />

        {/* Wer trägt was? — zugleich Personenfilter */}
        {members.length > 0 && (
          <section aria-label="Verteilung der offenen Todos">
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
              Wer trägt was?
            </p>
            <div className="flex gap-2 overflow-x-auto pb-1">
              <LoadChip
                label="Alle"
                color="var(--foreground)"
                open={totalOpen}
                overdue={totalOverdue}
                share={1}
                active={assignee === null}
                onClick={() => setAssignee(null)}
              />
              {loads.map((load) => {
                const member = members.find((m) => m.id === load.memberId);
                if (!member && load.open === 0) return null;
                const id = load.memberId ?? "none";
                return (
                  <LoadChip
                    key={id}
                    label={member?.name ?? "Niemand"}
                    color={member?.color ?? "var(--muted-foreground)"}
                    open={load.open}
                    overdue={load.overdue}
                    share={load.open / maxLoad}
                    active={assignee === id}
                    onClick={() => setAssignee(assignee === id ? null : id)}
                    hint={member ? undefined : "Noch niemandem zugewiesen — gut zum Verteilen"}
                  />
                );
              })}
            </div>
          </section>
        )}

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Suchen …"
              className="h-9 pl-8"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]"
                aria-label="Suche leeren"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <Button
            variant={onlyImportant ? "default" : "outline"}
            size="sm"
            className="h-9"
            onClick={() => setOnlyImportant((v) => !v)}
            title="Nur hohe und sehr hohe Priorität"
          >
            <Flag className="h-4 w-4 sm:mr-1.5" />
            <span className="hidden sm:inline">Wichtig</span>
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          <label className="flex items-center gap-1.5 text-[var(--muted-foreground)]">
            <ArrowUpDown className="h-3.5 w-3.5" />
            Sortieren
            <Select value={sort} onValueChange={(v) => setSort(v as TodoSort)}>
              <SelectTrigger className="h-8 w-40 text-xs text-[var(--foreground)]" aria-label="Sortierung">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <span className="flex items-center gap-1.5 text-[var(--muted-foreground)]">
            <Layers className="h-3.5 w-3.5" />
            <label htmlFor="todo-grouping" className="cursor-pointer">
              Gruppieren
            </label>
            <Switch id="todo-grouping" checked={groupingEnabled} onCheckedChange={setGroupingEnabled} />
            <Select value={groupBy} onValueChange={(v) => setGroupBy(v as TodoGroupBy)} disabled={!groupingEnabled}>
              <SelectTrigger className="h-8 w-40 text-xs text-[var(--foreground)]" aria-label="Gruppieren nach">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GROUP_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </span>
        </div>
        {manual && (
          <p className="-mt-2 text-xs text-[var(--muted-foreground)]">
            Todos am Griff <GripVertical className="inline h-3 w-3" /> ziehen, um die Reihenfolge festzulegen
            {groupingEnabled && " (innerhalb einer Gruppe)"}.
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="flex items-center justify-between gap-2 rounded-lg bg-[var(--destructive)]/10 px-3 py-2 text-sm text-[var(--destructive)]"
          >
            {error}
            <button type="button" onClick={() => setError(null)} aria-label="Meldung schließen">
              <X className="h-4 w-4" />
            </button>
          </p>
        )}

        {openGroups.length === 0 && (
          <p className="rounded-2xl border border-dashed border-[var(--border)] px-4 py-10 text-center text-sm text-[var(--muted-foreground)]">
            {filtered ? "Keine offenen Todos für diese Auswahl." : "Keine offenen Todos. 🎉"}
          </p>
        )}

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          {openGroups.map((group) => (
            <section key={group.id} className="space-y-2">
              {group.id !== "all" && (
                <h2
                  className={cn(
                    "flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]",
                    group.tone && TONE_CLASS[group.tone]
                  )}
                >
                  {group.color && (
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: group.color }} />
                  )}
                  {group.label}
                  <span className="rounded-full bg-[var(--muted)] px-1.5 text-[10px] tabular text-[var(--muted-foreground)]">
                    {group.todos.length}
                  </span>
                </h2>
              )}
              <SortableContext items={group.todos.map((t) => t.id)} strategy={verticalListSortingStrategy}>
                {group.todos.map((todo) => (
                  <SortableTodo
                    key={todo.id}
                    todo={todo}
                    groupId={group.id}
                    draggable={manual}
                    expanded={expandedId === todo.id}
                    highlighted={focusId === todo.id}
                    onToggleExpand={() => setExpandedId(expandedId === todo.id ? null : todo.id)}
                    {...rowProps}
                  />
                ))}
              </SortableContext>
            </section>
          ))}
        </DndContext>

        {doneGroup && (
          <section className="space-y-2 pt-2">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowDone(!showDone)}
                className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                aria-expanded={showDone}
              >
                <ChevronRight className={cn("h-4 w-4 transition-transform", showDone && "rotate-90")} />
                Erledigt
                <span className="rounded-full bg-[var(--muted)] px-1.5 text-[10px] tabular">{doneGroup.todos.length}</span>
              </button>
              {showDone && (
                <Button variant="ghost" size="sm" onClick={() => setConfirmClear(true)}>
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                  Erledigte löschen
                </Button>
              )}
            </div>
            {showDone &&
              doneGroup.todos.map((todo) => (
                <TodoRow
                  key={todo.id}
                  todo={todo}
                  expanded={expandedId === todo.id}
                  highlighted={focusId === todo.id}
                  onToggleExpand={() => setExpandedId(expandedId === todo.id ? null : todo.id)}
                  {...rowProps}
                />
              ))}
          </section>
        )}
      </div>

      {notice && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-30 max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-full bg-[var(--foreground)] px-4 py-2 text-sm text-[var(--background)] shadow-lg md:bottom-6"
        >
          {notice}
        </div>
      )}

      <ConfirmDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title={`${doneGroup?.todos.length ?? 0} erledigte Todos löschen?`}
        description={
          filtered
            ? "Gelöscht werden nur die erledigten Todos der aktuellen Auswahl."
            : "Alle erledigten Todos werden dauerhaft gelöscht."
        }
        onConfirm={async () => {
          try {
            await deleteTodos(doneGroup?.todos.map((t) => t.id) ?? []);
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      />

      {isFormOpen && <AppointmentForm onClose={closeForm} />}
    </div>
  );
}

function LoadChip({
  label,
  color,
  open,
  overdue,
  share,
  active,
  onClick,
  hint,
}: {
  label: string;
  color: string;
  open: number;
  overdue: number;
  /** Anteil an der höchsten Last (0–1) für den Balken */
  share: number;
  active: boolean;
  onClick: () => void;
  hint?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={hint ?? `${label}: ${open} offen${overdue ? `, ${overdue} überfällig` : ""}`}
      className={cn(
        "flex min-w-24 shrink-0 flex-col gap-1 rounded-xl border px-3 py-2 text-left transition-colors",
        active ? "border-[var(--primary)] bg-[var(--primary)]/10" : "border-[var(--border)] bg-[var(--card)] hover:bg-[var(--accent)]"
      )}
    >
      <span className="flex items-center gap-1.5 text-sm font-medium">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
        <span className="truncate">{label}</span>
      </span>
      <span className="flex items-baseline gap-1.5 text-xs tabular text-[var(--muted-foreground)]">
        <span className="text-base font-bold text-[var(--foreground)]">{open}</span>
        offen
        {overdue > 0 && <span className="font-semibold text-[var(--destructive)]">· {overdue}!</span>}
      </span>
      <span className="h-1 overflow-hidden rounded-full bg-[var(--muted)]">
        <span className="block h-full rounded-full" style={{ width: `${share * 100}%`, backgroundColor: color }} />
      </span>
    </button>
  );
}

function SortableTodo({
  todo,
  groupId,
  draggable,
  ...rowProps
}: {
  todo: TodoWithItems;
  groupId: string;
  draggable: boolean;
} & Omit<React.ComponentProps<typeof TodoRow>, "todo" | "dragHandle">) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: todo.id,
    data: { groupId },
    disabled: !draggable,
  });
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        position: "relative",
        zIndex: isDragging ? 10 : undefined,
        opacity: isDragging ? 0.85 : undefined,
      }}
    >
      <TodoRow
        todo={todo}
        {...rowProps}
        dragHandle={
          draggable ? (
            <button
              type="button"
              {...attributes}
              {...listeners}
              className="flex h-5 cursor-grab touch-none items-center text-[var(--muted-foreground)] active:cursor-grabbing"
              aria-label={`„${todo.title}“ verschieben`}
            >
              <GripVertical className="h-4 w-4" />
            </button>
          ) : undefined
        }
      />
    </div>
  );
}
