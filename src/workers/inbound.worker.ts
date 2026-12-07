import { UnrecoverableError, Worker } from "bullmq";
import { createAi } from "../ai";
import { env } from "../config/env";
import { prisma } from "../config/db";
import { createMessageSender } from "../messaging";
import { PermanentSendError } from "../messaging/sendErrors";
import { createPaymentProvider } from "../payments";
import type { InboundMessageJob } from "../queues/inbound.queue";
import { handleInboundMessage } from "../services/inbound.service";
import { startMaintenanceWorker } from "./maintenance.worker";
import { startPaymentWorker } from "./payment.worker";

const sender = createMessageSender();
const ai = createAi();
const payments = createPaymentProvider();

const worker = new Worker<InboundMessageJob>(
  "inbound-messages",
  async (job) => {
    try {
      await handleInboundMessage(job.data, sender, ai, payments);
    } catch (err) {
      if (err instanceof PermanentSendError) {
        throw new UnrecoverableError(err.message);
      }
      throw err;
    }
  },
  { connection: { url: env.REDIS_URL }, concurrency: 1 },
);

const paymentWorker = payments ? startPaymentWorker(sender, payments) : null;

const maintenanceWorker = startMaintenanceWorker().catch((err) => {
  console.error("Could not start maintenance worker:", err);
  return null;
});

worker.on("ready", () => {
  console.log("Inbound worker is ready and waiting for jobs");
});

worker.on("completed", (job) => {
  console.log(`Job ${job.id} done`);
});

worker.on("failed", (job, err) => {
  console.error(`Job ${job?.id} failed (attempt ${job?.attemptsMade}):`, err.message);
});

worker.on("error", (err) => {
  console.error("Inbound worker error:", err.message);
});

async function shutdown() {
  console.log("Shutting down worker...");
  await worker.close();
  await paymentWorker?.close();
  await (await maintenanceWorker)?.close();
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);