import { Prisma } from "../generated/prisma/client";
import { prisma } from "../config/db";

const customerSelect = { id: true, name: true, waNumber: true, createdAt: true } as const;

export function listCustomers(vendorId: string, limit = 500) {
  return prisma.customer.findMany({
    where: { vendorId },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: customerSelect,
  });
}

export function findCustomerForVendor(vendorId: string, customerId: string) {
  return prisma.customer.findFirst({ where: { id: customerId, vendorId }, select: customerSelect });
}

export function findCustomerByPhone(vendorId: string, waNumber: string) {
  return prisma.customer.findUnique({
    where: { vendorId_waNumber: { vendorId, waNumber } },
    select: customerSelect,
  });
}

export function createCustomer(vendorId: string, name: string, waNumber: string) {
  return prisma.customer.create({ data: { vendorId, name, waNumber }, select: customerSelect });
}

/** Returns null if another customer of this vendor already has the new phone number. */
export async function updateCustomer(
  vendorId: string,
  customerId: string,
  data: { name?: string; waNumber?: string },
) {
  try {
    const result = await prisma.customer.updateMany({ where: { id: customerId, vendorId }, data });
    return result.count === 1 ? "updated" : "not_found";
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return "phone_taken";
    throw err;
  }
}

/** True if the customer has WhatsApp history (orders or a chat) that must be kept. */
export async function hasWhatsAppHistory(customerId: string) {
  const [orders, conversation] = await Promise.all([
    prisma.order.count({ where: { customerId } }),
    prisma.conversation.count({ where: { customerId } }),
  ]);
  return orders > 0 || conversation > 0;
}

export function deleteCustomer(customerId: string) {
  return prisma.$transaction([
    prisma.ledgerEntry.deleteMany({ where: { customerId } }),
    prisma.customer.delete({ where: { id: customerId } }),
  ]);
}
