import * as vendorModel from "../models/vendor.model";
import type { BankDetailsInput } from "../validators/vendor.validator";

export function updateBankDetails(vendorId: string, input: BankDetailsInput) {
  return vendorModel.updateBankDetails(vendorId, input);
}