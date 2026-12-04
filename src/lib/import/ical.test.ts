import { describe, it, expect } from "vitest";
import { normalizeAll, resolveEntries } from "@/lib/import/appointmentImport";
import { looksLikeIcal, normalizeIcalUrl, parseIcal, withTarget } from "@/lib/import/ical";
import { isPublicAddress } from "@/lib/import/publicAddress";
import { member } from "@/lib/utils/__fixtures__/calendar";

const cal = (...lines: string[]) =>
  ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Test//DE", ...lines, "END:VCALENDAR"].join("\r\n") + "\r\n";

const itemsOf = (text: string) => {
  const parsed = parseIcal(text);
  expect(parsed.fileErrors).toEqual([]);
  return parsed.items as Record<string, unknown>[];
};

describe("parseIcal", () => {
  it("liest einen Abfallkalender mit ganztägigen Terminen (DTEND exklusiv)", () => {
    const text = cal(
      "BEGIN:VEVENT",
      "UID:1@aws",
      "DTSTAMP:20261201T080000Z",
      "DTSTART;VALUE=DATE:20261208",
      "DTEND;VALUE=DATE:20261209",
      "SUMMARY:Restmüll",
      "DESCRIPTION:Bitte Tonne bis 6 Uhr bereitstellen",
      "BEGIN:VALARM",
      "TRIGGER:-PT12H",
      "ACTION:DISPLAY",
      "DESCRIPTION:Erinnerung",
      "END:VALARM",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:2@aws",
      "DTSTART;VALUE=DATE:20261204",
      "SUMMARY:Gelber Sack",
      "END:VEVENT"
    );
    const items = itemsOf(text);
    // nach Start sortiert
    expect(items).toEqual([
      { title: "Gelber Sack", start: "2026-12-04", allDay: true },
      {
        title: "Restmüll",
        start: "2026-12-08",
        allDay: true,
        notes: "Bitte Tonne bis 6 Uhr bereitstellen",
      },
    ]);
    const [gelb, rest] = normalizeAll(withTarget(items, { kind: "everyone" }));
    expect(rest.errors).toEqual([]);
    expect(rest.allDay).toBe(true);
    expect(rest.everyone).toBe(true);
    expect(rest.start).toEqual(new Date(2026, 11, 8));
    expect(rest.end).toEqual(new Date(2026, 11, 8, 23, 59, 59));
    expect(gelb.end).toEqual(new Date(2026, 11, 4, 23, 59, 59));
  });

  it("mehrtägige Ganztagstermine enden am letzten Tag", () => {
    const [item] = itemsOf(
      cal("BEGIN:VEVENT", "DTSTART;VALUE=DATE:20261223", "DTEND;VALUE=DATE:20270107", "SUMMARY:Ferien", "END:VEVENT")
    );
    expect(item).toMatchObject({ start: "2026-12-23", end: "2027-01-06", allDay: true });
  });

  it("entfaltet Zeilen und wandelt Escapes zurück", () => {
    const [item] = itemsOf(
      cal(
        "BEGIN:VEVENT",
        "DTSTART:20261210T170000",
        "SUMMARY:Elternabend\\, Klasse 3b",
        "DESCRIPTION:Zeile 1\\nZeile 2 mit sehr langem Text, der umgebrochen",
        "  wurde\\; Ende",
        "LOCATION:Aula",
        "END:VEVENT"
      )
    );
    expect(item.title).toBe("Elternabend, Klasse 3b");
    expect(item.notes).toBe("Zeile 1\nZeile 2 mit sehr langem Text, der umgebrochen wurde; Ende");
    expect(item.location).toBe("Aula");
  });

  it("rechnet UTC und TZID in lokale Zeit um, floating bleibt lokal", () => {
    const items = itemsOf(
      cal(
        "BEGIN:VEVENT",
        "DTSTART:20261210T160000Z",
        "DTEND:20261210T170000Z",
        "SUMMARY:A",
        "END:VEVENT",
        "BEGIN:VEVENT",
        'DTSTART;TZID="America/New_York":20260701T090000',
        "DURATION:PT1H30M",
        "SUMMARY:B",
        "END:VEVENT",
        "BEGIN:VEVENT",
        "DTSTART;TZID=Europe/Berlin:20260329T090000",
        "DTEND;TZID=Europe/Berlin:20260329T100000",
        "SUMMARY:C",
        "END:VEVENT"
      )
    );
    const [c, b, a] = normalizeAll(items); // nach Start sortiert
    expect(a.start).toEqual(new Date(2026, 11, 10, 17, 0));
    expect(a.end).toEqual(new Date(2026, 11, 10, 18, 0));
    expect(b.start).toEqual(new Date(2026, 6, 1, 15, 0)); // 9:00 New York = 15:00 Berlin (Sommer)
    expect(b.end).toEqual(new Date(2026, 6, 1, 16, 30));
    expect(c.start).toEqual(new Date(2026, 2, 29, 9, 0)); // Tag der Zeitumstellung
  });

  it("übernimmt RRULE, EXDATE und geänderte Einzeltermine (RECURRENCE-ID)", () => {
    const items = itemsOf(
      cal(
        "BEGIN:VEVENT",
        "UID:serie",
        "DTSTART;VALUE=DATE:20261202",
        "RRULE:FREQ=WEEKLY;INTERVAL=2;WKST=MO;UNTIL=20270331",
        "EXDATE;VALUE=DATE:20261230",
        "SUMMARY:Biotonne",
        "END:VEVENT",
        "BEGIN:VEVENT",
        "UID:serie",
        "RECURRENCE-ID;VALUE=DATE:20261216",
        "DTSTART;VALUE=DATE:20261217",
        "SUMMARY:Biotonne (verschoben)",
        "END:VEVENT"
      )
    );
    expect(items[0]).toMatchObject({
      title: "Biotonne",
      repeat: { rrule: "FREQ=WEEKLY;INTERVAL=2;UNTIL=20270331", skip: ["2026-12-30", "2026-12-16"] },
    });
    expect(items[1]).toMatchObject({ title: "Biotonne (verschoben)", start: "2026-12-17" });
    const [serie, single] = normalizeAll(withTarget(items, { kind: "event" }));
    expect(serie.errors).toEqual([]);
    expect(serie.recurrence?.skipDates).toEqual(["2026-12-30", "2026-12-16"]);
    expect(single.recurrence).toBeNull();
  });

  it("überspringt abgesagte Termine und meldet Nicht-iCal", () => {
    expect(parseIcal("title;start\nA;2026-01-01").fileErrors).toHaveLength(1);
    expect(
      parseIcal(cal("BEGIN:VEVENT", "STATUS:CANCELLED", "DTSTART:20261210T170000", "SUMMARY:X", "END:VEVENT")).fileErrors
    ).toEqual(["Der Kalender enthält keine Termine."]);
    expect(looksLikeIcal("﻿BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(looksLikeIcal("title;start")).toBe(false);
  });

  it("ordnet einem Mitglied zu und erkennt erneut importierte Termine als Duplikate", () => {
    const anna = member({ id: "m-anna", name: "Anna" });
    const items = itemsOf(cal("BEGIN:VEVENT", "DTSTART;VALUE=DATE:20261208", "SUMMARY:Altpapier", "END:VEVENT"));
    const ctx = {
      familyId: "f",
      members: [anna],
      vehicles: [],
      existing: [],
      personMap: {},
      vehicleMap: {},
      importDuplicates: new Set<number>(),
    };
    const [row] = resolveEntries(normalizeAll(withTarget(items, { kind: "member", name: "Anna" })), ctx);
    expect(row.status).toBe("ok");
    expect(row.appointment).toMatchObject({ owner_id: "m-anna", is_all_day: true, is_all_family: false });
  });
});

describe("normalizeIcalUrl", () => {
  it("wandelt webcal in https und lehnt andere Protokolle ab", () => {
    expect(normalizeIcalUrl("webcal://example.org/a.ics")?.toString()).toBe("https://example.org/a.ics");
    expect(normalizeIcalUrl(" https://service.stuttgart.de/x?a=1&b%5B0%5D=2 ")?.hostname).toBe("service.stuttgart.de");
    expect(normalizeIcalUrl("file:///etc/passwd")).toBeNull();
    expect(normalizeIcalUrl("https://user:pw@example.org/")).toBeNull();
    expect(normalizeIcalUrl("kein link")).toBeNull();
  });
});

describe("isPublicAddress", () => {
  it.each([
    ["93.184.216.34", true],
    ["2a00:1450:4001:80b::200e", true],
    ["127.0.0.1", false],
    ["10.1.2.3", false],
    ["172.20.0.1", false],
    ["192.168.1.1", false],
    ["169.254.169.254", false],
    ["100.64.0.1", false],
    ["0.0.0.0", false],
    ["::1", false],
    ["::", false],
    ["fd00::1", false],
    ["fe80::1", false],
    ["::ffff:127.0.0.1", false],
    ["::ffff:8.8.8.8", true],
    ["kaputt", false],
  ])("%s → %s", (ip, expected) => {
    expect(isPublicAddress(ip)).toBe(expected);
  });
});
