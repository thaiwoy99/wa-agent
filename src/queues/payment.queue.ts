import { Queue } from "bullmq";
import { env } from "../config/env";

export const PAYMENT_QUEUE = "payment-events";

export type PaymentEventJob = {
  reference: string;
};

export const paymentQueue = new Queue<PaymentEventJob>(PAYMENT_QUEUE, {
  connection: { url: env.REDIS_URL },
  defaultJobOptions: {
    attempts: 5,
    backoff: { type: "exponential", delay: 2000 },
    removeOnComplete: { age: 24 * 60 * 60 },
    removeOnFail: { age: 7 * 24 * 60 * 60 },
  },
});

paymentQueue.on("error", (err) => {
  console.error("Payment queue error:", err.message);
});

export function addPaymentEvent(job: PaymentEventJob) {
  return paymentQueue.add("charge-success", job, {
    jobId: `paystack-${job.reference}`,
  });
}