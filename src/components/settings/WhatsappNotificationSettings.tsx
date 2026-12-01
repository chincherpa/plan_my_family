"use client";
import { useState } from "react";
import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useDataStore } from "@/lib/store/dataStore";
import { useCallmebotKeyStatus } from "@/lib/notifications/keyStatus";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

const CALLMEBOT_HELP_URL = "https://www.callmebot.com/blog/free-api-whatsapp-messages/";

type Message = { kind: "error" | "success"; text: string } | null;

/**
 * WhatsApp-Erinnerung „5 Min. vor Abfahrt“ über CallMeBot (Migration 031):
 * Vorbelegung des Häkchens im Terminformular und Übersicht, welche Mitglieder
 * Nummer und API-Key haben. Nummer und Key pflegt man bei den Mitgliedern.
 */
export default function WhatsappNotificationSettings() {
  const { family, setFamily, members } = useDataStore();
  const { status } = useCallmebotKeyStatus();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<Message>(null);

  async function setDefault(checked: boolean) {
    if (!family) return;
    setMessage(null);
    const { error } = await createClient()
      .from("families")
      .update({ departure_notification_default: checked })
      .eq("id", family.id);
    if (error) {
      console.error("Einstellung konnte nicht gespeichert werden.", error);
      setMessage({ kind: "error", text: "Einstellung konnte nicht gespeichert werden." });
      return;
    }
    setFamily({ ...family, departure_notification_default: checked });
  }

  async function sendTest(memberId: string, name: string) {
    setBusyId(memberId);
    setMessage(null);
    try {
      const response = await fetch("/api/notifications/test-whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId }),
      });
      const payload = (await response.json().catch(() => null)) as { message?: string } | null;
      setMessage(
        response.ok
          ? { kind: "success", text: `Test-Nachricht an ${name} verschickt.` }
          : { kind: "error", text: payload?.message ?? "Test-Nachricht fehlgeschlagen." }
      );
    } catch {
      setMessage({ kind: "error", text: "Test-Nachricht fehlgeschlagen." });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-[var(--primary)]/10 flex items-center justify-center shrink-0">
          <MessageCircle className="w-5 h-5 text-[var(--primary)]" />
        </div>
        <div>
          <p className="font-medium">WhatsApp vor Abfahrt</p>
          <p className="text-sm text-[var(--muted-foreground)]">
            Teilnehmer bekommen 5 Minuten vor der Abfahrt eine WhatsApp-Nachricht (über CallMeBot).
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <label htmlFor="departure-notification-default" className="min-w-0 cursor-pointer">
          <p className="text-sm font-medium">Bei neuen Terminen vorausgewählt</p>
          <p className="text-xs text-[var(--muted-foreground)]">Häkchen „WhatsApp 5 Min. vor Abfahrt“ im Terminformular</p>
        </label>
        <Switch
          id="departure-notification-default"
          checked={family?.departure_notification_default ?? false}
          onCheckedChange={setDefault}
          disabled={!family}
        />
      </div>

      <div className="space-y-1.5">
        <p className="text-sm font-medium">Empfänger</p>
        <ul className="space-y-1">
          {members.map((m) => {
            const hasKey = status?.[m.id] ?? false;
            const ready = !!m.whatsapp_phone && hasKey;
            return (
              <li key={m.id} className="flex items-center gap-2 text-sm">
                <span className="inline-block w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: m.color }} />
                <span className="min-w-0 flex-1 truncate">
                  {m.name}
                  <span className="text-[var(--muted-foreground)]">
                    {" · "}
                    {status === null
                      ? "…"
                      : ready
                        ? m.whatsapp_phone
                        : !m.whatsapp_phone
                          ? "keine Nummer"
                          : "kein API-Key"}
                  </span>
                </span>
                {ready && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busyId !== null}
                    onClick={() => sendTest(m.id, m.name)}
                  >
                    {busyId === m.id ? "Sende…" : "Test"}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-[var(--muted-foreground)]">
          Nummer und API-Key je Person unter{" "}
          <Link href="/settings/members" className="underline">
            Familienmitglieder
          </Link>
          . Den persönlichen Key bekommt jede Person, indem sie der CallMeBot-Nummer von ihrem Handy
          „I allow callmebot to send me messages“ schreibt —{" "}
          <a href={CALLMEBOT_HELP_URL} target="_blank" rel="noopener noreferrer" className="underline">
            Anleitung
          </a>
          .
        </p>
      </div>

      {message && (
        <p
          className={
            message.kind === "error" ? "text-sm text-[var(--destructive)]" : "text-sm text-[var(--muted-foreground)]"
          }
        >
          {message.text}
        </p>
      )}
    </div>
  );
}
