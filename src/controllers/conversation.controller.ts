import type { Request, Response } from "express";
import * as conversationService from "../services/conversation.service";
import { listMessagesQuerySchema } from "../validators/conversation.validator";

export async function list(req: Request, res: Response) {
  const conversations = await conversationService.list(req.auth!.vendorId);
  res.json({ conversations });
}

export async function messages(req: Request<{ id: string }>, res: Response) {
  const query = listMessagesQuerySchema.parse(req.query);
  const result = await conversationService.getMessages(req.auth!.vendorId, req.params.id, query);
  res.json(result);
}