"use client";
import { AlertTriangle, ChevronRight, CircleHelp, GraduationCap, ListTodo, Plus, UtensilsCrossed } from "lucide-react";
import { useDataStore } from "@/lib/store/dataStore";
import { useRouter } from "next/navigation";
import { formatDueTime, priorityInfo } from "@/lib/todos/logic";
import { formatTime, hexToRgba, localDateStr, readableTextColor } from "@/lib/utils";
import { holidaysOn } from "@/lib/utils/schoolHolidays";
import { todosDueByColumn } from "@/lib/utils/todoCalendar";
import type { AppointmentOccurrence } from "@/lib/utils/recurrence";
import type { Meal, TodoWithItems } from "@/lib/supabase/types";
import { EXAM_GLOW, SideBars, SideGutter, StudyBeamLayer, TIME_GUTTER, studyTitle } from "./DayTimeline";
import { useAppointmentMenu } from "./AppointmentMenu";
import { anniversaryBadge } from "@/lib/anniversaries";
import type { MealType } from "@/lib/recipes/stats";
import {
  ALL_COLUMN_COLOR,
  EVENT_COLOR,
  HOLIDAY_COLOR,
  STUDY_COLOR,
  TENTATIVE_HINT,
  TENTATIVE_OPACITY,
  eventEmoji,
  isExamTitle,
  placementsFor,
  studyByColumn,
  studyCountdown,
  type Column,
  type DayData,
  type StudyBeam,
} from "./model";

/**
 * Hinweise „Lernzeit“ für die Klassenarbeiten der nächsten Tage, z. B. im
 * Tagesbanner und auf dem Dashboard. Ein Tipp öffnet die Klassenarbeit.
 */
export function StudyChips({
  beams,
  onOpen,
  compact = false,
}: {
  beams: StudyBeam[];
  onOpen: (occ: AppointmentOccurrence) => void;
  compact?: boolean;
}) {
  const members = useDataStore((s) => s.members);
  const upcoming = beams.filter((b) => b.daysLeft > 0);
  if (upcoming.length === 0) return null;
  return (
    <>
      {upcoming.map((b) => {
        const appt = b.occ.appointment;
        const who = appt.is_all_family
          ? null
          : members.find((m) => m.id === appt.owner_id)?.name ??
            members.find((m) => appt.participants.some((p) => p.member_id === m.id))?.name;
        return (
          <button
            key={`study-${b.occ.key}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpen(b.occ);
            }}
            className={`flex items-center gap-1 rounded-full font-medium ${
              compact ? "px-2 py-0.5 text-[11px]" : "px-3 py-1 text-xs"
            }`}
            style={{
              background: `linear-gradient(to right, ${hexToRgba(STUDY_COLOR, 0.06)}, ${hexToRgba(STUDY_COLOR, 0.3)})`,
              color: STUDY_COLOR,
              boxShadow: `inset 0 0 0 1px ${hexToRgba(STUDY_COLOR, 0.5)}`,
            }}
            title={`Lernzeit für ${appt.title}${who ? ` (${who})` : ""} · ${studyCountdown(b.daysLeft)}`}
          >
            <span>📚</span>
            <span className="truncate max-w-[16rem]">
              Lernen: {appt.title}
              {who && <span className="opacity-80"> · {who}</span>}
            </span>
            <span className="tabular opacity-80">· {studyCountdown(b.daysLeft)}</span>
          </button>
        );
      })}
    </>
  );
}

/**
 * Chips for todos due ("Frist") on a day, shown inside one calendar column.
 * Overdue todos (due before `dayKey`, only shown on today) are red; a chip
 * opens the todo on the todo page.
 */
export function TodoDueChips({ todos, color, dayKey }: { todos: TodoWithItems[]; color: string; dayKey: string }) {
  const router = useRouter();
  if (todos.length === 0) return null;
  return (
    <>
      {todos.map((todo) => {
        const overdue = todo.due_date !== null && todo.due_date < dayKey;
        const chipColor = overdue ? "#dc2626" : color;
        const time = todo.due_date === dayKey ? formatDueTime(todo.due_time) : null;
        const prio = priorityInfo(todo.priority);
        return (
          <button
            key={`todo-${todo.id}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              router.push(`/todos?todo=${todo.id}`);
            }}
            className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-left text-[11px] leading-tight"
            style={{
              backgroundColor: hexToRgba(chipColor, 0.14),
              color: chipColor,
              boxShadow: `inset 0 0 0 1px ${hexToRgba(chipColor, 0.45)}`,
            }}
            title={[
              overdue ? "Überfällig" : "Frist",
              todo.title,
              time,
              todo.priority !== "low" && `Priorität ${prio.label}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          >
            <ListTodo className="h-3 w-3 shrink-0" />
            {time && <span className="shrink-0 tabular opacity-80">{time}</span>}
            <span className="truncate font-medium">{todo.title}</span>
            {todo.priority !== "low" && (
              <span
                className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: prio.color }}
                aria-label={`Priorität ${prio.label}`}
              />
            )}
          </button>
        );
      })}
    </>
  );
}

/**
 * Column-aligned row of due-todo chips, sized to match a {@link DayTimeline}
 * (time gutter + one flex cell per column). Rendered above the timeline so each
 * todo sits over its assignee's column — or "Alle" when unassigned.
 */
export function TodoDueStrip({
  day,
  columns,
  sideSlots,
}: {
  day: Date;
  columns: Column[];
  sideSlots: number;
}) {
  const todos = useDataStore((s) => s.todos);
  const members = useDataStore((s) => s.members);
  const byColumn = todosDueByColumn(todos, day, members, new Date());
  const dayKey = localDateStr(day);
  if (byColumn.size === 0) return null;
  return (
    <div className="flex pb-1.5">
      <div className={`${TIME_GUTTER} shrink-0`} />
      <div className="flex flex-1 gap-1 min-w-0">
        {columns.map((col) => (
          <div key={col.id} className="flex flex-1 min-w-0 flex-col gap-0.5">
            <TodoDueChips todos={byColumn.get(col.id) ?? []} color={col.color} dayKey={dayKey} />
          </div>
        ))}
      </div>
      <SideGutter slots={sideSlots} />
    </div>
  );
}

function useOccurrenceColor() {
  const members = useDataStore((s) => s.members);
  return (occ: AppointmentOccurrence) => {
    const appt = occ.appointment;
    if (appt.is_event) return EVENT_COLOR;
    if (appt.is_all_family) return ALL_COLUMN_COLOR;
    return members.find((m) => m.id === appt.owner_id)?.color ?? ALL_COLUMN_COLOR;
  };
}

/** All-day appointments and Ereignisse (birthdays, holidays) for one day. */
export function DayBanner({
  data,
  onOpen,
  onAddEvent,
  compact = false,
}: {
  data: DayData;
  onOpen: (occ: AppointmentOccurrence) => void;
  onAddEvent?: () => void;
  compact?: boolean;
}) {
  const colorOf = useOccurrenceColor();
  const openMenu = useAppointmentMenu();
  const schoolHolidays = useDataStore((s) => s.schoolHolidays);
  // Full-size days show holidays and Ereignisse as vertical bars at the right
  // edge of the timeline (SideBars); collapsed rows keep the chips next to the
  // date, since their bars are too short for a label.
  const holidays = compact ? holidaysOn(localDateStr(data.day), schoolHolidays) : [];
  const banner = compact ? data.banner : data.banner.filter((occ) => !occ.appointment.is_event);
  // Kommende Tage zeigen die Lernzeit in den Spalten, der große Tag zusätzlich hier
  const study = compact ? [] : data.study.filter((b) => b.daysLeft > 0);
  if (banner.length === 0 && holidays.length === 0 && study.length === 0 && !onAddEvent) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {holidays.map((h) => (
        <span
          key={`holiday-${h.id}`}
          className={`flex items-center gap-1 rounded-full font-medium ${
            compact ? "px-2 py-0.5 text-[11px]" : "px-3 py-1 text-xs"
          }`}
          style={{
            backgroundColor: hexToRgba(HOLIDAY_COLOR, 0.18),
            color: HOLIDAY_COLOR,
            boxShadow: `inset 0 0 0 1px ${hexToRgba(HOLIDAY_COLOR, 0.4)}`,
          }}
          title={`Schulferien: ${h.name}`}
        >
          <span>🏖️</span>
          <span className="truncate max-w-[14rem]">{h.name}</span>
        </span>
      ))}
      {banner.map((occ) => {
        const color = colorOf(occ);
        const appt = occ.appointment;
        const badge = anniversaryBadge(appt, occ.occurrenceStart);
        return (
          <button
            key={occ.key}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpen(occ);
            }}
            onContextMenu={openMenu ? (e) => openMenu(e, occ) : undefined}
            className={`flex items-center gap-1 rounded-full font-medium ${
              compact ? "px-2 py-0.5 text-[11px]" : "px-3 py-1 text-xs"
            }`}
            style={{
              backgroundColor: hexToRgba(color, 0.2),
              color,
              boxShadow: `inset 0 0 0 1px ${hexToRgba(color, 0.4)}`,
              opacity: appt.is_tentative ? TENTATIVE_OPACITY : undefined,
              ...(isExamTitle(appt.title) && !appt.is_event ? { boxShadow: EXAM_GLOW } : {}),
            }}
            title={appt.is_tentative ? `${appt.title} · ${TENTATIVE_HINT}` : undefined}
          >
            {isExamTitle(appt.title) && !appt.is_event && <GraduationCap className="h-3 w-3 shrink-0" aria-label="Klassenarbeit" />}
            {appt.is_event && <span>{badge?.emoji ?? eventEmoji(appt.title)}</span>}
            {appt.is_tentative && <CircleHelp className="h-3 w-3 shrink-0" aria-label={TENTATIVE_HINT} />}
            {!appt.is_all_day && <span className="tabular opacity-80">{formatTime(occ.occurrenceStart)}</span>}
            <span className="truncate max-w-[14rem]">{appt.title}</span>
            {badge?.count != null && <span className="tabular opacity-80">({badge.count})</span>}
          </button>
        );
      })}
      <StudyChips beams={study} onOpen={onOpen} compact={compact} />
      {onAddEvent && (
        <button
          type="button"
          onClick={onAddEvent}
          className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-[var(--muted-foreground)] hover:bg-[var(--accent)] hover:text-[var(--foreground)]"
        >
          <Plus className="w-3.5 h-3.5" />
          Ereignis
        </button>
      )}
    </div>
  );
}

/**
 * Lunch + dinner for a day. Tapping the strip opens the meal editor; with
 * `onDish`, tapping a planned dish reports that slot instead (e.g. to ask
 * whether to change it or show the recipe).
 */
export function MealsStrip({
  meal,
  onEdit,
  onDish,
  compact = false,
}: {
  meal: Meal | undefined;
  onEdit: () => void;
  onDish?: (type: MealType) => void;
  compact?: boolean;
}) {
  const hasAny = !!(meal?.lunch || meal?.dinner);
  const dish = (type: MealType, label: string, name: string) => {
    const content = (
      <>
        <span className="text-[var(--muted-foreground)]">{label}</span>{" "}
        <span className="font-medium">{name}</span>
      </>
    );
    if (!onDish) return <span className="truncate">{content}</span>;
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDish(type);
        }}
        className="-mx-1 truncate rounded-md px-1 text-left underline-offset-2 hover:bg-[var(--primary)]/10 hover:underline"
      >
        {content}
      </button>
    );
  };
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        onEdit();
      }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault();
        e.stopPropagation();
        onEdit();
      }}
      className={`flex min-w-0 cursor-pointer items-center gap-2 rounded-lg text-left transition-colors hover:bg-[var(--accent)] ${
        compact ? "px-1.5 py-0.5 text-xs" : "w-full bg-[var(--card)] px-3 py-2.5 text-sm"
      }`}
    >
      <UtensilsCrossed className={`${compact ? "w-3 h-3" : "w-4 h-4"} shrink-0 text-[var(--muted-foreground)]`} />
      {hasAny ? (
        <span className="flex min-w-0 flex-wrap gap-x-4 gap-y-0.5">
          {meal?.lunch && dish("lunch", "Mittag", meal.lunch)}
          {meal?.dinner && dish("dinner", "Abend", meal.dinner)}
        </span>
      ) : (
        <span className="text-[var(--muted-foreground)]/70">{compact ? "Essen …" : "Essensplan hinzufügen …"}</span>
      )}
    </div>
  );
}

/** One coming day: header line plus compact chips in the member columns. */
export function UpcomingDay({
  data,
  columns,
  meal,
  conflictKeys,
  sideSlots,
  expanded,
  timeline,
  onToggle,
  onOpen,
  onCellClick,
  onEditMeal,
  onDish,
}: {
  data: DayData;
  columns: Column[];
  meal: Meal | undefined;
  conflictKeys: Set<string>;
  sideSlots: number;
  expanded: boolean;
  /** Full timeline, rendered instead of the compact cells while expanded */
  timeline: React.ReactNode;
  onToggle: () => void;
  onOpen: (occ: AppointmentOccurrence) => void;
  onCellClick: (columnId: string) => void;
  onEditMeal: () => void;
  onDish?: (type: MealType) => void;
}) {
  const colorOf = useOccurrenceColor();
  const openMenu = useAppointmentMenu();
  const todos = useDataStore((s) => s.todos);
  const members = useDataStore((s) => s.members);
  const { day } = data;
  const isWeekend = day.getDay() === 0 || day.getDay() === 6;

  const cells = new Map<string, { occ: AppointmentOccurrence; isOwner: boolean }[]>();
  for (const occ of data.timed) {
    for (const p of placementsFor(occ, columns)) {
      const list = cells.get(p.columnId) ?? [];
      list.push({ occ, isOwner: p.isOwner });
      cells.set(p.columnId, list);
    }
  }
  const dueTodos = todosDueByColumn(todos, day, members, new Date());
  const dayKey = localDateStr(day);
  const study = studyByColumn(data.study, columns);

  return (
    <section
      className={`border-t py-2.5 transition-colors ${
        expanded
          ? "my-2 rounded-2xl border border-[var(--primary)]/60 bg-[var(--primary)]/[0.04] px-1"
          : "border-[var(--border)]"
      }`}
    >
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggle();
          }
        }}
        className={`${expanded ? "cal-pin-nested" : "cal-pin"} mb-2 flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl px-2 py-1 hover:bg-[var(--accent)]`}
      >
        <ChevronRight
          className={`w-4 h-4 shrink-0 text-[var(--muted-foreground)] transition-transform ${expanded ? "rotate-90" : ""}`}
        />
        <span className="flex items-baseline gap-2">
          <span className={`text-sm font-semibold ${isWeekend ? "text-[var(--primary)]" : ""}`}>
            {day.toLocaleDateString("de-DE", { weekday: "short" })}
          </span>
          <span className="text-xl font-bold tabular">{day.getDate()}.</span>
          <span className="text-xs text-[var(--muted-foreground)]">
            {day.toLocaleDateString("de-DE", { month: "short" })}
          </span>
        </span>
        <DayBanner data={data} onOpen={onOpen} compact />
        <div className="ml-auto min-w-0">
          <MealsStrip meal={meal} onEdit={onEditMeal} onDish={onDish} compact />
        </div>
      </div>

      {expanded ? (
        <div className="pt-2">{timeline}</div>
      ) : (
      <div className="flex">
        <div className={`${TIME_GUTTER} shrink-0`} />
        <div className="flex flex-1 gap-1 min-w-0">
          {columns.map((col) => {
            const items = cells.get(col.id) ?? [];
            const warnings = data.warnings.filter((w) => w.memberId === col.id);
            const beams = study.get(col.id) ?? [];
            const studyPad = beams.some((b) => b.daysLeft > 0);
            return (
              <div
                key={col.id}
                onClick={() => onCellClick(col.id)}
                title={beams.length > 0 ? studyTitle(beams) : undefined}
                className={`relative isolate flex min-h-9 flex-1 min-w-0 cursor-pointer flex-col gap-1 rounded-lg bg-[var(--lane)]/60 p-0.5 hover:bg-[var(--lane-alt)] ${
                  studyPad ? "pt-4" : ""
                }`}
              >
                <StudyBeamLayer beams={beams} label="short" />
                {warnings.map((w) => (
                  <div
                    key={`gw-${w.startTime.getTime()}`}
                    className="flex items-center gap-1 rounded-md bg-[var(--destructive)]/15 px-1 py-0.5 text-[10px] font-semibold text-[var(--destructive)]"
                    title={`${w.memberName} ohne Aufsicht`}
                  >
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span className="truncate tabular">
                      {formatTime(w.startTime)}–{formatTime(w.endTime)}
                    </span>
                  </div>
                ))}
                {items.map(({ occ, isOwner }) => {
                  const color = colorOf(occ);
                  const conflict = conflictKeys.has(occ.key);
                  const tentative = occ.appointment.is_tentative;
                  const exam = isExamTitle(occ.appointment.title);
                  return (
                    <button
                      key={`${occ.key}-${col.id}`}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpen(occ);
                      }}
                      onContextMenu={openMenu ? (e) => openMenu(e, occ) : undefined}
                      className={`flex flex-col rounded-md px-1.5 py-0.5 text-left text-[11px] leading-tight ${
                        conflict ? "ring-2 ring-[var(--warning)]" : ""
                      }`}
                      style={{
                        ...(isOwner
                          ? { backgroundColor: color, color: readableTextColor(color) }
                          : { backgroundColor: hexToRgba(color, 0.14), border: `1.5px dashed ${color}` }),
                        opacity: tentative ? TENTATIVE_OPACITY : undefined,
                        ...(exam && !conflict ? { boxShadow: EXAM_GLOW } : {}),
                      }}
                      title={tentative ? `${occ.appointment.title} · ${TENTATIVE_HINT}` : undefined}
                    >
                      <span className="flex items-center gap-1 truncate tabular opacity-80">
                        {exam && <GraduationCap className="h-3 w-3 shrink-0" aria-label="Klassenarbeit" />}
                        {tentative && <CircleHelp className="h-3 w-3 shrink-0" aria-label={TENTATIVE_HINT} />}
                        {formatTime(occ.occurrenceStart)}–{formatTime(occ.occurrenceEnd)}
                      </span>
                      <span className="truncate font-semibold">{occ.appointment.title}</span>
                    </button>
                  );
                })}
                <TodoDueChips todos={dueTodos.get(col.id) ?? []} color={col.color} dayKey={dayKey} />
              </div>
            );
          })}
        </div>
        <SideBars data={data} slots={sideSlots} compact onOpen={onOpen} />
      </div>
      )}
    </section>
  );
}
