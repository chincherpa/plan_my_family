import { describe, expect, it } from "vitest";
import { collectAnniversaries, upcomingAnniversaries } from "@/lib/anniversaries";
import type { GiftIdea } from "@/lib/supabase/types";
import { appointment, d } from "@/lib/utils/__fixtures__/calendar";
import { giftStatusUpdate, groupGiftIdeas, openIdeaCounts } from "./logic";

const birthday = (id: string, title: string, day: string) =>
  appointment({
    id,
    title,
    start: `${day} 00:00`,
    end: `${day} 23:59`,
    is_event: true,
    is_all_day: true,
    anniversary_kind: "birthday",
    recurrence_rule: "FREQ=YEARLY",
  });

const upcoming = upcomingAnniversaries(
  collectAnniversaries([birthday("oma", "Oma", "1950-03-01"), birthday("lena", "Lena", "2015-01-05")]),
  d("2026-12-22 12:00")
);

const idea = (id: string, extra: Partial<GiftIdea>): GiftIdea => ({
  id,
  family_id: "f",
  person: "X",
  anniversary_id: null,
  title: id,
  notes: null,
  status: "idea",
  given_on: null,
  created_at: `2026-12-01T00:00:0${id.length}Z`,
  ...extra,
});

describe("groupGiftIdeas", () => {
  it("sortiert nach nächstem Jahrestag, danach Personen ohne Jahrestag alphabetisch", () => {
    const groups = groupGiftIdeas(
      [
        idea("a", { person: "Zoe" }),
        idea("b", { person: "Oma", anniversary_id: "oma" }),
        idea("c", { person: "alter Name", anniversary_id: "lena" }),
        idea("d", { person: "Änne" }),
        idea("e", { person: "zoe " }),
      ],
      upcoming
    );
    expect(groups.map((g) => [g.person, g.ideas.length])).toEqual([
      ["Lena", 1],
      ["Oma", 1],
      ["Änne", 1],
      ["Zoe", 2],
    ]);
  });

  it("behält Ideen, deren Jahrestag gelöscht wurde, unter dem Namen", () => {
    const [group] = groupGiftIdeas([idea("a", { person: "Opa", anniversary_id: "weg" })], upcoming);
    expect(group).toMatchObject({ person: "Opa", upcoming: null });
  });

  it("zeigt Verschenktes zuletzt, neuestes zuerst", () => {
    const [group] = groupGiftIdeas(
      [
        idea("a", { status: "given", given_on: "2024-01-05" }),
        idea("bb", { status: "given", given_on: "2025-01-05" }),
        idea("ccc", { status: "bought" }),
        idea("dddd", {}),
      ],
      upcoming
    );
    expect(group.ideas.map((i) => i.id)).toEqual(["dddd", "ccc", "bb", "a"]);
  });
});

it("openIdeaCounts zählt nur nicht Verschenktes mit Jahrestag", () => {
  const counts = openIdeaCounts([
    idea("a", { anniversary_id: "oma" }),
    idea("b", { anniversary_id: "oma", status: "bought" }),
    idea("c", { anniversary_id: "oma", status: "given" }),
    idea("d", {}),
  ]);
  expect([...counts]).toEqual([["oma", 2]]);
});

it("giftStatusUpdate setzt und löscht das Datum", () => {
  expect(giftStatusUpdate("given", "2026-12-24")).toEqual({ status: "given", given_on: "2026-12-24" });
  expect(giftStatusUpdate("idea", "2026-12-24")).toEqual({ status: "idea", given_on: null });
});
