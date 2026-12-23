import { describe, expect, it } from "vitest";
import { NAV_LINKS, splitPhoneNav, visibleNavLinks } from "./navigation";

const hrefs = (links: { href: string }[]) => links.map((l) => l.href);

describe("visibleNavLinks", () => {
  it("zeigt ohne Auswahl alle Seiten", () => {
    expect(visibleNavLinks([])).toEqual(NAV_LINKS);
  });

  it("blendet genau die gewählten Seiten aus", () => {
    const visible = hrefs(visibleNavLinks(["/", "/notes"]));
    expect(visible).not.toContain("/");
    expect(visible).not.toContain("/notes");
    expect(visible).toHaveLength(NAV_LINKS.length - 2);
  });

  it("lässt die Einstellungen immer stehen", () => {
    expect(hrefs(visibleNavLinks(NAV_LINKS.map((l) => l.href)))).toEqual(["/settings"]);
  });
});

describe("splitPhoneNav", () => {
  it("legt Gutscheine und Einstellungen hinter „Mehr“, wenn alles sichtbar ist", () => {
    const { bar, more } = splitPhoneNav(NAV_LINKS);
    expect(bar).toHaveLength(6);
    expect(hrefs(more)).toEqual(["/vouchers", "/settings"]);
  });

  it("braucht kein „Mehr“, sobald alles in die Leiste passt", () => {
    const visible = visibleNavLinks(["/notes"]);
    expect(splitPhoneNav(visible)).toEqual({ bar: visible, more: [] });
  });
});
