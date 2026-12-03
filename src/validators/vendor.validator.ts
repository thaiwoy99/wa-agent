import { z } from "zod";

export const bankDetailsSchema = z.object({
  bankName: z.string().trim().min(2).max(100),
  bankAccountNumber: z
    .string()
    .trim()
    .regex(/^\d{10}$/, "Account number must be exactly 10 digits"),
  bankAccountName: z.string().trim().min(2).max(100),
});

export type BankDetailsInput = z.infer<typeof bankDetailsSchema>;