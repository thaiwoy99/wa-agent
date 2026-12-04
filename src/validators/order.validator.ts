import { z } from "zod";

export const orderIdSchema = z.object({
  id: z.uuid(),
});

export const listOrdersQuerySchema = z.object({
  status: z.enum(["draft", "pending_payment", "paid", "cancelled"]).optional(),
});