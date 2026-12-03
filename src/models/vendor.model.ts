import { prisma } from "../config/db";

export function findVendorByPhoneNumberId(phoneNumberId: string) {
  return prisma.vendor.findUnique({
    where: { waPhoneNumberId: phoneNumberId },
  });
}
export function updateBankDetails(
  vendorId: string,
  data: {
    bankName: string;
    bankAccountNumber: string;
    bankAccountName: string;
  },
) {
  return prisma.vendor.update({
    where: { id: vendorId },
    data,
    select: {
      id: true,
      name: true,
      bankName: true,
      bankAccountNumber: true,
      bankAccountName: true,
    },
  });
}