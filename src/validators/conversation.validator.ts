import { z } from "zod";

export const conversationIdSchema = z.object({
  id: z.uuid(),
});

export const listMessagesQuerySchema = z.object({
  before: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});