"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Send, BellRing, Gift, Sun } from "lucide-react";
import { useDataStore } from "@/lib/store/dataStore";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { Database, FamilyMember } from "@/lib/supabase/types";
import {
  detectTelegramChat,
  getTelegramStatus,
  removeMemberTelegram,
  saveMemberTelegram,
  sendTelegramTest,
  type TelegramMemberStatus,
} from "@/lib/telegram/actions";
import { formatDueTime } from "@/lib/todos/logic";
import { MAX_REMINDER_MINUTES, MIN_REMINDER_MINUTES, isValidReminderMinutes } from "@/lib/telegram/reminders";

const card = "p-4 rounded-xl border border-[var(--border)] bg-[var(--card)]";

/** Vorlauf der Erinnerung (familienweit, in families gespeichert). */
function LeadTimeCard() {
  const { family, setFamily } = useDataStore();
  const saved = family?.telegram_reminder_minutes ?? null;
  const [draft, setDraft] = useState(String(saved ?? 5));
  const [error, setError] = useState<string | null>(null);
  const [savedHint, setSavedHint] = useState(false);

  // Neuer Wert aus der DB (anderes Gerät, Einschalten) übernimmt das Eingabefeld.
  const [shownSaved, setShownSaved] = useState(saved);
  if (saved !== shownSaved) {
    setShownSaved(saved);
    if (saved !== null) setDraft(String(saved));
  }

  async function persist(value: number | null) {
    if (!family) return;
    setError(null);
    setSavedHint(false);
    const { error: updateError } = await createClient()
      .from("families")
      .update({ telegram_reminder_minutes: value })
      .eq("id", family.id);
    if (updateError) {
      setError("Konnte nicht gespeichert werden.");
      return;
    }
    const latest = useDataStore.getState().family;
    if (latest) setFamily({ ...latest, telegram_reminder_minutes: value });
    setSavedHint(true);
  }

  function saveDraft() {
    const minutes = Number(draft);
    if (!isValidReminderMinutes(minutes)) {
      setError(`Bitte ganze Minuten zwischen ${MIN_REMINDER_MINUTES} und ${MAX_REMINDER_MINUTES} eingeben.`);
      return;
    }
    if (minutes !== saved) void persist(minutes);
  }

  return (
    <div className={`${card} space-y-3`}>
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-[var(--primary)]/10 flex items-center justify-center shrink-0">
          <BellRing className="w-5 h-5 text-[var(--primary)]" />
        </div>
        <label htmlFor="telegram-enabled" className="min-w-0 flex-1 cursor-pointer">
          <p className="font-medium">Erinnerung vor Terminen</p>
          <p className="text-sm text-[var(--muted-foreground)]">
            Der Hauptteilnehmer bekommt vor Beginn – bzw. vor der Abfahrt, wenn eine Anfahrt eingetragen
            ist – eine Telegram-Nachricht. Ganztägige Termine und Ereignisse ausgenommen. Erinnerungen
            (Schalter „Erinnerung“ im Termin) kommen pünktlich zum eingestellten Zeitpunkt, auch wenn dieser
            Schalter aus ist. Pro Termin lässt sich Telegram im Termin-Dialog abschalten.
          </p>
        </label>
        <Switch
          id="telegram-enabled"
          checked={saved !== null}
          disabled={!family}
          onCheckedChange={(on) => {
            if (!on) return void persist(null);
            const minutes = Number(draft);
            void persist(isValidReminderMinutes(minutes) ? minutes : 5);
          }}
        />
      </div>
      {saved !== null && (
        <div className="flex flex-wrap items-center gap-2 text-sm sm:pl-13">
          <Input
            type="number"
            inputMode="numeric"
            min={MIN_REMINDER_MINUTES}
            max={MAX_REMINDER_MINUTES}
            step={1}
            className="w-24"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setSavedHint(false);
            }}
            onBlur={saveDraft}
            onKeyDown={(e) => e.key === "Enter" && saveDraft()}
            aria-label="Minuten vorher"
          />
          <span className="text-[var(--muted-foreground)]">Minuten vorher</span>
          {savedHint && <span className="text-[var(--muted-foreground)]">· gespeichert</span>}
        </div>
      )}
      {error && <p className="text-sm text-[var(--destructive)]">{error}</p>}
    </div>
  );
}

/** Tägliche Nachrichten: Morgenübersicht und ablaufende Gutscheine (Migration 036). */
function DailyCard() {
  const { family, setFamily } = useDataStore();
  const digestTime = formatDueTime(family?.telegram_digest_time);
  const vouchersOn = family?.telegram_voucher_reminders === true;
  const [error, setError] = useState<string | null>(null);

  async function persist(
    updates: Pick<
      Database["public"]["Tables"]["families"]["Update"],
      "telegram_digest_time" | "telegram_voucher_reminders"
    >
  ) {
    if (!family) return;
    setError(null);
    const { data, error: updateError } = await createClient()
      .from("families")
      .update(updates)
      .eq("id", family.id)
      .select("id");
    if (updateError || !data?.length) {
      console.error("Telegram-Einstellung konnte nicht gespeichert werden.", updateError);
      setError("Konnte nicht gespeichert werden.");
      return;
    }
    const latest = useDataStore.getState().family;
    if (latest) setFamily({ ...latest, ...updates });
  }

  const icon = "w-10 h-10 rounded-full bg-[var(--primary)]/10 flex items-center justify-center shrink-0 text-[var(--primary)]";
  return (
    <div className={`${card} space-y-4`}>
      <div className="flex items-center gap-3">
        <div className={icon}>
          <Sun className="w-5 h-5" />
        </div>
        <label htmlFor="telegram-digest" className="min-w-0 flex-1 cursor-pointer">
          <p className="font-medium">Morgenübersicht</p>
          <p className="text-sm text-[var(--muted-foreground)]">
            Einmal am Tag: alle Termine der Familie, eigene und noch nicht verteilte fällige Todos und das Essen.
          </p>
        </label>
        <Switch
          id="telegram-digest"
          checked={digestTime !== null}
          disabled={!family}
          onCheckedChange={(on) => void persist({ telegram_digest_time: on ? "07:00" : null })}
        />
      </div>
      {digestTime !== null && (
        <div className="flex items-center gap-2 text-sm sm:pl-13">
          <Input
            key={digestTime}
            type="time"
            className="w-32"
            defaultValue={digestTime}
            onBlur={(e) => {
              const value = e.target.value;
              if (value && value !== digestTime) void persist({ telegram_digest_time: value });
            }}
            aria-label="Uhrzeit der Morgenübersicht"
          />
          <span className="text-[var(--muted-foreground)]">Uhr</span>
        </div>
      )}
      <div className="flex items-center gap-3">
        <div className={icon}>
          <Gift className="w-5 h-5" />
        </div>
        <label htmlFor="telegram-vouchers" className="min-w-0 flex-1 cursor-pointer">
          <p className="font-medium">Ablaufende Gutscheine</p>
          <p className="text-sm text-[var(--muted-foreground)]">
            60 und 14 Tage vor Ablauf um 10 Uhr an die Beschenkten. Hat davon niemand Telegram, an alle hier
            eingerichteten Personen.
          </p>
        </label>
        <Switch
          id="telegram-vouchers"
          checked={vouchersOn}
          disabled={!family}
          onCheckedChange={(on) => void persist({ telegram_voucher_reminders: on })}
        />
      </div>
      {error && <p className="text-sm text-[var(--destructive)]">{error}</p>}
    </div>
  );
}

function MemberRow({
  member,
  status,
  onChange,
}: {
  member: FamilyMember;
  status: TelegramMemberStatus | undefined;
  onChange: (status: TelegramMemberStatus | null) => void;
}) {
  const [token, setToken] = useState("");
  const [chatId, setChatId] = useState(status?.chat_id ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const [shownChatId, setShownChatId] = useState(status?.chat_id);
  if (status?.chat_id !== shownChatId) {
    setShownChatId(status?.chat_id);
    setChatId(status?.chat_id ?? "");
  }

  async function run<T>(label: string, action: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>, done: (data: T) => string) {
    setBusy(label);
    setMessage(null);
    try {
      const res = await action();
      setMessage(res.ok ? { text: done(res.data), error: false } : { text: res.error, error: true });
    } catch {
      setMessage({ text: "Unerwarteter Fehler.", error: true });
    } finally {
      setBusy(null);
    }
  }

  const save = (enabled = status?.enabled ?? true) =>
    run("save", () => saveMemberTelegram(member.id, { token, chatId, enabled }), (data) => {
      onChange(data);
      setToken("");
      return data.bot_name ? `Gespeichert · Bot ${data.bot_name}` : "Gespeichert";
    });

  return (
    <div className={`${card} space-y-3`}>
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-full shrink-0" style={{ backgroundColor: member.color }} />
        <div className="flex-1 min-w-0">
          <p className="font-medium">{member.name}</p>
          <p className="text-xs text-[var(--muted-foreground)]">
            {status
              ? `Token ${status.token_hint}${status.chat_id ? ` · Chat ${status.chat_id}` : " · Chat-ID fehlt"}`
              : "Nicht eingerichtet"}
          </p>
        </div>
        {status && (
          <Switch
            checked={status.enabled}
            disabled={busy !== null}
            aria-label={`Erinnerungen für ${member.name}`}
            onCheckedChange={(on) => void save(on)}
          />
        )}
      </div>

      <div className="grid gap-2 sm:grid-cols-[1fr_10rem]">
        <Input
          type="password"
          autoComplete="off"
          placeholder={status ? "Neuer Bot-Token (leer = behalten)" : "Bot-Token, z. B. 123456789:ABC…"}
          value={token}
          onChange={(e) => setToken(e.target.value)}
          aria-label={`Bot-Token für ${member.name}`}
        />
        <Input
          inputMode="numeric"
          placeholder="Chat-ID"
          value={chatId}
          onChange={(e) => setChatId(e.target.value)}
          aria-label={`Chat-ID für ${member.name}`}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy !== null || (!token.trim() && !status)} onClick={() => void save()}>
          {busy === "save" ? "Speichert…" : "Speichern"}
        </Button>
        {status && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy !== null}
            onClick={() =>
              void run("detect", () => detectTelegramChat(member.id), (data) => {
                onChange({ ...status, chat_id: data.chat_id });
                return `Chat gefunden: ${data.chat_name} (${data.chat_id}) – Bestätigung in Telegram gesendet.`;
              })
            }
          >
            {busy === "detect" ? "Sucht…" : "Chat-ID ermitteln"}
          </Button>
        )}
        {status?.chat_id && (
          <Button
            size="sm"
            variant="outline"
            className="gap-1"
            disabled={busy !== null}
            onClick={() => void run("test", () => sendTelegramTest(member.id), () => "Testnachricht gesendet.")}
          >
            <Send className="w-3.5 h-3.5" />
            {busy === "test" ? "Sendet…" : "Test senden"}
          </Button>
        )}
        {status && (
          <Button
            size="sm"
            variant="ghost"
            className="text-[var(--destructive)] hover:text-[var(--destructive)]"
            disabled={busy !== null}
            onClick={() => {
              if (!confirm(`Telegram für ${member.name} entfernen?`)) return;
              void run("remove", () => removeMemberTelegram(member.id), () => {
                onChange(null);
                setChatId("");
                return "Entfernt.";
              });
            }}
          >
            Entfernen
          </Button>
        )}
      </div>

      {message && (
        <p className={`text-sm ${message.error ? "text-[var(--destructive)]" : "text-[var(--muted-foreground)]"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}

export default function TelegramSettings() {
  const { members } = useDataStore();
  const [statuses, setStatuses] = useState<Map<string, TelegramMemberStatus> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getTelegramStatus()
      .then((res) => {
        if (cancelled) return;
        if (res.ok) setStatuses(new Map(res.data.map((s) => [s.member_id, s])));
        else setLoadError(res.error);
      })
      .catch(() => !cancelled && setLoadError("Telegram-Einstellungen konnten nicht geladen werden."));
    return () => {
      cancelled = true;
    };
  }, []);

  function update(memberId: string, status: TelegramMemberStatus | null) {
    setStatuses((prev) => {
      const next = new Map(prev ?? []);
      if (status) next.set(memberId, status);
      else next.delete(memberId);
      return next;
    });
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-2xl mx-auto px-3 py-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Link href="/settings">
            <Button variant="ghost" size="icon">
              <ChevronLeft className="w-4 h-4" />
            </Button>
          </Link>
          <h1 className="text-3xl font-bold tracking-tight">Telegram</h1>
        </div>

        <LeadTimeCard />
        <DailyCard />

        <div className="space-y-1 text-sm text-[var(--muted-foreground)]">
          <p>So geht&apos;s pro Person:</p>
          <ol className="list-decimal pl-5 space-y-0.5">
            <li>Bot-Token eintragen und „Speichern“ tippen.</li>
            <li>
              In Telegram genau diesem Bot <code>/start</code> schreiben. Der Bot antwortet darauf nicht – das ist
              normal.
            </li>
            <li>
              Hier „Chat-ID ermitteln“ tippen. Die ID erscheint dann in der Zeile, und im Telegram-Chat kommt eine
              Bestätigung.
            </li>
          </ol>
        </div>

        {loadError && <p className="text-sm text-[var(--destructive)]">{loadError}</p>}
        {!loadError && statuses === null && (
          <p className="text-sm text-[var(--muted-foreground)]">Lädt…</p>
        )}
        {statuses &&
          members.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              status={statuses.get(member.id)}
              onChange={(s) => update(member.id, s)}
            />
          ))}
      </div>
    </div>
  );
}
