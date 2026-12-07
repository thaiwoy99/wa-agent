import { describe, expect, it } from "vitest";
import {
  draftSummaryMessage,
  orderConfirmedMessage,
  orderConfirmedWithAccountMessage,
} from "../src/orders/templates";
const order = {
  totalKobo: 510000,
  items: [
    { quantity: 2, unitPriceKobo: 180000, product: { name: "Fried Rice" } },
    { quantity: 1, unitPriceKobo: 150000, product: { name: "Jollof Rice" } },
  ],
};

const vendor = {
  name: "Mama Tunde Foods",
  bankName: "GTBank",
  bankAccountNumber: "0123456789",
  bankAccountName: "Mama Tunde Foods",
};

describe("order templates", () => {
  it("builds the draft summary in English", () => {
    expect(draftSummaryMessage(order, "en")).toBe(
      "*Your order:*\n• 2 x Fried Rice: ₦3,600\n• 1 x Jollof Rice: ₦1,500\n*Total: ₦5,100*\n\nReply *YES* to confirm.",
    );
  });

  it("builds the draft summary in Pidgin", () => {
    expect(draftSummaryMessage(order, "pcm")).toContain("Reply *YES* make we confirm am.");
  });

  it("includes the bank details in the confirmation", () => {
    const message = orderConfirmedMessage(order, vendor, "en");

    expect(message).toContain("✅ *Order confirmed!*");
    expect(message).toContain("Please transfer *₦5,100* to:\nGTBank\n0123456789\nMama Tunde Foods");
  });

  it("says details will follow when the vendor has no bank details", () => {
    const noBank = { ...vendor, bankName: null, bankAccountNumber: null, bankAccountName: null };

    expect(orderConfirmedMessage(order, noBank, "en")).toContain(
      "Mama Tunde Foods will send you payment details shortly.",
    );
  });

    it("shows the temporary account in Pidgin", () => {
    const account = {
      bankName: "Test Bank",
      accountNumber: "1260257501",
      accountName: "TEST-MANAGED-ACCOUNT",
    };

    const text = orderConfirmedWithAccountMessage(order, account, 30, "pcm");

    expect(text).toContain("Abeg send *exactly ₦5,100* go:");
    expect(text).toContain("Test Bank\n1260257501\nTEST-MANAGED-ACCOUNT");
    expect(text).toContain("E go work for 30 minutes.");
  });
});