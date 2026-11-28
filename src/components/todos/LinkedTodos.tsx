"use client";
import { useState } from "react";
import { ListTodo, Plus } from "lucide-react";
import { useDataStore } from "@/lib/store/dataStore";
import { useNow } from "@/lib/useNow";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { todosForAppointment } from "@/lib/todos/appointments";
import { compareTodos } from "@/lib/todos/logic";
import { createTodo } from "@/lib/todos/mutations";
import { localDateStr } from "@/lib/utils";
import type { AppointmentWithParticipants } from "@/lib/supabase/types";
import TodoMiniRow from "./TodoMiniRow";

/**
 * „Was ist dafür zu tun?“ im Terminformular: verknüpfte Todos anzeigen und
 * neue direkt anlegen — Frist ist der Tag des Termins, Bearbeiter dessen Inhaber.
 */
export default function LinkedTodos({
  appointment,
  occurrenceStart,
  onNavigate,
}: {
  appointment: AppointmentWithParticipants;
  occurrenceStart: Date;
  onNavigate: () => void;
}) {
  const todos = useDataStore((s) => s.todos);
  const now = useNow();
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const linked = todosForAppointment(todos, appointment).sort(
    (a, b) => Number(a.is_done) - Number(b.is_done) || compareTodos(a, b)
  );

  async function add() {
    const value = title.trim();
    if (!value) return;
    setTitle("");
    setError(null);
    try {
      await createTodo({
        title: value,
        appointment_id: appointment.id,
        assignee_id: appointment.is_all_family || appointment.is_event ? null : appointment.owner_id,
        due_date: localDateStr(occurrenceStart),
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="space-y-1.5">
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <ListTodo className="h-4 w-4" />
        Todos zum Termin
      </p>
      {linked.map((todo) => (
        <TodoMiniRow key={todo.id} todo={todo} now={now} onNavigate={onNavigate} onError={setError} />
      ))}
      <div className="flex gap-2">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder="z. B. Geschenk besorgen, Unterlagen mitnehmen …"
          className="h-8 text-sm"
        />
        <Button type="button" variant="outline" size="sm" onClick={add} disabled={!title.trim()} aria-label="Todo anlegen">
          <Plus className="h-4 w-4" />
        </Button>
      </div>
      {error && <p className="text-xs text-[var(--destructive)]">{error}</p>}
    </div>
  );
}
