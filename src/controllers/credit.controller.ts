import type { Request, Response } from "express";
import * as creditService from "../services/credit.service";
import { listCustomersQuerySchema } from "../validators/credit.validator";

export async function summary(req: Request, res: Response) {
  res.json(await creditService.summary(req.auth!.vendorId));
}

export async function listCustomers(req: Request, res: Response) {
  const query = listCustomersQuerySchema.parse(req.query);
  res.json({ customers: await creditService.listCustomers(req.auth!.vendorId, query) });
}

export async function getCustomer(req: Request<{ id: string }>, res: Response) {
  res.json(await creditService.getCustomer(req.auth!.vendorId, req.params.id));
}

export async function createCustomer(req: Request, res: Response) {
  const { customer, created } = await creditService.createCustomer(
    req.auth!.vendorId,
    req.body.name,
    req.body.phone,
  );
  res.status(created ? 201 : 200).json({ customer });
}

export async function updateCustomer(req: Request<{ id: string }>, res: Response) {
  const customer = await creditService.updateCustomer(req.auth!.vendorId, req.params.id, req.body);
  res.json({ customer });
}

export async function deleteCustomer(req: Request<{ id: string }>, res: Response) {
  res.json(await creditService.deleteCustomer(req.auth!.vendorId, req.params.id));
}

export async function addEntry(req: Request<{ id: string }>, res: Response) {
  const { entry, created } = await creditService.addEntry(req.auth!.vendorId, req.params.id, req.body);
  res.status(created ? 201 : 200).json({ entry });
}

export async function recordSale(req: Request, res: Response) {
  const { created } = await creditService.recordSale(req.auth!.vendorId, req.body);
  res.status(created ? 201 : 200).json({ created });
}

export async function deleteEntry(req: Request<{ id: string }>, res: Response) {
  await creditService.deleteEntry(req.auth!.vendorId, req.params.id);
  res.status(204).end();
}
