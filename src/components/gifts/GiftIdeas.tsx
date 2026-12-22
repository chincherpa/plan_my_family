"use client";
import { useState } from "react";
import { Gift, Pencil, Plus, Trash2 } from "lucide-react";
import {
  ANNIVERSARY_KINDS,
  formatDaysUntil,
  type Anniversary,
  type UpcomingAnniversary,
} from "@/lib/anniversaries";
import { createGiftIdea, deleteGiftIdea, patchGiftIdea } from "@/lib/gifts/actions";
import {
  GIFT_NOTES_MAX,
  GIFT_PERSON_MAX,
  GIFT_STATUSES,
  GIFT_TITLE_MAX,
  compareGiftIdeas,
  giftStatusUpdate,
  groupGiftIdeas,
} from "@/lib/gifts/logic";
import { useDataStore } from "@/lib/store/dataStore";
import type { GiftIdea, GiftStatus } from "@/lib/supabase/types";
import type { useLiveTable } from "@/lib/supabase/useLiveTable";
import { cn, localDateStr } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import LinkifiedText from "@/components/ui/linkified-text";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type GiftIdeasState = ReturnType<typeof useLiveTable<GiftIdea>>;

/** Auswahlwert für Personen ohne Jahrestag */
const OTHER_PERSON = "other";

const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Etwas ist schiefgelaufen.");

function ErrorText({ children }: { children: string }) {
  return (
    <p role="alert" className="rounded-md bg-[var(--destructive)]/10 px-3 py-2 text-sm text-[var(--destructive)]">
      {children}
    </p>
  );
}

/** Alle Geschenkideen je Person, die mit dem nächsten Jahrestag zuerst. */
export default function GiftIdeas({ gifts, upcoming }: { gifts: GiftIdeasState; upcoming: UpcomingAnniversary[] }) {
  const [editing, setEditing] = useState<GiftIdea | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const groups = groupGiftIdeas(gifts.rows, upcoming);
  const shownError = error ?? gifts.error;

  return (
    <div className="space-y-5">
      <Button onClick={() => setEditing("new")} disabled={!gifts.loaded}>
        <Plus className="h-4 w-4" />
        Geschenkidee
      </Button>

      {shownError && <ErrorText>{shownError}</ErrorText>}

      {!gifts.loaded ? (
        !gifts.error && <p className="py-8 text-center text-sm text-[var(--muted-foreground)]">Lädt …</p>
      ) : groups.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-dashed border-[var(--border)] p-8 text-center">
          <Gift className="mx-auto h-10 w-10 text-[var(--muted-foreground)]" />
          <p className="font-medium">Noch keine Geschenkideen.</p>
          <p className="text-sm text-[var(--muted-foreground)]">
            Halte Ideen übers Jahr fest. Hier sieht sie jeder, der die App benutzt.
          </p>
        </div>
      ) : (
        groups.map((group) => (
          <section key={group.key} className="space-y-1.5">
            <h2 className="flex items-baseline gap-2 font-semibold">
              <span className="min-w-0 break-words">
                {group.upcoming && `${ANNIVERSARY_KINDS[group.upcoming.anniversary.kind].emoji} `}
                {group.person}
              </span>
              {group.upcoming && (
                <span className="shrink-0 text-xs font-normal text-[var(--muted-foreground)]">
                  {formatDaysUntil(group.upcoming.daysUntil)}
                </span>
              )}
            </h2>
            <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--card)]">
              {group.ideas.map((idea) => (
                <GiftRow
                  key={idea.id}
                  idea={idea}
                  onSaved={gifts.upsert}
                  onError={setError}
                  onEdit={() => setEditing(idea)}
                />
              ))}
            </div>
          </section>
        ))
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent aria-describedby={undefined}>
          {editing && (
            <GiftForm
              existing={editing === "new" ? null : editing}
              upcoming={upcoming}
              onCancel={() => setEditing(null)}
              onSaved={(idea) => {
                gifts.upsert(idea);
                setEditing(null);
              }}
              onDeleted={(id) => {
                gifts.remove(id);
                setEditing(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Ideen zu einem Jahrestag in dessen Dialog: ansehen, Status ändern, schnell ergänzen. */
export function AnniversaryGiftIdeas({ gifts, anniversary }: { gifts: GiftIdeasState; anniversary: Anniversary }) {
  const family = useDataStore((s) => s.family);
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ideas = gifts.rows.filter((i) => i.anniversary_id === anniversary.appointment.id).sort(compareGiftIdeas);

  async function add() {
    const value = title.trim();
    if (!value || !family || saving) return;
    setSaving(true);
    setError(null);
    try {
      gifts.upsert(
        await createGiftIdea({
          family_id: family.id,
          person: anniversary.title,
          anniversary_id: anniversary.appointment.id,
          title: value,
        })
      );
      setTitle("");
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <Gift className="h-4 w-4" />
        Geschenkideen
      </p>
      {ideas.length > 0 && (
        <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
          {ideas.map((idea) => (
            <GiftRow key={idea.id} idea={idea} onSaved={gifts.upsert} onError={setError} />
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          maxLength={GIFT_TITLE_MAX}
          placeholder="Neue Idee …"
          aria-label="Neue Geschenkidee"
          className="h-8 text-sm"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={add}
          disabled={saving || !title.trim()}
          aria-label="Geschenkidee anlegen"
        >
          <Plus className="h-4 w-4" />
        </Button>
      </div>
      {error && <p className="text-xs text-[var(--destructive)]">{error}</p>}
    </div>
  );
}

function GiftRow({
  idea,
  onSaved,
  onError,
  onEdit,
}: {
  idea: GiftIdea;
  onSaved: (idea: GiftIdea) => void;
  onError: (message: string | null) => void;
  onEdit?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const given = idea.status === "given";

  async function changeStatus(status: GiftStatus) {
    setBusy(true);
    onError(null);
    try {
      onSaved(await patchGiftIdea(idea.id, giftStatusUpdate(status, localDateStr(new Date()))));
    } catch (e) {
      onError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cn("flex items-center gap-2 px-3 py-2", given && "opacity-60")}>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-medium">{idea.title}</p>
        {idea.notes && (
          <p className="whitespace-pre-wrap break-words text-xs text-[var(--muted-foreground)]">
            <LinkifiedText text={idea.notes} />
          </p>
        )}
        {idea.given_on && <p className="text-xs text-[var(--muted-foreground)]">{idea.given_on.slice(0, 4)}</p>}
      </div>
      <Select value={idea.status} onValueChange={(v) => changeStatus(v as GiftStatus)} disabled={busy}>
        <SelectTrigger className="h-8 w-32 shrink-0" aria-label={`Status von „${idea.title}“`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {GIFT_STATUSES.map((s) => (
            <SelectItem key={s.value} value={s.value}>
              {s.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {onEdit && (
        <Button variant="ghost" size="icon" className="shrink-0" onClick={onEdit} aria-label={`„${idea.title}“ bearbeiten`}>
          <Pencil className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}

function GiftForm({
  existing,
  upcoming,
  onCancel,
  onSaved,
  onDeleted,
}: {
  existing: GiftIdea | null;
  upcoming: UpcomingAnniversary[];
  onCancel: () => void;
  onSaved: (idea: GiftIdea) => void;
  onDeleted: (id: string) => void;
}) {
  const family = useDataStore((s) => s.family);
  const options = upcoming.filter((u) => u.anniversary.kind !== "memorial").map((u) => u.anniversary);
  const isKnown = (id: string | null | undefined) => options.some((a) => a.appointment.id === id);
  const [target, setTarget] = useState<string>(() => {
    if (existing) return isKnown(existing.anniversary_id) ? existing.anniversary_id! : OTHER_PERSON;
    return options[0]?.appointment.id ?? OTHER_PERSON;
  });
  const [person, setPerson] = useState(existing?.person ?? "");
  const [title, setTitle] = useState(existing?.title ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const linked = options.find((a) => a.appointment.id === target) ?? null;
  const personName = (linked?.title ?? person).trim().slice(0, GIFT_PERSON_MAX);

  async function run(action: () => Promise<void>) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(messageOf(e));
      setSaving(false);
    }
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!family) return setError("Die Familie ist noch nicht geladen.");
    const input = {
      person: personName,
      anniversary_id: linked?.appointment.id ?? null,
      title: title.trim(),
      notes: notes.trim() || null,
    };
    return run(async () =>
      onSaved(
        existing ? await patchGiftIdea(existing.id, input) : await createGiftIdea({ ...input, family_id: family.id })
      )
    );
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{existing ? "Geschenkidee bearbeiten" : "Neue Geschenkidee"}</DialogTitle>
      </DialogHeader>
      <form onSubmit={handleSave} className="min-w-0 space-y-4">
        <div className="space-y-1.5">
          <Label>Für</Label>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger aria-label="Für">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map((a) => (
                <SelectItem key={a.appointment.id} value={a.appointment.id}>
                  {ANNIVERSARY_KINDS[a.kind].emoji} {a.title}
                </SelectItem>
              ))}
              <SelectItem value={OTHER_PERSON}>Andere Person …</SelectItem>
            </SelectContent>
          </Select>
          {!linked && (
            <Input
              value={person}
              onChange={(e) => setPerson(e.target.value)}
              maxLength={GIFT_PERSON_MAX}
              placeholder="Name"
              aria-label="Name der Person"
            />
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="gift-title">Idee</Label>
          <Input
            id="gift-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={GIFT_TITLE_MAX}
            placeholder="z.B. Kochbuch, Konzertkarten"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="gift-notes">Notizen</Label>
          <textarea
            id="gift-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={GIFT_NOTES_MAX}
            placeholder="z.B. Link, Größe, Preis …"
            rows={2}
            className="w-full resize-none rounded-md border border-[var(--input)] bg-transparent px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)]"
          />
        </div>
        {error && <ErrorText>{error}</ErrorText>}
        <div className="flex gap-2 pt-2">
          {existing && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setConfirmDelete(true)}
              disabled={saving}
              className="text-[var(--destructive)] hover:text-[var(--destructive)]"
              aria-label="Löschen"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
          <Button type="button" variant="outline" className="flex-1" onClick={onCancel}>
            Abbrechen
          </Button>
          <Button type="submit" className="flex-1" disabled={saving || !title.trim() || !personName}>
            {saving ? "Speichern …" : "Speichern"}
          </Button>
        </div>
      </form>
      {existing && (
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title={`„${existing.title}“ löschen?`}
          onConfirm={() =>
            run(async () => {
              await deleteGiftIdea(existing.id);
              onDeleted(existing.id);
            })
          }
        />
      )}
    </>
  );
}
