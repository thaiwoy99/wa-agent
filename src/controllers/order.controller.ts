import type { Request, Response } from "express";
import * as orderService from "../services/order.service";
import { listOrdersQuerySchema } from "../validators/order.validator";

export async function markPaid(req: Request<{ id: string }>, res: Response) {
  const order = await orderService.markPaid(req.auth!.vendorId, req.params.id);
  res.json({ order });
}

export async function cancel(req: Request<{ id: string }>, res: Response) {
  const order = await orderService.cancel(req.auth!.vendorId, req.params.id);
  res.json({ order });
}


export async function list(req: Request, res: Response) {
  const query = listOrdersQuerySchema.parse(req.query);
  const orders = await orderService.list(req.auth!.vendorId, query.status);
  res.json({ orders });
}