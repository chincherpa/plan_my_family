"use client";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** Je Mitglied: ist ein CallMeBot-Key hinterlegt? (RPC callmebot_key_status, Migration 031) */
export function useCallmebotKeyStatus() {
  const [status, setStatus] = useState<Record<string, boolean> | null>(null);

  const reload = useCallback(async () => {
    const { data, error } = await createClient().rpc("callmebot_key_status");
    if (error) {
      console.error("CallMeBot-Status konnte nicht geladen werden.", error);
      return;
    }
    setStatus((data ?? {}) as Record<string, boolean>);
  }, []);

  useEffect(() => {
    let cancelled = false;
    createClient()
      .rpc("callmebot_key_status")
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) console.error("CallMeBot-Status konnte nicht geladen werden.", error);
        else setStatus((data ?? {}) as Record<string, boolean>);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { status, setStatus, reload };
}

/** API-Key eines Mitglieds setzen (null löscht ihn). */
export async function setCallmebotKey(memberId: string, apiKey: string | null): Promise<string | null> {
  const { data, error } = await createClient().rpc("callmebot_set_api_key", { member: memberId, api_key: apiKey });
  const payload = data as { error?: string } | null;
  if (error || !payload || payload.error) {
    console.error("CallMeBot-Key konnte nicht gespeichert werden.", error ?? payload?.error);
    return payload?.error === "invalid_key" ? "Ungültiger API-Key." : "API-Key konnte nicht gespeichert werden.";
  }
  return null;
}
