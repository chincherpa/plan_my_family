/**
 * Supabase liefert pro Anfrage höchstens „Max rows“ Zeilen (Standard 1000) und
 * schneidet den Rest ohne Fehler ab. Darf nicht größer sein als diese Einstellung.
 */
export const PAGE_SIZE = 1000;

type Page<T, E> = { data: T[] | null; error: E | null };

/**
 * Lädt alle Zeilen seitenweise. `page` bekommt den Bereich für `.range()` und
 * muss eindeutig sortieren (z. B. `.order("id")`), sonst können zwischen den
 * Seiten Zeilen fehlen oder doppelt kommen. Beim ersten Fehler wird abgebrochen.
 */
export async function fetchAll<T, E>(
  page: (from: number, to: number) => PromiseLike<Page<T, E>>
): Promise<Page<T, E>> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) return { data: null, error };
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return { data: rows, error: null };
  }
}
