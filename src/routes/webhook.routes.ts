import express, { Router } from "express";
import { receiveWebhook, verifyWebhook } from "../controllers/webhook.controller";
import { verifyWhatsAppSignature } from "../middleware/verifyWhatsAppSignature";
import { receivePaystackWebhook } from "../controllers/paystackWebhook.controller";
import { verifyPaystackSignature } from "../middleware/verifyPaystackSignature";
export const webhookRouter = Router();

webhookRouter.get("/whatsapp", verifyWebhook);
webhookRouter.post(
  "/whatsapp",
  express.raw({ type: "application/json" }),
  verifyWhatsAppSignature,
  receiveWebhook,
);

webhookRouter.post(
  "/paystack",
  express.raw({ type: "application/json" }),
  verifyPaystackSignature,
  receivePaystackWebhook,
);