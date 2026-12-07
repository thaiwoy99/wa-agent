import type { Request, Response } from "express";
import * as paystackWebhookService from "../services/paystackWebhook.service";

export async function receivePaystackWebhook(req: Request, res: Response) {
  await paystackWebhookService.handlePaystackEvent(req.body);
  res.sendStatus(200);
}