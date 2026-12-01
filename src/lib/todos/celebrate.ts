"use client";
import { useTodoViewStore } from "@/lib/store/todoViewStore";

/**
 * Konfetti nach dem Abhaken eines Todos — abschaltbar in den Einstellungen
 * (pro Gerät). Bei „Bewegung reduzieren“ im System bleibt es aus. Die
 * Bibliothek wird erst beim ersten Abhaken nachgeladen.
 */
export function celebrate(): void {
  if (typeof window === "undefined" || !useTodoViewStore.getState().confettiEnabled) return;
  import("canvas-confetti")
    .then(({ default: confetti }) => {
      const base = { particleCount: 80, spread: 70, startVelocity: 45, disableForReducedMotion: true };
      confetti({ ...base, angle: 60, origin: { x: 0, y: 0.8 } });
      confetti({ ...base, angle: 120, origin: { x: 1, y: 0.8 } });
    })
    .catch(() => {
      // Nur Deko — wenn das Nachladen scheitert, passiert einfach nichts
    });
}
