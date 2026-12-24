"use client";
import { PanelLeft } from "lucide-react";
import { NAV_LINKS } from "@/lib/navigation";
import { useNavStore } from "@/lib/store/navStore";
import { Switch } from "@/components/ui/switch";

/** Buttons der Navigationsleiste ein-/ausblenden (pro Gerät im Browser gespeichert). */
export default function NavigationSettings() {
  const { hiddenHrefs, setNavVisible } = useNavStore();

  return (
    <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-3">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-[var(--primary)]/10 flex items-center justify-center shrink-0">
          <PanelLeft className="w-5 h-5 text-[var(--primary)]" />
        </div>
        <div>
          <p className="font-medium">Navigationsleiste</p>
          <p className="text-sm text-[var(--muted-foreground)]">
            Welche Seiten einen Button haben · ausgeblendete Seiten funktionieren weiter · gilt für dieses Gerät
          </p>
        </div>
      </div>
      <ul className="divide-y divide-[var(--border)]">
        {NAV_LINKS.filter((l) => !l.alwaysVisible).map(({ href, label, icon: Icon }) => {
          const id = `nav-visible-${href.slice(1) || "dashboard"}`;
          return (
            <li key={href} className="flex items-center gap-3">
              <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5 text-sm">
                <Icon className="w-4 h-4 text-[var(--muted-foreground)]" />
                {label}
              </label>
              <Switch
                id={id}
                checked={!hiddenHrefs.includes(href)}
                onCheckedChange={(visible) => setNavVisible(href, visible)}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
