import { Router } from "express";
import { updateBankDetails } from "../controllers/vendor.controller";
import { requireAuth } from "../middleware/requireAuth";
import { requireOwner } from "../middleware/requireOwner";
import { validate } from "../middleware/validate";
import { bankDetailsSchema } from "../validators/vendor.validator";

export const vendorRouter = Router();

vendorRouter.use(requireAuth);

vendorRouter.put(
  "/me/bank-details",
  requireOwner,
  validate(bankDetailsSchema),
  updateBankDetails,
);