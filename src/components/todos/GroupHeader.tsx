"use client";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TodoGroup } from "@/lib/todos/logic";

const TONE_CLASS: Record<NonNullable<TodoGroup["tone"]>, string> = {
  danger: "text-[var(--destructive)]",
  accent: "text-[var(--primary)]",
};

/**
 * Aufklappbare Überschrift einer Todo-Gruppe — wie „Termine …“ im Dashboard:
 * Pfeil nach unten = offen, nach rechts gedreht = eingeklappt. Die Anzahl
 * steht immer dabei, damit auch eingeklappte Gruppen zeigen, was drinsteckt.
 */
export default function GroupHeader({
  label,
  color,
  tone,
  count,
  open,
  onToggle,
  compact = false,
  className,
}: {
  label: string;
  color?: string;
  tone?: TodoGroup["tone"];
  count: number;
  open: boolean;
  onToggle: () => void;
  /** Kleinere Schrift fürs Dashboard */
  compact?: boolean;
  className?: string;
}) {
  return (
    <h2
      className={cn(
        "font-semibold uppercase tracking-wide text-[var(--muted-foreground)]",
        compact ? "text-[11px]" : "text-xs",
        tone && TONE_CLASS[tone],
        className
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="-mx-1 flex items-center gap-1.5 rounded-md px-1 py-0.5 uppercase tracking-wide hover:bg-[var(--accent)] hover:text-[var(--foreground)]"
      >
        <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 transition-transform", !open && "-rotate-90")} />
        {color && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />}
        {label}
        <span className="rounded-full bg-[var(--muted)] px-1.5 text-[10px] font-semibold normal-case tracking-normal tabular text-[var(--muted-foreground)]">
          {count}
        </span>
      </button>
    </h2>
  );
}
