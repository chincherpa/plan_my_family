"use client";
import type { KeyboardEvent, MouseEvent } from "react";
import { MapPin, Navigation } from "lucide-react";
import { cn } from "@/lib/utils";
import { mapsDirectionsUrl, mapsSearchUrl } from "@/lib/appointments/location";

function open(url: string, e: MouseEvent | KeyboardEvent) {
  // Termin-Zeilen sind selbst klickbar (öffnen das Formular)
  e.stopPropagation();
  e.preventDefault();
  window.open(url, "_blank", "noopener,noreferrer");
}

/**
 * Ort eines Termins: Klick sucht ihn in Google Maps (neuer Tab), der kleine
 * Pfeil startet die Route. Als `span role="link"`, weil die Zeilen, in denen
 * er steht, oft selbst `<button>` sind (verschachtelte Links sind ungültig).
 */
export default function LocationLink({
  location,
  className,
  showRoute = true,
}: {
  location: string;
  className?: string;
  showRoute?: boolean;
}) {
  const link = (url: string) => ({
    role: "link" as const,
    tabIndex: 0,
    onClick: (e: MouseEvent) => open(url, e),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") open(url, e);
    },
  });
  return (
    <span className={cn("group/loc flex min-w-0 items-center gap-1 text-xs", className)}>
      <span
        {...link(mapsSearchUrl(location))}
        title={`„${location}“ in Google Maps anzeigen`}
        className="flex min-w-0 cursor-pointer items-center gap-1 rounded text-[var(--primary)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)]"
      >
        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="truncate">{location}</span>
      </span>
      {showRoute && (
        <span
          {...link(mapsDirectionsUrl(location))}
          title="Route in Google Maps"
          aria-label={`Route zu ${location}`}
          className="shrink-0 cursor-pointer rounded p-0.5 text-[var(--muted-foreground)] opacity-60 transition-opacity hover:text-[var(--primary)] hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)]"
        >
          <Navigation className="h-3 w-3" aria-hidden />
        </span>
      )}
    </span>
  );
}
