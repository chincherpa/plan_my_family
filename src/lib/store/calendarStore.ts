import { create } from "zustand";

export type CalendarView = "week" | "day";

/** Vorbelegung für einen neuen Termin, z. B. aus einem Gutschein. */
export interface AppointmentPrefill {
  title: string;
  notes: string;
  ownerId: string | null;
  isAllFamily: boolean;
  /** Ohne den Inhaber, außer bei „Alle“ */
  participantIds: string[];
}

interface CalendarState {
  view: CalendarView;
  focusedDate: Date;
  selectedAppointmentId: string | null;
  isFormOpen: boolean;
  formInitialDate: Date | null;
  formMemberId: string | null;
  /** Start of the clicked occurrence — needed for "edit only this occurrence" */
  formOccurrenceStart: Date | null;
  formPrefill: AppointmentPrefill | null;
  startHour: number;
  endHour: number;

  setView: (view: CalendarView) => void;
  setFocusedDate: (date: Date) => void;
  goToPrev: () => void;
  goToNext: () => void;
  goToToday: () => void;
  openForm: (opts?: {
    date?: Date;
    memberId?: string;
    appointmentId?: string;
    occurrenceStart?: Date;
    prefill?: AppointmentPrefill;
  }) => void;
  closeForm: () => void;
  setTimeRange: (startHour: number, endHour: number) => void;
}

export const useCalendarStore = create<CalendarState>((set, get) => ({
  view: "week",
  focusedDate: new Date(),
  selectedAppointmentId: null,
  isFormOpen: false,
  formInitialDate: null,
  formMemberId: null,
  formOccurrenceStart: null,
  formPrefill: null,
  startHour: 0,
  endHour: 24,

  setView: (view) => set({ view }),
  setFocusedDate: (date) => set({ focusedDate: date }),

  goToPrev: () => {
    const { focusedDate, view } = get();
    const d = new Date(focusedDate);
    if (view === "week") d.setDate(d.getDate() - 7);
    else d.setDate(d.getDate() - 1);
    set({ focusedDate: d });
  },

  goToNext: () => {
    const { focusedDate, view } = get();
    const d = new Date(focusedDate);
    if (view === "week") d.setDate(d.getDate() + 7);
    else d.setDate(d.getDate() + 1);
    set({ focusedDate: d });
  },

  goToToday: () => set({ focusedDate: new Date() }),

  setTimeRange: (startHour, endHour) => {
    if (startHour < endHour && startHour >= 0 && endHour <= 24) {
      set({ startHour, endHour });
    }
  },

  openForm: (opts) =>
    set({
      isFormOpen: true,
      formInitialDate: opts?.date ?? null,
      formMemberId: opts?.memberId ?? null,
      formOccurrenceStart: opts?.occurrenceStart ?? null,
      formPrefill: opts?.prefill ?? null,
      selectedAppointmentId: opts?.appointmentId ?? null,
    }),

  closeForm: () =>
    set({
      isFormOpen: false,
      formInitialDate: null,
      formMemberId: null,
      formOccurrenceStart: null,
      formPrefill: null,
      selectedAppointmentId: null,
    }),
}));
