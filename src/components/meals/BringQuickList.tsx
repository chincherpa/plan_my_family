"use client";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ExternalLink, Plus, ShoppingBasket, Trash2, X } from "lucide-react";
import { bringDeeplink } from "@/lib/recipes/bring";
import { cn } from "@/lib/utils";

// Entwurf überlebt Reload/Display-Sperre, bleibt aber auf diesem Gerät
const STORAGE_KEY = "pmf.bringQuickList";

// Als Store für useSyncExternalStore: kein Hydration-Mismatch, Tabs bleiben synchron
const listeners = new Set<() => void>();

function readRaw(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  const onStorage = (e: StorageEvent) => e.key === STORAGE_KEY && onChange();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** Falls localStorage nicht verfügbar ist, hält die Liste bis zum Neuladen im Speicher */
let memoryFallback: string | null = null;
const getSnapshot = () => memoryFallback ?? readRaw();

function parseItems(raw: string): string[] {
  try {
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function storeItems(items: string[]) {
  const raw = items.length === 0 ? "" : JSON.stringify(items);
  try {
    if (raw) localStorage.setItem(STORAGE_KEY, raw);
    else localStorage.removeItem(STORAGE_KEY);
    memoryFallback = null;
  } catch {
    memoryFallback = raw;
  }
  listeners.forEach((l) => l());
}

/** Zeilen/Semikolons trennen mehrere Einträge; Kommas nicht („1,5 kg Mehl“). */
export const splitEntries = (text: string) =>
  text
    .split(/[\n;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

/** Freie Einkaufsliste: Dinge eintippen und gesammelt an Bring! übergeben. */
export default function BringQuickList() {
  const raw = useSyncExternalStore(subscribe, getSnapshot, () => "");
  const items = useMemo(() => parseItems(raw), [raw]);
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const update = storeItems;

  function add(raw = text) {
    const entries = splitEntries(raw);
    if (entries.length === 0) return;
    const known = new Set(items.map((i) => i.toLocaleLowerCase("de")));
    const fresh = entries.filter((e) => !known.has(e.toLocaleLowerCase("de")));
    update([...items, ...fresh]);
    setText("");
    inputRef.current?.focus();
  }

  const link = useMemo(
    () =>
      items.length > 0
        ? bringDeeplink(window.location.origin, { title: "Einkaufsliste", items })
        : null,
    [items]
  );

  return (
    <section className="space-y-2.5 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <ShoppingBasket className="h-4 w-4 text-[var(--muted-foreground)]" />
        Für Bring! notieren
      </h2>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text");
            if (!pasted.includes("\n")) return;
            e.preventDefault();
            add(text + pasted);
          }}
          placeholder="z. B. 2 Liter Milch"
          enterKeyHint="enter"
          aria-label="Eintrag für die Einkaufsliste"
          className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--input)] bg-[var(--background)] px-3 text-sm outline-none placeholder:text-[var(--muted-foreground)] focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/20"
        />
        <button
          type="submit"
          disabled={!text.trim()}
          title="Hinzufügen"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] hover:bg-[var(--accent)] disabled:opacity-40"
        >
          <Plus className="h-4 w-4" />
        </button>
      </form>

      {items.length > 0 && (
        <>
          <ul className="flex flex-wrap gap-1.5">
            {items.map((item) => (
              <li
                key={item}
                className="flex items-center gap-1 rounded-full bg-[var(--accent)] py-1 pl-3 pr-1 text-sm"
              >
                {item}
                <button
                  type="button"
                  onClick={() => update(items.filter((i) => i !== item))}
                  title={`„${item}“ entfernen`}
                  className="rounded-full p-0.5 text-[var(--muted-foreground)] hover:bg-[var(--destructive)]/10 hover:text-[var(--destructive)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => update([])}
              title="Liste leeren"
              className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-sm text-[var(--muted-foreground)] hover:bg-[var(--accent)] hover:text-[var(--foreground)]"
            >
              <Trash2 className="h-4 w-4" />
              Leeren
            </button>
            <a
              href={link ?? undefined}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                "flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[#ee524f] px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90",
                !link && "pointer-events-none opacity-40"
              )}
            >
              <ExternalLink className="h-4 w-4" />
              {items.length === 1 ? "1 Eintrag" : `${items.length} Einträge`} an Bring! senden
            </a>
          </div>
        </>
      )}
    </section>
  );
}
