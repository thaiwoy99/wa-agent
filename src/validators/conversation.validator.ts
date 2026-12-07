import { z } from "zod";

export const conversationIdSchema = z.object({
  id: z.uuid(),
});

export const listMessagesQuerySchema = z.object({
  before: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export const changeModeSchema = z.object({
  mode: z.enum(["ai", "human"]),
});

export const sendMessageSchema = z.object({
  text: z.string().trim().min(1).max(4096),
});