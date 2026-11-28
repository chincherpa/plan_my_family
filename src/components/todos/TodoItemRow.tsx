"use client";
import { useState } from "react";
import { X } from "lucide-react";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { deleteTodoItem, patchTodoItem } from "@/lib/todos/mutations";
import InlineEditText from "./InlineEditText";
import MultiAssigneeSelect from "./MultiAssigneeSelect";
import type { TodoItem } from "@/lib/supabase/types";

export default function TodoItemRow({
  todoId,
  item,
  onToggled,
  onError,
}: {
  todoId: string;
  item: TodoItem;
  /** Nach erfolgreichem Abhaken/Öffnen — für die Rückfrage „alles erledigt?“ */
  onToggled?: (checked: boolean) => void;
  onError: (message: string) => void;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function run(action: () => Promise<void>) {
    try {
      await action();
    } catch (e) {
      onError((e as Error).message);
    }
  }

  return (
    <div className="group flex items-center gap-2 rounded-md py-1 pl-1 pr-1 hover:bg-[var(--accent)]/50">
      <Checkbox
        checked={item.is_done}
        aria-label={`${item.title} abhaken`}
        onCheckedChange={(checked) =>
          run(async () => {
            await patchTodoItem(todoId, item.id, { is_done: checked });
            onToggled?.(checked);
          })
        }
      />
      <InlineEditText
        value={item.title}
        done={item.is_done}
        onSave={(title) => run(() => patchTodoItem(todoId, item.id, { title }))}
        className="min-w-0 flex-1 text-sm"
      />
      <MultiAssigneeSelect
        value={item.assignee_ids ?? []}
        onChange={(assignee_ids) => run(() => patchTodoItem(todoId, item.id, { assignee_ids }))}
      />
      <button
        type="button"
        onClick={() => setConfirmOpen(true)}
        className="shrink-0 text-[var(--muted-foreground)] transition-opacity hover:text-[var(--destructive)] md:opacity-0 md:group-hover:opacity-100"
        title="Unterpunkt entfernen"
      >
        <X className="h-3.5 w-3.5" />
      </button>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`„${item.title}“ löschen?`}
        description="Der Unterpunkt wird dauerhaft gelöscht."
        onConfirm={() => run(() => deleteTodoItem(todoId, item.id))}
      />
    </div>
  );
}
