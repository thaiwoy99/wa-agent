import jwt from "jsonwebtoken";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { env } from "../src/config/env";
import { prisma } from "../src/config/db";
import { cancelOrder, confirmLatestDraft, prepareOrder } from "../src/models/order.model";

describe("vendor changes order status", () => {
  let vendorId: string;
  let customerId: string;
  let conversationId: string;
  let friedRiceId: string;

  function authFor(id: string) {
    const token = jwt.sign({ sub: "user-1", vendorId: id, role: "owner" }, env.JWT_SECRET, {
      expiresIn: "1d",
    });
    return { Authorization: `Bearer ${token}` };
  }

  beforeEach(async () => {
    const vendor = await prisma.vendor.create({
      data: { name: "Mama Tunde Foods", waPhoneNumberId: "wa-status" },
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

  async function confirmedOrder() {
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
    return result.order;
  }

  async function friedRiceStock() {
    const product = await prisma.product.findUnique({ where: { id: friedRiceId } });
    return product?.stockQty;
  }

  it("marks a pending order as paid", async () => {
    const order = await confirmedOrder();

    const res = await request(app).patch(`/orders/${order.id}/paid`).set(authFor(vendorId));

    expect(res.status).toBe(200);
    expect(res.body.order.status).toBe("paid");
  });

  it("refuses to mark an order paid twice", async () => {
    const order = await confirmedOrder();
    await request(app).patch(`/orders/${order.id}/paid`).set(authFor(vendorId));

    const res = await request(app).patch(`/orders/${order.id}/paid`).set(authFor(vendorId));

    expect(res.status).toBe(409);
  });

  it("cancelling a pending order gives the stock back", async () => {
    const order = await confirmedOrder();
    expect(await friedRiceStock()).toBe(1);

    const res = await request(app).patch(`/orders/${order.id}/cancel`).set(authFor(vendorId));

    expect(res.status).toBe(200);
    expect(res.body.order.status).toBe("cancelled");
    expect(await friedRiceStock()).toBe(3);
  });

  it("two cancels at the same time give the stock back only once", async () => {
    const order = await confirmedOrder();

    const results = await Promise.all([
      cancelOrder(vendorId, order.id),
      cancelOrder(vendorId, order.id),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await friedRiceStock()).toBe(3);
  });

  it("refuses to cancel a paid order", async () => {
    const order = await confirmedOrder();
    await request(app).patch(`/orders/${order.id}/paid`).set(authFor(vendorId));

    const res = await request(app).patch(`/orders/${order.id}/cancel`).set(authFor(vendorId));

    expect(res.status).toBe(409);
    expect(await friedRiceStock()).toBe(1);
  });

  it("another vendor gets 404", async () => {
    const order = await confirmedOrder();
    const other = await prisma.vendor.create({
      data: { name: "Shop B", waPhoneNumberId: "wa-other" },
    });

    const res = await request(app).patch(`/orders/${order.id}/paid`).set(authFor(other.id));

    expect(res.status).toBe(404);
  });
});



describe("GET /orders", () => {
  it("lists only this vendor's orders, newest first, without drafts", async () => {
    const vendor = await prisma.vendor.create({ data: { name: "A", waPhoneNumberId: "wa-list-a" } });
    const other = await prisma.vendor.create({ data: { name: "B", waPhoneNumberId: "wa-list-b" } });
    const token = jwt.sign({ sub: "u", vendorId: vendor.id, role: "staff" }, env.JWT_SECRET);

    for (const [v, status, waNumber] of [
      [vendor, "pending_payment", "111"],
      [vendor, "paid", "222"],
      [vendor, "draft", "333"],
      [other, "paid", "444"],
    ] as const) {
      const customer = await prisma.customer.create({ data: { vendorId: v.id, waNumber } });
      const conversation = await prisma.conversation.create({
        data: { vendorId: v.id, customerId: customer.id },
      });
      const message = await prisma.message.create({
        data: { vendorId: v.id, conversationId: conversation.id, direction: "inbound", body: "x" },
      });
      await prisma.order.create({
        data: { vendorId: v.id, customerId: customer.id, sourceMessageId: message.id, status, totalKobo: 100 },
      });
    }

    const all = await request(app).get("/orders").set({ Authorization: `Bearer ${token}` });
    expect(all.status).toBe(200);
    expect(all.body.orders.map((o: { customer: { waNumber: string } }) => o.customer.waNumber)).toEqual([
      "222",
      "111",
    ]);

    const paid = await request(app).get("/orders?status=paid").set({ Authorization: `Bearer ${token}` });
    expect(paid.body.orders).toHaveLength(1);

    const bad = await request(app).get("/orders?status=shipped").set({ Authorization: `Bearer ${token}` });
    expect(bad.status).toBe(400);
  });
});