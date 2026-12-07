import type { ConversationMode } from "../generated/prisma/client";
import { apiSender } from "../messaging/apiSender";
import { PermanentSendError, TemporarySendError } from "../messaging/sendErrors";
import * as conversationModel from "../models/conversation.model";
import * as messageModel from "../models/message.model";
import { AppError } from "../utils/AppError";

async function getConversationOr404(vendorId: string, conversationId: string) {
  const conversation = await conversationModel.findConversationForVendor(vendorId, conversationId);
  if (!conversation) {
    throw new AppError(404, "Conversation not found");
  }
  return conversation;
}

export const CUSTOMER_WINDOW_HOURS = 24;

export async function list(vendorId: string) {
  const rows = await conversationModel.listConversations(vendorId);

  return rows.map((row) => ({
    id: row.id,
    mode: row.mode,
    customer: row.customer,
    lastMessageAt: row.lastMessageAt,
    lastMessage: row.messages[0] ?? null,
  }));
}

export async function getMessages(
  vendorId: string,
  conversationId: string,
  query: { before?: string; limit: number },
) {
  const conversation = await getConversationOr404(vendorId, conversationId);
  const page = await messageModel.listMessages(conversation.id, query.limit, query.before);
  return { conversation, ...page };
}

export async function changeMode(vendorId: string, conversationId: string, mode: ConversationMode) {
  const changed = await conversationModel.setConversationMode(vendorId, conversationId, mode);
  if (!changed) {
    throw new AppError(404, "Conversation not found");
  }
  return getConversationOr404(vendorId, conversationId);
}

export async function sendVendorMessage(vendorId: string, conversationId: string, text: string) {
  const conversation = await conversationModel.findConversationForSending(vendorId, conversationId);
  if (!conversation) {
    throw new AppError(404, "Conversation not found");
  }

  if (conversation.mode !== "human") {
    throw new AppError(409, "Take over this chat before you reply");
  }

  const lastInbound = await messageModel.findLastInboundMessage(conversation.id);
  const windowStart = new Date(Date.now() - CUSTOMER_WINDOW_HOURS * 60 * 60 * 1000);
  if (!lastInbound || lastInbound.createdAt < windowStart) {
    throw new AppError(409, "This chat is closed. The customer must message you first.");
  }

  let sent;
  try {
    sent = await apiSender.sendText({
      phoneNumberId: conversation.vendor.waPhoneNumberId,
      to: conversation.customer.waNumber,
      text,
    });
  } catch (err) {
    if (err instanceof TemporarySendError || err instanceof PermanentSendError) {
      throw new AppError(502, "WhatsApp did not accept the message. Please try again.");
    }
    throw err;
  }

  const [message] = await messageModel.saveOutboundMessage({
    vendorId,
    conversationId: conversation.id,
    waMessageId: sent.waMessageId,
    body: text,
  });

  return {
    id: message.id,
    direction: message.direction,
    body: message.body,
    createdAt: message.createdAt,
  };
}