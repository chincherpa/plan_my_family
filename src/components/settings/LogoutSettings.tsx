"use client";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function LogoutSettings() {
  const router = useRouter();

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      className="flex w-full items-center justify-between p-4 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--accent)] transition-colors text-left"
    >
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-[var(--destructive)]/10 flex items-center justify-center">
          <LogOut className="w-5 h-5 text-[var(--destructive)]" />
        </div>
        <div>
          <p className="font-medium">Abmelden</p>
          <p className="text-sm text-[var(--muted-foreground)]">Von diesem Gerät abmelden</p>
        </div>
      </div>
    </button>
  );
}
