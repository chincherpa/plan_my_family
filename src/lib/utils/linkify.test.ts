import { describe, expect, it } from "vitest";
import { splitLinks } from "./linkify";

describe("splitLinks", () => {
  it("lässt Text ohne URL unverändert", () => {
    expect(splitLinks("Größe 128, Tel. 0123")).toEqual([{ type: "text", value: "Größe 128, Tel. 0123" }]);
  });

  it("erkennt http(s)-Links mitten im Text", () => {
    expect(splitLinks("siehe https://example.com/a?b=1 bitte")).toEqual([
      { type: "text", value: "siehe " },
      { type: "link", value: "https://example.com/a?b=1", href: "https://example.com/a?b=1" },
      { type: "text", value: " bitte" },
    ]);
  });

  it("ergänzt https bei www-Links", () => {
    expect(splitLinks("www.shop.de")).toEqual([{ type: "link", value: "www.shop.de", href: "https://www.shop.de" }]);
  });

  it("schneidet Satzzeichen am Ende ab", () => {
    expect(splitLinks("Link: https://x.de/p.")).toEqual([
      { type: "text", value: "Link: " },
      { type: "link", value: "https://x.de/p", href: "https://x.de/p" },
      { type: "text", value: "." },
    ]);
  });

  it("behandelt Klammern korrekt", () => {
    expect(splitLinks("(https://x.de/a)")[1]).toMatchObject({ value: "https://x.de/a" });
    expect(splitLinks("https://de.wikipedia.org/wiki/Foo_(Bar)")[0]).toMatchObject({
      value: "https://de.wikipedia.org/wiki/Foo_(Bar)",
    });
  });

  it("findet mehrere Links über Zeilen hinweg", () => {
    const segs = splitLinks("a https://a.de\nb http://b.de");
    expect(segs.filter((s) => s.type === "link").map((s) => s.value)).toEqual(["https://a.de", "http://b.de"]);
  });

  it("ignoriert javascript:-URLs", () => {
    expect(splitLinks("javascript:alert(1)").every((s) => s.type === "text")).toBe(true);
  });
});
