import { Router } from "express";
import * as credit from "../controllers/credit.controller";
import { requireAuth } from "../middleware/requireAuth";
import { requireOwner } from "../middleware/requireOwner";
import { validate } from "../middleware/validate";
import {
  createCustomerSchema,
  createEntrySchema,
  createSaleSchema,
  idParamSchema,
  listCustomersQuerySchema,
  updateCustomerSchema,
} from "../validators/credit.validator";

export const creditRouter = Router();

creditRouter.use(requireAuth);

creditRouter.get("/summary", credit.summary);

creditRouter.get("/customers", validate(listCustomersQuerySchema, "query"), credit.listCustomers);
creditRouter.post("/customers", validate(createCustomerSchema), credit.createCustomer);
creditRouter.get("/customers/:id", validate(idParamSchema, "params"), credit.getCustomer);
creditRouter.patch(
  "/customers/:id",
  validate(idParamSchema, "params"),
  validate(updateCustomerSchema),
  credit.updateCustomer,
);
creditRouter.delete("/customers/:id", requireOwner, validate(idParamSchema, "params"), credit.deleteCustomer);

creditRouter.post(
  "/customers/:id/entries",
  validate(idParamSchema, "params"),
  validate(createEntrySchema),
  credit.addEntry,
);
creditRouter.post("/sales", validate(createSaleSchema), credit.recordSale);
creditRouter.delete("/entries/:id", requireOwner, validate(idParamSchema, "params"), credit.deleteEntry);
