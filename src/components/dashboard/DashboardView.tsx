"use client";
import { Fragment, useMemo, useRef, useState } from "react";
import Link from "next/link";
import LocationLink from "@/components/appointments/LocationLink";
import {
  AlertCircle,
  ArrowDown,
  Bell,
  Car,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Hourglass,
  CircleHelp,
  ListTodo,
  Repeat,
  UtensilsCrossed,
} from "lucide-react";
import { useDataStore } from "@/lib/store/dataStore";
import { useCalendarStore } from "@/lib/store/calendarStore";
import { expandAppointments, type AppointmentOccurrence } from "@/lib/utils/recurrence";
import { holidaysOn } from "@/lib/utils/schoolHolidays";
import { anniversaryBadge } from "@/lib/anniversaries";
import { cn, formatTime, getISOWeek, hexToRgba, localDateStr, readableTextColor, startOfDay } from "@/lib/utils";
import { useNow } from "@/lib/useNow";
import { Button } from "@/components/ui/button";
import { useKeymap, useShortcut } from "@/lib/shortcuts/useShortcuts";
import { withShortcutHint } from "@/lib/shortcuts/keymap";
import {
  appointmentsByMember,
  familyParticipants,
  formatCountdown,
  formatRelativeDay,
  formatRemaining,
  isOngoing,
  isPast,
  nextAppointmentsByMember,
  type DashboardEntry,
} from "@/lib/dashboard";
import type { MealType } from "@/lib/recipes/stats";
import type { AppointmentWithParticipants, FamilyMember } from "@/lib/supabase/types";
import AppointmentForm from "@/components/appointments/AppointmentForm";
import TodoMiniRow from "@/components/todos/TodoMiniRow";
import GroupHeader from "@/components/todos/GroupHeader";
import { groupTodos, todosForDay } from "@/lib/todos/logic";
import { useTodoViewStore } from "@/lib/store/todoViewStore";
import MealEditDialog from "@/components/calendar/MealEditDialog";
import {
  ALL_COLUMN_COLOR,
  EVENT_COLOR,
  HOLIDAY_COLOR,
  TENTATIVE_HINT,
  TENTATIVE_OPACITY,
  STUDY_LEAD_DAYS,
  buildDayData,
  eventEmoji,
} from "@/components/calendar/model";
import { StudyChips } from "@/components/calendar/DayParts";
import { useLiveTable } from "@/lib/supabase/useLiveTable";
import { listVouchers } from "@/lib/vouchers/actions";
import { formatDaysLeft, groupVouchers, voucherDaysLeft } from "@/lib/vouchers/logic";

const IMPORTANT_HINT = "Wichtig";
/** Neutral grey for appointments that are already over */
const PAST_COLOR = "var(--muted-foreground)";

/** How far ahead "Als Nächstes" looks for each member's next appointment */
const NEXT_LOOKAHEAD_DAYS = 14;

const MEAL_SLOTS: { type: MealType; label: string; emoji: string }[] = [
  { type: "lunch", label: "Mittag", emoji: "🍽" },
  { type: "dinner", label: "Abend", emoji: "🌙" },
];

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Dashboard (Startseite): Termine eines Tages je Familienmitglied, darunter das Essen des Tages. */
export default function DashboardView() {
  const { members, appointments, meals, schoolHolidays, vehicles, todos, isLoading } = useDataStore();
  const { isFormOpen, openForm, closeForm } = useCalendarStore();
  const now = useNow();
  const todayMs = startOfDay(now).getTime();
  const today = useMemo(() => new Date(todayMs), [todayMs]);
  const [mealEdit, setMealEdit] = useState<MealType | null>(null);
  const [appointmentsOpen, setAppointmentsOpen] = useState(true);
  const [nextOpen, setNextOpen] = useState(false);
  // Gewählter Tag; null = heute (folgt dann auch Mitternacht)
  const [pickedDay, setPickedDay] = useState<Date | null>(null);
  const day = pickedDay ?? today;
  const isToday = day.getTime() === today.getTime();
  const dayKey = localDateStr(day);
  const datePickerRef = useRef<HTMLInputElement>(null);
  const keymap = useKeymap();

  const dayData = useMemo(() => {
    // + Lernzeit, damit die Klassenarbeiten der nächsten Tage mit drin sind
    const occurrences = expandAppointments(
      appointments,
      addDays(day, -1),
      addDays(day, 2 + STUDY_LEAD_DAYS),
      schoolHolidays
    );
    return buildDayData(day, occurrences, []);
  }, [appointments, schoolHolidays, day]);

  const byMember = useMemo(() => appointmentsByMember(dayData, members), [dayData, members]);
  // Ein Termin mit Teilnehmern steht in mehreren Karten — für die Anzahl nur einmal zählen
  const appointmentCount = new Set(
    [byMember.family, ...byMember.members.map((m) => m.entries)].flat().map((e) => e.occ.key)
  ).size;
  // Steht heute nichts mehr an, je Person den nächsten Termin der kommenden Tage zeigen
  const hasOpenToday = [byMember.family, ...byMember.members.map((m) => m.entries)]
    .flat()
    .some((e) => !isPast(e.occ, now));
  const upcomingOccurrences = useMemo(
    () => expandAppointments(appointments, today, addDays(today, NEXT_LOOKAHEAD_DAYS + 1), schoolHolidays),
    [appointments, schoolHolidays, today]
  );
  const nextByMember = isToday && !hasOpenToday ? nextAppointmentsByMember(upcomingOccurrences, members, now) : null;
  const nextMembers = nextByMember?.members.filter(({ entries }) => entries.length > 0) ?? [];
  const hasNext = nextByMember !== null && (nextByMember.family.length > 0 || nextMembers.length > 0);
  const nextCount = nextByMember
    ? new Set([nextByMember.family, ...nextMembers.map((m) => m.entries)].flat().map((e) => e.occ.key)).size
    : 0;
  const events = dayData.banner.filter((occ) => occ.appointment.is_event);
  const study = dayData.study.filter((b) => b.daysLeft > 0);
  const holidays = holidaysOn(dayKey, schoolHolidays);
  // Bald ablaufende Gutscheine, nur in der Ansicht „heute“. Ladefehler zeigt die Gutschein-Seite.
  const { rows: vouchers } = useLiveTable("vouchers", listVouchers);
  const expiring = isToday ? (groupVouchers(vouchers, now).find((g) => g.status === "soon")?.vouchers ?? []) : [];
  const meal = meals.find((m) => m.date === dayKey);
  // Alle offenen Todos; oben die fälligen (Frist an diesem Tag, heute auch alles
  // Überfällige), darunter der Rest wie auf der Todo-Seite sortiert/gruppiert.
  const { sort, groupingEnabled, groupBy, collapsedGroups, setGroupCollapsed } = useTodoViewStore();
  const openTodos = todos.filter((t) => !t.is_done);
  const openTodoCount = openTodos.length;
  const dueTodos = todosForDay(todos, dayKey, isToday, now);
  const dueIds = new Set(dueTodos.map((t) => t.id));
  const otherTodos = openTodos.filter((t) => !dueIds.has(t.id));
  const otherGroups = groupTodos(otherTodos, now, { groupBy: groupingEnabled ? groupBy : null, sort, members });
  const dayLabel = isToday
    ? "heute"
    : `am ${day.toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "numeric" })}`;
  const todoGroups: { id: string; label: string; tone?: "danger" | "accent"; color?: string; todos: typeof todos }[] = [
    ...(dueTodos.length > 0 ? [{ id: "due-day", label: `Fällig ${dayLabel}`, tone: "accent" as const, todos: dueTodos }] : []),
    ...otherGroups.map((g) =>
      g.id === "all" ? { ...g, label: dueTodos.length > 0 ? "Weitere offene" : "" } : g
    ),
  ];

  function showDay(d: Date) {
    const start = startOfDay(d);
    setPickedDay(start.getTime() === today.getTime() ? null : start);
  }

  function showDateStr(dateStr: string) {
    const [y, m, d] = dateStr.split("-").map(Number);
    showDay(new Date(y, m - 1, d));
  }

  function openDatePicker() {
    const input = datePickerRef.current;
    if (!input) return;
    try {
      input.showPicker();
    } catch {
      // showPicker fehlt in älteren Browsern — dann wenigstens fokussieren
      input.focus();
    }
  }

  // Tag wechseln wie im Kalender
  useShortcut("today", () => showDay(today));
  useShortcut("prevDay", () => showDay(addDays(day, -1)));
  useShortcut("nextDay", () => showDay(addDays(day, 1)));
  useShortcut("pickDate", openDatePicker);
  useShortcut("editMeal", () => setMealEdit("lunch"));

  function ownerColor(occ: AppointmentOccurrence): string {
    const appt = occ.appointment;
    if (appt.is_event) return EVENT_COLOR;
    if (appt.is_all_family) return ALL_COLUMN_COLOR;
    return members.find((m) => m.id === appt.owner_id)?.color ?? ALL_COLUMN_COLOR;
  }

  function open(occ: AppointmentOccurrence) {
    openForm({ appointmentId: occ.appointment.id, occurrenceStart: occ.occurrenceStart });
  }

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--primary)]" />
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto overflow-x-hidden">
      <div className="mx-auto max-w-7xl px-4 pb-10 pt-3">
        {/* pr-11 leaves room for the floating theme toggle */}
        <header className="flex items-center gap-2 pr-11">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-[var(--muted-foreground)]">
              {day.toLocaleDateString("de-DE", { weekday: "long" })}
              <span className="normal-case tracking-normal">· KW {getISOWeek(day)}</span>
            </div>
            <h1 className="truncate text-2xl sm:text-3xl font-bold tracking-tight">
              {day.toLocaleDateString("de-DE", { day: "numeric", month: "long" })}
              {isToday && (
                <span
                  suppressHydrationWarning
                  className="ml-3 text-lg sm:text-xl font-medium text-[var(--muted-foreground)] tabular"
                >
                  {formatTime(now)}
                </span>
              )}
            </h1>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => showDay(addDays(day, -1))}
              title={withShortcutHint("Vorheriger Tag", keymap.prevDay)}
            >
              <ChevronLeft className="h-5 w-5" />
            </Button>
            {!isToday && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => showDay(today)}
                title={withShortcutHint("Zu heute springen", keymap.today)}
              >
                Heute
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => showDay(addDays(day, 1))}
              title={withShortcutHint("Nächster Tag", keymap.nextDay)}
            >
              <ChevronRight className="h-5 w-5" />
            </Button>
            <label
              className="relative inline-flex h-9 w-9 cursor-pointer items-center justify-center overflow-hidden rounded-lg hover:bg-[var(--accent)]"
              title={withShortcutHint("Datum wählen", keymap.pickDate)}
            >
              <CalendarDays className="h-5 w-5" />
              <input
                ref={datePickerRef}
                type="date"
                value={dayKey}
                aria-label="Datum wählen"
                className="absolute inset-0 h-full w-full min-w-0 cursor-pointer appearance-none opacity-0"
                onChange={(e) => e.target.value && showDateStr(e.target.value)}
              />
            </label>
          </div>
          {/* Kalender öffnet sich auf dem gewählten Tag */}
          <Link
            href={isToday ? "/calendar" : `/calendar?day=${dayKey}`}
            title="Im Kalender öffnen"
            className="hidden h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-medium hover:bg-[var(--accent)] sm:flex"
          >
            <CalendarRange className="h-4 w-4" />
            Kalender
          </Link>
        </header>

        {(holidays.length > 0 || events.length > 0 || study.length > 0 || expiring.length > 0) && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {holidays.map((h) => (
              <span
                key={`holiday-${h.id}`}
                className="flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium"
                style={{
                  backgroundColor: hexToRgba(HOLIDAY_COLOR, 0.18),
                  color: HOLIDAY_COLOR,
                  boxShadow: `inset 0 0 0 1px ${hexToRgba(HOLIDAY_COLOR, 0.4)}`,
                }}
              >
                🏖️ {h.name}
              </span>
            ))}
            {events.map((occ) => {
              const appt = occ.appointment;
              const badge = anniversaryBadge(appt, occ.occurrenceStart);
              return (
                <button
                  key={occ.key}
                  type="button"
                  onClick={() => open(occ)}
                  className={cn(
                    "flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium hover:opacity-90",
                    appt.is_important && "ring-2 ring-red-600 ring-offset-1"
                  )}
                  style={{ backgroundColor: EVENT_COLOR, color: readableTextColor(EVENT_COLOR) }}
                >
                  {badge?.emoji ?? eventEmoji(appt.title)} {appt.title}
                  {badge?.count != null && ` (${badge.count})`}
                </button>
              );
            })}
            <StudyChips beams={study} onOpen={open} />
            {expiring.map((v) => (
              <Link
                key={v.id}
                href="/vouchers"
                title={`Gutschein „${v.title}“ läuft bald ab`}
                className="flex min-w-0 items-center gap-1 rounded-full border border-amber-500/60 bg-amber-500/10 px-3 py-1 text-xs font-medium hover:bg-amber-500/20"
              >
                <span className="truncate">🎁 {v.title}</span>
                <span className="shrink-0">· {formatDaysLeft(voucherDaysLeft(v, now))}</span>
              </Link>
            ))}
          </div>
        )}

        <h2 className="mb-2 mt-6 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
          <button
            type="button"
            onClick={() => setAppointmentsOpen((o) => !o)}
            aria-expanded={appointmentsOpen}
            className="-mx-1 flex items-center gap-1 rounded-md px-1 py-0.5 uppercase tracking-wide hover:bg-[var(--accent)] hover:text-[var(--foreground)]"
          >
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", !appointmentsOpen && "-rotate-90")} />
            Termine {dayLabel}
            {!appointmentsOpen && appointmentCount > 0 && (
              <span className="normal-case tracking-normal font-normal">· {appointmentCount}</span>
            )}
          </button>
        </h2>
        {!appointmentsOpen ? null : members.length === 0 ? (
          <p className="text-sm text-[var(--muted-foreground)]">
            Noch keine Familienmitglieder angelegt.
          </p>
        ) : byMember.family.length === 0 && byMember.members.every(({ entries }) => entries.length === 0) ? (
          <p className="rounded-2xl border bg-[var(--card)] px-4 py-6 text-center text-sm text-[var(--muted-foreground)]">
            {isToday ? "Heute stehen keine Termine mehr an." : `${dayLabel[0].toUpperCase()}${dayLabel.slice(1)} stehen keine Termine an.`}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {/* Familientermine zuerst und nur einmal, wie die Spalte „Alle“ im Kalender */}
            {byMember.family.length > 0 && (
              <DayCard
                name="Alle"
                color={ALL_COLUMN_COLOR}
                entries={byMember.family}
                now={now}
                showCountdown={isToday}
                colorOf={ownerColor}
                vehicleOf={(id) => vehicles.find((v) => v.id === id)}
                participantsOf={(appt) => familyParticipants(appt, members)}
                onOpen={open}
              />
            )}
            {/* Mitglieder ohne Termin an dem Tag werden ausgeblendet */}
            {byMember.members
              .filter(({ entries }) => entries.length > 0)
              .map(({ member, entries }) => (
                <DayCard
                  key={member.id}
                  name={member.name}
                  color={member.color}
                  entries={entries}
                  now={now}
                showCountdown={isToday}
                  colorOf={ownerColor}
                  vehicleOf={(id) => vehicles.find((v) => v.id === id)}
                  onOpen={open}
                />
              ))}
          </div>
        )}

        {appointmentsOpen && hasNext && nextByMember && (
          <>
            <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
              <button
                type="button"
                onClick={() => setNextOpen((o) => !o)}
                aria-expanded={nextOpen}
                className="-mx-1 flex items-center gap-1 rounded-md px-1 py-0.5 uppercase tracking-wide hover:bg-[var(--accent)] hover:text-[var(--foreground)]"
              >
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", !nextOpen && "-rotate-90")} />
                Als Nächstes
                {!nextOpen && nextCount > 0 && (
                  <span className="normal-case tracking-normal font-normal">· {nextCount}</span>
                )}
              </button>
            </h3>
            {nextOpen && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {nextByMember.family.length > 0 && (
                <DayCard
                  name="Alle"
                  color={ALL_COLUMN_COLOR}
                  entries={nextByMember.family}
                  now={now}
                  showCountdown={false}
                  headerLabel={formatRelativeDay(nextByMember.family[0].occ.occurrenceStart, today)}
                  colorOf={ownerColor}
                  vehicleOf={(id) => vehicles.find((v) => v.id === id)}
                  participantsOf={(appt) => familyParticipants(appt, members)}
                  onOpen={open}
                />
              )}
              {nextMembers.map(({ member, entries }) => (
                <DayCard
                  key={member.id}
                  name={member.name}
                  color={member.color}
                  entries={entries}
                  now={now}
                  showCountdown={false}
                  headerLabel={formatRelativeDay(entries[0].occ.occurrenceStart, today)}
                  colorOf={ownerColor}
                  vehicleOf={(id) => vehicles.find((v) => v.id === id)}
                  onOpen={open}
                />
              ))}
            </div>
            )}
          </>
        )}

        {openTodoCount > 0 && (
          <>
            <div className="mb-2 mt-8 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Todos
              </h2>
              <Link
                href="/todos"
                className="flex items-center gap-1 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              >
                <ListTodo className="h-3.5 w-3.5" />
                Alle Todos ({openTodoCount} offen)
              </Link>
            </div>
              <div className="space-y-3">
                {todoGroups.map((group) => (
                  <div key={group.id}>
                    {group.label && (
                      <GroupHeader
                        compact
                        className="mb-1.5"
                        label={group.label}
                        color={group.color}
                        tone={group.tone}
                        count={group.todos.length}
                        open={!collapsedGroups.includes(group.id)}
                        onToggle={() => setGroupCollapsed(group.id, !collapsedGroups.includes(group.id))}
                      />
                    )}
                    {(!group.label || !collapsedGroups.includes(group.id)) && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {group.todos.map((todo) => (
                          <TodoMiniRow key={todo.id} todo={todo} now={now} />
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
          </>
        )}

        <h2 className="mb-2 mt-8 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
          Essen {dayLabel}
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {MEAL_SLOTS.map(({ type, label, emoji }) => {
            const dish = meal?.[type];
            return (
              <button
                key={type}
                type="button"
                onClick={() => setMealEdit(type)}
                className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-left transition-colors hover:bg-[var(--accent)]"
              >
                <span className="text-2xl" aria-hidden>
                  {emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-medium uppercase tracking-wide text-[var(--muted-foreground)]">
                    {label}
                  </span>
                  {dish ? (
                    <span className="block truncate text-base font-semibold">{dish}</span>
                  ) : (
                    <span className="block text-sm text-[var(--muted-foreground)]/70">Noch nichts geplant …</span>
                  )}
                </span>
                <UtensilsCrossed className="h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
              </button>
            );
          })}
        </div>
      </div>

      {isFormOpen && <AppointmentForm onClose={closeForm} />}
      {mealEdit && (
        <MealEditDialog date={dayKey} meal={meal ?? null} initialType={mealEdit} onClose={() => setMealEdit(null)} />
      )}
    </div>
  );
}

/** One card of today's appointments: a family member, or "Alle" for all-family appointments. */
function DayCard({
  name,
  color: cardColor,
  entries,
  now,
  showCountdown,
  headerLabel,
  colorOf,
  vehicleOf,
  participantsOf,
  onOpen,
}: {
  name: string;
  color: string;
  entries: DashboardEntry[];
  now: Date;
  /** Countdowns only make sense for today */
  showCountdown: boolean;
  /** Replaces the "n offen" count in the header, e.g. the day of a next appointment */
  headerLabel?: string;
  colorOf: (occ: AppointmentOccurrence) => string;
  vehicleOf: (id: string) => { icon_emoji: string; name: string } | undefined;
  /** Only for "Alle": the participants when not everyone takes part, else null */
  participantsOf?: (appt: AppointmentWithParticipants) => FamilyMember[] | null;
  onOpen: (occ: AppointmentOccurrence) => void;
}) {
  const open = entries.filter((e) => !isPast(e.occ, now)).length;
  return (
    <section
      className="flex flex-col overflow-hidden rounded-2xl border bg-[var(--card)]"
      style={{ borderColor: hexToRgba(cardColor, 0.5) }}
    >
      <header
        className="flex items-center justify-between gap-2 px-3 py-2"
        style={{ backgroundColor: cardColor, color: readableTextColor(cardColor) }}
      >
        <h3 className="truncate font-semibold">{name}</h3>
        <span className="text-xs font-medium opacity-80 tabular">
          {headerLabel ?? (open === 0 ? "alles erledigt" : `${open} offen`)}
        </span>
      </header>
      <div className="flex flex-1 flex-col gap-1.5 p-2" style={{ backgroundColor: hexToRgba(cardColor, 0.05) }}>
        {entries.map(({ occ, isOwner }) => {
          const appt = occ.appointment;
          const past = isPast(occ, now);
          const ongoing = isOngoing(occ, now);
          const color = past ? PAST_COLOR : colorOf(occ);
          const vehicle = appt.vehicle_id ? vehicleOf(appt.vehicle_id) : undefined;
          const notes = appt.notes?.trim();
          const participants = participantsOf?.(appt) ?? null;
          // Ganztägige Termine haben keine Startzeit, auf die man warten könnte
          const countdown = appt.is_all_day || !showCountdown ? null : formatCountdown(occ.occurrenceStart, now);
          // Mit Anfahrt zusätzlich die Zeit bis zur Abfahrt — entfällt, sobald man losgefahren ist
          const departure =
            countdown && appt.travel_before_min > 0 ? formatCountdown(occ.travelStart, now) : null;
          // Läuft der Termin gerade: wie lange er noch dauert
          const remaining = ongoing ? formatRemaining(occ.occurrenceEnd, now) : null;
          return (
            <Fragment key={occ.key}>
            {(countdown || remaining) && (
              <div
                className="-mb-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 px-1 pt-0.5 text-xs font-semibold tabular text-[var(--foreground)]"
              >
                {departure && (
                  <span className="flex items-center gap-1" title={`Abfahrt ${departure}`}>
                    <Car className="h-3.5 w-3.5" aria-hidden />
                    Abfahrt {departure}
                  </span>
                )}
                {countdown && (
                  <span className="flex items-center gap-1" title={`Termin beginnt ${countdown}`}>
                    <ArrowDown className="h-3.5 w-3.5" aria-hidden />
                    {departure ? `Termin ${countdown}` : countdown}
                  </span>
                )}
                {remaining && (
                  <span className="flex items-center gap-1" title={`Termin läuft ${remaining}`}>
                    <Hourglass className="h-3.5 w-3.5" aria-hidden />
                    {remaining}
                  </span>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => onOpen(occ)}
              className={cn(
                "flex w-full gap-2.5 rounded-xl bg-[var(--card)] px-2.5 py-2 text-left transition-colors hover:bg-[var(--accent)]",
                appt.is_important ? "border-2 border-red-600" : "border",
                past && "text-[var(--muted-foreground)]"
              )}
              style={{ opacity: past ? 0.6 : appt.is_tentative ? TENTATIVE_OPACITY + 0.2 : undefined }}
              title={[
                appt.title,
                appt.is_important && IMPORTANT_HINT,
                appt.is_tentative && TENTATIVE_HINT,
                !isOwner && "Teilnahme",
              ]
                .filter(Boolean)
                .join(" · ")}
            >
              {/* Farbleiste: Farbe des Termin-Inhabers, gestrichelt bei bloßer Teilnahme */}
              <span
                aria-hidden
                className="w-1.5 shrink-0 self-stretch rounded-full"
                style={
                  isOwner
                    ? { backgroundColor: color }
                    : { backgroundImage: `repeating-linear-gradient(to bottom, ${color} 0 4px, transparent 4px 7px)` }
                }
              />
              <span className="min-w-0 flex-1">
                <span className={cn("flex items-center gap-1.5 text-xs tabular", past && "line-through")}>
                  <span className={past ? undefined : "text-[var(--muted-foreground)]"}>
                    {appt.is_all_day
                      ? "Ganztägig"
                      : appt.is_reminder
                      ? formatTime(occ.occurrenceStart)
                      : `${formatTime(occ.occurrenceStart)}–${formatTime(occ.occurrenceEnd)}`}
                  </span>
                  {ongoing && (
                    <span
                      className="rounded-full px-1.5 py-px text-[10px] font-semibold no-underline"
                      style={{ backgroundColor: color, color: readableTextColor(colorOf(occ)) }}
                    >
                      jetzt
                    </span>
                  )}
                  <span className="ml-auto flex items-center gap-1">
                    {appt.is_reminder && <Bell className="h-3.5 w-3.5" aria-label="Erinnerung" />}
                    {appt.is_important && (
                      <AlertCircle className="h-3.5 w-3.5 text-red-600" aria-label={IMPORTANT_HINT} />
                    )}
                    {appt.is_tentative && <CircleHelp className="h-3.5 w-3.5" aria-label={TENTATIVE_HINT} />}
                    {occ.isRecurringInstance && <Repeat className="h-3 w-3 opacity-60" aria-label="Serie" />}
                  </span>
                </span>
                <span className={cn("block break-words font-semibold leading-snug", past && "line-through")}>
                  {appt.title}
                </span>
                {participants && (
                  <span className="mt-1 flex flex-wrap gap-1" aria-label="Teilnehmer">
                    {participants.map((m) => (
                      <span
                        key={m.id}
                        className="rounded-full px-1.5 py-px text-[10px] font-semibold"
                        style={
                          past
                            ? { boxShadow: "inset 0 0 0 1px var(--border)" }
                            : { backgroundColor: m.color, color: readableTextColor(m.color) }
                        }
                      >
                        {m.name}
                      </span>
                    ))}
                  </span>
                )}
                {vehicle && (
                  <span className="block truncate text-xs text-[var(--muted-foreground)]">
                    {vehicle.icon_emoji} {vehicle.name}
                  </span>
                )}
                {appt.location?.trim() && (
                  <LocationLink location={appt.location.trim()} className="mt-0.5" />
                )}
                {notes && (
                  <span className="mt-1 block whitespace-pre-wrap break-words border-l-2 border-[var(--border)] pl-2 text-xs text-[var(--muted-foreground)]">
                    {notes}
                  </span>
                )}
              </span>
            </button>
            </Fragment>
          );
        })}
      </div>
    </section>
  );
}
