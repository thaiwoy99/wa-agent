import { Router } from "express";
import { cancel, markPaid } from "../controllers/order.controller";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";
import { orderIdSchema } from "../validators/order.validator";

export const orderRouter = Router();

orderRouter.use(requireAuth);

orderRouter.patch("/:id/paid", validate(orderIdSchema, "params"), markPaid);
orderRouter.patch("/:id/cancel", validate(orderIdSchema, "params"), cancel);