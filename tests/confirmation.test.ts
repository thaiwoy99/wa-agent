import { describe, expect, it } from "vitest";
import { isConfirmation } from "../src/orders/confirmation";

describe("isConfirmation", () => {
  it("accepts clear yes messages", () => {
    expect(isConfirmation("YES")).toBe(true);
    expect(isConfirmation("Yes!")).toBe(true);
    expect(isConfirmation("  yes o  ")).toBe(true);
    expect(isConfirmation("Yes, confirm")).toBe(true);
    expect(isConfirmation("ok")).toBe(true);
  });

  it("refuses anything that is not a clear yes", () => {
    expect(isConfirmation("yes but make it 3")).toBe(false);
    expect(isConfirmation("I want 2 fried rice")).toBe(false);
    expect(isConfirmation("no")).toBe(false);
    expect(isConfirmation("")).toBe(false);
  });
});