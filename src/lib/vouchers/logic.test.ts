import { describe, expect, it } from "vitest";
import type { Voucher } from "@/lib/supabase/types";
import {
  formatDaysLeft,
  formatVoucherDate,
  giverSuggestions,
  groupVouchers,
  normalizeVoucherInput,
  validateVoucher,
  voucherDaysLeft,
  voucherPrefill,
  voucherStatus,
  type VoucherInput,
} from "./logic";

const today = new Date(2026, 11, 22, 23, 30);

const voucher = (id: string, extra: Partial<Voucher> = {}): Voucher => ({
  id,
  family_id: "f",
  title: id,
  given_by: null,
  recipient_ids: [],
  participant_ids: [],
  valid_until: null,
  notes: null,
  redeemed_on: null,
  appointment_id: null,
  created_at: "2026-12-01T00:00:00Z",
  ...extra,
});

const input = (extra: Partial<VoucherInput> = {}): VoucherInput => ({
  title: "Kino",
  given_by: null,
  recipient_ids: ["m1"],
  participant_ids: [],
  valid_until: null,
  notes: null,
  ...extra,
});

describe("voucherStatus", () => {
  it("gilt am letzten Tag noch, am Folgetag nicht mehr", () => {
    expect(voucherStatus(voucher("a", { valid_until: "2026-12-22" }), today)).toBe("soon");
    expect(voucherStatus(voucher("a", { valid_until: "2026-12-21" }), today)).toBe("expired");
  });

  it("trennt „bald“ und „gültig“ bei 60 Tagen", () => {
    expect(voucherStatus(voucher("a", { valid_until: "2027-02-20" }), today)).toBe("soon");
    expect(voucherStatus(voucher("a", { valid_until: "2027-02-21" }), today)).toBe("valid");
  });

  it("ohne Ablaufdatum gültig; eingelöst schlägt abgelaufen", () => {
    expect(voucherStatus(voucher("a"), today)).toBe("valid");
    expect(voucherStatus(voucher("a", { valid_until: "2020-01-01", redeemed_on: "2019-12-01" }), today)).toBe("redeemed");
  });

  it("zählt Tage über die Zeitumstellung richtig", () => {
    expect(voucherDaysLeft({ valid_until: "2027-03-29" }, new Date(2027, 2, 27, 12))).toBe(2);
  });
});

describe("groupVouchers", () => {
  it("gruppiert in fester Reihenfolge und sortiert nach Ablauf", () => {
    const groups = groupVouchers(
      [
        voucher("ohne"),
        voucher("spät", { valid_until: "2029-12-31" }),
        voucher("neulich", { valid_until: "2026-12-01" }),
        voucher("lange-her", { valid_until: "2025-01-01" }),
        voucher("weg", { redeemed_on: "2026-06-01" }),
        voucher("bald2", { valid_until: "2027-01-31" }),
        voucher("bald1", { valid_until: "2026-12-31" }),
      ],
      today
    );
    expect(groups.map((g) => [g.status, g.vouchers.map((v) => v.id)])).toEqual([
      ["soon", ["bald1", "bald2"]],
      ["valid", ["spät", "ohne"]],
      ["expired", ["neulich", "lange-her"]],
      ["redeemed", ["weg"]],
    ]);
  });
});

describe("Anzeige", () => {
  it("formatiert Datum und Restlaufzeit", () => {
    expect(formatVoucherDate("2027-03-31")).toBe("31.03.2027");
    expect([null, -1, 0, 1, 12].map(formatDaysLeft)).toEqual([
      null,
      "abgelaufen",
      "nur noch heute",
      "noch 1 Tag",
      "noch 12 Tage",
    ]);
  });

  it("schlägt Schenkende ohne Doppelte vor", () => {
    expect(
      giverSuggestions([{ given_by: "Oma" }, { given_by: "oma " }, { given_by: null }, { given_by: "Mama" }], ["Mama", "Papa"])
    ).toEqual(["Mama", "oma", "Papa"]);
  });
});

describe("Eingaben", () => {
  it("bereinigt leere Texte zu null", () => {
    expect(normalizeVoucherInput(input({ title: " Kino ", given_by: " ", valid_until: "", notes: "" }))).toEqual(input());
  });

  it("verlangt Wofür und Beschenkte", () => {
    expect(validateVoucher(input())).toBeNull();
    expect(validateVoucher(input({ title: "" }))).toMatch(/wofür/);
    expect(validateVoucher(input({ recipient_ids: [] }))).toMatch(/bekommen/);
    expect(validateVoucher(input({ title: "x".repeat(201) }))).toMatch(/zu lang/);
  });
});

describe("voucherPrefill", () => {
  const ids = ["m1", "m2", "m3"];

  it("macht aus „Wer darf mit“ die Teilnehmer, Inhaber ist die beschenkte Person", () => {
    const v = voucher("Therme", {
      given_by: "Oma",
      recipient_ids: ["m2"],
      participant_ids: ["m1", "m2"],
      valid_until: "2027-01-15",
      notes: "Code 123",
    });
    expect(voucherPrefill(v, ids)).toEqual({
      title: "Therme",
      notes: "🎁 Gutschein von Oma, gültig bis 15.01.2027\nCode 123",
      ownerId: "m2",
      isAllFamily: false,
      participantIds: ["m1"],
    });
  });

  it("nimmt ohne Angabe die Beschenkten", () => {
    expect(voucherPrefill(voucher("Kino", { recipient_ids: ["m3", "weg"] }), ids)).toMatchObject({
      notes: "🎁 Gutschein",
      ownerId: "m3",
      participantIds: [],
    });
  });

  it("wird zum Familientermin, wenn alle mitdürfen", () => {
    expect(voucherPrefill(voucher("Zoo", { recipient_ids: ["m1"], participant_ids: ids }), ids)).toMatchObject({
      isAllFamily: true,
      participantIds: ids,
    });
  });

  it("Inhaber ist jemand, der mitdarf, auch wenn die beschenkte Person nicht dabei ist", () => {
    expect(voucherPrefill(voucher("Kurs", { recipient_ids: ["m1"], participant_ids: ["m2", "m3"] }), ids)).toMatchObject({
      ownerId: "m2",
      participantIds: ["m3"],
    });
  });
});
