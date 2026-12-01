import { beforeEach, describe, expect, it } from "vitest";
import type { Tool } from "../src/ai/aiService";
import { createTools } from "../src/ai/tools";
import { prisma } from "../src/config/db";

describe("prepare_order tool", () => {
  let prepareOrderTool: Tool;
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
        body: "I want 2 fried rice",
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
    prepareOrderTool = tools.find((t) => t.name === "prepare_order")!;
  });

  it("prepares a draft and tells the AI to ask for YES", async () => {
    const result = await prepareOrderTool.run({
      items: [{ productName: "Fried Rice", quantity: 2 }],
    });

    expect(result).toBe(
      "Draft prepared: 2 x Fried Rice. Total: ₦3,600. Tell the customer this summary and ask them to reply YES to confirm.",
    );
    expect(await prisma.order.count({ where: { status: "draft" } })).toBe(1);
  });

  it("takes no stock when preparing", async () => {
    await prepareOrderTool.run({ items: [{ productName: "Fried Rice", quantity: 2 }] });

    const product = await prisma.product.findUnique({ where: { id: friedRiceId } });
    expect(product?.stockQty).toBe(3);
  });

  it("refuses a quantity above 50", async () => {
    const result = await prepareOrderTool.run({
      items: [{ productName: "Fried Rice", quantity: 500 }],
    });

    expect(result).toContain("NOT prepared");
    expect(await prisma.order.count()).toBe(0);
  });

  it("refuses input that has the wrong shape", async () => {
    const result = await prepareOrderTool.run({ product: "Fried Rice", price: 10 });

    expect(result).toContain("NOT prepared");
    expect(await prisma.order.count()).toBe(0);
  });

  it("the AI has no tool that confirms an order", () => {
    const names = createTools({
      vendorId: "v",
      customerId: "c",
      sourceMessageId: "m",
    }).map((t) => t.name);

    expect(names).toEqual(["list_products", "prepare_order"]);
  });
});