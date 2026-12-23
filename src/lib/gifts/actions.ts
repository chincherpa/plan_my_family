import { createClient } from "@/lib/supabase/client";
import type { Database, GiftIdea } from "@/lib/supabase/types";

/** Datenzugriff für Geschenkideen (Migration 036). Wirft Errors mit anzeigbarer Meldung. */

type Insert = Database["public"]["Tables"]["gift_ideas"]["Insert"];
type Update = Database["public"]["Tables"]["gift_ideas"]["Update"];

function fail(message: string, error: unknown): never {
  console.error(message, error);
  throw new Error(message);
}

export async function listGiftIdeas(): Promise<GiftIdea[]> {
  const { data, error } = await createClient().from("gift_ideas").select("*");
  if (error) fail("Geschenkideen konnten nicht geladen werden.", error);
  return (data ?? []) as GiftIdea[];
}

export async function createGiftIdea(input: Insert): Promise<GiftIdea> {
  const { data, error } = await createClient().from("gift_ideas").insert(input).select().single();
  if (error || !data) fail("Geschenkidee konnte nicht angelegt werden.", error);
  return data as GiftIdea;
}

export async function patchGiftIdea(id: string, updates: Update): Promise<GiftIdea> {
  const { data, error } = await createClient().from("gift_ideas").update(updates).eq("id", id).select().single();
  if (error || !data) fail("Geschenkidee konnte nicht gespeichert werden.", error);
  return data as GiftIdea;
}

export async function deleteGiftIdea(id: string): Promise<void> {
  const { error } = await createClient().from("gift_ideas").delete().eq("id", id);
  if (error) fail("Geschenkidee konnte nicht gelöscht werden.", error);
}
