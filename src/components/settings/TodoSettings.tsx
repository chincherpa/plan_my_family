"use client";
import { PartyPopper } from "lucide-react";
import { useTodoViewStore } from "@/lib/store/todoViewStore";
import { Switch } from "@/components/ui/switch";

/** Todo-Einstellungen dieses Geräts (im Browser gespeichert). */
export default function TodoSettings() {
  const { confettiEnabled, setConfettiEnabled } = useTodoViewStore();

  return (
    <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--card)]">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-[var(--primary)]/10 flex items-center justify-center shrink-0">
          <PartyPopper className="w-5 h-5 text-[var(--primary)]" />
        </div>
        <label htmlFor="todo-confetti" className="min-w-0 flex-1 cursor-pointer">
          <p className="font-medium">Konfetti bei erledigten Todos</p>
          <p className="text-sm text-[var(--muted-foreground)]">Beim Abhaken regnet es Konfetti · gilt für dieses Gerät</p>
        </label>
        <Switch id="todo-confetti" checked={confettiEnabled} onCheckedChange={setConfettiEnabled} />
      </div>
    </div>
  );
}
