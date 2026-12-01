import { createClient } from "@/lib/supabase/client";
import type { Note } from "@/lib/supabase/types";
import { notesErrorCode, type NotesErrorCode } from "./logic";

/**
 * Wrapper um die RPCs notes_* (Migration 025). Jeder Aufruf schickt die PIN
 * mit — die Datenbank prüft sie jedes Mal, die Tabelle selbst ist für den
 * Client nicht lesbar.
 */
export type NotesResult<T> = { data: T } | { error: NotesErrorCode };

type RpcPayload = { error?: string; notes?: Note[]; note?: Note; ok?: boolean } | null;

async function call<T>(
  run: (supabase: ReturnType<typeof createClient>) => PromiseLike<{ data: unknown; error: unknown }>,
  pick: (payload: NonNullable<RpcPayload>) => T | undefined
): Promise<NotesResult<T>> {
  try {
    const { data, error } = await run(createClient());
    if (error) {
      console.error("Notizen-RPC fehlgeschlagen", error);
      return { error: "unknown" };
    }
    const payload = data as RpcPayload;
    if (!payload) return { error: "unknown" };
    if (payload.error) return { error: notesErrorCode(payload.error) };
    const value = pick(payload);
    return value === undefined ? { error: "unknown" } : { data: value };
  } catch (error) {
    console.error("Notizen-RPC fehlgeschlagen", error);
    return { error: "unknown" };
  }
}

export function listNotes(pin: string) {
  return call((s) => s.rpc("notes_list", { pin }), (p) => p.notes);
}

export function saveNote(
  pin: string,
  note: { title: string; body: string; is_important: boolean },
  noteId: string | null
) {
  return call(
    (s) => s.rpc("notes_save", { pin, note_data: note, note_id: noteId }),
    (p) => p.note
  );
}

export function setNoteImportant(pin: string, noteId: string, important: boolean) {
  return call(
    (s) => s.rpc("notes_set_important", { pin, note_id: noteId, important }),
    (p) => p.note
  );
}

export function deleteNote(pin: string, noteId: string) {
  return call((s) => s.rpc("notes_delete", { pin, note_id: noteId }), (p) => p.ok);
}

export function changeNotesPin(currentPin: string, newPin: string) {
  return call(
    (s) => s.rpc("notes_change_pin", { current_pin: currentPin, new_pin: newPin }),
    (p) => p.ok
  );
}

// --- Öffentliche Notizen (ganze Familie): direkter Tabellenzugriff, RLS
// beschränkt auf is_private = false (Migration 030). ---

type NoteInput = { title: string; body: string; is_important: boolean };

async function publicCall<T>(
  run: (supabase: ReturnType<typeof createClient>) => PromiseLike<{ data: unknown; error: unknown }>,
  emptyIs: NotesErrorCode = "unknown"
): Promise<NotesResult<T>> {
  try {
    const { data, error } = await run(createClient());
    if (error) {
      console.error("Notizen-Abfrage fehlgeschlagen", error);
      return { error: "unknown" };
    }
    if (data === null || data === undefined) return { error: emptyIs };
    return { data: data as T };
  } catch (error) {
    console.error("Notizen-Abfrage fehlgeschlagen", error);
    return { error: "unknown" };
  }
}

export function listPublicNotes() {
  return publicCall<Note[]>((s) => s.from("notes").select("*").eq("is_private", false));
}

export function savePublicNote(familyId: string, note: NoteInput, noteId: string | null) {
  if (noteId === null) {
    return publicCall<Note>((s) =>
      s
        .from("notes")
        .insert({ family_id: familyId, ...note, is_private: false })
        .select()
        .single()
    );
  }
  return publicCall<Note>(
    (s) =>
      s
        .from("notes")
        .update({ ...note, updated_at: new Date().toISOString() })
        .eq("id", noteId)
        .select()
        .maybeSingle(),
    "not_found"
  );
}

export function setPublicNoteImportant(noteId: string, important: boolean) {
  return publicCall<Note>(
    (s) => s.from("notes").update({ is_important: important }).eq("id", noteId).select().maybeSingle(),
    "not_found"
  );
}

export function deletePublicNote(noteId: string) {
  return publicCall<true>(async (s) => {
    const { error } = await s.from("notes").delete().eq("id", noteId);
    return { data: true, error };
  });
}
