import type { MessageSender } from "../messaging/sender";
import * as messageModel from "../models/message.model";
import * as orderModel from "../models/order.model";
import { paymentReceivedMessage } from "../orders/templates";
import type { PaymentProvider } from "../payments/paystack";
import type { PaymentEventJob } from "../queues/payment.queue";

export type PaymentResult =
  | "paid"
  | "already_paid"
  | "unknown_reference"
  | "not_successful"
  | "amount_mismatch"
  | "order_not_payable";

export async function handlePaymentEvent(
  job: PaymentEventJob,
  payments: PaymentProvider,
  sender: MessageSender,
): Promise<PaymentResult> {
  const order = await orderModel.findOrderByPaymentReference(job.reference);
  if (!order) {
    console.warn(`No order has payment reference ${job.reference}. Ignoring.`);
    return "unknown_reference";
  }

  let result: PaymentResult;

  if (order.status === "paid") {
    result = "already_paid";
  } else if (order.status !== "pending_payment") {
    console.error(`⚠️ Money arrived for order ${order.id} but it is ${order.status}. Vendor must check.`);
    return "order_not_payable";
  } else {
    const payment = await payments.verifyPayment(job.reference);

    if (!payment.succeeded) {
      console.warn(`Paystack says payment ${job.reference} did not succeed.`);
      return "not_successful";
    }

    if (payment.amountKobo !== order.totalKobo || payment.currency !== "NGN") {
      console.error(
        `⚠️ Order ${order.id} expected ${order.totalKobo} NGN kobo ` +
          `but got ${payment.amountKobo} ${payment.currency}. Vendor must check.`,
      );
      return "amount_mismatch";
    }

    const marked = await orderModel.markOrderPaidByReference(job.reference);
    if (!marked) {
      console.error(`⚠️ Order ${order.id} changed before we could mark it paid. Vendor must check.`);
      return "order_not_payable";
    }

    result = "paid";
  }

  const text = paymentReceivedMessage(order, order.vendor.name, order.customer.language);
  const sent = await sender.sendText({
    phoneNumberId: order.vendor.waPhoneNumberId,
    to: order.customer.waNumber,
    text,
  });

  const conversation = order.customer.conversation;
  if (conversation) {
    await messageModel.saveOutboundMessage({
      vendorId: order.vendorId,
      conversationId: conversation.id,
      waMessageId: sent.waMessageId,
      body: text,
    });
  }

  return result;
}