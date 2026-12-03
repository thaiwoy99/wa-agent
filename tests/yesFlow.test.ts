import { beforeEach, describe, expect, it } from "vitest";
import type { AiService } from "../src/ai/aiService";
import { prisma } from "../src/config/db";
import { prepareOrder } from "../src/models/order.model";
import type { InboundMessageJob } from "../src/queues/inbound.queue";
import { handleInboundMessage } from "../src/services/inbound.service";
import { createFakeSender } from "./helpers";

const fakeAi: AiService = {
  async generateReply() {
    return "AI reply";
  },
};

const aiThatPreparesAnOrder: AiService = {
  async generateReply({ tools }) {
    const tool = tools.find((t) => t.name === "prepare_order")!;
    await tool.run({ items: [{ productName: "Fried Rice", quantity: 2 }] });
    return "Your order is **₦9,999**, reply **YES**";
  },
};

function textJob(waMessageId: string, text: string): InboundMessageJob {
  return {
    waMessageId,
    phoneNumberId: "wa-yes",
    from: "2348011111111",
    type: "text",
    text,
    timestamp: "1",
  };
}

describe("ordering through chat", () => {
  let vendorId: string;
  let friedRiceId: string;

  beforeEach(async () => {
    const vendor = await prisma.vendor.create({
      data: {
        name: "Mama Tunde Foods",
        waPhoneNumberId: "wa-yes",
        bankName: "GTBank",
        bankAccountNumber: "0123456789",
        bankAccountName: "Mama Tunde Foods",
      },
    });
    const friedRice = await prisma.product.create({
      data: { vendorId: vendor.id, name: "Fried Rice", priceKobo: 180000, stockQty: 3 },
    });
    vendorId = vendor.id;
    friedRiceId = friedRice.id;
  });

  async function draftFromFirstMessage() {
    await handleInboundMessage(textJob("wamid.A", "I want 2 fried rice"), createFakeSender(), fakeAi);
    const customer = await prisma.customer.findFirstOrThrow();
    const message = await prisma.message.findUniqueOrThrow({ where: { waMessageId: "wamid.A" } });
    await prepareOrder({
      vendorId,
      customerId: customer.id,
      sourceMessageId: message.id,
      lines: [{ productName: "Fried Rice", quantity: 2 }],
    });
  }

  it("sends the draft summary from the template, not the AI's words", async () => {
    const sender = createFakeSender();

    await handleInboundMessage(textJob("wamid.P", "I want 2 fried rice"), sender, aiThatPreparesAnOrder);

    expect(sender.sent[0]?.text).toBe(
      "*Your order:*\n• 2 x Fried Rice: ₦3,600\n*Total: ₦3,600*\n\nReply *YES* to confirm.",
    );
  });

  it("YES confirms the draft and sends payment details from our code", async () => {
    await draftFromFirstMessage();
    const sender = createFakeSender();

    await handleInboundMessage(textJob("wamid.B", "Yes"), sender, fakeAi);

    expect(sender.sent[0]?.text).toContain("✅ *Order confirmed!*");
    expect(sender.sent[0]?.text).toContain("GTBank\n0123456789\nMama Tunde Foods");
    expect(await prisma.order.count({ where: { status: "pending_payment" } })).toBe(1);
    const product = await prisma.product.findUnique({ where: { id: friedRiceId } });
    expect(product?.stockQty).toBe(1);
  });

  it("lets the AI answer a yes when there is no draft", async () => {
    const sender = createFakeSender();

    await handleInboundMessage(textJob("wamid.C", "yes"), sender, fakeAi);

    expect(sender.sent[0]?.text).toBe("AI reply");
    expect(await prisma.order.count()).toBe(0);
  });

  it("a second YES does not create a second order", async () => {
    await draftFromFirstMessage();
    const sender = createFakeSender();

    await handleInboundMessage(textJob("wamid.D", "Yes"), sender, fakeAi);
    await handleInboundMessage(textJob("wamid.E", "Yes"), sender, fakeAi);

    expect(await prisma.order.count({ where: { status: "pending_payment" } })).toBe(1);
    const product = await prisma.product.findUnique({ where: { id: friedRiceId } });
    expect(product?.stockQty).toBe(1);
  });
});