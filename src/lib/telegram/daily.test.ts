import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Family } from "@/lib/supabase/types";
import { d, member } from "@/lib/utils/__fixtures__/calendar";

vi.mock("server-only", () => ({}));
const sendMessage = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({ sendMessage }));

import { sendDigests, sendVoucherReminders } from "./daily";

type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;

/** Kleiner Supabase-Ersatz: wertet die hier benutzten Filter auf Arrays aus. */
function fakeDb() {
  return {
    from(table: string) {
      const rows = (tables[table] ??= []);
      const filters: ((r: Row) => boolean)[] = [];
      let op: "select" | "delete" = "select";
      let result: Row[] | null = null;
      const matching = () => rows.filter((r) => filters.every((f) => f(r)));
      const query = {
        select: () => query,
        order: () => query,
        eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), query),
        is: (c: string, v: unknown) => (filters.push((r) => r[c] === v), query),
        in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), query),
        lte: (c: string, v: string) => (filters.push((r) => r[c] !== null && (r[c] as string) <= v), query),
        delete: () => ((op = "delete"), query),
        upsert: (v: Row) => {
          const exists = rows.some((r) => r.member_id === v.member_id && r.message_key === v.message_key);
          if (!exists) rows.push(v);
          result = exists ? [] : [v];
          return query;
        },
        maybeSingle: () => Promise.resolve({ data: matching()[0] ?? null, error: null }),
        then: (resolve: (r: { data: Row[]; error: null }) => unknown) => {
          const data = result ?? matching();
          if (op === "delete") tables[table] = rows.filter((r) => !data.includes(r));
          return Promise.resolve({ data, error: null }).then(resolve);
        },
      };
      return query;
    },
  } as unknown as Parameters<typeof sendDigests>[0];
}

const family = { id: "family-1", telegram_digest_time: "07:00:00", telegram_voucher_reminders: true } as Family;
const recipients = ["m1", "m2"].map((id) => ({ member_id: id, bot_token: `t-${id}`, chat_id: `c-${id}` }));
const newCounts = () => ({ sent: 0, skipped: 0, failed: 0 });
const voucher = (id: string, valid_until: string, extra: Row = {}) => ({
  id,
  family_id: "family-1",
  title: id,
  given_by: null,
  recipient_ids: ["m1"],
  participant_ids: [],
  redeemed_on: null,
  valid_until,
  ...extra,
});

beforeEach(() => {
  sendMessage.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  tables = {
    family_members: [member({ id: "m1", name: "Mama" }), member({ id: "m2", name: "Papa" })] as unknown as Row[],
  };
});

describe("sendDigests", () => {
  const load = vi.fn(async () => []);
  const run = async (time: string, fam = family) => {
    const counts = newCounts();
    await sendDigests(fakeDb(), fam, recipients, load, d(`2026-12-22 ${time}`), counts);
    return counts;
  };
  beforeEach(() => load.mockClear());

  it("schickt jeder Person einmal am Tag eine eigene Übersicht", async () => {
    expect(await run("07:00")).toEqual({ sent: 2, skipped: 0, failed: 0 });
    expect(sendMessage.mock.calls.map(([token, chat]) => [token, chat])).toEqual([["t-m1", "c-m1"], ["t-m2", "c-m2"]]);
    expect(sendMessage.mock.calls[1][2]).toContain("Guten Morgen, Papa!");

    expect(await run("07:01")).toEqual({ sent: 0, skipped: 0, failed: 0 });
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("tut außerhalb der Uhrzeit und ohne Migration nichts", async () => {
    await run("06:59");
    await run("08:00");
    await run("07:00", { id: "family-1" } as Family);
    expect(load).not.toHaveBeenCalled();
  });

  it("versucht es nach einem Sendefehler noch einmal", async () => {
    sendMessage.mockRejectedValueOnce(new Error("Telegram weg"));
    expect(await run("07:00")).toEqual({ sent: 1, skipped: 0, failed: 1 });
    expect(await run("07:01")).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(sendMessage.mock.calls.at(-1)?.[0]).toBe("t-m1");
  });
});

describe("sendVoucherReminders", () => {
  const run = async (time: string, fam = family) => {
    const counts = newCounts();
    await sendVoucherReminders(fakeDb(), fam, recipients, d(`2026-12-22 ${time}`), counts);
    return counts;
  };

  it("meldet genau 60 und 14 Tage vorher, je einmal", async () => {
    tables.vouchers = [
      voucher("in 60", "2027-02-20"),
      voucher("in 14", "2027-01-05"),
      voucher("in 15", "2027-01-06"),
      voucher("eingelöst", "2027-01-05", { redeemed_on: "2026-12-01" }),
    ];
    expect((await run("10:00")).sent).toBe(2);
    expect((await run("10:01")).sent).toBe(0);
    const texts = sendMessage.mock.calls.map((c) => c[2] as string);
    expect(texts[0]).toContain("in 60");
    expect(texts[1]).toContain("Gültig bis 05.01.2027");
    expect(sendMessage.mock.calls.every((c) => c[0] === "t-m1")).toBe(true);
  });

  it("geht an alle, wenn keine beschenkte Person Telegram hat", async () => {
    tables.vouchers = [voucher("Kino", "2027-01-05", { recipient_ids: ["m4"] })];
    expect((await run("10:00")).sent).toBe(2);
  });

  it("schweigt, wenn abgeschaltet oder zur falschen Zeit", async () => {
    tables.vouchers = [voucher("Kino", "2027-01-05")];
    await run("09:59");
    await run("10:00", { ...family, telegram_voucher_reminders: false });
    await run("10:00", { id: "family-1" } as Family);
    expect(sendMessage).not.toHaveBeenCalled();
  });
});
