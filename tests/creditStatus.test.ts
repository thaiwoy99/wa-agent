import { describe, expect, it } from "vitest";
import { creditStatus } from "../src/services/credit.service";

describe("creditStatus", () => {
  it("a brand-new customer is never 'cleared'", () => {
    expect(creditStatus({ creditKobo: 0, paymentKobo: 0, entryCount: 0 })).toBe("none");
  });

  it("owes with no payments yet", () => {
    expect(creditStatus({ creditKobo: 1_200_000, paymentKobo: 0, entryCount: 1 })).toBe("owes");
  });

  it("partial when something was paid but money is still owed", () => {
    expect(creditStatus({ creditKobo: 1_200_000, paymentKobo: 500_000, entryCount: 2 })).toBe("partial");
  });

  it("cleared when the debt was paid back to zero", () => {
    expect(creditStatus({ creditKobo: 1_200_000, paymentKobo: 1_200_000, entryCount: 3 })).toBe("cleared");
  });

  it("advance when they paid more than they took", () => {
    expect(creditStatus({ creditKobo: 100_000, paymentKobo: 150_000, entryCount: 2 })).toBe("advance");
  });
});
