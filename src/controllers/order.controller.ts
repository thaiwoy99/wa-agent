import type { Request, Response } from "express";
import * as orderService from "../services/order.service";

export async function markPaid(req: Request<{ id: string }>, res: Response) {
  const order = await orderService.markPaid(req.auth!.vendorId, req.params.id);
  res.json({ order });
}

export async function cancel(req: Request<{ id: string }>, res: Response) {
  const order = await orderService.cancel(req.auth!.vendorId, req.params.id);
  res.json({ order });
}