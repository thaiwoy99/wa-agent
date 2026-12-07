import { env } from "../config/env";
import { createPaystack, type PaymentProvider } from "./paystack";

export function createPaymentProvider(): PaymentProvider | null {
  if (!env.PAYSTACK_SECRET_KEY) {
    console.log("No PAYSTACK_SECRET_KEY. Customers will get the vendor's bank details.");
    return null;
  }
  return createPaystack(env.PAYSTACK_SECRET_KEY);
}