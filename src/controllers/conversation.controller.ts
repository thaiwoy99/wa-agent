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

export async function changeMode(req: Request<{ id: string }>, res: Response) {
  const conversation = await conversationService.changeMode(
    req.auth!.vendorId,
    req.params.id,
    req.body.mode,
  );
  res.json({ conversation });
}

export async function sendMessage(req: Request<{ id: string }>, res: Response) {
  const message = await conversationService.sendVendorMessage(
    req.auth!.vendorId,
    req.params.id,
    req.body.text,
  );
  res.status(201).json({ message });
}