import { Queue } from "bullmq";
import { env } from "../config/env";

export const MAINTENANCE_QUEUE = "maintenance";
export const EXPIRE_UNPAID_ORDERS = "expire-unpaid-orders";

export const maintenanceQueue = new Queue(MAINTENANCE_QUEUE, {
  connection: { url: env.REDIS_URL },
});

maintenanceQueue.on("error", (err) => {
  console.error("Maintenance queue error:", err.message);
});

export function scheduleMaintenanceJobs() {
  return maintenanceQueue.upsertJobScheduler(
    EXPIRE_UNPAID_ORDERS,
    { every: 10 * 60 * 1000 },
    {
      name: EXPIRE_UNPAID_ORDERS,
      opts: { removeOnComplete: 100, removeOnFail: 100 },
    },
  );
}