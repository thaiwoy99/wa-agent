import type { AiService } from "../ai/aiService";
import { toChatMessages } from "../ai/history";
import { createTools } from "../ai/tools";
import type { MessageSender } from "../messaging/sender";
import * as conversationModel from "../models/conversation.model";
import * as messageModel from "../models/message.model";
import * as orderModel from "../models/order.model";
import { isConfirmation } from "../orders/confirmation";
import {
  draftSummaryMessage,
  orderConfirmedMessage,
  orderConfirmedWithAccountMessage,
} from "../orders/templates";
import type { PaymentProvider } from "../payments/paystack";
import * as vendorModel from "../models/vendor.model";
import type { InboundMessageJob } from "../queues/inbound.queue";
import { PAYMENT_WINDOW_MINUTES, setUpTransferAccount } from "./payment.service";

export const TEXT_ONLY_REPLY = "Sorry, I can only read text messages for now.";

export async function handleInboundMessage(
  job: InboundMessageJob,
  sender: MessageSender,
  ai: AiService,
  payments: PaymentProvider | null = null,
) {
  const vendor = await vendorModel.findVendorByPhoneNumberId(job.phoneNumberId);
  if (!vendor) {
    console.warn(`No vendor for phone number id ${job.phoneNumberId}. Skipping.`);
    return;
  }

  const inbound = await messageModel.saveInboundMessage(vendor, {
    waMessageId: job.waMessageId,
    from: job.from,
    body: job.text ?? `[${job.type}]`,
  });

  if (inbound.repliedAt) {
    return;
  }

  const conversation = await conversationModel.findConversationById(inbound.conversationId);
    if (conversation.mode === "human") {
    return;
  }
  const language = conversation.customer.language;
  let replyText: string | null = null;

  if (job.type !== "text") {
    replyText = TEXT_ONLY_REPLY;
  } else if (isConfirmation(job.text ?? "")) {
    const result = await orderModel.confirmLatestDraft(vendor.id, conversation.customerId);

    if (result.ok) {
      const account = await setUpTransferAccount(payments, result.order, job.from);
      replyText = account
        ? orderConfirmedWithAccountMessage(result.order, account, PAYMENT_WINDOW_MINUTES, language)
        : orderConfirmedMessage(result.order, vendor, language);
    } else if (result.reason !== "no_draft") {
      replyText = result.reason;
    }
  }

  if (replyText === null) {
    const recentMessages = await messageModel.findRecentMessages(inbound.conversationId);
    replyText = await ai.generateReply({
      history: toChatMessages(recentMessages),
      tools: createTools({
        vendorId: vendor.id,
        customerId: conversation.customerId,
        sourceMessageId: inbound.id,
      }),
    });

    const draft = await orderModel.findDraftForMessage(inbound.id);
    if (draft) {
      replyText = draftSummaryMessage(draft, language);
    }
  }

  const sent = await sender.sendText({
    phoneNumberId: job.phoneNumberId,
    to: job.from,
    text: replyText,
  });

  await messageModel.saveReply({
    vendorId: vendor.id,
    conversationId: inbound.conversationId,
    inboundMessageId: inbound.id,
    waMessageId: sent.waMessageId,
    body: replyText,
  });
}