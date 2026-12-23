import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AppShell from "@/components/AppShell";
import { NAV_PENDING_SCRIPT } from "@/lib/navigation";
import { START_PAGE_SCRIPT } from "@/lib/startPage";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  // Lokale JWT-Prüfung statt Roundtrip zum Auth-Server (siehe proxy.ts)
  const { data } = await supabase.auth.getClaims();

  if (!data?.claims) redirect("/login");

  return (
    <>
      {/* Vor allem anderen: beim App-Start sofort zum Dashboard, ohne die angefragte Seite kurz zu zeigen */}
      <script dangerouslySetInnerHTML={{ __html: START_PAGE_SCRIPT }} />
      <script dangerouslySetInnerHTML={{ __html: NAV_PENDING_SCRIPT }} />
      <AppShell>{children}</AppShell>
    </>
  );
}
