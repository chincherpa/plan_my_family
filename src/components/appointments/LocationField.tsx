"use client";
import { useEffect, useMemo, useState } from "react";
import { MapPin, Navigation, ExternalLink, Map as MapIcon, Sparkles, X, Undo2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  MAX_LOCATION_LENGTH,
  locationSuggestions,
  mapsDirectionsUrl,
  mapsEmbedUrl,
  mapsSearchUrl,
  type LocatedAppointment,
} from "@/lib/appointments/location";

/** Woher ein automatisch eingetragener Ort stammt. */
export interface LocationAutofill {
  title: string;
  start_time: string;
}

const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString("de-DE", { day: "numeric", month: "short", year: "numeric" });

/** Wartet, bis sich der Wert eine Weile nicht geändert hat (Karte nicht bei jedem Tastendruck neu laden). */
function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

const iconButton =
  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--input)] text-[var(--muted-foreground)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--foreground)] disabled:pointer-events-none disabled:opacity-40";

/**
 * Ort-Eingabe im Terminformular: Vorschläge aus bisherigen Terminen,
 * Hinweis bei automatischer Übernahme (mit Rückgängig), Google-Maps-Knöpfe
 * und eine aufklappbare Kartenvorschau.
 */
export default function LocationField({
  value,
  onChange,
  appointments,
  autofill,
  onUndoAutofill,
}: {
  value: string;
  /** Eingabe oder Auswahl durch den Nutzer */
  onChange: (value: string) => void;
  appointments: readonly LocatedAppointment[];
  autofill: LocationAutofill | null;
  onUndoAutofill: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const [idx, setIdx] = useState(-1);
  const [showMap, setShowMap] = useState(false);
  const trimmed = value.trim();
  const mapQuery = useDebounced(trimmed, 700);

  const suggestions = useMemo(
    () => (focused ? locationSuggestions(value, appointments) : []),
    [focused, value, appointments]
  );

  function pick(location: string) {
    onChange(location);
    setIdx(-1);
    setFocused(false);
  }

  const openUrl = (url: string) => window.open(url, "_blank", "noopener,noreferrer");

  return (
    <div className="space-y-1.5">
      <Label className="flex items-center gap-1">
        <MapPin className="w-3.5 h-3.5" />
        Ort
      </Label>
      <div className="flex gap-1.5">
        <div className="relative min-w-0 flex-1">
          <Input
            value={value}
            maxLength={MAX_LOCATION_LENGTH}
            onChange={(e) => {
              onChange(e.target.value);
              setIdx(-1);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && focused && suggestions.length) {
                e.stopPropagation();
                setFocused(false);
                return;
              }
              if (!suggestions.length) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setIdx((i) => (i + 1) % suggestions.length);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setIdx((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
              } else if (e.key === "Enter" && idx >= 0) {
                e.preventDefault();
                pick(suggestions[idx].location);
              }
            }}
            placeholder="Adresse oder Name, z. B. Praxis Dr. Müller, Hauptstr. 5"
            autoComplete="off"
            className={cn(
              "pr-8",
              autofill && "location-glow border-[var(--primary)]/60 bg-[var(--primary)]/5"
            )}
          />
          {value && (
            <button
              type="button"
              onClick={() => onChange("")}
              aria-label="Ort leeren"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          {suggestions.length > 0 && (
            <ul
              role="listbox"
              className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-md border border-[var(--border)] bg-[var(--popover)] p-1 shadow-md"
            >
              {!trimmed && (
                <li className="px-2 pb-1 pt-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                  Häufige Orte
                </li>
              )}
              {suggestions.map((s, i) => (
                <li
                  key={s.location}
                  role="option"
                  aria-selected={i === idx}
                  // mousedown fires before the input's blur closes the list
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(s.location);
                  }}
                  className={cn(
                    "flex cursor-pointer items-start gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-[var(--accent)]",
                    i === idx && "bg-[var(--accent)]"
                  )}
                >
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{s.location}</span>
                    <span className="block truncate text-xs text-[var(--muted-foreground)]">
                      {s.count}× · {s.titles.join(", ")}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button
          type="button"
          className={iconButton}
          disabled={!trimmed}
          onClick={() => openUrl(mapsSearchUrl(trimmed))}
          title="In Google Maps anzeigen"
          aria-label="In Google Maps anzeigen"
        >
          <ExternalLink className="h-4 w-4" />
        </button>
        <button
          type="button"
          className={iconButton}
          disabled={!trimmed}
          onClick={() => openUrl(mapsDirectionsUrl(trimmed))}
          title="Route in Google Maps"
          aria-label="Route in Google Maps"
        >
          <Navigation className="h-4 w-4" />
        </button>
        <button
          type="button"
          className={cn(iconButton, showMap && trimmed && "bg-[var(--accent)] text-[var(--primary)]")}
          disabled={!trimmed}
          onClick={() => setShowMap((s) => !s)}
          title={showMap ? "Karte ausblenden" : "Karte anzeigen"}
          aria-label={showMap ? "Karte ausblenden" : "Karte anzeigen"}
          aria-pressed={showMap}
        >
          <MapIcon className="h-4 w-4" />
        </button>
      </div>

      {autofill && (
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs dish-pop text-[var(--primary)]">
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          <span>
            Vom letzten Termin „{autofill.title}“ ({formatDay(autofill.start_time)}) übernommen
          </span>
          <button
            type="button"
            onClick={onUndoAutofill}
            className="inline-flex items-center gap-0.5 font-medium underline-offset-2 hover:underline"
          >
            <Undo2 className="h-3 w-3" />
            Rückgängig
          </button>
        </p>
      )}

      {showMap && mapQuery && (
        <div className="overflow-hidden rounded-md border border-[var(--border)]">
          <iframe
            key={mapQuery}
            title={`Karte: ${mapQuery}`}
            src={mapsEmbedUrl(mapQuery)}
            className="block h-48 w-full sm:h-56"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
          <button
            type="button"
            onClick={() => openUrl(mapsSearchUrl(mapQuery))}
            className="flex w-full items-center justify-center gap-1.5 border-t border-[var(--border)] py-1.5 text-xs font-medium text-[var(--primary)] hover:bg-[var(--accent)]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Groß in Google Maps öffnen
          </button>
        </div>
      )}
    </div>
  );
}
