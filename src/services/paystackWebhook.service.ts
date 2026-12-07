import { z } from "zod";
import { addPaymentEvent } from "../queues/payment.queue";
import { withTimeout } from "../utils/withTimeout";

const paystackEventSchema = z.object({
  event: z.string(),
  data: z.object({
    reference: z.string().min(1),
  }),
});

export async function handlePaystackEvent(body: unknown): Promise<"queued" | "ignored"> {
  const parsed = paystackEventSchema.safeParse(body);
  if (!parsed.success) {
    console.warn("Paystack sent an event we could not read. Ignoring it.");
    return "ignored";
  }

  if (parsed.data.event !== "charge.success") {
    return "ignored";
  }

  await withTimeout(addPaymentEvent({ reference: parsed.data.data.reference }), 3000);
  return "queued";
}