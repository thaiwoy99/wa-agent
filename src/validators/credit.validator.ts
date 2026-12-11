import { z } from "zod";
import { normalizeNigerianPhone } from "../utils/phone";

const phone = z
  .string()
  .transform((value, ctx) => {
    const normalized = normalizeNigerianPhone(value);
    if (!normalized) {
      ctx.addIssue({ code: "custom", message: "Enter a valid Nigerian phone number" });
      return z.NEVER;
    }
    return normalized;
  });

const name = z.string().trim().min(1).max(80);
const amountKobo = z.number().int().positive().max(1_000_000_000);
const note = z.string().trim().max(200).optional();
const idempotencyKey = z.string().min(8).max(100);

export const createCustomerSchema = z.object({ name, phone });

export const updateCustomerSchema = z
  .object({ name: name.optional(), phone: phone.optional() })
  .refine((v) => v.name !== undefined || v.phone !== undefined, { message: "Nothing to update" });

export const listCustomersQuerySchema = z.object({
  search: z.string().trim().max(50).optional(),
  status: z.enum(["none", "owes", "partial", "cleared", "advance"]).optional(),
  sort: z.enum(["most_owed", "name"]).default("most_owed"),
});

export const createEntrySchema = z.object({
  type: z.enum(["credit", "payment"]),
  amountKobo,
  note,
  occurredAt: z.coerce.date().optional(),
  idempotencyKey,
});

export const createSaleSchema = z
  .object({
    customerId: z.uuid(),
    note,
    totalKobo: amountKobo,
    paidNowKobo: z.number().int().min(0),
    idempotencyKey,
  })
  .refine((v) => v.paidNowKobo <= v.totalKobo, {
    message: "Paid now cannot be more than the total",
    path: ["paidNowKobo"],
  });

export const idParamSchema = z.object({ id: z.uuid() });
