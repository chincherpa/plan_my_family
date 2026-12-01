"use client";
import { useTodoViewStore } from "@/lib/store/todoViewStore";

/**
 * Konfetti nach dem Abhaken eines Todos — abschaltbar in den Einstellungen
 * (pro Gerät). Die Systemeinstellung „Bewegung reduzieren“ wird bewusst nicht
 * berücksichtigt — sie ist auf vielen Geräten an, ohne dass man es weiß, und
 * der Schalter in den Einstellungen reicht. Die Bibliothek wird erst beim
 * ersten Abhaken nachgeladen.
 */
export function celebrate(): void {
  if (typeof window === "undefined" || !useTodoViewStore.getState().confettiEnabled) return;
  import("canvas-confetti")
    .then(({ default: confetti }) => {
      const base = { particleCount: 80, spread: 70, startVelocity: 45 };
      confetti({ ...base, angle: 60, origin: { x: 0, y: 0.8 } });
      confetti({ ...base, angle: 120, origin: { x: 1, y: 0.8 } });
    })
    .catch((e) => {
      // Nur Deko — das Abhaken selbst ist schon gespeichert
      console.warn("Konfetti konnte nicht geladen werden", e);
    });
}
