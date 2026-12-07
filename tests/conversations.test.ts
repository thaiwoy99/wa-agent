import jwt from "jsonwebtoken";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { env } from "../src/config/env";
import { prisma } from "../src/config/db";

function authFor(vendorId: string) {
  const token = jwt.sign({ sub: "user-1", vendorId, role: "staff" }, env.JWT_SECRET, {
    expiresIn: "1d",
  });
  return { Authorization: `Bearer ${token}` };
}

async function createChat(vendorId: string, waNumber: string, lastMessageAt: Date) {
  const customer = await prisma.customer.create({ data: { vendorId, waNumber } });
  return prisma.conversation.create({
    data: { vendorId, customerId: customer.id, lastMessageAt },
  });
}

async function addMessages(vendorId: string, conversationId: string, count: number) {
  const start = Date.parse("2026-12-07T10:00:00.000Z");
  for (let i = 1; i <= count; i++) {
    await prisma.message.create({
      data: {
        vendorId,
        conversationId,
        direction: i % 2 === 1 ? "inbound" : "outbound",
        body: `message ${i}`,
        createdAt: new Date(start + i * 60_000),
      },
    });
  }
}

describe("conversations API", () => {
  let vendorId: string;
  let otherVendorId: string;

  beforeEach(async () => {
    const vendor = await prisma.vendor.create({
      data: { name: "Mama Tunde Foods", waPhoneNumberId: "wa-chats" },
    });
    const other = await prisma.vendor.create({
      data: { name: "Shop B", waPhoneNumberId: "wa-chats-other" },
    });
    vendorId = vendor.id;
    otherVendorId = other.id;
  });

  it("lists this vendor's chats, newest first, with the last message", async () => {
    const older = await createChat(vendorId, "2348011111111", new Date("2026-12-07T09:00:00Z"));
    const newer = await createChat(vendorId, "2348022222222", new Date("2026-12-07T11:00:00Z"));
    await createChat(otherVendorId, "2348033333333", new Date("2026-12-07T12:00:00Z"));
    await addMessages(vendorId, newer.id, 2);

    const res = await request(app).get("/conversations").set(authFor(vendorId));

    expect(res.status).toBe(200);
    expect(res.body.conversations.map((c: { id: string }) => c.id)).toEqual([newer.id, older.id]);
    expect(res.body.conversations[0].customer.waNumber).toBe("2348022222222");
    expect(res.body.conversations[0].lastMessage.body).toBe("message 2");
    expect(res.body.conversations[1].lastMessage).toBeNull();
  });

  it("returns the newest messages first page, oldest to newest", async () => {
    const chat = await createChat(vendorId, "2348011111111", new Date());
    await addMessages(vendorId, chat.id, 5);

    const res = await request(app)
      .get(`/conversations/${chat.id}/messages?limit=3`)
      .set(authFor(vendorId));

    expect(res.status).toBe(200);
    expect(res.body.messages.map((m: { body: string }) => m.body)).toEqual([
      "message 3",
      "message 4",
      "message 5",
    ]);
    expect(res.body.nextCursor).toBe(res.body.messages[0].id);
    expect(res.body.conversation.customer.waNumber).toBe("2348011111111");
  });

  it("loads older messages with the cursor", async () => {
    const chat = await createChat(vendorId, "2348011111111", new Date());
    await addMessages(vendorId, chat.id, 5);
    const first = await request(app)
      .get(`/conversations/${chat.id}/messages?limit=3`)
      .set(authFor(vendorId));

    const res = await request(app)
      .get(`/conversations/${chat.id}/messages?limit=3&before=${first.body.nextCursor}`)
      .set(authFor(vendorId));

    expect(res.body.messages.map((m: { body: string }) => m.body)).toEqual([
      "message 1",
      "message 2",
    ]);
    expect(res.body.nextCursor).toBeNull();
  });

  it("gives 404 for another vendor's chat", async () => {
    const chat = await createChat(otherVendorId, "2348011111111", new Date());

    const res = await request(app)
      .get(`/conversations/${chat.id}/messages`)
      .set(authFor(vendorId));

    expect(res.status).toBe(404);
  });

  it("needs a login", async () => {
    const res = await request(app).get("/conversations");

    expect(res.status).toBe(401);
  });

  it("rejects a limit that is too big", async () => {
    const chat = await createChat(vendorId, "2348011111111", new Date());

    const res = await request(app)
      .get(`/conversations/${chat.id}/messages?limit=5000`)
      .set(authFor(vendorId));

    expect(res.status).toBe(400);
  });
});