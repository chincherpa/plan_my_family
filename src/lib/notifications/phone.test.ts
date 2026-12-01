import { describe, expect, it } from "vitest";
import { normalizeWhatsappPhone } from "./phone";

describe("normalizeWhatsappPhone", () => {
  it.each([
    ["+49 170 1234567", "+491701234567"],
    ["0049 (170) 123-45-67", "+491701234567"],
    ["0170/1234567", "+491701234567"],
    ["+43 664 1234567", "+436641234567"],
  ])("%s → %s", (input, expected) => {
    expect(normalizeWhatsappPhone(input)).toBe(expected);
  });

  it.each(["", "abc", "12345", "+0170123456", "+49 170 abc"])("ungültig: %s", (input) => {
    expect(normalizeWhatsappPhone(input)).toBeNull();
  });
});
