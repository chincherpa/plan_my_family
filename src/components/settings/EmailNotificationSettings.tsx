"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Mail } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useDataStore } from "@/lib/store/dataStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

type KeyStatus = { configured: boolean; hint: string | null };
type Message = { kind: "error" | "success"; text: string } | null;

/**
 * E-Mail-Erinnerung „5 Min. vor Abfahrt“ (Migration 031): Resend-API-Key,
 * Absender und Vorbelegung des Häkchens im Terminformular. Der Key wird nur
 * geschrieben, nie zurückgelesen — angezeigt werden die letzten 4 Zeichen.
 * Alternativ (oder als Rückfall) RESEND_API_KEY in der Vercel-Umgebung; ein
 * hier hinterlegter Key hat Vorrang. Die Empfänger-Adressen stehen bei den
 * Familienmitgliedern.
 */
export default function EmailNotificationSettings({ envApiKeyConfigured = false }: { envApiKeyConfigured?: boolean }) {
  const { family, setFamily, members } = useDataStore();
  const [status, setStatus] = useState<KeyStatus | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [from, setFrom] = useState(family?.email_from ?? "");
  const [testMemberId, setTestMemberId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  useEffect(() => {
    let cancelled = false;
    createClient()
      .rpc("resend_api_key_status")
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) console.error("Resend-Status konnte nicht geladen werden.", error);
        else setStatus(data as KeyStatus);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Absender übernehmen, sobald die Familie geladen ist
  const [syncedFamilyId, setSyncedFamilyId] = useState<string | null>(null);
  if (family && family.id !== syncedFamilyId) {
    setSyncedFamilyId(family.id);
    setFrom(family.email_from ?? "");
  }

  const withEmail = members.filter((m) => m.email?.trim());
  const testTarget = withEmail.find((m) => m.id === testMemberId) ?? withEmail[0];

  async function saveKey(value: string | null) {
    setBusy(true);
    setMessage(null);
    const { data, error } = await createClient().rpc("resend_set_api_key", { api_key: value });
    setBusy(false);
    const payload = data as (KeyStatus & { error?: string }) | null;
    if (error || !payload || payload.error) {
      console.error("Resend-Key konnte nicht gespeichert werden.", error ?? payload?.error);
      setMessage({
        kind: "error",
        text: payload?.error === "invalid_key" ? "Ungültiger API-Key." : "API-Key konnte nicht gespeichert werden.",
      });
      return;
    }
    setStatus(payload);
    setApiKey("");
    setMessage({ kind: "success", text: value ? "API-Key gespeichert." : "API-Key entfernt." });
  }

  async function updateFamily(patch: { email_from?: string | null; departure_email_default?: boolean }) {
    if (!family) return false;
    const { error } = await createClient().from("families").update(patch).eq("id", family.id);
    if (error) {
      console.error("Einstellung konnte nicht gespeichert werden.", error);
      setMessage({ kind: "error", text: "Einstellung konnte nicht gespeichert werden." });
      return false;
    }
    setFamily({ ...family, ...patch });
    return true;
  }

  async function saveFrom() {
    setMessage(null);
    const value = from.trim() || null;
    if (value === (family?.email_from ?? null)) return;
    if (await updateFamily({ email_from: value })) setMessage({ kind: "success", text: "Absender gespeichert." });
  }

  async function sendTest() {
    if (!testTarget) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/notifications/test-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId: testTarget.id }),
      });
      const payload = (await response.json().catch(() => null)) as { message?: string } | null;
      setMessage(
        response.ok
          ? { kind: "success", text: `Test-Mail an ${testTarget.email} verschickt.` }
          : { kind: "error", text: payload?.message ?? "Test-Mail fehlgeschlagen." }
      );
    } catch {
      setMessage({ kind: "error", text: "Test-Mail fehlgeschlagen." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-[var(--primary)]/10 flex items-center justify-center shrink-0">
          <Mail className="w-5 h-5 text-[var(--primary)]" />
        </div>
        <div>
          <p className="font-medium">E-Mail vor Abfahrt</p>
          <p className="text-sm text-[var(--muted-foreground)]">
            Teilnehmer bekommen 5 Minuten vor der Abfahrt eine E-Mail (über Resend). Adressen bei den{" "}
            <Link href="/settings/members" className="underline">
              Familienmitgliedern
            </Link>
            .
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <label htmlFor="departure-email-default" className="min-w-0 cursor-pointer">
          <p className="text-sm font-medium">Bei neuen Terminen vorausgewählt</p>
          <p className="text-xs text-[var(--muted-foreground)]">Häkchen „E-Mail 5 Min. vor Abfahrt“ im Terminformular</p>
        </label>
        <Switch
          id="departure-email-default"
          checked={family?.departure_email_default ?? false}
          onCheckedChange={(checked) => updateFamily({ departure_email_default: checked })}
          disabled={!family}
        />
      </div>

      <form
        className="space-y-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (apiKey.trim()) saveKey(apiKey.trim());
        }}
      >
        <Label htmlFor="resend-api-key">Resend-API-Key</Label>
        <div className="flex gap-2">
          <Input
            id="resend-api-key"
            type="password"
            autoComplete="off"
            placeholder={
              status?.configured ? `hinterlegt (…${status.hint})` : envApiKeyConfigured ? "aus Vercel-Umgebung" : "re_…"
            }
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
          <Button type="submit" disabled={busy || !apiKey.trim()}>
            Speichern
          </Button>
          {status?.configured && (
            <Button type="button" variant="outline" disabled={busy} onClick={() => saveKey(null)}>
              Entfernen
            </Button>
          )}
        </div>
        <p className="text-xs text-[var(--muted-foreground)]">
          {status === null
            ? "…"
            : status.configured
              ? `Ein Key ist hinterlegt (endet auf ${status.hint}). Er wird nicht wieder angezeigt.${
                  envApiKeyConfigured ? " Er hat Vorrang vor RESEND_API_KEY aus Vercel." : ""
                }`
              : envApiKeyConfigured
                ? "Verwendet RESEND_API_KEY aus der Vercel-Umgebung. Ein hier eingetragener Key hätte Vorrang."
                : "Noch kein Key hinterlegt — hier eintragen oder RESEND_API_KEY in Vercel setzen."}
        </p>
      </form>

      <div className="space-y-1.5">
        <Label htmlFor="email-from">Absender</Label>
        <Input
          id="email-from"
          placeholder="Familienplaner <planer@deine-domain.de>"
          value={from}
          maxLength={200}
          onChange={(e) => setFrom(e.target.value)}
          onBlur={saveFrom}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
          disabled={!family}
        />
        <p className="text-xs text-[var(--muted-foreground)]">
          Die Domain muss bei Resend verifiziert sein. Leer = onboarding@resend.dev (stellt nur an die eigene
          Resend-Adresse zu).
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Empfänger der Test-Mail"
          className="border border-[var(--border)] rounded px-2 py-1.5 bg-[var(--card)] text-[var(--foreground)] text-sm disabled:opacity-50"
          value={testTarget?.id ?? ""}
          onChange={(e) => setTestMemberId(e.target.value)}
          disabled={withEmail.length === 0}
        >
          {withEmail.length === 0 && <option value="">Kein Mitglied mit E-Mail</option>}
          {withEmail.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} ({m.email})
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="outline"
          disabled={busy || !testTarget || !(status?.configured || envApiKeyConfigured)}
          onClick={sendTest}
        >
          Test-Mail senden
        </Button>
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
