import { describe, expect, it } from "vitest";
import { normalizeNigerianPhone } from "../src/utils/phone";

describe("normalizeNigerianPhone", () => {
  it.each([
    ["0803 123 4567", "2348031234567"],
    ["+234 803 123 4567", "2348031234567"],
    ["2348031234567", "2348031234567"],
    ["8031234567", "2348031234567"],
    ["0703-123-4567", "2347031234567"],
  ])("turns %s into %s", (input, expected) => {
    expect(normalizeNigerianPhone(input)).toBe(expected);
  });

  it.each(["12345", "0603 123 4567", "080312345678", "hello"])("rejects %s", (input) => {
    expect(normalizeNigerianPhone(input)).toBeNull();
  });
});
