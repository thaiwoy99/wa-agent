import { z } from "zod";

const PAYSTACK_URL = "https://api.paystack.co";

export class PaystackError extends Error {}

const chargeResponseSchema = z.object({
  status: z.literal(true),
  data: z.object({
    reference: z.string(),
    status: z.string(),
    account_number: z.string(),
    account_name: z.string(),
    bank: z.object({ name: z.string() }),
    account_expires_at: z.string(),
  }),
});

const verifyResponseSchema = z.object({
  status: z.literal(true),
  data: z.object({
    reference: z.string(),
    status: z.string(),
    amount: z.number(),
    currency: z.string(),
  }),
});

export type TransferAccount = {
  reference: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  expiresAt: Date;
};

export type VerifiedPayment = {
  reference: string;
  succeeded: boolean;
  amountKobo: number;
  currency: string;
};

export interface PaymentProvider {
  createTransferAccount(input: {
    email: string;
    amountKobo: number;
    orderId: string;
    expiresAt: Date;
  }): Promise<TransferAccount>;

  verifyPayment(reference: string): Promise<VerifiedPayment>;
}

export function createPaystack(secretKey: string, timeoutMs = 10_000): PaymentProvider {
  async function call(path: string, init: RequestInit = {}): Promise<unknown> {
    let res: Response;
    try {
      res = await fetch(`${PAYSTACK_URL}${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      throw new PaystackError(`Could not reach Paystack: ${reason}`);
    }

    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      throw new PaystackError(`Paystack error ${res.status}`);
    }
    return body;
  }

  return {
    async createTransferAccount({ email, amountKobo, orderId, expiresAt }) {
      const body = await call("/charge", {
        method: "POST",
        body: JSON.stringify({
          email,
          amount: String(amountKobo),
          bank_transfer: { account_expires_at: expiresAt.toISOString() },
          metadata: { order_id: orderId },
        }),
      });

      const parsed = chargeResponseSchema.safeParse(body);
      if (!parsed.success) {
        throw new PaystackError("Paystack sent an unexpected charge response");
      }

      const data = parsed.data.data;
      return {
        reference: data.reference,
        bankName: data.bank.name,
        accountNumber: data.account_number,
        accountName: data.account_name,
        expiresAt: new Date(data.account_expires_at),
      };
    },

    async verifyPayment(reference) {
      const body = await call(`/transaction/verify/${encodeURIComponent(reference)}`);

      const parsed = verifyResponseSchema.safeParse(body);
      if (!parsed.success) {
        throw new PaystackError("Paystack sent an unexpected verify response");
      }

      const data = parsed.data.data;
      return {
        reference: data.reference,
        succeeded: data.status === "success",
        amountKobo: data.amount,
        currency: data.currency,
      };
    },
  };
}