import jwt from "jsonwebtoken";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiService } from "../src/ai/aiService";
import { app } from "../src/app";
import { env } from "../src/config/env";
import { prisma } from "../src/config/db";
import { apiSender } from "../src/messaging/apiSender";
import { handleInboundMessage } from "../src/services/inbound.service";
import { createFakeSender } from "./helpers";

function authFor(vendorId: string) {
  const token = jwt.sign({ sub: "user-1", vendorId, role: "staff" }, env.JWT_SECRET, {
    expiresIn: "1d",
  });
  return { Authorization: `Bearer ${token}` };
}

describe("human takeover", () => {
  let vendorId: string;
  let conversationId: string;

  beforeEach(async () => {
    const vendor = await prisma.vendor.create({
      data: { name: "Mama Tunde Foods", waPhoneNumberId: "wa-takeover" },
    });
    const customer = await prisma.customer.create({
      data: { vendorId: vendor.id, waNumber: "2348044444444" },
    });
    const conversation = await prisma.conversation.create({
      data: { vendorId: vendor.id, customerId: customer.id },
    });
    vendorId = vendor.id;
    conversationId = conversation.id;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function customerSaid(body: string, minutesAgo = 1) {
    await prisma.message.create({
      data: {
        vendorId,
        conversationId,
        direction: "inbound",
        body,
        createdAt: new Date(Date.now() - minutesAgo * 60 * 1000),
      },
    });
  }

  async function takeOver() {
    await prisma.conversation.update({ where: { id: conversationId }, data: { mode: "human" } });
  }

  it("switches a chat to human mode", async () => {
    const res = await request(app)
      .patch(`/conversations/${conversationId}/mode`)
      .set(authFor(vendorId))
      .send({ mode: "human" });

    expect(res.status).toBe(200);
    expect(res.body.conversation.mode).toBe("human");
  });

  it("rejects an unknown mode", async () => {
    const res = await request(app)
      .patch(`/conversations/${conversationId}/mode`)
      .set(authFor(vendorId))
      .send({ mode: "robot" });

    expect(res.status).toBe(400);
  });

  it("another vendor cannot take over the chat", async () => {
    const other = await prisma.vendor.create({
      data: { name: "Shop B", waPhoneNumberId: "wa-takeover-other" },
    });

    const res = await request(app)
      .patch(`/conversations/${conversationId}/mode`)
      .set(authFor(other.id))
      .send({ mode: "human" });

    expect(res.status).toBe(404);
  });

  it("sends the vendor's reply on WhatsApp and saves it", async () => {
    await takeOver();
    await customerSaid("Is the rice still hot?");
    const send = vi
      .spyOn(apiSender, "sendText")
      .mockResolvedValue({ waMessageId: "wamid.OUT.vendor-1" });

    const res = await request(app)
      .post(`/conversations/${conversationId}/messages`)
      .set(authFor(vendorId))
      .send({ text: "  Yes o, just cooked!  " });

    expect(res.status).toBe(201);
    expect(send).toHaveBeenCalledWith({
      phoneNumberId: "wa-takeover",
      to: "2348044444444",
      text: "Yes o, just cooked!",
    });
    const saved = await prisma.message.findUniqueOrThrow({
      where: { waMessageId: "wamid.OUT.vendor-1" },
    });
    expect(saved.direction).toBe("outbound");
    expect(res.body.message.body).toBe("Yes o, just cooked!");
  });

  it("refuses to reply before taking over", async () => {
    await customerSaid("Hello");
    const send = vi.spyOn(apiSender, "sendText");

    const res = await request(app)
      .post(`/conversations/${conversationId}/messages`)
      .set(authFor(vendorId))
      .send({ text: "Hi" });

    expect(res.status).toBe(409);
    expect(send).not.toHaveBeenCalled();
  });

  it("refuses to reply after the 24 hour window", async () => {
    await takeOver();
    await customerSaid("Hello", 25 * 60);
    const send = vi.spyOn(apiSender, "sendText");

    const res = await request(app)
      .post(`/conversations/${conversationId}/messages`)
      .set(authFor(vendorId))
      .send({ text: "Sorry for the late reply" });

    expect(res.status).toBe(409);
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects an empty reply", async () => {
    await takeOver();

    const res = await request(app)
      .post(`/conversations/${conversationId}/messages`)
      .set(authFor(vendorId))
      .send({ text: "   " });

    expect(res.status).toBe(400);
  });

  it("the AI stays quiet in a chat the vendor took over", async () => {
    await takeOver();
    const sender = createFakeSender();
    const ai: AiService = { generateReply: vi.fn(async () => "AI reply") };

    await handleInboundMessage(
      {
        waMessageId: "wamid.HUMAN1",
        phoneNumberId: "wa-takeover",
        from: "2348044444444",
        type: "text",
        text: "Hello?",
        timestamp: "1",
      },
      sender,
      ai,
    );

    expect(sender.sent).toHaveLength(0);
    expect(ai.generateReply).not.toHaveBeenCalled();
    const saved = await prisma.message.findUnique({ where: { waMessageId: "wamid.HUMAN1" } });
    expect(saved?.body).toBe("Hello?");
  });
});