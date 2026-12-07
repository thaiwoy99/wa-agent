import { prisma } from "../config/db";

export function findConversationById(conversationId: string) {
  return prisma.conversation.findUniqueOrThrow({
    where: { id: conversationId },
    include: { customer: true },
  });
}

export function listConversations(vendorId: string, limit = 50) {
  return prisma.conversation.findMany({
    where: { vendorId },
    orderBy: { lastMessageAt: "desc" },
    take: limit,
    select: {
      id: true,
      lastMessageAt: true,
      customer: { select: { id: true, waNumber: true } },
      messages: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { body: true, direction: true, createdAt: true },
      },
    },
  });
}

export function findConversationForVendor(vendorId: string, conversationId: string) {
  return prisma.conversation.findFirst({
    where: { id: conversationId, vendorId },
    select: {
      id: true,
      lastMessageAt: true,
      customer: { select: { id: true, waNumber: true, language: true } },
    },
  });
}