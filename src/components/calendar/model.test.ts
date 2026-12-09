import { describe, it, expect } from "vitest";
import { appointment, d, occurrence } from "@/lib/utils/__fixtures__/calendar";
import type { SchoolHoliday } from "@/lib/supabase/types";
import {
  EVENT_COLOR,
  HOLIDAY_COLOR,
  buildDayData,
  examSubject,
  isExamTitle,
  parseColumnMode,
  parseDayFilter,
  readableGridWidth,
  READABLE_COLUMN_PX,
  READABLE_SIDE_SLOT_PX,
  sideBarItems,
  sideGutterWidth,
  studyAlpha,
  studyBeamsOn,
  studyCountdown,
  upcomingDays,
} from "./model";

const herbst: SchoolHoliday = {
  id: "h1",
  family_id: "family-1",
  name: "Herbstferien 2027",
  start_date: "2027-11-02",
  end_date: "2027-11-06",
  created_at: "2027-01-01T00:00:00Z",
};

describe("sideBarItems", () => {
  const birthday = appointment({
    title: "Anna",
    is_event: true,
    is_all_day: true,
    anniversary_kind: "birthday",
    start: "2027-11-03 00:00",
    end: "2027-11-04 00:00",
  });
  const allDay = appointment({
    title: "Ausflug",
    is_all_day: true,
    start: "2027-11-03 00:00",
    end: "2027-11-04 00:00",
  });

  it("lists holidays first, then Ereignisse — but not plain all-day appointments", () => {
    const data = buildDayData(d("2027-11-03"), [occurrence(birthday), occurrence(allDay)], []);
    const items = sideBarItems(data, [herbst]);
    expect(items.map((i) => [i.title, i.color, !!i.occ])).toEqual([
      ["Schulferien: Herbstferien 2027", HOLIDAY_COLOR, false],
      ["Anna", EVENT_COLOR, true],
    ]);
  });

  it("is empty on a day without holidays or Ereignisse", () => {
    const data = buildDayData(d("2027-11-08"), [occurrence(birthday)], []);
    expect(sideBarItems(data, [herbst])).toEqual([]);
  });
});

describe("sideGutterWidth", () => {
  it("takes no space when no day needs a bar", () => {
    expect(sideGutterWidth(0)).toBe(0);
    expect(sideGutterWidth(2)).toBeGreaterThan(sideGutterWidth(1));
  });
});

describe("upcomingDays", () => {
  // Sonntag, 22.11.2026
  const sunday = new Date(2026, 10, 22);

  it("liefert ohne Filter die nächsten Tage", () => {
    const days = upcomingDays(sunday, 3, "all", 365);
    expect(days.map((x) => x.getDate())).toEqual([23, 24, 25]);
  });

  it("zeigt nur Wochenenden", () => {
    const days = upcomingDays(sunday, 4, "weekend", 365);
    expect(days.map((x) => [x.getDate(), x.getDay()])).toEqual([
      [28, 6],
      [29, 0],
      [5, 6],
      [6, 0],
    ]);
  });

  it("zeigt nur einen Wochentag", () => {
    const days = upcomingDays(sunday, 3, 1, 365);
    expect(days.map((x) => x.getDate())).toEqual([23, 30, 7]);
  });

  it("schaut nicht weiter als maxDays", () => {
    expect(upcomingDays(sunday, 10, 1, 14)).toHaveLength(2);
  });
});

describe("parseDayFilter", () => {
  it("erkennt gültige Werte und fällt sonst auf 'all' zurück", () => {
    expect(parseDayFilter("weekend")).toBe("weekend");
    expect(parseDayFilter("0")).toBe(0);
    expect(parseDayFilter("6")).toBe(6);
    expect(parseDayFilter("7")).toBe("all");
    expect(parseDayFilter("")).toBe("all");
    expect(parseDayFilter(null)).toBe("all");
  });
});

describe("parseColumnMode", () => {
  it("defaults to readable", () => {
    expect(parseColumnMode(null)).toBe("readable");
    expect(parseColumnMode("junk")).toBe("readable");
    expect(parseColumnMode("readable")).toBe("readable");
    expect(parseColumnMode("compact")).toBe("compact");
  });
});

describe("readableGridWidth", () => {
  it("sums column minimums, gaps and side gutter", () => {
    expect(readableGridWidth(6, 0)).toBe(6 * READABLE_COLUMN_PX + 5 * 4);
    expect(readableGridWidth(6, 1)).toBe(6 * READABLE_COLUMN_PX + 5 * 4 + sideGutterWidth(1, READABLE_SIDE_SLOT_PX));
    expect(sideGutterWidth(1, READABLE_SIDE_SLOT_PX)).toBeGreaterThan(sideGutterWidth(1));
    expect(readableGridWidth(0, 0)).toBe(0);
  });
});

describe("Lernstrahl vor Klassenarbeiten", () => {
  const ka = appointment({ title: "KA Mathe", start: "2027-11-10 08:00", end: "2027-11-10 09:30" });
  const other = appointment({ title: "Karate", start: "2027-11-10 15:00", end: "2027-11-10 16:00" });

  it("erkennt Klassenarbeiten am Titelanfang „KA “", () => {
    expect(isExamTitle("KA Mathe")).toBe(true);
    expect(isExamTitle("  ka Englisch")).toBe(true);
    expect(isExamTitle("Karate")).toBe(false);
    expect(isExamTitle("KA")).toBe(false);
    expect(isExamTitle("Elternabend KA Mathe")).toBe(false);
    expect(examSubject("KA  Mathe ")).toBe("Mathe");
  });

  it("zeigt die Lernzeit 7 Tage vorher bis zum KA-Tag", () => {
    const occs = [occurrence(ka), occurrence(other)];
    const days = (date: string) => studyBeamsOn(d(date), occs).map((b) => b.daysLeft);
    expect(days("2027-11-02")).toEqual([]);
    expect(days("2027-11-03")).toEqual([7]);
    expect(days("2027-11-09")).toEqual([1]);
    expect(days("2027-11-10")).toEqual([0]);
    expect(days("2027-11-11")).toEqual([]);
  });

  it("zählt Kalendertage auch über die Zeitumstellung", () => {
    const occ = occurrence(appointment({ title: "KA Deutsch", start: "2027-11-01 08:00", end: "2027-11-01 09:00" }));
    // Ende der Sommerzeit am 31.10.2027
    expect(studyBeamsOn(d("2027-10-28"), [occ]).map((b) => b.daysLeft)).toEqual([4]);
  });

  it("legt die Lernzeit in buildDayData ab, nächste Klassenarbeit zuerst", () => {
    const later = appointment({ title: "KA Englisch", start: "2027-11-12 08:00", end: "2027-11-12 09:00" });
    const data = buildDayData(d("2027-11-08"), [occurrence(later), occurrence(ka)], []);
    expect(data.study.map((b) => [b.subject, b.daysLeft])).toEqual([
      ["Mathe", 2],
      ["Englisch", 4],
    ]);
  });

  it("wird zur Klassenarbeit hin kräftiger", () => {
    const alphas = [7, 6, 3, 1, 0].map(studyAlpha);
    expect(alphas).toEqual([...alphas].sort((a, b) => a - b));
    expect(studyAlpha(7)).toBeGreaterThan(0);
  });

  it("formuliert den Countdown", () => {
    expect([0, 1, 3].map(studyCountdown)).toEqual(["heute", "morgen", "in 3 Tagen"]);
  });
});
