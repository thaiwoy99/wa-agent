import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env";

export function verifyPaystackSignature(req: Request, res: Response, next: NextFunction) {
  const secret = env.PAYSTACK_SECRET_KEY;
  if (!secret) {
    res.status(503).json({ error: "Paystack is not set up" });
    return;
  }

  const signature = req.get("x-paystack-signature");
  if (!signature || !Buffer.isBuffer(req.body)) {
    res.status(401).json({ error: "Invalid signature" });
    return;
  }

  const expected = crypto.createHmac("sha512", secret).update(req.body).digest("hex");

  const received = Buffer.from(signature, "utf8");
  const wanted = Buffer.from(expected, "utf8");
  if (received.length !== wanted.length || !crypto.timingSafeEqual(received, wanted)) {
    res.status(401).json({ error: "Invalid signature" });
    return;
  }

  try {
    req.body = JSON.parse(req.body.toString("utf8"));
  } catch {
    res.status(400).json({ error: "Body is not valid JSON" });
    return;
  }

  next();
}