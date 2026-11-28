"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { appendTips } from "@/lib/appointments/tips";
import { cn } from "@/lib/utils";

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "list"; tips: string[]; selected: Set<number> }
  | { kind: "empty" }
  | { kind: "error"; message: string };

async function fetchTips(body: { title: string; notes?: string; person?: string }): Promise<State> {
  try {
    const res = await fetch("/api/appointments/tips", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { kind: "error", message: data.message ?? "Tipps konnten nicht geladen werden." };
    const tips = (data.tips ?? []) as string[];
    return tips.length > 0 ? { kind: "list", tips, selected: new Set() } : { kind: "empty" };
  } catch {
    return { kind: "error", message: "Keine Verbindung zum Server." };
  }
}

/**
 * Tipps des Assistenten zu einem Termin („Versichertenkarte mitnehmen“). Angehakte
 * Punkte werden mit „Übernehmen“ an die Notizen angehängt – nichts passiert ungefragt.
 * `auto`: beim Einblenden direkt laden (Vorschau der Spracheingabe), sonst per Button.
 */
export default function AppointmentTips({
  title,
  notes,
  person,
  onApply,
  auto = false,
  className,
}: {
  title: string;
  notes: string;
  person?: string | null;
  onApply: (notes: string) => void;
  auto?: boolean;
  className?: string;
}) {
  const [state, setState] = useState<State>(auto && title.trim() ? { kind: "loading" } : { kind: "idle" });
  const requestId = useRef(0);

  function request() {
    const id = ++requestId.current;
    setState({ kind: "loading" });
    fetchTips({ title: title.trim(), notes, person: person ?? undefined }).then((s) => {
      if (id === requestId.current) setState(s);
    });
  }

  useEffect(() => {
    if (!auto || !title.trim()) return;
    let cancelled = false;
    const id = ++requestId.current;
    fetchTips({ title: title.trim(), notes, person: person ?? undefined }).then((s) => {
      if (!cancelled && id === requestId.current) setState(s);
    });
    return () => {
      cancelled = true;
    };
    // Nur beim Einblenden
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function close() {
    requestId.current++;
    setState({ kind: "idle" });
  }

  if (state.kind === "idle") {
    if (auto) return null;
    return (
      <button
        type="button"
        onClick={request}
        disabled={!title.trim()}
        title={title.trim() ? "Was sollte man an diesen Termin denken?" : "Erst einen Titel eingeben"}
        className={cn(
          "flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-[var(--primary)] hover:bg-[var(--primary)]/10 disabled:opacity-40",
          className
        )}
      >
        <Sparkles className="h-3.5 w-3.5" />
        Tipps
      </button>
    );
  }

  return (
    <div className={cn("w-full space-y-2 rounded-lg border border-[var(--primary)]/30 bg-[var(--primary)]/5 p-3", className)}>
      <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--primary)]">
        <Sparkles className="h-3.5 w-3.5" />
        Tipps vom Assistenten
        <button
          type="button"
          onClick={close}
          aria-label="Tipps schließen"
          className="ml-auto rounded p-0.5 text-[var(--muted-foreground)] hover:bg-[var(--accent)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {state.kind === "loading" && (
        <p className="flex items-center gap-2 text-sm text-[var(--muted-foreground)]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Überlege, woran man denken sollte …
        </p>
      )}
      {state.kind === "empty" && (
        <p className="text-sm text-[var(--muted-foreground)]">Für diesen Termin gibt es nichts Besonderes zu beachten.</p>
      )}
      {state.kind === "error" && (
        <p className="text-sm text-[var(--destructive)]">
          {state.message}{" "}
          {!auto && (
            <button type="button" onClick={request} className="underline">
              Nochmal
            </button>
          )}
        </p>
      )}
      {state.kind === "list" && (
        <>
          <ul className="space-y-1.5">
            {state.tips.map((tip, i) => {
              const checked = state.selected.has(i);
              const toggle = () => {
                const selected = new Set(state.selected);
                if (checked) selected.delete(i);
                else selected.add(i);
                setState({ ...state, selected });
              };
              return (
                <li key={tip} className="flex items-center gap-2">
                  <Checkbox checked={checked} onCheckedChange={toggle} aria-label={tip} />
                  <button type="button" onClick={toggle} className="text-left text-sm">
                    {tip}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setState({ ...state, selected: new Set(state.tips.map((_, i) => i)) })}
            >
              Alle
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={state.selected.size === 0}
              onClick={() => {
                onApply(appendTips(notes, state.tips.filter((_, i) => state.selected.has(i))));
                close();
              }}
            >
              {state.selected.size > 0 ? `${state.selected.size} in Notizen übernehmen` : "In Notizen übernehmen"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
