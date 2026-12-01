"use client";
import { useState } from "react";
import { Plus, Pencil, Trash2, ChevronLeft, GripVertical } from "lucide-react";
import Link from "next/link";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { createClient } from "@/lib/supabase/client";
import { useDataStore } from "@/lib/store/dataStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { FamilyMember } from "@/lib/supabase/types";
import { PRESET_COLORS } from "@/lib/constants";
import { normalizeWhatsappPhone } from "@/lib/notifications/phone";
import { setCallmebotKey, useCallmebotKeyStatus } from "@/lib/notifications/keyStatus";

function SortableMemberRow({
  member,
  onEdit,
  onDelete,
}: {
  member: FamilyMember;
  onEdit: (m: FamilyMember) => void;
  onDelete: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: member.id });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
      }}
      className="flex items-center gap-3 p-3 rounded-xl border border-[var(--border)] bg-[var(--card)]"
    >
      <button
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing text-[var(--muted-foreground)] touch-none"
        type="button"
        tabIndex={-1}
      >
        <GripVertical className="w-4 h-4" />
      </button>
      <div
        className="w-8 h-8 rounded-full flex-shrink-0"
        style={{ backgroundColor: member.color }}
      />
      <div className="flex-1 min-w-0">
        <p className="font-medium">{member.name}</p>
        <p className="text-xs text-[var(--muted-foreground)]">
          {member.is_guardian && "Erziehungsberechtigt"}
          {member.is_guardian && member.cannot_be_alone && " · "}
          {member.cannot_be_alone && "Kann nicht alleine sein"}
        </p>
        {member.whatsapp_phone && (
          <p className="text-xs text-[var(--muted-foreground)] truncate">WhatsApp {member.whatsapp_phone}</p>
        )}
      </div>
      <Button variant="ghost" size="icon" onClick={() => onEdit(member)}>
        <Pencil className="w-4 h-4" />
      </Button>
      {member.user_id ? (
        <span className="text-xs text-[var(--muted-foreground)] px-2" title="Mit Login verknüpft – erst nach Entfernen des Logins löschbar">
          Login-Konto
        </span>
      ) : (
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onDelete(member.id)}
          className="text-[var(--destructive)] hover:text-[var(--destructive)]"
        >
          <Trash2 className="w-4 h-4" />
        </Button>
      )}
    </div>
  );
}

export default function MembersSettings() {
  const { members, family, setMembers, reorderMembers } = useDataStore();
  const [dialogOpen, setDialogOpen] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const [editing, setEditing] = useState<FamilyMember | null>(null);

  const [name, setName] = useState("");
  const [color, setColor] = useState(PRESET_COLORS[0]);
  const [cannotBeAlone, setCannotBeAlone] = useState(false);
  const [isGuardian, setIsGuardian] = useState(false);
  const [phone, setPhone] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [removeKey, setRemoveKey] = useState(false);
  const { status: keyStatus, reload: reloadKeyStatus } = useCallmebotKeyStatus();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function openCreate() {
    setError(null); // a previous delete's message must not surface in a fresh form
    setEditing(null);
    setName("");
    setColor(PRESET_COLORS[members.length % PRESET_COLORS.length]);
    setCannotBeAlone(false);
    setIsGuardian(false);
    setPhone("");
    setApiKey("");
    setRemoveKey(false);
    setDialogOpen(true);
  }

  function openEdit(member: FamilyMember) {
    setError(null);
    setEditing(member);
    setName(member.name);
    setColor(member.color);
    setCannotBeAlone(member.cannot_be_alone);
    setIsGuardian(member.is_guardian);
    setPhone(member.whatsapp_phone ?? "");
    setApiKey("");
    setRemoveKey(false);
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!family || !name.trim()) return;
    const cleanPhone = phone.trim() ? normalizeWhatsappPhone(phone) : null;
    if (phone.trim() && !cleanPhone) {
      setError("Bitte eine gültige Handynummer eingeben, z. B. +49 170 1234567.");
      return;
    }
    setSaving(true);
    setError(null);
    const supabase = createClient();
    let saved: FamilyMember | null = null;

    if (editing) {
      const { data, error: saveError } = await supabase
        .from("family_members")
        .update({
          name: name.trim(),
          color,
          cannot_be_alone: cannotBeAlone,
          is_guardian: isGuardian,
          whatsapp_phone: cleanPhone,
        })
        .eq("id", editing.id)
        .select();
      const rows = data as FamilyMember[] | null;
      if (saveError || !rows?.[0]) {
        console.error("Mitglied konnte nicht gespeichert werden.", saveError);
        setError("Mitglied konnte nicht gespeichert werden.");
        setSaving(false);
        return;
      }
      setMembers(members.map((m) => (m.id === editing.id ? rows[0] : m)));
      saved = rows[0];
    } else {
      const { data, error: saveError } = await supabase
        .from("family_members")
        .insert({
          family_id: family.id,
          name: name.trim(),
          color,
          cannot_be_alone: cannotBeAlone,
          is_guardian: isGuardian,
          whatsapp_phone: cleanPhone,
          sort_order: members.length,
        })
        .select();
      const rows = data as FamilyMember[] | null;
      if (saveError || !rows?.[0]) {
        console.error("Mitglied konnte nicht erstellt werden.", saveError);
        setError("Mitglied konnte nicht erstellt werden.");
        setSaving(false);
        return;
      }
      setMembers([...members, rows[0]]);
      saved = rows[0];
    }

    // API-Key separat: liegt in member_secrets und ist für den Client nur schreibbar
    if (saved && (apiKey.trim() || removeKey)) {
      const keyError = await setCallmebotKey(saved.id, removeKey ? null : apiKey.trim());
      if (keyError) {
        // Dialog bleibt offen; ab jetzt wird das gespeicherte Mitglied bearbeitet
        setError(`Mitglied gespeichert, aber: ${keyError}`);
        setEditing(saved);
        setSaving(false);
        return;
      }
      reloadKeyStatus();
    }

    setSaving(false);
    setDialogOpen(false);
  }

  async function handleDelete(id: string) {
    if (members.find((m) => m.id === id)?.user_id) return;
    if (!confirm("Mitglied wirklich löschen?")) return;
    setError(null);
    const supabase = createClient();
    const { error: deleteError } = await supabase.from("family_members").delete().eq("id", id);
    if (deleteError) {
      console.error("Fehler beim Löschen.", deleteError);
      setError("Konnte nicht gelöscht werden.");
      return;
    }
    setMembers(members.filter((m) => m.id !== id));
  }

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = members.findIndex((m) => m.id === active.id);
    const newIndex = members.findIndex((m) => m.id === over.id);
    const reordered = arrayMove(members, oldIndex, newIndex);
    const orderedIds = reordered.map((m) => m.id);

    const supabase = createClient();
    const { error: reorderError } = await supabase.rpc("reorder_family_members", {
      member_ids: orderedIds,
    });
    if (reorderError) {
      console.error("Fehler beim Sortieren.", reorderError);
      setError("Reihenfolge konnte nicht gespeichert werden.");
      return;
    }
    reorderMembers(orderedIds);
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
        <h1 className="text-3xl font-bold tracking-tight">Familienmitglieder</h1>
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={members.map((m) => m.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-2">
            {members.map((member) => (
              <SortableMemberRow
                key={member.id}
                member={member}
                onEdit={openEdit}
                onDelete={handleDelete}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      <Button onClick={openCreate} className="gap-2" disabled={!family}>
        <Plus className="w-4 h-4" />
        Mitglied hinzufügen
      </Button>

      {error && <p className="text-sm text-[var(--destructive)]">{error}</p>}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Mitglied bearbeiten" : "Neues Mitglied"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            {error && <p className="text-sm text-[var(--destructive)]">{error}</p>}
            <div className="space-y-1.5">
              <Label>Name</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="z.B. Mama, Papa, Tim"
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="member-phone">WhatsApp-Nummer</Label>
              <Input
                id="member-phone"
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="optional – z. B. +49 170 1234567"
                autoComplete="off"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="member-callmebot-key">CallMeBot-API-Key</Label>
              {(() => {
                const hasKey = !!editing && !!keyStatus?.[editing.id] && !removeKey;
                return (
                  <div className="flex gap-2">
                    <Input
                      id="member-callmebot-key"
                      type="password"
                      autoComplete="off"
                      value={apiKey}
                      onChange={(e) => {
                        setApiKey(e.target.value);
                        setRemoveKey(false);
                      }}
                      placeholder={hasKey ? "hinterlegt – zum Ändern neu eingeben" : "optional – z. B. 123456"}
                    />
                    {hasKey && (
                      <Button type="button" variant="outline" onClick={() => { setRemoveKey(true); setApiKey(""); }}>
                        Entfernen
                      </Button>
                    )}
                  </div>
                );
              })()}
              <p className="text-xs text-[var(--muted-foreground)]">
                {removeKey
                  ? "Key wird beim Speichern entfernt."
                  : <>Für Erinnerungen vor Abfahrt. Den persönlichen Key schickt CallMeBot per WhatsApp —{" "}
                    <a
                      href="https://www.callmebot.com/blog/free-api-whatsapp-messages/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline"
                    >
                      Anleitung
                    </a>.</>}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label>Farbe</Label>
              <div className="flex gap-2 flex-wrap">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    className="w-8 h-8 rounded-full transition-transform hover:scale-110 focus:outline-none"
                    style={{
                      backgroundColor: c,
                      outline: color === c ? `3px solid ${c}` : "none",
                      outlineOffset: "2px",
                    }}
                    onClick={() => setColor(c)}
                    type="button"
                  />
                ))}
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="w-8 h-8 rounded cursor-pointer border-0"
                  title="Eigene Farbe"
                />
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <Label>Erziehungsberechtigt</Label>
                <p className="text-xs text-[var(--muted-foreground)]">
                  Kann Kinder beaufsichtigen
                </p>
              </div>
              <Switch checked={isGuardian} onCheckedChange={setIsGuardian} />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <Label>Kann nicht alleine sein</Label>
                <p className="text-xs text-[var(--muted-foreground)]">
                  Benötigt immer Aufsicht
                </p>
              </div>
              <Switch checked={cannotBeAlone} onCheckedChange={setCannotBeAlone} />
            </div>

            <div className="flex gap-2 pt-2">
              <Button variant="outline" className="flex-1" onClick={() => setDialogOpen(false)}>
                Abbrechen
              </Button>
              <Button className="flex-1" onClick={handleSave} disabled={saving || !name.trim() || !family}>
                {saving ? "Speichern..." : "Speichern"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

    </div>
    </div>
  );
}
