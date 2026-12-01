import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/config/db";
import { confirmLatestDraft, prepareOrder } from "../src/models/order.model";

describe("confirmLatestDraft", () => {
  let vendorId: string;
  let customerId: string;
  let conversationId: string;
  let friedRiceId: string;

  beforeEach(async () => {
    const vendor = await prisma.vendor.create({
      data: { name: "Mama Tunde Foods", waPhoneNumberId: "wa-confirm-test" },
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

  async function makeDraft(quantity: number) {
    const message = await prisma.message.create({
      data: { vendorId, conversationId, direction: "inbound", body: "I want fried rice" },
    });
    const result = await prepareOrder({
      vendorId,
      customerId,
      sourceMessageId: message.id,
      lines: [{ productName: "Fried Rice", quantity }],
    });
    if (!result.ok) throw new Error("draft failed");
    return result.order;
  }

  async function friedRiceStock() {
    const product = await prisma.product.findUnique({ where: { id: friedRiceId } });
    return product?.stockQty;
  }

  it("confirms the draft and takes the stock", async () => {
    await makeDraft(2);

    const result = await confirmLatestDraft(vendorId, customerId);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.order.status).toBe("pending_payment");
    expect(await friedRiceStock()).toBe(1);
  });

  it("does nothing when there is no draft", async () => {
    const result = await confirmLatestDraft(vendorId, customerId);

    expect(result).toEqual({ ok: false, reason: "no_draft" });
  });

  it("confirms only once, even when YES arrives twice at the same time", async () => {
    await makeDraft(2);

    const [first, second] = await Promise.all([
      confirmLatestDraft(vendorId, customerId),
      confirmLatestDraft(vendorId, customerId),
    ]);

    expect([first.ok, second.ok].filter(Boolean)).toHaveLength(1);
    expect(await friedRiceStock()).toBe(1);
    expect(await prisma.order.count({ where: { status: "pending_payment" } })).toBe(1);
  });

  it("keeps the draft if the stock ran out before YES", async () => {
    const draft = await makeDraft(2);
    await prisma.product.update({ where: { id: friedRiceId }, data: { stockQty: 1 } });

    const result = await confirmLatestDraft(vendorId, customerId);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain("sold out");
    const order = await prisma.order.findUnique({ where: { id: draft.id } });
    expect(order?.status).toBe("draft");
    expect(await friedRiceStock()).toBe(1);
  });

  it("ignores a draft older than 30 minutes", async () => {
    const draft = await makeDraft(2);
    await prisma.order.update({
      where: { id: draft.id },
      data: { createdAt: new Date(Date.now() - 31 * 60 * 1000) },
    });

    const result = await confirmLatestDraft(vendorId, customerId);

    expect(result).toEqual({ ok: false, reason: "no_draft" });
    expect(await friedRiceStock()).toBe(3);
  });
});