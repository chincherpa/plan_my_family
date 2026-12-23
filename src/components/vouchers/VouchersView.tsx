"use client";
import { useState } from "react";
import Link from "next/link";
import { CalendarDays, CalendarPlus, Check, Gift, Pencil, Plus, Trash2, Undo2 } from "lucide-react";
import type { AppointmentWithParticipants, FamilyMember, Voucher } from "@/lib/supabase/types";
import { useLiveTable } from "@/lib/supabase/useLiveTable";
import { useCalendarStore } from "@/lib/store/calendarStore";
import { useDataStore } from "@/lib/store/dataStore";
import { useNow } from "@/lib/useNow";
import { createVoucher, deleteVoucher, listVouchers, patchVoucher } from "@/lib/vouchers/actions";
import {
  VOUCHER_GIVEN_BY_MAX,
  VOUCHER_NOTES_MAX,
  VOUCHER_TITLE_MAX,
  formatDaysLeft,
  formatVoucherDate,
  giverSuggestions,
  groupVouchers,
  normalizeVoucherInput,
  validateVoucher,
  voucherDaysLeft,
  voucherPrefill,
  type VoucherStatus,
} from "@/lib/vouchers/logic";
import { cn, hexToRgba, localDateStr } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import AppointmentForm from "@/components/appointments/AppointmentForm";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import LinkifiedText from "@/components/ui/linkified-text";

const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Etwas ist schiefgelaufen.");

/** Gutscheine der Familie: von wem, für wen, wofür, wer darf mit, bis wann gültig. */
export default function VouchersView() {
  const members = useDataStore((s) => s.members);
  const now = useNow();
  const appointments = useDataStore((s) => s.appointments);
  const { isFormOpen, openForm, closeForm } = useCalendarStore();
  const { rows: vouchers, loaded, error: loadError, upsert, remove } = useLiveTable("vouchers", listVouchers);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Voucher | "new" | null>(null);
  /** Gutschein, für den gerade ein Termin angelegt wird */
  const [planning, setPlanning] = useState<Voucher | null>(null);

  async function setRedeemed(voucher: Voucher, redeemed: boolean) {
    setBusyId(voucher.id);
    setActionError(null);
    try {
      upsert(await patchVoucher(voucher.id, { redeemed_on: redeemed ? localDateStr(new Date()) : null }));
    } catch (e) {
      setActionError(messageOf(e));
    } finally {
      setBusyId(null);
    }
  }

  function plan(voucher: Voucher) {
    setPlanning(voucher);
    openForm({ prefill: voucherPrefill(voucher, members.map((m) => m.id)) });
  }

  async function linkAppointment(voucher: Voucher, appointmentId: string) {
    setActionError(null);
    try {
      upsert(await patchVoucher(voucher.id, { appointment_id: appointmentId }));
    } catch {
      setActionError("Der Termin ist angelegt, konnte aber nicht mit dem Gutschein verknüpft werden.");
    }
  }

  const groups = groupVouchers(vouchers, now);
  const error = actionError ?? loadError;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-6 px-3 pb-24 pt-5 sm:px-6 sm:pt-6">
        {/* pr-11 lässt Platz für den schwebenden Hell/Dunkel-Schalter */}
        <div className="flex items-center justify-between gap-2 pr-11">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Gutscheine</h1>
            <p className="text-sm text-[var(--muted-foreground)]">Von wem, für wen und bis wann gültig.</p>
          </div>
          <Button onClick={() => setEditing("new")} disabled={!loaded} className="shrink-0">
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">Gutschein</span>
            <span className="sm:hidden">Neu</span>
          </Button>
        </div>

        {error && (
          <p role="alert" className="rounded-md bg-[var(--destructive)]/10 px-3 py-2 text-sm text-[var(--destructive)]">
            {error}
          </p>
        )}

        {!loaded ? (
          !loadError && <p className="py-8 text-center text-sm text-[var(--muted-foreground)]">Lädt …</p>
        ) : vouchers.length === 0 ? (
          <div className="space-y-3 rounded-2xl border border-dashed border-[var(--border)] p-8 text-center">
            <Gift className="mx-auto h-10 w-10 text-[var(--muted-foreground)]" />
            <p className="font-medium">Noch keine Gutscheine eingetragen.</p>
            <Button onClick={() => setEditing("new")}>
              <Plus className="h-4 w-4" />
              Ersten Gutschein anlegen
            </Button>
          </div>
        ) : (
          groups.map((group) => (
            <section key={group.status} className="space-y-2">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                {group.label} · {group.vouchers.length}
              </h2>
              <div className="grid gap-2 sm:grid-cols-2">
                {group.vouchers.map((v) => (
                  <VoucherCard
                    key={v.id}
                    voucher={v}
                    status={group.status}
                    members={members}
                    today={now}
                    busy={busyId === v.id}
                    onEdit={() => setEditing(v)}
                    onRedeem={(redeemed) => setRedeemed(v, redeemed)}
                    planned={appointments.find((a) => a.id === v.appointment_id && !a.is_deleted) ?? null}
                    onPlan={() => plan(v)}
                  />
                ))}
              </div>
            </section>
          ))
        )}
      </div>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent aria-describedby={undefined}>
          {editing && (
            <VoucherForm
              existing={editing === "new" ? null : editing}
              givers={giverSuggestions(vouchers, members.map((m) => m.name))}
              onCancel={() => setEditing(null)}
              onSaved={(v) => {
                upsert(v);
                setEditing(null);
              }}
              onDeleted={(id) => {
                remove(id);
                setEditing(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {isFormOpen && (
        <AppointmentForm
          onClose={() => {
            closeForm();
            setPlanning(null);
          }}
          onCreated={(appointment) => planning && linkAppointment(planning, appointment.id)}
        />
      )}
    </div>
  );
}

function VoucherCard({
  voucher,
  status,
  members,
  today,
  busy,
  onEdit,
  onRedeem,
  planned,
  onPlan,
}: {
  voucher: Voucher;
  status: VoucherStatus;
  members: FamilyMember[];
  today: Date;
  busy: boolean;
  onEdit: () => void;
  onRedeem: (redeemed: boolean) => void;
  /** Termin, an dem der Gutschein eingelöst werden soll */
  planned: AppointmentWithParticipants | null;
  onPlan: () => void;
}) {
  const plannedDay = planned ? localDateStr(new Date(planned.start_time)) : null;
  const daysLeft = formatDaysLeft(voucherDaysLeft(voucher, today));
  const closed = status === "redeemed" || status === "expired";
  return (
    <article
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4",
        status === "soon" && "border-amber-500/60",
        closed && "opacity-70"
      )}
    >
      <div className="flex items-start gap-2">
        <h3 className="min-w-0 flex-1 break-words font-semibold">{voucher.title}</h3>
        <Button variant="ghost" size="icon" className="-mr-2 -mt-2 shrink-0" onClick={onEdit} aria-label={`„${voucher.title}“ bearbeiten`}>
          <Pencil className="h-4 w-4" />
        </Button>
      </div>

      <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1.5 text-sm">
        <dt className="text-[var(--muted-foreground)]">Von</dt>
        <dd className="min-w-0 break-words">{voucher.given_by ?? "–"}</dd>
        <dt className="text-[var(--muted-foreground)]">Für</dt>
        <dd>
          <MemberChips ids={voucher.recipient_ids} members={members} empty="–" />
        </dd>
        <dt className="text-[var(--muted-foreground)]">Darf mit</dt>
        <dd>
          <MemberChips ids={voucher.participant_ids} members={members} empty="nicht festgelegt" />
        </dd>
        <dt className="text-[var(--muted-foreground)]">Gültig</dt>
        <dd>
          {voucher.valid_until ? `bis ${formatVoucherDate(voucher.valid_until)}` : "ohne Ablaufdatum"}
          {status !== "redeemed" && daysLeft && (
            <span className={cn("ml-1.5", status === "valid" ? "text-[var(--muted-foreground)]" : "font-semibold")}>
              · {daysLeft}
            </span>
          )}
        </dd>
        {plannedDay && status !== "redeemed" && (
          <>
            <dt className="text-[var(--muted-foreground)]">Geplant</dt>
            <dd>
              <Link
                href={`/calendar?day=${plannedDay}`}
                className="inline-flex items-center gap-1 text-[var(--primary)] hover:underline"
              >
                <CalendarDays className="h-3.5 w-3.5" />
                {formatVoucherDate(plannedDay)}
              </Link>
              {voucher.valid_until && plannedDay > voucher.valid_until && (
                <span className="ml-1.5 font-semibold text-[var(--destructive)]">nach Ablauf</span>
              )}
            </dd>
          </>
        )}
        {voucher.redeemed_on && (
          <>
            <dt className="text-[var(--muted-foreground)]">Eingelöst</dt>
            <dd>am {formatVoucherDate(voucher.redeemed_on)}</dd>
          </>
        )}
      </dl>

      {voucher.notes && (
        <p className="whitespace-pre-wrap break-words text-sm text-[var(--muted-foreground)]">
          <LinkifiedText text={voucher.notes} />
        </p>
      )}

      <div className="mt-auto flex flex-wrap gap-2">
        {!closed && !planned && (
          <Button variant="outline" size="sm" disabled={busy} onClick={onPlan}>
            <CalendarPlus className="h-3.5 w-3.5" />
            Einplanen
          </Button>
        )}
        <Button variant="outline" size="sm" disabled={busy} onClick={() => onRedeem(!voucher.redeemed_on)}>
          {voucher.redeemed_on ? <Undo2 className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
          {voucher.redeemed_on ? "Doch nicht eingelöst" : "Eingelöst"}
        </Button>
      </div>
    </article>
  );
}

function MemberChips({ ids, members, empty }: { ids: string[]; members: FamilyMember[]; empty: string }) {
  const selected = members.filter((m) => ids.includes(m.id));
  if (selected.length === 0) return <span className="text-[var(--muted-foreground)]">{empty}</span>;
  if (members.length > 1 && selected.length === members.length) return <>Alle</>;
  return (
    <span className="flex flex-wrap gap-1">
      {selected.map((m) => (
        <span
          key={m.id}
          className="rounded-full px-2 py-px text-xs font-semibold"
          style={{ backgroundColor: hexToRgba(m.color, 0.2), boxShadow: `inset 0 0 0 1px ${hexToRgba(m.color, 0.5)}` }}
        >
          {m.name}
        </span>
      ))}
    </span>
  );
}

function MemberPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const members = useDataStore((s) => s.members);
  const all = members.length > 0 && members.every((m) => value.includes(m.id));
  const chip = "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors";
  const idle = "border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]";
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium leading-none">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {members.length > 1 && (
          <button
            type="button"
            aria-pressed={all}
            onClick={() => onChange(all ? [] : members.map((m) => m.id))}
            className={cn(chip, all ? "border-[var(--foreground)] bg-[var(--accent)]" : idle)}
          >
            Alle
          </button>
        )}
        {members.map((m) => {
          const active = value.includes(m.id);
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(active ? value.filter((id) => id !== m.id) : [...value, m.id])}
              className={cn(chip, !active && idle)}
              style={active ? { backgroundColor: hexToRgba(m.color, 0.25), borderColor: m.color } : undefined}
            >
              {m.name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function VoucherForm({
  existing,
  givers,
  onCancel,
  onSaved,
  onDeleted,
}: {
  existing: Voucher | null;
  givers: string[];
  onCancel: () => void;
  onSaved: (voucher: Voucher) => void;
  onDeleted: (id: string) => void;
}) {
  const family = useDataStore((s) => s.family);
  const [title, setTitle] = useState(existing?.title ?? "");
  const [givenBy, setGivenBy] = useState(existing?.given_by ?? "");
  const [recipientIds, setRecipientIds] = useState(existing?.recipient_ids ?? []);
  const [participantIds, setParticipantIds] = useState(existing?.participant_ids ?? []);
  const [validUntil, setValidUntil] = useState(existing?.valid_until ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (!family) {
      setError("Die Familie ist noch nicht geladen.");
      return;
    }
    const input = normalizeVoucherInput({
      title,
      given_by: givenBy,
      recipient_ids: recipientIds,
      participant_ids: participantIds,
      valid_until: validUntil,
      notes,
    });
    const invalid = validateVoucher(input);
    if (invalid) {
      setError(invalid);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      onSaved(existing ? await patchVoucher(existing.id, input) : await createVoucher(family.id, input));
    } catch (err) {
      setError(messageOf(err));
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!existing) return;
    setSaving(true);
    setError(null);
    try {
      await deleteVoucher(existing.id);
      onDeleted(existing.id);
    } catch (err) {
      setError(messageOf(err));
      setSaving(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{existing ? "Gutschein bearbeiten" : "Neuer Gutschein"}</DialogTitle>
      </DialogHeader>

      <form onSubmit={handleSave} className="min-w-0 space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="voucher-title">Wofür</Label>
          <Input
            id="voucher-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={VOUCHER_TITLE_MAX}
            placeholder="z.B. Kletterhalle, 50 € Buchladen"
            autoFocus={!existing}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="voucher-given-by">Geschenkt von</Label>
          <Input
            id="voucher-given-by"
            value={givenBy}
            onChange={(e) => setGivenBy(e.target.value)}
            maxLength={VOUCHER_GIVEN_BY_MAX}
            placeholder="z.B. Oma und Opa"
            list="voucher-givers"
            autoComplete="off"
          />
          <datalist id="voucher-givers">
            {givers.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </div>

        <MemberPicker label="Bekommen hat ihn" value={recipientIds} onChange={setRecipientIds} />
        <MemberPicker label="Wer darf mit (optional)" value={participantIds} onChange={setParticipantIds} />

        <div className="space-y-1.5">
          <Label htmlFor="voucher-valid-until">Gültig bis (leer = ohne Ablaufdatum)</Label>
          <Input
            id="voucher-valid-until"
            type="date"
            value={validUntil}
            onChange={(e) => setValidUntil(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="voucher-notes">Notizen</Label>
          <textarea
            id="voucher-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={VOUCHER_NOTES_MAX}
            placeholder="z.B. Code, Link, wo der Gutschein liegt …"
            rows={2}
            className="w-full resize-none rounded-md border border-[var(--input)] bg-transparent px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)]"
          />
        </div>

        {error && (
          <p role="alert" className="rounded-md bg-[var(--destructive)]/10 px-3 py-2 text-sm text-[var(--destructive)]">
            {error}
          </p>
        )}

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
          <Button type="submit" className="flex-1" disabled={saving || !title.trim()}>
            {saving ? "Speichern …" : "Speichern"}
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`„${existing?.title ?? ""}“ löschen?`}
        onConfirm={handleDelete}
      />
    </>
  );
}
