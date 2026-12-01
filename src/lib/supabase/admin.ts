import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";

/**
 * Supabase-Client mit dem Secret Key (sb_secret_…) bzw. Service-Role-Key.
 * Umgeht RLS — nur für Server-Jobs ohne Nutzer-Sitzung (Cron-Route der
 * WhatsApp-Erinnerungen) und zum Lesen von member_secrets.callmebot_api_key.
 */
export function createAdminClient(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Supabase-Admin nicht konfiguriert: NEXT_PUBLIC_SUPABASE_URL und SUPABASE_SECRET_KEY setzen.");
  }
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
