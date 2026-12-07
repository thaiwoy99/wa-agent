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

export async function list(vendorId: string) {
  const rows = await conversationModel.listConversations(vendorId);

  return rows.map((row) => ({
    id: row.id,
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