"use client";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const REFETCH_DEBOUNCE_MS = 250;
let channelCount = 0;

/**
 * Tabelle, die nur einzelne Seiten brauchen: lädt beim Öffnen und bei jeder
 * Realtime-Änderung neu, mit eigenem Kanal. Fehlt die Tabelle (Migration noch
 * nicht angewendet), ist nur diese Seite betroffen, nicht die ganze App.
 *
 * `load` muss stabil sein (Funktion auf Modulebene) und bei Fehlern eine Error
 * mit anzeigbarer Meldung werfen.
 */
export function useLiveTable<T extends { id: string }>(table: string, load: () => Promise<T[]>) {
  const [rows, setRows] = useState<T[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    let version = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function refresh() {
      const request = ++version;
      try {
        const data = await load();
        if (!isMounted || request !== version) return;
        setRows(data);
        setError(null);
        setLoaded(true);
      } catch (e) {
        if (isMounted && request === version) {
          setError(e instanceof Error ? e.message : "Daten konnten nicht geladen werden.");
        }
      }
    }
    refresh();

    const supabase = createClient();
    // Eindeutiger Name: Beim Seitenwechsel kann der alte Kanal noch schließen.
    const channel = supabase
      .channel(`${table}-${++channelCount}`)
      .on("postgres_changes", { event: "*", schema: "public", table }, () => {
        clearTimeout(timer);
        timer = setTimeout(refresh, REFETCH_DEBOUNCE_MS);
      })
      .subscribe();

    return () => {
      isMounted = false;
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [table, load]);

  const upsert = useCallback((row: T) => setRows((list) => [...list.filter((r) => r.id !== row.id), row]), []);
  const remove = useCallback((id: string) => setRows((list) => list.filter((r) => r.id !== id)), []);

  return { rows, loaded, error, upsert, remove };
}
