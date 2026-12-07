import { UnrecoverableError, Worker } from "bullmq";
import { env } from "../config/env";
import { PermanentSendError } from "../messaging/sendErrors";
import type { MessageSender } from "../messaging/sender";
import type { PaymentProvider } from "../payments/paystack";
import { PAYMENT_QUEUE, type PaymentEventJob } from "../queues/payment.queue";
import { handlePaymentEvent } from "../services/paymentEvent.service";

export function startPaymentWorker(sender: MessageSender, payments: PaymentProvider) {
  const worker = new Worker<PaymentEventJob>(
    PAYMENT_QUEUE,
    async (job) => {
      try {
        const result = await handlePaymentEvent(job.data, payments, sender);
        console.log(`Payment ${job.data.reference}: ${result}`);
      } catch (err) {
        if (err instanceof PermanentSendError) {
          throw new UnrecoverableError(err.message);
        }
        throw err;
      }
    },
    { connection: { url: env.REDIS_URL }, concurrency: 5 },
  );

  worker.on("failed", (job, err) => {
    console.error(`Payment job ${job?.id} failed (attempt ${job?.attemptsMade}):`, err.message);
  });

  worker.on("error", (err) => {
    console.error("Payment worker error:", err.message);
  });

  return worker;
}