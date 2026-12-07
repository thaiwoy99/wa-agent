import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/config/db";
import { PaystackError, type PaymentProvider, type VerifiedPayment } from "../src/payments/paystack";
import { handlePaymentEvent } from "../src/services/paymentEvent.service";
import { createFakeSender } from "./helpers";

function paymentsThatSay(answer: Partial<VerifiedPayment>) {
  const verified: string[] = [];
  const payments: PaymentProvider = {
    async createTransferAccount() {
      throw new Error("not used here");
    },
    async verifyPayment(reference) {
      verified.push(reference);
      return { reference, succeeded: true, amountKobo: 360000, currency: "NGN", ...answer };
    },
  };
  return { payments, verified };
}

describe("handlePaymentEvent", () => {
  let orderId: string;

  beforeEach(async () => {
    const vendor = await prisma.vendor.create({
      data: { name: "Mama Tunde Foods", waPhoneNumberId: "wa-paid" },
    });
    const customer = await prisma.customer.create({
      data: { vendorId: vendor.id, waNumber: "2348033333333" },
    });
    const conversation = await prisma.conversation.create({
      data: { vendorId: vendor.id, customerId: customer.id },
    });
    const product = await prisma.product.create({
      data: { vendorId: vendor.id, name: "Fried Rice", priceKobo: 180000, stockQty: 1 },
    });
    const message = await prisma.message.create({
      data: { vendorId: vendor.id, conversationId: conversation.id, direction: "inbound", body: "order" },
    });
    const order = await prisma.order.create({
      data: {
        vendorId: vendor.id,
        customerId: customer.id,
        sourceMessageId: message.id,
        status: "pending_payment",
        totalKobo: 360000,
        paymentReference: "ref_pay_1",
        items: { create: { productId: product.id, quantity: 2, unitPriceKobo: 180000 } },
      },
    });
    orderId = order.id;
  });

  async function statusOfOrder() {
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    return order.status;
  }

  it("marks the order paid and tells the customer", async () => {
    const { payments } = paymentsThatSay({});
    const sender = createFakeSender();

    const result = await handlePaymentEvent({ reference: "ref_pay_1" }, payments, sender);

    expect(result).toBe("paid");
    expect(await statusOfOrder()).toBe("paid");
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]).toMatchObject({ phoneNumberId: "wa-paid", to: "2348033333333" });
    expect(sender.sent[0]?.text).toContain("✅ *Payment received!*");
    expect(await prisma.message.count({ where: { direction: "outbound" } })).toBe(1);
  });

  it("does not mark paid when the amount is wrong", async () => {
    const { payments } = paymentsThatSay({ amountKobo: 100000 });
    const sender = createFakeSender();

    const result = await handlePaymentEvent({ reference: "ref_pay_1" }, payments, sender);

    expect(result).toBe("amount_mismatch");
    expect(await statusOfOrder()).toBe("pending_payment");
    expect(sender.sent).toHaveLength(0);
  });

  it("does not mark paid when the currency is wrong", async () => {
    const { payments } = paymentsThatSay({ currency: "USD" });

    const result = await handlePaymentEvent({ reference: "ref_pay_1" }, payments, createFakeSender());

    expect(result).toBe("amount_mismatch");
    expect(await statusOfOrder()).toBe("pending_payment");
  });

  it("does not mark paid when Paystack says it did not succeed", async () => {
    const { payments } = paymentsThatSay({ succeeded: false });

    const result = await handlePaymentEvent({ reference: "ref_pay_1" }, payments, createFakeSender());

    expect(result).toBe("not_successful");
    expect(await statusOfOrder()).toBe("pending_payment");
  });

  it("ignores a reference that belongs to no order", async () => {
    const { payments, verified } = paymentsThatSay({});

    const result = await handlePaymentEvent({ reference: "ref_unknown" }, payments, createFakeSender());

    expect(result).toBe("unknown_reference");
    expect(verified).toHaveLength(0);
  });

  it("does not verify again when the order is already paid", async () => {
    await prisma.order.update({ where: { id: orderId }, data: { status: "paid" } });
    const { payments, verified } = paymentsThatSay({});

    const result = await handlePaymentEvent({ reference: "ref_pay_1" }, payments, createFakeSender());

    expect(result).toBe("already_paid");
    expect(verified).toHaveLength(0);
  });

  it("never marks a cancelled order paid", async () => {
    await prisma.order.update({ where: { id: orderId }, data: { status: "cancelled" } });
    const { payments } = paymentsThatSay({});
    const sender = createFakeSender();

    const result = await handlePaymentEvent({ reference: "ref_pay_1" }, payments, sender);

    expect(result).toBe("order_not_payable");
    expect(await statusOfOrder()).toBe("cancelled");
    expect(sender.sent).toHaveLength(0);
  });

  it("throws when Paystack cannot be reached, so the job is retried", async () => {
    const payments: PaymentProvider = {
      async createTransferAccount() {
        throw new Error("not used here");
      },
      async verifyPayment() {
        throw new PaystackError("Could not reach Paystack: fetch failed");
      },
    };

    await expect(
      handlePaymentEvent({ reference: "ref_pay_1" }, payments, createFakeSender()),
    ).rejects.toBeInstanceOf(PaystackError);
    expect(await statusOfOrder()).toBe("pending_payment");
  });
});