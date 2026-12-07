import * as orderModel from "../models/order.model";
import { PaystackError, type PaymentProvider, type TransferAccount } from "../payments/paystack";

export const PAYMENT_WINDOW_MINUTES = 30;

function placeholderEmail(waNumber: string) {
  return `${waNumber}@customers.wa-agent.app`;
}

export async function setUpTransferAccount(
  payments: PaymentProvider | null,
  order: { id: string; totalKobo: number },
  customerWaNumber: string,
): Promise<TransferAccount | null> {
  if (!payments) {
    return null;
  }

  try {
    const account = await payments.createTransferAccount({
      email: placeholderEmail(customerWaNumber),
      amountKobo: order.totalKobo,
      orderId: order.id,
      expiresAt: new Date(Date.now() + PAYMENT_WINDOW_MINUTES * 60 * 1000),
    });

    const saved = await orderModel.savePaymentAccount(order.id, account);
    if (!saved) {
      console.warn(`Order ${order.id} already has a payment account. Using bank details.`);
      return null;
    }

    return account;
  } catch (err) {
    if (err instanceof PaystackError) {
      console.error(`Paystack failed for order ${order.id}: ${err.message}`);
      return null;
    }
    throw err;
  }
}