import type { Request, Response } from "express";
import * as vendorService from "../services/vendor.service";

export async function updateBankDetails(req: Request, res: Response) {
  const vendor = await vendorService.updateBankDetails(req.auth!.vendorId, req.body);
  res.json({ vendor });
}