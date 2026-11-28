"use client";
import { Check, UserPlus } from "lucide-react";
import { useDataStore } from "@/lib/store/dataStore";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn, hexToRgba } from "@/lib/utils";

/**
 * Optionale Bearbeiter eines Unterpunkts, beliebig viele. Ohne Auswahl nur ein
 * dezentes „Person hinzufügen“-Symbol; mit Auswahl die Namen als Chips.
 */
export default function MultiAssigneeSelect({
  value,
  onChange,
}: {
  value: string[];
  onChange: (memberIds: string[]) => void;
}) {
  const members = useDataStore((s) => s.members);
  // Unbekannte IDs (gelöschtes Mitglied) ignorieren; Reihenfolge wie in der Familie
  const selected = members.filter((m) => value.includes(m.id));

  function toggle(id: string) {
    const next = value.includes(id) ? value.filter((v) => v !== id) : [...value, id];
    onChange(members.filter((m) => next.includes(m.id)).map((m) => m.id));
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "flex min-w-0 shrink-0 items-center gap-1 rounded-full",
            selected.length === 0 && "text-[var(--muted-foreground)] hover:text-[var(--foreground)] md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
          )}
          title={selected.length ? `Bearbeiter: ${selected.map((m) => m.name).join(", ")}` : "Bearbeiter hinzufügen"}
          aria-label={selected.length ? `Bearbeiter: ${selected.map((m) => m.name).join(", ")}` : "Bearbeiter hinzufügen"}
        >
          {selected.length === 0 ? (
            <UserPlus className="h-3.5 w-3.5" />
          ) : (
            selected.map((m) => (
              <span
                key={m.id}
                className="max-w-20 truncate rounded-full px-1.5 py-px text-[11px] font-semibold"
                style={{ backgroundColor: hexToRgba(m.color, 0.2), boxShadow: `inset 0 0 0 1px ${hexToRgba(m.color, 0.5)}` }}
              >
                {m.name}
              </span>
            ))
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-48 p-1">
        <p className="px-2 pb-1 pt-1.5 text-xs font-medium text-[var(--muted-foreground)]">Bearbeiter (optional)</p>
        {members.map((m) => {
          const active = value.includes(m.id);
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => toggle(m.id)}
              aria-pressed={active}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-[var(--accent)]"
            >
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: m.color }} />
              <span className="flex-1 truncate">{m.name}</span>
              {active && <Check className="h-4 w-4" />}
            </button>
          );
        })}
        {value.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="mt-1 w-full rounded-md border-t border-[var(--border)] px-2 py-1.5 text-left text-xs text-[var(--muted-foreground)] hover:bg-[var(--accent)]"
          >
            Niemand
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
