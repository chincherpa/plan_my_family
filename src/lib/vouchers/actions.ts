import { createClient } from "@/lib/supabase/client";
import type { Database, Voucher } from "@/lib/supabase/types";
import type { VoucherInput } from "./logic";

/**
 * Datenzugriff für Gutscheine (Migration 035). RLS beschränkt auf die eigene
 * Familie. Jede Funktion wirft bei Fehlern eine Error mit anzeigbarer Meldung.
 */

function fail(message: string, error: unknown): never {
  console.error(message, error);
  throw new Error(message);
}

export async function listVouchers(): Promise<Voucher[]> {
  const { data, error } = await createClient().from("vouchers").select("*");
  if (error) fail("Gutscheine konnten nicht geladen werden.", error);
  return (data ?? []) as Voucher[];
}

export async function createVoucher(familyId: string, input: VoucherInput): Promise<Voucher> {
  const { data, error } = await createClient()
    .from("vouchers")
    .insert({ ...input, family_id: familyId })
    .select()
    .single();
  if (error || !data) fail("Gutschein konnte nicht angelegt werden.", error);
  return data as Voucher;
}

export async function patchVoucher(
  id: string,
  updates: Database["public"]["Tables"]["vouchers"]["Update"]
): Promise<Voucher> {
  const { data, error } = await createClient().from("vouchers").update(updates).eq("id", id).select().single();
  if (error || !data) fail("Gutschein konnte nicht gespeichert werden.", error);
  return data as Voucher;
}

export async function deleteVoucher(id: string): Promise<void> {
  const { error } = await createClient().from("vouchers").delete().eq("id", id);
  if (error) fail("Gutschein konnte nicht gelöscht werden.", error);
}
