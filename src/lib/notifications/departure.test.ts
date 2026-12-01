import { describe, expect, it } from "vitest";
import { appointment, d, member, participant } from "@/lib/utils/__fixtures__/calendar";
import { departureMessage, departureRecipients, dueDepartureReminders } from "./departure";

const mama = member({ name: "Mama", whatsapp_phone: "+491701111111" });
const papa = member({ name: "Papa", whatsapp_phone: "+491702222222" });
const kind = member({ name: "Kind", whatsapp_phone: null });
const members = [mama, papa, kind];

describe("departureRecipients", () => {
  it("Besitzer plus Teilnehmer", () => {
    const appt = appointment({ owner_id: mama.id, participants: [participant(kind.id)] });
    expect(departureRecipients(appt, members).map((m) => m.name)).toEqual(["Mama", "Kind"]);
  });

  it("„Alle“ ohne Teilnehmerliste = alle Mitglieder", () => {
    const appt = appointment({ is_all_family: true });
    expect(departureRecipients(appt, members)).toHaveLength(3);
  });

  it("„Alle“ mit eingeschränkter Liste", () => {
    const appt = appointment({ is_all_family: true, participants: [participant(papa.id)] });
    expect(departureRecipients(appt, members).map((m) => m.name)).toEqual(["Papa"]);
  });
});

describe("dueDepartureReminders", () => {
  // Beginn 10:00, 30 Min. Anfahrt → Abfahrt 9:30, Nachricht um 9:25
  const base = {
    start: "2026-06-01 10:00",
    end: "2026-06-01 11:00",
    travel_before_min: 30,
    owner_id: mama.id,
    send_departure_notification: true,
  };

  it("fällig ab 5 Minuten vor der Abfahrt", () => {
    const appt = appointment(base);
    expect(dueDepartureReminders([appt], members, [], d("2026-06-01 09:24"))).toHaveLength(0);
    const [due] = dueDepartureReminders([appt], members, [], d("2026-06-01 09:25"));
    expect(due.departure).toEqual(d("2026-06-01 09:30"));
    expect(due.recipients.map((m) => m.name)).toEqual(["Mama"]);
  });

  it("wird bis zur Abfahrt nachgeholt, danach nicht mehr", () => {
    const appt = appointment(base);
    expect(dueDepartureReminders([appt], members, [], d("2026-06-01 09:29"))).toHaveLength(1);
    expect(dueDepartureReminders([appt], members, [], d("2026-06-01 09:30"))).toHaveLength(0);
  });

  it("ohne Anfahrt zählt der Beginn als Abfahrt", () => {
    const appt = appointment({ ...base, travel_before_min: 0 });
    expect(dueDepartureReminders([appt], members, [], d("2026-06-01 09:55"))).toHaveLength(1);
  });

  it("nur mit Häkchen, nicht ganztägig, nicht für Mitglieder ohne Nummer", () => {
    const now = d("2026-06-01 09:26");
    expect(dueDepartureReminders([appointment({ ...base, send_departure_notification: false })], members, [], now)).toEqual([]);
    expect(dueDepartureReminders([appointment({ ...base, is_all_day: true })], members, [], now)).toEqual([]);
    expect(dueDepartureReminders([appointment({ ...base, owner_id: kind.id })], members, [], now)).toEqual([]);
  });

  it("Serien: jedes Vorkommen, gelöschte Vorkommen nicht", () => {
    const series = appointment({
      ...base,
      id: "series",
      recurrence_rule: "DTSTART:20260601T100000Z\nRRULE:FREQ=DAILY;COUNT=5",
    });
    const [due] = dueDepartureReminders([series], members, [], d("2026-06-03 09:26"));
    expect(due.occurrence.occurrenceStart).toEqual(d("2026-06-03 10:00"));

    const deleted = appointment({
      recurrence_parent_id: "series",
      exception_date: "2026-06-03",
      is_deleted: true,
      start: "2026-06-03 10:00",
      end: "2026-06-03 11:00",
    });
    expect(dueDepartureReminders([series, deleted], members, [], d("2026-06-03 09:26"))).toEqual([]);
  });
});

describe("departureMessage", () => {
  it("nennt Abfahrt, Beginn und Mitfahrer", () => {
    const appt = appointment({
      title: "Schwimmen",
      notes: "Badekappe!",
      start: "2026-06-01 10:00",
      end: "2026-06-01 11:00",
      travel_before_min: 30,
      owner_id: mama.id,
      participants: [participant(papa.id)],
      send_departure_notification: true,
    });
    const [reminder] = dueDepartureReminders([appt], members, [], d("2026-06-01 09:25"));
    const text = departureMessage(reminder, mama, members);
    expect(text).toContain("*Abfahrt um 09:30*: Schwimmen");
    expect(text).toContain("Beginn: 10:00 Uhr");
    expect(text).toContain("Fahrzeit: 30 Min.");
    expect(text).toContain("Mit dabei: Papa");
    expect(text).toContain("Badekappe!");
  });
});
