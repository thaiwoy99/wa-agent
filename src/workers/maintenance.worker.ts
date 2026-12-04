import { Worker } from "bullmq";
import { env } from "../config/env";
import { expireUnpaidOrders } from "../models/order.model";
import {
  EXPIRE_UNPAID_ORDERS,
  MAINTENANCE_QUEUE,
  scheduleMaintenanceJobs,
} from "../queues/maintenance.queue";

export async function startMaintenanceWorker() {
  await scheduleMaintenanceJobs();

  const worker = new Worker(
    MAINTENANCE_QUEUE,
    async (job) => {
      if (job.name === EXPIRE_UNPAID_ORDERS) {
        const count = await expireUnpaidOrders();
        if (count > 0) {
          console.log(`Expired ${count} unpaid order(s)`);
        }
      }
    },
    { connection: { url: env.REDIS_URL }, concurrency: 1 },
  );

  worker.on("error", (err) => {
    console.error("Maintenance worker error:", err.message);
  });

  return worker;
}