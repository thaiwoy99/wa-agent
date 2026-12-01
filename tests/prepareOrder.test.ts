import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/config/db";
import { prepareOrder } from "../src/models/order.model";

describe("prepareOrder", () => {
  let vendorId: string;
  let customerId: string;
  let conversationId: string;
  let friedRiceId: string;

  beforeEach(async () => {
    const vendor = await prisma.vendor.create({
      data: { name: "Mama Tunde Foods", waPhoneNumberId: "wa-draft-test" },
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

  async function newCustomerMessage() {
    return prisma.message.create({
      data: { vendorId, conversationId, direction: "inbound", body: "I want fried rice" },
    });
  }

  async function friedRiceStock() {
    const product = await prisma.product.findUnique({ where: { id: friedRiceId } });
    return product?.stockQty;
  }

  it("saves a draft with the database price, and takes no stock", async () => {
    const message = await newCustomerMessage();

    const result = await prepareOrder({
      vendorId,
      customerId,
      sourceMessageId: message.id,
      lines: [{ productName: "fried rice", quantity: 2 }],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.order.status).toBe("draft");
    expect(result.order.totalKobo).toBe(360000);
    expect(await friedRiceStock()).toBe(3);
  });

  it("replaces the customer's older draft", async () => {
    const first = await newCustomerMessage();
    const second = await newCustomerMessage();
    const lines = [{ productName: "Fried Rice", quantity: 1 }];

    await prepareOrder({ vendorId, customerId, sourceMessageId: first.id, lines });
    await prepareOrder({ vendorId, customerId, sourceMessageId: second.id, lines });

    expect(await prisma.order.count({ where: { status: "draft" } })).toBe(1);
    expect(await prisma.order.count({ where: { status: "cancelled" } })).toBe(1);
  });

  it("refuses more than the stock we have", async () => {
    const message = await newCustomerMessage();

    const result = await prepareOrder({
      vendorId,
      customerId,
      sourceMessageId: message.id,
      lines: [{ productName: "Fried Rice", quantity: 5 }],
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("Sorry, we only have 3 Fried Rice left.");
    expect(await prisma.order.count()).toBe(0);
  });

  it("refuses a product the shop doesn't sell", async () => {
    const message = await newCustomerMessage();

    const result = await prepareOrder({
      vendorId,
      customerId,
      sourceMessageId: message.id,
      lines: [{ productName: "Chapman", quantity: 1 }],
    });

    expect(result.ok).toBe(false);
  });

  it("gives back the same draft when the same message runs twice", async () => {
    const message = await newCustomerMessage();
    const input = {
      vendorId,
      customerId,
      sourceMessageId: message.id,
      lines: [{ productName: "Fried Rice", quantity: 1 }],
    };

    const a = await prepareOrder(input);
    const b = await prepareOrder(input);

    expect(a.ok && b.ok && a.order.id === b.order.id).toBe(true);
    expect(await prisma.order.count()).toBe(1);
  });
});