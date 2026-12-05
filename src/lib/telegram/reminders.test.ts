import { describe, it, expect } from "vitest";
import { expandAppointments } from "@/lib/utils/recurrence";
import { appointment, d } from "@/lib/utils/__fixtures__/calendar";
import {
  dueReminders,
  formatIn,
  isReminderDue,
  isValidBotToken,
  isValidChatId,
  isValidReminderMinutes,
  maskBotToken,
  reminderMessage,
  reminderTime,
} from "./reminders";

function occ(overrides: Parameters<typeof appointment>[0] = {}) {
  const appt = appointment({ owner_id: "member-x", ...overrides });
  return expandAppointments([appt], d("2026-06-01"), d("2026-06-30"))[0];
}

describe("isReminderDue", () => {
  it("fires at start minus lead time without travel", () => {
    const o = occ({ start: "2026-06-10 17:00", end: "2026-06-10 18:00" });
    expect(reminderTime(o, 5)).toEqual(d("2026-06-10 16:55"));
    expect(isReminderDue(o, 5, d("2026-06-10 16:54"))).toBe(false);
    expect(isReminderDue(o, 5, d("2026-06-10 16:55"))).toBe(true);
    expect(isReminderDue(o, 5, d("2026-06-10 16:59"))).toBe(true);
    expect(isReminderDue(o, 5, d("2026-06-10 17:00"))).toBe(false);
  });

  it("refers to the departure when travel time is set", () => {
    const o = occ({ start: "2026-06-10 17:00", end: "2026-06-10 18:00", travel_before_min: 20 });
    expect(reminderTime(o, 5)).toEqual(d("2026-06-10 16:35"));
    expect(isReminderDue(o, 5, d("2026-06-10 16:35"))).toBe(true);
    expect(isReminderDue(o, 5, d("2026-06-10 16:40"))).toBe(false);
  });

  it("catches up for at most 15 minutes", () => {
    const o = occ({ start: "2026-06-10 17:00", end: "2026-06-10 18:00" });
    expect(isReminderDue(o, 60, d("2026-06-10 16:15"))).toBe(true);
    expect(isReminderDue(o, 60, d("2026-06-10 16:16"))).toBe(false);
  });

  it("skips appointments without owner, all-day ones and events", () => {
    const now = d("2026-06-10 16:56");
    const base = { start: "2026-06-10 17:00", end: "2026-06-10 18:00" };
    expect(isReminderDue(occ({ ...base, owner_id: null }), 5, now)).toBe(false);
    expect(isReminderDue(occ({ ...base, is_all_day: true }), 5, now)).toBe(false);
    expect(isReminderDue(occ({ ...base, is_event: true }), 5, now)).toBe(false);
  });

  it("works for occurrences of a series", () => {
    const series = appointment({
      owner_id: "member-x",
      start: "2026-06-01 15:00",
      end: "2026-06-01 16:00",
      recurrence_rule: "DTSTART:20260601T100000Z\nRRULE:FREQ=WEEKLY",
    });
    const occurrences = expandAppointments([series], d("2026-06-15 14:00"), d("2026-06-16 14:00"));
    const due = dueReminders(occurrences, 10, d("2026-06-15 14:50"));
    expect(due).toHaveLength(1);
    expect(due[0].occurrenceStart).toEqual(d("2026-06-15 15:00"));
  });
});

describe("telegram_notify and reminders", () => {
  it("skips appointments with telegram_notify off", () => {
    const o = occ({ start: "2026-06-10 17:00", end: "2026-06-10 18:00", telegram_notify: false });
    expect(isReminderDue(o, 5, d("2026-06-10 16:56"))).toBe(false);
  });

  it("sends nothing before appointments without lead time", () => {
    const o = occ({ start: "2026-06-10 17:00", end: "2026-06-10 18:00" });
    expect(isReminderDue(o, null, d("2026-06-10 16:56"))).toBe(false);
  });

  it("fires reminders at their time, independent of the lead", () => {
    const o = occ({ start: "2026-06-10 17:00", end: "2026-06-10 17:15", is_reminder: true, travel_before_min: 20 });
    expect(reminderTime(o, 30)).toEqual(d("2026-06-10 17:00"));
    for (const lead of [null, 30]) {
      expect(isReminderDue(o, lead, d("2026-06-10 16:59"))).toBe(false);
      expect(isReminderDue(o, lead, d("2026-06-10 17:00"))).toBe(true);
      expect(isReminderDue(o, lead, d("2026-06-10 17:15"))).toBe(true);
      expect(isReminderDue(o, lead, d("2026-06-10 17:16"))).toBe(false);
    }
  });

  it("skips reminders without owner or with telegram_notify off", () => {
    const base = { start: "2026-06-10 17:00", end: "2026-06-10 17:15", is_reminder: true };
    const now = d("2026-06-10 17:00");
    expect(isReminderDue(occ({ ...base, owner_id: null }), null, now)).toBe(false);
    expect(isReminderDue(occ({ ...base, telegram_notify: false }), null, now)).toBe(false);
  });

  it("formats reminders with title, date and time only", () => {
    const o = occ({ title: "Müll raus", start: "2026-06-10 17:00", end: "2026-06-10 17:15", is_reminder: true, notes: "x" });
    expect(reminderMessage(o, d("2026-06-10 17:00"))).toBe("🔔 Erinnerung: Müll raus\nMi., 10.06. · 17:00 Uhr");
  });
});

describe("reminderMessage", () => {
  it("mentions the departure when there is travel", () => {
    const o = occ({ title: "Fußball", start: "2026-06-10 17:00", end: "2026-06-10 18:00", travel_before_min: 20 });
    const text = reminderMessage(o, d("2026-06-10 16:35"), { vehicleName: "Bus" });
    expect(text).toContain("Abfahrt in 5 Minuten: Fußball");
    expect(text).toContain("Abfahrt 16:40 · Beginn 17:00");
    expect(text).toContain("Fahrzeug: Bus");
  });

  it("mentions the start otherwise", () => {
    const o = occ({ title: "Zahnarzt", start: "2026-06-10 17:00", end: "2026-06-10 17:30", notes: "Karte mitnehmen" });
    const text = reminderMessage(o, d("2026-06-10 16:55"));
    expect(text).toContain("in 5 Minuten: Zahnarzt");
    expect(text).toContain("Beginn 17:00 · Ende 17:30");
    expect(text).toContain("Karte mitnehmen");
    expect(text).not.toContain("📍");
  });

  it("adds the location with a Google Maps route link", () => {
    const o = occ({ title: "Zahnarzt", start: "2026-06-10 17:00", end: "2026-06-10 17:30", location: " Hauptstr. 5, Berlin " });
    const text = reminderMessage(o, d("2026-06-10 16:55"));
    expect(text).toContain("📍 Hauptstr. 5, Berlin\nhttps://www.google.com/maps/dir/?api=1&destination=Hauptstr.%205%2C%20Berlin");
  });
});

describe("helpers", () => {
  it("formats durations", () => {
    expect(formatIn(60_000)).toBe("in 1 Minute");
    expect(formatIn(90 * 60_000)).toBe("in 1 Stunde 30 Minuten");
    expect(formatIn(120 * 60_000)).toBe("in 2 Stunden");
    expect(formatIn(0)).toBe("jetzt");
  });

  it("validates input", () => {
    expect(isValidReminderMinutes(5)).toBe(true);
    expect(isValidReminderMinutes(0)).toBe(false);
    expect(isValidReminderMinutes(1.5)).toBe(false);
    expect(isValidReminderMinutes(1441)).toBe(false);
    expect(isValidBotToken("123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw")).toBe(true);
    expect(isValidBotToken("not-a-token")).toBe(false);
    expect(isValidChatId("-100123")).toBe(true);
    expect(isValidChatId("abc")).toBe(false);
  });

  it("masks the token", () => {
    expect(maskBotToken("123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw")).toBe("123456789:…Dsaw");
  });
});
