import {
  Cake,
  Calendar,
  Gift,
  LayoutDashboard,
  ListTodo,
  Settings,
  StickyNote,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import type { ShortcutActionId } from "@/lib/shortcuts/keymap";

export interface NavLink {
  href: string;
  label: string;
  /** Kurzform für die schmalen Buttons der Leiste */
  shortLabel?: string;
  icon: LucideIcon;
  shortcut: ShortcutActionId;
  /** Nicht ausblendbar — sonst käme man auf dem Handy nicht mehr an die Einstellungen */
  alwaysVisible?: boolean;
  /** Auf dem Handy zuerst hinter „Mehr“, wenn der Platz nicht reicht */
  phoneMore?: boolean;
}

export const NAV_LINKS: NavLink[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, shortcut: "goDashboard" },
  { href: "/calendar", label: "Kalender", icon: Calendar, shortcut: "goCalendar" },
  { href: "/todos", label: "Todos", icon: ListTodo, shortcut: "goTodos" },
  { href: "/meals", label: "Essen", icon: UtensilsCrossed, shortcut: "goMeals" },
  { href: "/anniversaries", label: "Jahrestage", icon: Cake, shortcut: "goAnniversaries" },
  { href: "/notes", label: "Notizen", icon: StickyNote, shortcut: "goNotes" },
  { href: "/vouchers", label: "Gutscheine", icon: Gift, shortcut: "goVouchers", phoneMore: true },
  {
    href: "/settings",
    label: "Einstellungen",
    shortLabel: "Setup",
    icon: Settings,
    shortcut: "goSettings",
    alwaysVisible: true,
    phoneMore: true,
  },
];

/** Mehr Einträge passen auf dem Handy nicht lesbar in die Leiste. */
const PHONE_MAX_SLOTS = 7;

export function visibleNavLinks(hiddenHrefs: readonly string[]): NavLink[] {
  return NAV_LINKS.filter((l) => l.alwaysVisible || !hiddenHrefs.includes(l.href));
}

/** Aufteilung auf dem Handy: „Mehr“ gibt es nur, wenn nicht alles in die Leiste passt. */
export function splitPhoneNav(links: NavLink[]): { bar: NavLink[]; more: NavLink[] } {
  if (links.length <= PHONE_MAX_SLOTS) return { bar: links, more: [] };
  return { bar: links.filter((l) => !l.phoneMore), more: links.filter((l) => l.phoneMore) };
}

export const NAV_STORAGE_KEY = "nav-hidden";

/**
 * Inline-Skript: Sind Seiten ausgeblendet, bleibt die Leiste unsichtbar, bis die
 * AppShell die Einstellung geladen hat (globals.css, `data-nav-pending`). Das
 * Server-HTML enthält alle Buttons; sie würden sonst beim Start kurz aufblitzen.
 */
export const NAV_PENDING_SCRIPT = `try{var n=JSON.parse(localStorage.getItem("${NAV_STORAGE_KEY}"));if(n&&n.state.hiddenHrefs.length)document.documentElement.dataset.navPending=""}catch(_){}`;
