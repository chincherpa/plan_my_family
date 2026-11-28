import { describe, expect, it } from "vitest";
import { appendTips, cleanTips, MAX_TIPS } from "./tips";

describe("cleanTips", () => {
  it("entfernt Aufzählungszeichen, Punkt am Ende und Doppelungen", () => {
    expect(cleanTips(["- Versichertenkarte mitnehmen.", "• versichertenkarte  mitnehmen", "1) Bonusheft"])).toEqual([
      "Versichertenkarte mitnehmen",
      "Bonusheft",
    ]);
  });
  it("lässt weg, was schon in den Notizen steht", () => {
    expect(cleanTips(["Bonusheft", "Versichertenkarte"], "Bonusheft nicht vergessen!")).toEqual(["Versichertenkarte"]);
  });
  it("verwirft Leeres und zu Langes, höchstens MAX_TIPS", () => {
    expect(cleanTips(["", "   ", "x".repeat(81)])).toEqual([]);
    expect(cleanTips(Array.from({ length: 8 }, (_, i) => `Punkt ${i}`))).toHaveLength(MAX_TIPS);
  });
});

describe("appendTips", () => {
  it("hängt als Aufzählung an und behält den Text", () => {
    expect(appendTips("Raum 3  \n", ["Versichertenkarte"])).toBe("Raum 3\n• Versichertenkarte");
  });
  it("ohne Notizen nur die Aufzählung", () => {
    expect(appendTips("", ["A", "B"])).toBe("• A\n• B");
  });
  it("nichts Neues: Notizen unverändert", () => {
    expect(appendTips("• A", ["A"])).toBe("• A");
  });
});
