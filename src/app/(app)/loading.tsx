/**
 * Sofortiger Lade-Zustand beim Seitenwechsel innerhalb der App.
 * Ohne diese Datei kann Next.js dynamische Seiten nicht vorab laden und
 * wartet nach dem Klick auf die komplette Server-Antwort, bevor sich etwas tut.
 */
export default function AppLoading() {
  return (
    <div className="flex h-full items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--primary)]" />
    </div>
  );
}
