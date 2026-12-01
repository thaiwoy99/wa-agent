import { beforeEach, describe, expect, it } from "vitest";
import type { Tool } from "../src/ai/aiService";
import { createTools } from "../src/ai/tools";
import { prisma } from "../src/config/db";

describe("create_order tool", () => {
  let createOrderTool: Tool;
  let friedRiceId: string;

  beforeEach(async () => {
    const vendor = await prisma.vendor.create({
      data: { name: "Mama Tunde Foods", waPhoneNumberId: "wa-tools-test" },
    });
    const customer = await prisma.customer.create({
      data: { vendorId: vendor.id, waNumber: "2348011111111" },
    });
    const conversation = await prisma.conversation.create({
      data: { vendorId: vendor.id, customerId: customer.id },
    });
    const message = await prisma.message.create({
      data: {
        vendorId: vendor.id,
        conversationId: conversation.id,
        direction: "inbound",
        body: "Yes, confirm",
      },
    });
    const friedRice = await prisma.product.create({
      data: { vendorId: vendor.id, name: "Fried Rice", priceKobo: 180000, stockQty: 3 },
    });
    friedRiceId = friedRice.id;

    const tools = createTools({
      vendorId: vendor.id,
      customerId: customer.id,
      sourceMessageId: message.id,
    });
    createOrderTool = tools.find((t) => t.name === "create_order")!;
  });

  it("creates the order and tells the AI the real total", async () => {
    const result = await createOrderTool.run({
      items: [{ productName: "Fried Rice", quantity: 2 }],
    });

    expect(result).toBe("Order created: 2 x Fried Rice. Total: ₦3,600.");
    expect(await prisma.order.count()).toBe(1);
  });

  it("refuses a quantity above 50", async () => {
    const result = await createOrderTool.run({
      items: [{ productName: "Fried Rice", quantity: 500 }],
    });

    expect(result).toContain("NOT created");
    expect(await prisma.order.count()).toBe(0);
  });

  it("refuses input that has the wrong shape", async () => {
    const result = await createOrderTool.run({ product: "Fried Rice", price: 10 });

    expect(result).toContain("NOT created");
    expect(await prisma.order.count()).toBe(0);
  });

  it("explains when there is not enough stock", async () => {
    const result = await createOrderTool.run({
      items: [{ productName: "Fried Rice", quantity: 5 }],
    });

    expect(result).toBe("The order was NOT created: Sorry, we only have 3 Fried Rice left.");
    const product = await prisma.product.findUnique({ where: { id: friedRiceId } });
    expect(product?.stockQty).toBe(3);
  });

  it("describes its input to the AI", () => {
    expect(createOrderTool.parameters).toMatchObject({
      type: "object",
      required: ["items"],
    });
  });
});