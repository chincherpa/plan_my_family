import { Flag } from "lucide-react";
import { priorityInfo } from "@/lib/todos/logic";
import type { TodoPriority } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

/** Fähnchen in Prioritätsfarbe; bei „Niedrig“ (Standard) nichts, um Rauschen zu vermeiden. */
export function PriorityFlag({ priority, className }: { priority: TodoPriority; className?: string }) {
  if (priority === "low") return null;
  const info = priorityInfo(priority);
  return (
    <Flag
      className={cn("h-3.5 w-3.5 shrink-0", className)}
      style={{ color: info.color, fill: priority === "urgent" ? info.color : "none" }}
      aria-label={`Priorität: ${info.label}`}
    />
  );
}
