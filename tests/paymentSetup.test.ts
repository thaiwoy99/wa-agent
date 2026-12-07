import { beforeEach, describe, expect, it } from "vitest";
import type { AiService } from "../src/ai/aiService";
import { prisma } from "../src/config/db";
import { prepareOrder } from "../src/models/order.model";
import { PaystackError, type PaymentProvider } from "../src/payments/paystack";
import type { InboundMessageJob } from "../src/queues/inbound.queue";
import { handleInboundMessage } from "../src/services/inbound.service";
import { createFakeSender } from "./helpers";

const fakeAi: AiService = {
  async generateReply() {
    return "AI reply";
  },
};

function createFakePayments() {
  const calls: { email: string; amountKobo: number; orderId: string }[] = [];
  const payments: PaymentProvider = {
    async createTransferAccount(input) {
      calls.push(input);
      return {
        reference: "ref_test_1",
        bankName: "Test Bank",
        accountNumber: "1260257501",
        accountName: "TEST-MANAGED-ACCOUNT",
        expiresAt: input.expiresAt,
      };
    },
    async verifyPayment() {
      throw new Error("not used here");
    },
  };
  return { payments, calls };
}

const brokenPayments: PaymentProvider = {
  async createTransferAccount() {
    throw new PaystackError("Could not reach Paystack: fetch failed");
  },
  async verifyPayment() {
    throw new Error("not used here");
  },
};

function textJob(waMessageId: string, text: string): InboundMessageJob {
  return {
    waMessageId,
    phoneNumberId: "wa-pay",
    from: "2348022222222",
    type: "text",
    text,
    timestamp: "1",
  };
}

describe("payment account after YES", () => {
  let vendorId: string;

  beforeEach(async () => {
    const vendor = await prisma.vendor.create({
      data: {
        name: "Mama Tunde Foods",
        waPhoneNumberId: "wa-pay",
        bankName: "GTBank",
        bankAccountNumber: "0123456789",
        bankAccountName: "Mama Tunde Foods",
      },
    });
    await prisma.product.create({
      data: { vendorId: vendor.id, name: "Fried Rice", priceKobo: 180000, stockQty: 3 },
    });
    vendorId = vendor.id;

    await handleInboundMessage(textJob("wamid.A", "I want 2 fried rice"), createFakeSender(), fakeAi);
    const customer = await prisma.customer.findFirstOrThrow();
    const message = await prisma.message.findUniqueOrThrow({ where: { waMessageId: "wamid.A" } });
    await prepareOrder({
      vendorId,
      customerId: customer.id,
      sourceMessageId: message.id,
      lines: [{ productName: "Fried Rice", quantity: 2 }],
    });
  });

  it("gives the customer a temporary account and saves it on the order", async () => {
    const { payments, calls } = createFakePayments();
    const sender = createFakeSender();

    await handleInboundMessage(textJob("wamid.B", "Yes"), sender, fakeAi, payments);

    const order = await prisma.order.findFirstOrThrow();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ amountKobo: 360000, orderId: order.id });

    expect(order.status).toBe("pending_payment");
    expect(order.paymentReference).toBe("ref_test_1");
    expect(order.paymentAccountNumber).toBe("1260257501");

    const text = sender.sent[0]?.text ?? "";
    expect(text).toContain("Please transfer *exactly ₦3,600* to:");
    expect(text).toContain("Test Bank\n1260257501\nTEST-MANAGED-ACCOUNT");
    expect(text).not.toContain("GTBank");
  });

  it("falls back to the vendor's bank details when Paystack fails", async () => {
    const sender = createFakeSender();

    await handleInboundMessage(textJob("wamid.C", "Yes"), sender, fakeAi, brokenPayments);

    const order = await prisma.order.findFirstOrThrow();
    expect(order.status).toBe("pending_payment");
    expect(order.paymentReference).toBeNull();

    const text = sender.sent[0]?.text ?? "";
    expect(text).toContain("✅ *Order confirmed!*");
    expect(text).toContain("GTBank\n0123456789\nMama Tunde Foods");
  });
});