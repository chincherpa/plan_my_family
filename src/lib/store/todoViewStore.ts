import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { TodoGroupBy, TodoSort } from "@/lib/todos/logic";

/**
 * Ansicht der Todos (Sortierung, Gruppierung) — gilt für die Todo-Seite und
 * das Dashboard und wird pro Gerät im Browser gemerkt.
 */
interface TodoViewState {
  sort: TodoSort;
  groupingEnabled: boolean;
  groupBy: TodoGroupBy;
  /** Konfetti beim Abhaken eines Todos */
  confettiEnabled: boolean;
  setSort: (sort: TodoSort) => void;
  setGroupingEnabled: (enabled: boolean) => void;
  setGroupBy: (groupBy: TodoGroupBy) => void;
  setConfettiEnabled: (enabled: boolean) => void;
}

/** localStorage kann fehlen oder werfen (privater Modus, gesperrte Website-Daten). */
const safeStorage = createJSONStorage(() => ({
  getItem: (name: string) => {
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name: string, value: string) => {
    try {
      localStorage.setItem(name, value);
    } catch {
      // nicht speicherbar — Einstellung gilt dann nur bis zum Neuladen
    }
  },
  removeItem: (name: string) => {
    try {
      localStorage.removeItem(name);
    } catch {
      // ignorieren
    }
  },
}));

export const useTodoViewStore = create<TodoViewState>()(
  persist(
    (set) => ({
      sort: "priority",
      groupingEnabled: true,
      groupBy: "due",
      confettiEnabled: true,
      setSort: (sort) => set({ sort }),
      setGroupingEnabled: (groupingEnabled) => set({ groupingEnabled }),
      setGroupBy: (groupBy) => set({ groupBy }),
      setConfettiEnabled: (confettiEnabled) => set({ confettiEnabled }),
    }),
    {
      name: "todo-view",
      storage: safeStorage,
      partialize: ({ sort, groupingEnabled, groupBy, confettiEnabled }) => ({
        sort,
        groupingEnabled,
        groupBy,
        confettiEnabled,
      }),
      // Erst nach dem Mounten laden, sonst weicht das erste Rendern vom Server ab
      skipHydration: true,
    }
  )
);
