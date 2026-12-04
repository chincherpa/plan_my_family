import { describe, expect, it } from "vitest";
import {
  MAX_LOCATION_LENGTH,
  lastLocationForTitle,
  locationSuggestions,
  mapsDirectionsUrl,
  mapsEmbedUrl,
  mapsSearchUrl,
  normalizeLocation,
  type LocatedAppointment,
} from "./location";

const appt = (title: string, location: string | null, start: string, extra: Partial<LocatedAppointment> = {}) => ({
  title,
  location,
  start_time: `${start}T10:00:00.000Z`,
  ...extra,
});

describe("normalizeLocation", () => {
  it("fasst Leerzeichen zusammen und liefert null für leer", () => {
    expect(normalizeLocation("  Hauptstr.   5 \n Berlin ")).toBe("Hauptstr. 5 Berlin");
    expect(normalizeLocation("   ")).toBeNull();
    expect(normalizeLocation(null)).toBeNull();
  });
  it("kürzt auf die erlaubte Länge", () => {
    expect(normalizeLocation("x".repeat(400))).toHaveLength(MAX_LOCATION_LENGTH);
  });
});

describe("Google-Maps-Links", () => {
  it("kodiert den Ort", () => {
    expect(mapsSearchUrl("Praxis Dr. Müller, Hauptstr. 5 & Co")).toBe(
      "https://www.google.com/maps/search/?api=1&query=Praxis%20Dr.%20M%C3%BCller%2C%20Hauptstr.%205%20%26%20Co"
    );
    expect(mapsDirectionsUrl(" Kita ")).toBe("https://www.google.com/maps/dir/?api=1&destination=Kita");
    expect(mapsEmbedUrl("Kita")).toContain("q=Kita");
    expect(mapsEmbedUrl("Kita")).toContain("output=embed");
  });
});

describe("lastLocationForTitle", () => {
  const all = [
    appt("Zahnarzt", "Praxis Alt", "2026-01-10"),
    appt("zahnarzt ", "Praxis Neu, Hauptstr. 5", "2026-06-10"),
    appt("Zahnarzt", null, "2026-09-10"),
    appt("Zahnarzt", "Gelöscht", "2026-10-10", { is_deleted: true }),
    appt("Kinderarzt", "Kinderpraxis", "2026-11-10"),
  ];

  it("nimmt den jüngsten Termin mit gleichem Titel und Ort", () => {
    expect(lastLocationForTitle("ZAHNARZT", all)?.location).toBe("Praxis Neu, Hauptstr. 5");
  });
  it("ignoriert Termine ohne Ort und gelöschte", () => {
    expect(lastLocationForTitle("Zahnarzt", all)?.from.start_time).toContain("2026-06-10");
  });
  it("liefert null ohne Treffer oder ohne Titel", () => {
    expect(lastLocationForTitle("Friseur", all)).toBeNull();
    expect(lastLocationForTitle("  ", all)).toBeNull();
    expect(lastLocationForTitle("Zahn", all)).toBeNull();
  });
});

describe("locationSuggestions", () => {
  const all = [
    appt("Fußball", "Sportplatz Nord", "2026-01-01"),
    appt("Fußball", "Sportplatz Nord", "2026-01-08"),
    appt("Turnier", "sportplatz nord", "2026-02-01"),
    appt("Schwimmen", "Hallenbad Süd", "2026-01-02"),
    appt("Zahnarzt", "Praxis am Sportpark", "2026-01-03"),
    appt("Weg", "Alt", "2026-01-03", { is_deleted: true }),
  ];

  it("gruppiert Schreibweisen, zählt und nennt die Titel", () => {
    const [first] = locationSuggestions("", all);
    expect(first.location).toBe("sportplatz nord"); // jüngste Schreibweise
    expect(first.count).toBe(3);
    expect(first.titles).toEqual(["Fußball", "Turnier"]);
  });
  it("Treffer am Anfang vor Treffern im Wort", () => {
    expect(locationSuggestions("sport", all).map((s) => s.location)).toEqual([
      "sportplatz nord",
      "Praxis am Sportpark",
    ]);
  });
  it("findet auch mitten im Wort, schlägt den exakten Ort nicht erneut vor", () => {
    expect(locationSuggestions("bad", all).map((s) => s.location)).toEqual(["Hallenbad Süd"]);
    expect(locationSuggestions("Hallenbad Süd", all)).toEqual([]);
  });
  it("ignoriert gelöschte Termine", () => {
    expect(locationSuggestions("alt", all)).toEqual([]);
  });
});
