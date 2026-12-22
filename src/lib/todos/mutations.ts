"use client";
import { createClient } from "@/lib/supabase/client";
import { useDataStore } from "@/lib/store/dataStore";
import { nextDueDate, nextSortOrder } from "./logic";
import { celebrate } from "./celebrate";
import type { Database, Todo, TodoItem, TodoRecurrence, TodoWithItems } from "@/lib/supabase/types";

/**
 * Schreibzugriffe auf Todos und Unterpunkte. Jede Funktion aktualisiert nach
 * erfolgreichem Speichern den lokalen Store (Realtime lädt ohnehin nach) und
 * wirft bei Fehlern eine Error mit deutscher, anzeigbarer Meldung.
 */

type TodoInsert = Omit<Database["public"]["Tables"]["todos"]["Insert"], "family_id">;
type TodoUpdate = Database["public"]["Tables"]["todos"]["Update"];
type ItemUpdate = Database["public"]["Tables"]["todo_items"]["Update"];

function fail(message: string, error: unknown): never {
  console.error(message, error);
  throw new Error(message);
}

function familyId(): string {
  const family = useDataStore.getState().family;
  if (!family) throw new Error("Familie ist noch nicht geladen.");
  return family.id;
}

/** Unterpunkte, die mit einem neuen Todo angelegt werden (z. B. bei Wiederholung kopiert). */
export interface NewTodoItem {
  title: string;
  assignee_ids?: string[];
}

export async function createTodo(fields: TodoInsert, newItems: NewTodoItem[] = []): Promise<TodoWithItems> {
  const supabase = createClient();
  const family_id = familyId();
  const { data, error } = await supabase
    .from("todos")
    .insert({ sort_order: nextSortOrder(useDataStore.getState().todos), ...fields, family_id })
    .select()
    .single();
  if (error || !data) fail("Todo konnte nicht angelegt werden.", error);

  let items: TodoItem[] = [];
  if (newItems.length > 0) {
    const { data: itemData, error: itemError } = await supabase
      .from("todo_items")
      .insert(
        newItems.map((item, i) => ({
          todo_id: data.id,
          family_id,
          title: item.title,
          assignee_ids: item.assignee_ids ?? [],
          sort_order: i,
        }))
      )
      .select();
    if (itemError) console.error("Unterpunkte konnten nicht übernommen werden.", itemError);
    items = ((itemData ?? []) as TodoItem[]).sort((a, b) => a.sort_order - b.sort_order);
  }

  const todo: TodoWithItems = { ...(data as Todo), items };
  useDataStore.getState().addTodo(todo);
  return todo;
}

export async function patchTodo(id: string, updates: TodoUpdate): Promise<void> {
  const supabase = createClient();
  const { data, error } = await supabase.from("todos").update(updates).eq("id", id).select().single();
  if (error || !data) fail("Todo konnte nicht gespeichert werden.", error);
  useDataStore.getState().updateTodo(id, data as Todo);
}

/** Todos, die gerade abgehakt werden — ein Doppeltipp darf kein zweites Folge-Todo anlegen. */
const completing = new Set<string>();

/**
 * Hakt ein Todo ab oder öffnet es wieder. Bei einer Wiederholung entsteht beim
 * Abhaken das nächste Todo (gleiche Unterpunkte, alle offen, Frist eine
 * Periode weiter, Bearbeiter bleiben); die Wiederholung wandert dorthin, damit erneutes Öffnen und
 * Abhaken keine doppelte Folge-Aufgabe erzeugt.
 *
 * Das Folge-Todo wird zuerst angelegt: Scheitert das, bleibt das alte offen und
 * behält seine Wiederholung. Andersherum ginge die Wiederholung verloren.
 */
export async function setTodoDone(todo: TodoWithItems, done: boolean): Promise<TodoWithItems | null> {
  if (!done) {
    await patchTodo(todo.id, { is_done: false, completed_at: null });
    return null;
  }
  if (completing.has(todo.id)) return null;
  completing.add(todo.id);
  try {
    const next = todo.recurrence ? await createNextTodo(todo, todo.recurrence) : null;
    try {
      await patchTodo(todo.id, {
        is_done: true,
        completed_at: new Date().toISOString(),
        ...(next ? { recurrence: null } : {}),
      });
    } catch (error) {
      // Das alte Todo ist noch offen: Folge-Todo zurücknehmen, sonst gäbe es zwei.
      if (next) await deleteTodos([next.id]).catch(() => undefined);
      throw error;
    }
    celebrate();
    return next;
  } finally {
    completing.delete(todo.id);
  }
}

function createNextTodo(todo: TodoWithItems, recurrence: TodoRecurrence): Promise<TodoWithItems> {
  return createTodo(
    {
      title: todo.title,
      assignee_id: todo.assignee_id,
      priority: todo.priority,
      notes: todo.notes,
      recurrence,
      due_date: nextDueDate(todo.due_date, recurrence, new Date()),
      due_time: todo.due_time,
    },
    [...todo.items]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((i) => ({ title: i.title, assignee_ids: i.assignee_ids ?? [] }))
  );
}

export async function deleteTodos(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const supabase = createClient();
  const { error } = await supabase.from("todos").delete().in("id", ids);
  if (error) fail(ids.length === 1 ? "Todo konnte nicht gelöscht werden." : "Todos konnten nicht gelöscht werden.", error);
  const { removeTodo } = useDataStore.getState();
  ids.forEach(removeTodo);
}

export async function addTodoItem(todo: TodoWithItems, title: string): Promise<TodoItem> {
  const supabase = createClient();
  const sortOrder = todo.items.reduce((max, i) => Math.max(max, i.sort_order + 1), 0);
  const { data, error } = await supabase
    .from("todo_items")
    .insert({ todo_id: todo.id, family_id: familyId(), title, sort_order: sortOrder })
    .select()
    .single();
  if (error || !data) fail("Unterpunkt konnte nicht angelegt werden.", error);
  useDataStore.getState().addTodoItem(todo.id, data as TodoItem);
  return data as TodoItem;
}

export async function patchTodoItem(todoId: string, itemId: string, updates: ItemUpdate): Promise<void> {
  const supabase = createClient();
  const { data, error } = await supabase.from("todo_items").update(updates).eq("id", itemId).select().single();
  if (error || !data) fail("Unterpunkt konnte nicht gespeichert werden.", error);
  useDataStore.getState().updateTodoItem(todoId, itemId, data as TodoItem);
}

export async function deleteTodoItem(todoId: string, itemId: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("todo_items").delete().eq("id", itemId);
  if (error) fail("Unterpunkt konnte nicht gelöscht werden.", error);
  useDataStore.getState().removeTodoItem(todoId, itemId);
}
