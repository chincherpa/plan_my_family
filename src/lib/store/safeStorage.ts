import type { StateStorage } from "zustand/middleware";

/** localStorage kann fehlen oder werfen (privater Modus, gesperrte Website-Daten). */
export const safeLocalStorage: StateStorage = {
  getItem: (name) => {
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      localStorage.setItem(name, value);
    } catch {
      // nicht speicherbar — Einstellung gilt dann nur bis zum Neuladen
    }
  },
  removeItem: (name) => {
    try {
      localStorage.removeItem(name);
    } catch {
      // ignorieren
    }
  },
};
