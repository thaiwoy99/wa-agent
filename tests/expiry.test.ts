import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/config/db";
import {
  confirmLatestDraft,
  expireUnpaidOrders,
  markOrderPaid,
  prepareOrder,
} from "../src/models/order.model";

describe("expireUnpaidOrders", () => {
  let vendorId: string;
  let customerId: string;
  let conversationId: string;
  let friedRiceId: string;

  beforeEach(async () => {
    const vendor = await prisma.vendor.create({
      data: { name: "Mama Tunde Foods", waPhoneNumberId: "wa-expiry" },
    });
    const customer = await prisma.customer.create({
      data: { vendorId: vendor.id, waNumber: "2348011111111" },
    });
    const conversation = await prisma.conversation.create({
      data: { vendorId: vendor.id, customerId: customer.id },
    });
    const friedRice = await prisma.product.create({
      data: { vendorId: vendor.id, name: "Fried Rice", priceKobo: 180000, stockQty: 3 },
    });

    vendorId = vendor.id;
    customerId = customer.id;
    conversationId = conversation.id;
    friedRiceId = friedRice.id;
  });

  async function confirmedOrder(hoursAgo: number) {
    const message = await prisma.message.create({
      data: { vendorId, conversationId, direction: "inbound", body: "order" },
    });
    await prepareOrder({
      vendorId,
      customerId,
      sourceMessageId: message.id,
      lines: [{ productName: "Fried Rice", quantity: 2 }],
    });
    const result = await confirmLatestDraft(vendorId, customerId);
    if (!result.ok) throw new Error("confirm failed");

    await prisma.order.update({
      where: { id: result.order.id },
      data: { createdAt: new Date(Date.now() - hoursAgo * 60 * 60 * 1000) },
    });
    return result.order;
  }

  async function statusOf(orderId: string) {
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    return order?.status;
  }

  async function friedRiceStock() {
    const product = await prisma.product.findUnique({ where: { id: friedRiceId } });
    return product?.stockQty;
  }

  it("cancels unpaid orders older than 12 hours and returns the stock", async () => {
    const order = await confirmedOrder(13);

    const count = await expireUnpaidOrders();

    expect(count).toBe(1);
    expect(await statusOf(order.id)).toBe("cancelled");
    expect(await friedRiceStock()).toBe(3);
  });

  it("leaves recent unpaid orders alone", async () => {
    const order = await confirmedOrder(2);

    const count = await expireUnpaidOrders();

    expect(count).toBe(0);
    expect(await statusOf(order.id)).toBe("pending_payment");
    expect(await friedRiceStock()).toBe(1);
  });

  it("never expires a paid order", async () => {
    const order = await confirmedOrder(13);
    await markOrderPaid(vendorId, order.id);

    await expireUnpaidOrders();

    expect(await statusOf(order.id)).toBe("paid");
    expect(await friedRiceStock()).toBe(1);
  });

  it("returns stock only once if two runs overlap", async () => {
    await confirmedOrder(13);

    const [a, b] = await Promise.all([expireUnpaidOrders(), expireUnpaidOrders()]);

    expect(a + b).toBe(1);
    expect(await friedRiceStock()).toBe(3);
  });

    it("cancels an order 15 minutes after its payment account died", async () => {
    const order = await confirmedOrder(1);
    await prisma.order.update({
      where: { id: order.id },
      data: { paymentExpiresAt: new Date(Date.now() - 20 * 60 * 1000) },
    });

    const count = await expireUnpaidOrders();

    expect(count).toBe(1);
    expect(await statusOf(order.id)).toBe("cancelled");
    expect(await friedRiceStock()).toBe(3);
  });

  it("waits during the 15 minute grace time", async () => {
    const order = await confirmedOrder(1);
    await prisma.order.update({
      where: { id: order.id },
      data: { paymentExpiresAt: new Date(Date.now() - 5 * 60 * 1000) },
    });

    const count = await expireUnpaidOrders();

    expect(count).toBe(0);
    expect(await statusOf(order.id)).toBe("pending_payment");
  });
});