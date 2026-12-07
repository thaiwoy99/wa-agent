import { prisma } from "../config/db";
import { Prisma, type Vendor } from "../generated/prisma/client";

type InboundInput = {
  waMessageId: string;
  from: string;
  body: string;
};

export function findMessageByWaId(waMessageId: string) {
  return prisma.message.findUnique({ where: { waMessageId } });
}

export async function saveInboundMessage(vendor: Vendor, input: InboundInput) {
  const existing = await findMessageByWaId(input.waMessageId);
  if (existing) return existing;

  try {
    return await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.upsert({
        where: {
          vendorId_waNumber: { vendorId: vendor.id, waNumber: input.from },
        },
        create: {
          vendorId: vendor.id,
          waNumber: input.from,
          language: vendor.defaultLanguage,
        },
        update: {},
      });

      const conversation = await tx.conversation.upsert({
        where: { customerId: customer.id },
        create: { vendorId: vendor.id, customerId: customer.id },
        update: { lastMessageAt: new Date() },
      });

      return tx.message.create({
        data: {
          vendorId: vendor.id,
          conversationId: conversation.id,
          direction: "inbound",
          waMessageId: input.waMessageId,
          body: input.body,
        },
      });
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const saved = await findMessageByWaId(input.waMessageId);
      if (saved) return saved;
    }
    throw err;
  }
}

type ReplyInput = {
  vendorId: string;
  conversationId: string;
  inboundMessageId: string;
  waMessageId: string;
  body: string;
};

export function saveReply(input: ReplyInput) {
  const now = new Date();

  return prisma.$transaction([
    prisma.message.create({
      data: {
        vendorId: input.vendorId,
        conversationId: input.conversationId,
        direction: "outbound",
        waMessageId: input.waMessageId,
        body: input.body,
      },
    }),
    prisma.message.update({
      where: { id: input.inboundMessageId },
      data: { repliedAt: now },
    }),
    prisma.conversation.update({
      where: { id: input.conversationId },
      data: { lastMessageAt: now },
    }),
  ]);
}

type OutboundInput = { vendorId: string; conversationId: string; waMessageId: string; body: string };

export function saveOutboundMessage(input: OutboundInput) {
  return prisma.$transaction([
    prisma.message.create({
      data: {
        vendorId: input.vendorId,
        conversationId: input.conversationId,
        direction: "outbound",
        waMessageId: input.waMessageId,
        body: input.body,
      },
    }),
    prisma.conversation.update({
      where: { id: input.conversationId },
      data: { lastMessageAt: new Date() },
    }),
  ]);
}
export async function findRecentMessages(conversationId: string, limit = 10) {
  const messages = await prisma.message.findMany({
    where: { conversationId },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return messages.reverse();
}

export async function listMessages(conversationId: string, limit: number, before?: string) {
  const page = await prisma.message.findMany({
    where: { conversationId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(before ? { cursor: { id: before }, skip: 1 } : {}),
    select: { id: true, direction: true, body: true, createdAt: true },
  });

  const hasMore = page.length > limit;
  const messages = page.slice(0, limit).reverse();
  const nextCursor = hasMore ? messages[0]!.id : null;

  return { messages, nextCursor };
}

export function findLastInboundMessage(conversationId: string) {
  return prisma.message.findFirst({
    where: { conversationId, direction: "inbound" },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
}