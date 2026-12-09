"use client";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FoldHorizontal,
  Plus,
  UnfoldHorizontal,
} from "lucide-react";
import {
  DndContext,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { useCalendarStore } from "@/lib/store/calendarStore";
import { useDataStore } from "@/lib/store/dataStore";
import { expandAppointments, type AppointmentOccurrence } from "@/lib/utils/recurrence";
import { checkGuardianWarnings } from "@/lib/utils/guardianCheck";
import { findVehicleConflicts } from "@/lib/utils/conflicts";
import { formatDate, formatTime, getISOWeek, localDateStr, readableTextColor, startOfDay } from "@/lib/utils";
import { moveOccurrence } from "@/lib/appointments/actions";
import { useNow } from "@/lib/useNow";
import { Button } from "@/components/ui/button";
import { useKeymap, useShortcut } from "@/lib/shortcuts/useShortcuts";
import { withShortcutHint } from "@/lib/shortcuts/keymap";
import AppointmentForm from "@/components/appointments/AppointmentForm";
import MealEditDialog from "./MealEditDialog";
import MealDishDialog from "./MealDishDialog";
import type { MealType } from "@/lib/recipes/stats";
import { AppointmentMenuProvider } from "./AppointmentMenu";
import DayTimeline, { SideGutter, TIME_GUTTER, snapShiftMin } from "./DayTimeline";
import { DayBanner, MealsStrip, TodoDueStrip, UpcomingDay } from "./DayParts";
import {
  ALL_COLUMN_COLOR,
  ALL_COLUMN_ID,
  EVENTS_COLUMN_ID,
  MAX_SIDE_BARS,
  DAY_FILTER_OPTIONS,
  buildDayData,
  parseColumnMode,
  parseDayFilter,
  READABLE_SIDE_SLOT_PX,
  readableGridWidth,
  STUDY_LEAD_DAYS,
  sideBarItems,
  upcomingDays,
  type Column,
  type ColumnMode,
  type DayFilter,
} from "./model";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const CONFLICT_WINDOW_DAYS = 14;
const UPCOMING_BATCH = 21;
const UPCOMING_MAX = 365;
/** So viele kommende Tage sind beim Start (bzw. nach Tageswechsel) aufgeklappt */
const DEFAULT_EXPANDED_DAYS = 5;
/** Space reserved for header, banner and meals when fitting the day on screen */
const CHROME_HEIGHT = 250;
/** Gewählter Wochentag-Filter für „Kommende Tage“, pro Gerät gemerkt */
const DAY_FILTER_KEY = "calendar.dayFilter";
/** Spaltenansicht (lesbar/kompakt), pro Gerät gemerkt */
const COLUMN_MODE_KEY = "calendar.columnMode";

/** A per-device setting in localStorage; the default value is stored as "no entry". */
function localSetting<T extends string | number>(key: string, parse: (raw: string | null) => T, fallback: T) {
  const listeners = new Set<() => void>();
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      window.addEventListener("storage", listener);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", listener);
      };
    },
    read(): T {
      try {
        return parse(localStorage.getItem(key));
      } catch {
        return fallback;
      }
    },
    write(value: T) {
      try {
        if (value === fallback) localStorage.removeItem(key);
        else localStorage.setItem(key, String(value));
      } catch {
        // localStorage gesperrt → Einstellung lässt sich nicht merken
      }
      listeners.forEach((l) => l());
    },
  };
}

const dayFilterSetting = localSetting<DayFilter>(DAY_FILTER_KEY, parseDayFilter, "all");
const columnModeSetting = localSetting<ColumnMode>(COLUMN_MODE_KEY, parseColumnMode, "readable");

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Hour height that fits the whole visible day into the viewport, within bounds. */
function useHourHeight(hours: number): number {
  const [height, setHeight] = useState(48);
  useEffect(() => {
    const update = () =>
      setHeight(Math.round(Math.min(Math.max((window.innerHeight - CHROME_HEIGHT) / hours, 40), 84)));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [hours]);
  return height;
}

/** Breite eines Elements (0 bis es gemessen ist); `dep` erneut messen, wenn das Element neu erscheint. */
function useElementWidth(ref: React.RefObject<HTMLElement | null>, dep: unknown): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, dep]);
  return width;
}

/** "YYYY-MM-DD" → lokale Mitternacht, null bei ungültiger Eingabe. */
function parseDayParam(value: string | undefined): Date | null {
  const match = value && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return isNaN(date.getTime()) ? null : date;
}

export default function CalendarView({ initialDay }: { initialDay?: string } = {}) {
  const { isFormOpen, openForm, closeForm, startHour, endHour } = useCalendarStore();
  const { members, vehicles, appointments, meals, schoolHolidays, isLoading } = useDataStore();

  const [moveError, setMoveError] = useState<string | null>(null);
  const now = useNow();
  // Nur der Tag zählt: ohne stabile Referenz würde jede Minute alles neu berechnet
  const todayMs = startOfDay(now).getTime();
  const today = useMemo(() => new Date(todayMs), [todayMs]);
  // null = follow today, so the wall tablet rolls over at midnight on its own
  const [pickedDay, setPickedDay] = useState<Date | null>(() => parseDayParam(initialDay));
  const heroDay = pickedDay ?? today;
  const isHeroToday = heroDay.getTime() === today.getTime();

  const [upcomingCount, setUpcomingCount] = useState(UPCOMING_BATCH);
  // Server-Snapshot "all", damit SSR und Hydration übereinstimmen
  const dayFilter = useSyncExternalStore(dayFilterSetting.subscribe, dayFilterSetting.read, () => "all" as const);
  function setDayFilter(filter: DayFilter) {
    setUpcomingCount(UPCOMING_BATCH);
    dayFilterSetting.write(filter);
  }
  const columnMode = useSyncExternalStore(
    columnModeSetting.subscribe,
    columnModeSetting.read,
    () => "readable" as const
  );
  const [mealEditDate, setMealEditDate] = useState<string | null>(null);
  const [mealEditType, setMealEditType] = useState<MealType | undefined>(undefined);
  /** Tapped dish: asks „Ändern“ or „Rezept anzeigen“ */
  const [mealTap, setMealTap] = useState<{ date: string; type: MealType } | null>(null);
  const [conflictsOpen, setConflictsOpen] = useState(false);
  /** Upcoming days shown as full timeline in place ("YYYY-MM-DD"), tied to the hero day + filter they were set for */
  const [expandedState, setExpandedState] = useState<{ forKey: string; keys: Set<string> } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const datePickerRef = useRef<HTMLInputElement>(null);
  const lastDragEnd = useRef(0);
  const keymap = useKeymap();

  const hourHeight = useHourHeight(endHour - startHour);

  const columns = useMemo<Column[]>(
    () => [...members, { id: ALL_COLUMN_ID, name: "Alle", color: ALL_COLUMN_COLOR }],
    [members]
  );

  // Days of the "Kommende Tage" list, already filtered by weekday
  const upcomingDayList = useMemo(
    () => upcomingDays(heroDay, upcomingCount, dayFilter, UPCOMING_MAX),
    [heroDay, upcomingCount, dayFilter]
  );

  // One range covers the hero day, the upcoming list and the conflict window
  const rangeStart = useMemo(() => addDays(heroDay < today ? heroDay : today, -1), [heroDay, today]);
  const rangeEnd = useMemo(() => {
    const last = upcomingDayList[upcomingDayList.length - 1] ?? heroDay;
    // + Lernzeit: der Strahl eines Tages zeigt auf Klassenarbeiten bis zu 7 Tage später
    const listEnd = addDays(last, 2 + STUDY_LEAD_DAYS);
    const conflictEnd = addDays(today, CONFLICT_WINDOW_DAYS + 1);
    return listEnd > conflictEnd ? listEnd : conflictEnd;
  }, [heroDay, today, upcomingDayList]);

  const occurrences = useMemo(
    () => expandAppointments(appointments, rangeStart, rangeEnd, schoolHolidays),
    [appointments, rangeStart, rangeEnd, schoolHolidays]
  );

  const guardianWarnings = useMemo(
    () => checkGuardianWarnings(members, occurrences, rangeStart, rangeEnd),
    [members, occurrences, rangeStart, rangeEnd]
  );

  const vehicleConflicts = useMemo(
    () =>
      findVehicleConflicts(
        occurrences.filter((o) => !o.appointment.is_all_day),
        rangeStart,
        rangeEnd
      ),
    [occurrences, rangeStart, rangeEnd]
  );

  const conflictKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const c of vehicleConflicts) {
      keys.add(c.a.key);
      keys.add(c.b.key);
    }
    return keys;
  }, [vehicleConflicts]);

  const upcomingConflicts = useMemo(() => {
    const windowEnd = addDays(today, CONFLICT_WINDOW_DAYS);
    const inWindow = (start: Date, end: Date) => start < windowEnd && end > today;
    const guardian = guardianWarnings.filter((w) => inWindow(w.startTime, w.endTime));
    const vehicle = vehicleConflicts.filter((c) => inWindow(c.start, c.start));
    return { guardian, vehicle, total: guardian.length + vehicle.length };
  }, [guardianWarnings, vehicleConflicts, today]);

  const heroData = useMemo(
    () => buildDayData(heroDay, occurrences, guardianWarnings),
    [heroDay, occurrences, guardianWarnings]
  );

  const upcomingData = useMemo(
    () => upcomingDayList.map((day) => buildDayData(day, occurrences, guardianWarnings)),
    [upcomingDayList, occurrences, guardianWarnings]
  );

  // Bar gutter on the right is as wide as the busiest day in view needs, so
  // member columns line up across hero, header and upcoming days.
  const sideSlots = useMemo(
    () =>
      Math.min(
        MAX_SIDE_BARS,
        Math.max(0, ...[heroData, ...upcomingData].map((d) => sideBarItems(d, schoolHolidays).length))
      ),
    [heroData, upcomingData, schoolHolidays]
  );

  // Lesbare Ansicht: Spalten bekommen eine Mindestbreite. Der Schalter erscheint nur,
  // wenn sie auf diesem Bildschirm tatsächlich nicht nebeneinander passen.
  const gridMinWidth = readableGridWidth(columns.length, sideSlots);
  const viewWidth = useElementWidth(scrollRef, isLoading);
  const columnsTooNarrow =
    viewWidth > 0 && viewWidth < gridMinWidth + (window.matchMedia("(min-width: 40rem)").matches ? 88 : 60);
  const readable = columnMode === "readable" && columnsTooNarrow;
  const readableStyle = readable ? { minWidth: `calc(${gridMinWidth}px + var(--cal-chrome))` } : undefined;
  const sideSlotStyle = readable
    ? ({ "--side-slot": `${READABLE_SIDE_SLOT_PX}px` } as React.CSSProperties)
    : undefined;

  const mealsByDate = useMemo(() => new Map(meals.map((m) => [m.date, m])), [meals]);

  // Grow the upcoming list as the sentinel scrolls into view
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setUpcomingCount((n) => Math.min(n + UPCOMING_BATCH, UPCOMING_MAX));
        }
      },
      { root: scrollRef.current, rootMargin: "600px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isLoading]);

  function showDay(day: Date) {
    const d = startOfDay(day);
    setPickedDay(d.getTime() === today.getTime() ? null : d);
    setUpcomingCount(UPCOMING_BATCH);
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }

  function showDateStr(dateStr: string) {
    const [y, m, d] = dateStr.split("-").map(Number);
    showDay(new Date(y, m - 1, d));
  }

  function openOccurrence(occ: AppointmentOccurrence) {
    // A drag ends with a click on the dropped block — don't open the form then
    if (Date.now() - lastDragEnd.current < 300) return;
    openForm({ appointmentId: occ.appointment.id, occurrenceStart: occ.occurrenceStart });
  }

  function newAt(day: Date, columnId: string) {
    const start = new Date(day);
    start.setHours(Math.min(Math.max(9, startHour), endHour - 1), 0, 0, 0);
    openForm({ date: start, memberId: columnId });
  }

  function newAppointmentOnHeroDay() {
    openForm({ date: isHeroToday ? undefined : heroDay });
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

  // Tastatur-Shortcuts dieser Ansicht; "Neuer Termin" überlagert die globale Aktion
  useShortcut("newAppointment", newAppointmentOnHeroDay);
  useShortcut("newEvent", () => openForm({ date: heroDay, memberId: EVENTS_COLUMN_ID }));
  useShortcut("today", () => showDay(today));
  useShortcut("prevDay", () => showDay(addDays(heroDay, -1)));
  useShortcut("nextDay", () => showDay(addDays(heroDay, 1)));
  useShortcut("pickDate", openDatePicker);
  useShortcut("editMeal", () => setMealEditDate(localDateStr(heroDay)));

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 300, tolerance: 8 } })
  );

  async function handleDragEnd(event: DragEndEvent) {
    lastDragEnd.current = Date.now();
    const occ = event.active.data.current as AppointmentOccurrence | undefined;
    if (!occ) return;
    const overColumn = (event.over?.data.current as { columnId?: string } | undefined)?.columnId;
    const shiftMin = snapShiftMin(event.delta.y, hourHeight);
    // Column "Alle" hands the appointment to the whole family
    const allFamily = overColumn === ALL_COLUMN_ID;
    const ownerId = overColumn && !allFamily ? overColumn : null;
    const ownerUnchanged = allFamily
      ? occ.appointment.is_all_family
      : ownerId === null || (ownerId === occ.appointment.owner_id && !occ.appointment.is_all_family);
    if (shiftMin === 0 && ownerUnchanged) return;

    const newStart = new Date(occ.occurrenceStart.getTime() + shiftMin * 60000);
    const newEnd = new Date(occ.occurrenceEnd.getTime() + shiftMin * 60000);
    // Same path as the context menu: a member column ends "all family"
    // and drops the new owner from the participants
    const result = await moveOccurrence(
      occ.appointment,
      occ.occurrenceStart,
      { start: newStart, end: newEnd, ownerId, allFamily },
      "single"
    );
    setMoveError(result.ok ? null : result.error);
  }

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--primary)]" />
      </div>
    );
  }

  const heroKey = localDateStr(heroDay);
  // Neuer Hero-Tag (Start, Datumswahl, Mitternacht) oder Filter → die nächsten Tage wieder aufklappen
  const expandKey = `${heroKey}|${dayFilter}`;
  const expandedKeys =
    expandedState?.forKey === expandKey
      ? expandedState.keys
      : new Set(upcomingDayList.slice(0, DEFAULT_EXPANDED_DAYS).map(localDateStr));
  function toggleExpanded(key: string) {
    const keys = new Set(expandedKeys);
    if (!keys.delete(key)) keys.add(key);
    setExpandedState({ forKey: expandKey, keys });
  }

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd} onDragCancel={() => (lastDragEnd.current = Date.now())}>
      <AppointmentMenuProvider>
      <div
        ref={scrollRef}
        className={`h-full overflow-y-auto [container-type:inline-size] ${
          readable ? "cal-readable overflow-x-auto" : "overflow-x-hidden"
        }`}
        style={sideSlotStyle}
      >
        {/* Sticky top: date, navigation, conflicts, column names */}
        <div className="sticky top-0 z-40 bg-[var(--background)]/95 backdrop-blur px-2 sm:px-4 pt-3" style={readableStyle}>
          {moveError && (
            <div
              role="alert"
              className="cal-pin mb-2 flex items-center justify-between rounded-md border border-[var(--destructive)] px-3 py-1.5 text-sm text-[var(--destructive)]"
            >
              {moveError}
              <button type="button" onClick={() => setMoveError(null)} aria-label="Meldung schließen">
                ×
              </button>
            </div>
          )}
          {/* pr-11 leaves room for the floating theme toggle */}
          <div className="cal-pin flex items-center gap-2 pr-11">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-[var(--muted-foreground)]">
                {heroDay.toLocaleDateString("de-DE", { weekday: "long" })}
                <span className="normal-case tracking-normal">· KW {getISOWeek(heroDay)}</span>
                {isHeroToday && (
                  <button
                    type="button"
                    onClick={() => showDay(today)}
                    title={withShortcutHint("Zu heute springen", keymap.today)}
                    className="cursor-pointer rounded-full bg-[var(--primary)] px-2 py-0.5 text-[10px] text-[var(--primary-foreground)] hover:opacity-90"
                  >
                    Heute
                  </button>
                )}
              </div>
              <h1 className="truncate text-2xl sm:text-3xl font-bold tracking-tight">
                {heroDay.toLocaleDateString("de-DE", { day: "numeric", month: "long" })}
                {isHeroToday && (
                  <span
                    suppressHydrationWarning
                    className="ml-3 text-lg sm:text-xl font-medium text-[var(--muted-foreground)] tabular"
                  >
                    {formatTime(now)}
                  </span>
                )}
              </h1>
            </div>

            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" onClick={() => showDay(addDays(heroDay, -1))} title={withShortcutHint("Vorheriger Tag", keymap.prevDay)}>
                <ChevronLeft className="w-5 h-5" />
              </Button>
              {!isHeroToday && (
                <Button variant="secondary" size="sm" onClick={() => showDay(today)} title={withShortcutHint("Zu heute springen", keymap.today)}>
                  Heute
                </Button>
              )}
              <Button variant="ghost" size="icon" onClick={() => showDay(addDays(heroDay, 1))} title={withShortcutHint("Nächster Tag", keymap.nextDay)}>
                <ChevronRight className="w-5 h-5" />
              </Button>
              {/* overflow-hidden + w-full: iOS Safari dehnt ein absolut positioniertes Datumsfeld
                  nicht per inset-0, sondern gibt ihm seine Eigenbreite — das unsichtbare Feld lag
                  dann über dem „+ Termin“-Button und öffnete beim Tippen die Datumsauswahl. */}
              <label className="relative inline-flex h-9 w-9 cursor-pointer items-center justify-center overflow-hidden rounded-lg hover:bg-[var(--accent)]" title={withShortcutHint("Datum wählen", keymap.pickDate)}>
                <CalendarDays className="w-5 h-5" />
                <input
                  ref={datePickerRef}
                  type="date"
                  value={heroKey}
                  aria-label="Datum wählen"
                  className="absolute inset-0 h-full w-full min-w-0 cursor-pointer appearance-none opacity-0"
                  onChange={(e) => e.target.value && showDateStr(e.target.value)}
                />
              </label>
              <Button className="ml-1 gap-1" onClick={newAppointmentOnHeroDay} title={withShortcutHint("Neuer Termin", keymap.newAppointment)}>
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Termin</span>
              </Button>
            </div>
          </div>

          {(upcomingConflicts.total > 0 || columnsTooNarrow) && (
            <div className="cal-pin mt-3 flex items-start gap-2">
            {upcomingConflicts.total > 0 && (
              <div className="min-w-0 flex-1 rounded-xl border border-[var(--warning)]/50 bg-[var(--warning)]/10">
                <button
                  type="button"
                  onClick={() => setConflictsOpen((o) => !o)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-[var(--warning)]"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span className="flex-1">
                    {[
                      upcomingConflicts.guardian.length > 0 &&
                        `${upcomingConflicts.guardian.length} Aufsichtslücke${upcomingConflicts.guardian.length === 1 ? "" : "n"}`,
                      upcomingConflicts.vehicle.length > 0 &&
                        `${upcomingConflicts.vehicle.length} Fahrzeugkonflikt${upcomingConflicts.vehicle.length === 1 ? "" : "e"}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    <span className="font-normal opacity-80"> · nächste {CONFLICT_WINDOW_DAYS} Tage</span>
                  </span>
                  <ChevronDown className={`w-4 h-4 transition-transform ${conflictsOpen ? "rotate-180" : ""}`} />
                </button>
                {conflictsOpen && (
                  <div className="max-h-48 space-y-0.5 overflow-y-auto px-2 pb-2">
                    {upcomingConflicts.guardian.map((w) => (
                      <button
                        key={`gw-${w.memberId}-${w.startTime.getTime()}`}
                        type="button"
                        onClick={() => showDay(w.startTime)}
                        className="block w-full rounded-lg px-2 py-1 text-left text-sm hover:bg-[var(--warning)]/15"
                      >
                        <span className="text-[var(--muted-foreground)] tabular">
                          {formatDate(w.startTime)} {formatTime(w.startTime)}–{formatTime(w.endTime)}
                        </span>{" "}
                        · <span className="font-medium">{w.memberName}</span> ohne Aufsicht
                      </button>
                    ))}
                    {upcomingConflicts.vehicle.map((c) => {
                      const vehicle = vehicles.find((v) => v.id === c.vehicleId);
                      return (
                        <button
                          key={`vc-${c.a.key}-${c.b.key}`}
                          type="button"
                          onClick={() => showDay(c.start)}
                          className="block w-full rounded-lg px-2 py-1 text-left text-sm hover:bg-[var(--warning)]/15"
                        >
                          <span className="text-[var(--muted-foreground)] tabular">{formatDate(c.start)}</span> ·{" "}
                          <span className="font-medium">
                            {vehicle ? `${vehicle.icon_emoji} ${vehicle.name}` : "Fahrzeug"}
                          </span>{" "}
                          doppelt: „{c.a.appointment.title}“ / „{c.b.appointment.title}“
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
              {columnsTooNarrow && (
                <button
                  type="button"
                  onClick={() => columnModeSetting.write(columnMode === "readable" ? "compact" : "readable")}
                  aria-pressed={columnMode === "compact"}
                  title={columnMode === "readable" ? "Kompakte Spalten (alles auf einen Blick)" : "Breitere Spalten (besser lesbar)"}
                  aria-label={columnMode === "readable" ? "Kompakte Spalten" : "Breitere Spalten"}
                  className="ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--muted-foreground)] hover:bg-[var(--accent)] hover:text-[var(--foreground)]"
                >
                  {columnMode === "readable" ? <FoldHorizontal className="w-4 h-4" /> : <UnfoldHorizontal className="w-4 h-4" />}
                </button>
              )}
            </div>
          )}

          {/* Column names */}
          <div className="mt-3 flex pb-2">
            <div className={`${TIME_GUTTER} cal-gutter shrink-0`} />
            <div className="flex flex-1 gap-1 min-w-0">
              {columns.map((col) => (
                <div
                  key={col.id}
                  className="flex-1 min-w-0 truncate rounded-lg px-1 py-1.5 text-center text-xs sm:text-sm font-semibold"
                  style={{ backgroundColor: col.color, color: readableTextColor(col.color) }}
                >
                  {col.name}
                </div>
              ))}
            </div>
            <SideGutter slots={sideSlots} />
          </div>
        </div>

        <div className="px-2 sm:px-4 pb-8" style={readableStyle}>
          {/* Hero day */}
          <div className="cal-pin mb-2 pl-11 sm:pl-14">
            <DayBanner
              data={heroData}
              onOpen={openOccurrence}
              onAddEvent={() => openForm({ date: heroDay, memberId: EVENTS_COLUMN_ID })}
            />
          </div>
          <div className="pt-2">
            <TodoDueStrip day={heroDay} columns={columns} sideSlots={sideSlots} />
            <DayTimeline
              data={heroData}
              columns={columns}
              startHour={startHour}
              endHour={endHour}
              hourHeight={hourHeight}
              now={now}
              conflictKeys={conflictKeys}
              sideSlots={sideSlots}
              onSlotClick={(start, columnId) => openForm({ date: start, memberId: columnId })}
              onOpen={openOccurrence}
            />
          </div>
          <div className="cal-pin mt-3 pl-11 sm:pl-14">
            <MealsStrip
              meal={mealsByDate.get(heroKey)}
              onEdit={() => setMealEditDate(heroKey)}
              onDish={(type) => setMealTap({ date: heroKey, type })}
            />
          </div>

          {/* Coming days */}
          <div className="cal-pin mt-8 mb-1 flex items-center justify-between gap-2 px-1">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
              Kommende Tage
            </h2>
            <Select value={String(dayFilter)} onValueChange={(v) => setDayFilter(parseDayFilter(v))}>
              <SelectTrigger
                aria-label="Kommende Tage filtern"
                className={`h-8 w-auto gap-2 text-xs ${dayFilter !== "all" ? "border-[var(--primary)] text-[var(--primary)]" : ""}`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                {DAY_FILTER_OPTIONS.map((o) => (
                  <SelectItem key={String(o.value)} value={String(o.value)}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {upcomingData.map((data) => {
            const key = localDateStr(data.day);
            const expanded = expandedKeys.has(key);
            return (
              <UpcomingDay
                key={key}
                data={data}
                columns={columns}
                meal={mealsByDate.get(key)}
                conflictKeys={conflictKeys}
                sideSlots={sideSlots}
                expanded={expanded}
                timeline={
                  expanded && (
                    <>
                      <TodoDueStrip day={data.day} columns={columns} sideSlots={sideSlots} />
                      <DayTimeline
                        data={data}
                        columns={columns}
                        startHour={startHour}
                        endHour={endHour}
                        hourHeight={hourHeight}
                        now={now}
                        conflictKeys={conflictKeys}
                        sideSlots={sideSlots}
                        onSlotClick={(start, columnId) => openForm({ date: start, memberId: columnId })}
                        onOpen={openOccurrence}
                      />
                    </>
                  )
                }
                onToggle={() => toggleExpanded(key)}
                onOpen={openOccurrence}
                onCellClick={(columnId) => newAt(data.day, columnId)}
                onEditMeal={() => setMealEditDate(key)}
                onDish={(type) => setMealTap({ date: key, type })}
              />
            );
          })}
          <div ref={sentinelRef} className="h-8" />
        </div>
      </div>

      {isFormOpen && <AppointmentForm onClose={closeForm} />}
      {mealEditDate && (
        <MealEditDialog
          date={mealEditDate}
          meal={mealsByDate.get(mealEditDate) ?? null}
          initialType={mealEditType}
          onClose={() => {
            setMealEditDate(null);
            setMealEditType(undefined);
          }}
        />
      )}
      {mealTap && (
        <MealDishDialog
          date={mealTap.date}
          type={mealTap.type}
          meal={mealsByDate.get(mealTap.date)}
          onEdit={() => {
            setMealEditType(mealTap.type);
            setMealEditDate(mealTap.date);
            setMealTap(null);
          }}
          onClose={() => setMealTap(null)}
        />
      )}
      </AppointmentMenuProvider>
    </DndContext>
  );
}
