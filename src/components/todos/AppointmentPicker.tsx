"use client";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { useDataStore } from "@/lib/store/dataStore";
import { expandAppointments, type AppointmentOccurrence } from "@/lib/utils/recurrence";
import { formatTime, localDateStr, startOfDay } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ALL_COLUMN_COLOR, EVENT_COLOR } from "@/components/calendar/model";

const DAY_MS = 86_400_000;
const PAST_DAYS = 7;
const FUTURE_DAYS = 180;

/** Termin auswählen, mit dem ein Todo verknüpft wird (eine Woche zurück bis ein halbes Jahr voraus). */
export default function AppointmentPicker({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (occ: AppointmentOccurrence) => void;
}) {
  const { appointments, schoolHolidays, members } = useDataStore();
  const [query, setQuery] = useState("");

  const days = useMemo(() => {
    if (!open) return [];
    const today = startOfDay(new Date());
    const occurrences = expandAppointments(
      appointments,
      new Date(today.getTime() - PAST_DAYS * DAY_MS),
      new Date(today.getTime() + FUTURE_DAYS * DAY_MS),
      schoolHolidays
    ).sort((a, b) => a.occurrenceStart.getTime() - b.occurrenceStart.getTime());
    const q = query.trim().toLowerCase();
    const byDay = new Map<string, AppointmentOccurrence[]>();
    for (const occ of occurrences) {
      if (q && !occ.appointment.title.toLowerCase().includes(q)) continue;
      const key = localDateStr(occ.occurrenceStart);
      const list = byDay.get(key) ?? [];
      list.push(occ);
      byDay.set(key, list);
    }
    return [...byDay.entries()];
  }, [open, appointments, schoolHolidays, query]);

  function colorOf(occ: AppointmentOccurrence) {
    const appt = occ.appointment;
    if (appt.is_event) return EVENT_COLOR;
    if (appt.is_all_family) return ALL_COLUMN_COLOR;
    return members.find((m) => m.id === appt.owner_id)?.color ?? ALL_COLUMN_COLOR;
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Termin verknüpfen</DialogTitle>
        </DialogHeader>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Termin suchen …"
            className="pl-8"
            autoFocus
          />
        </div>
        <div className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2">
          {days.length === 0 && (
            <p className="py-8 text-center text-sm text-[var(--muted-foreground)]">Keine Termine gefunden.</p>
          )}
          {days.map(([key, occs]) => (
            <div key={key} className="py-1.5">
              <p className="sticky top-0 bg-[var(--card)] py-1 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                {occs[0].occurrenceStart.toLocaleDateString("de-DE", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                })}
              </p>
              {occs.map((occ) => (
                <button
                  key={occ.key}
                  type="button"
                  onClick={() => {
                    onPick(occ);
                    onOpenChange(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-[var(--accent)]"
                >
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: colorOf(occ) }} />
                  <span className="w-24 shrink-0 text-xs tabular text-[var(--muted-foreground)]">
                    {occ.appointment.is_all_day
                      ? "Ganztägig"
                      : `${formatTime(occ.occurrenceStart)}–${formatTime(occ.occurrenceEnd)}`}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium">{occ.appointment.title}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
