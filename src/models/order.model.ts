import { prisma } from "../config/db";
import { Prisma, type OrderStatus } from "../generated/prisma/client";
import * as productModel from "./product.model";
import type { TransferAccount } from "../payments/paystack";

export type OrderLine = {
  productName: string;
  quantity: number;
};

type CreateOrderInput = {
  vendorId: string;
  customerId: string;
  sourceMessageId: string;
  lines: OrderLine[];
};

class OrderProblem extends Error {}

function findOrderByMessage(sourceMessageId: string) {
  return prisma.order.findUnique({
    where: { sourceMessageId },
    include: { items: { include: { product: true } } },
  });
}

export async function prepareOrder(input: CreateOrderInput) {
  const existing = await findOrderByMessage(input.sourceMessageId);
  if (existing) {
    return { ok: true as const, order: existing };
  }

  try {
    const order = await prisma.$transaction(async (tx) => {
      let totalKobo = 0;
      const items: { productId: string; quantity: number; unitPriceKobo: number }[] = [];

      for (const line of input.lines) {
        const product = await tx.product.findFirst({
          where: {
            vendorId: input.vendorId,
            isActive: true,
            name: { equals: line.productName, mode: "insensitive" },
          },
        });

        if (!product) {
          throw new OrderProblem(`We don't sell "${line.productName}".`);
        }

        if (product.stockQty < line.quantity) {
          throw new OrderProblem(
            `Sorry, we only have ${product.stockQty} ${product.name} left.`,
          );
        }

        totalKobo += product.priceKobo * line.quantity;
        items.push({
          productId: product.id,
          quantity: line.quantity,
          unitPriceKobo: product.priceKobo,
        });
      }

      await tx.order.updateMany({
        where: { customerId: input.customerId, status: "draft" },
        data: { status: "cancelled" },
      });

      return tx.order.create({
        data: {
          vendorId: input.vendorId,
          customerId: input.customerId,
          sourceMessageId: input.sourceMessageId,
          status: "draft",
          totalKobo,
          items: { create: items },
        },
        include: { items: { include: { product: true } } },
      });
    });

    return { ok: true as const, order };
  } catch (err) {
    if (err instanceof OrderProblem) {
      return { ok: false as const, reason: err.message };
    }

    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const saved = await findOrderByMessage(input.sourceMessageId);
      if (saved) return { ok: true as const, order: saved };
    }

    throw err;
  }
}

export const DRAFT_LIFETIME_MINUTES = 30;

export async function confirmLatestDraft(vendorId: string, customerId: string) {
  const oldestAllowed = new Date(Date.now() - DRAFT_LIFETIME_MINUTES * 60 * 1000);

  const draft = await prisma.order.findFirst({
    where: {
      vendorId,
      customerId,
      status: "draft",
      createdAt: { gte: oldestAllowed },
    },
    orderBy: { createdAt: "desc" },
    include: { items: { include: { product: true } } },
  });

  if (!draft) {
    return { ok: false as const, reason: "no_draft" as const };
  }

  try {
    const order = await prisma.$transaction(async (tx) => {
      const claimed = await tx.order.updateMany({
        where: { id: draft.id, status: "draft" },
        data: { status: "pending_payment" },
      });

      if (claimed.count !== 1) {
        throw new OrderProblem("This order was already confirmed.");
      }

      for (const item of draft.items) {
        const reserved = await productModel.reserveStock(
          tx,
          vendorId,
          item.productId,
          item.quantity,
        );

        if (!reserved) {
          throw new OrderProblem(
            `Sorry, ${item.product.name} sold out before you confirmed.`,
          );
        }
      }

      return tx.order.findUniqueOrThrow({
        where: { id: draft.id },
        include: { items: { include: { product: true } } },
      });
    });

    return { ok: true as const, order };
  } catch (err) {
    if (err instanceof OrderProblem) {
      return { ok: false as const, reason: err.message };
    }
    throw err;
  }
}
export async function savePaymentAccount(orderId: string, account: TransferAccount) {
  const result = await prisma.order.updateMany({
    where: { id: orderId, status: "pending_payment", paymentReference: null },
    data: {
      paymentReference: account.reference,
      paymentBankName: account.bankName,
      paymentAccountNumber: account.accountNumber,
      paymentAccountName: account.accountName,
      paymentExpiresAt: account.expiresAt,
    },
  });
  return result.count === 1;
}

export function findDraftForMessage(sourceMessageId: string) {
  return prisma.order.findFirst({
    where: { sourceMessageId, status: "draft" },
    include: { items: { include: { product: true } } },
  });
}



export function findOrderForVendor(vendorId: string, orderId: string) {
  return prisma.order.findFirst({
    where: { id: orderId, vendorId },
    include: { items: true },
  });
}

export async function markOrderPaid(vendorId: string, orderId: string) {
  const result = await prisma.order.updateMany({
    where: { id: orderId, vendorId, status: "pending_payment" },
    data: { status: "paid" },
  });
  return result.count === 1;
}
export function findOrderByPaymentReference(reference: string) {
  return prisma.order.findUnique({
    where: { paymentReference: reference },
    include: {
      items: { include: { product: true } },
      customer: { include: { conversation: true } },
      vendor: true,
    },
  });
}

export async function markOrderPaidByReference(reference: string) {
  const result = await prisma.order.updateMany({
    where: { paymentReference: reference, status: "pending_payment" },
    data: { status: "paid" },
  });
  return result.count === 1;
}

export async function cancelOrder(vendorId: string, orderId: string) {
  const order = await findOrderForVendor(vendorId, orderId);
  if (!order || (order.status !== "draft" && order.status !== "pending_payment")) {
    return false;
  }

  return prisma.$transaction(async (tx) => {
    const claimed = await tx.order.updateMany({
      where: { id: order.id, status: order.status },
      data: { status: "cancelled" },
    });

    if (claimed.count !== 1) {
      return false;
    }

    if (order.status === "pending_payment") {
      for (const item of order.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stockQty: { increment: item.quantity } },
        });
      }
    }

    return true;
  });
}


export function listOrders(vendorId: string, status?: OrderStatus) {
  return prisma.order.findMany({
    where: {
      vendorId,
      status: status ?? { not: "draft" },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      customer: { select: { waNumber: true } },
      items: { include: { product: { select: { name: true } } } },
    },
  });
}

export const UNPAID_ORDER_LIFETIME_HOURS = 12;

export const PAYMENT_GRACE_MINUTES = 15;

export async function expireUnpaidOrders(now = new Date(), batchSize = 100) {
  const oldestAllowed = new Date(now.getTime() - UNPAID_ORDER_LIFETIME_HOURS * 60 * 60 * 1000);
  const accountDeadPast = new Date(now.getTime() - PAYMENT_GRACE_MINUTES * 60 * 1000);

  const expired = await prisma.order.findMany({
    where: {
      status: "pending_payment",
      OR: [
        { createdAt: { lt: oldestAllowed } },
        { paymentExpiresAt: { lt: accountDeadPast } },
      ],
    },
    select: { id: true, vendorId: true },
    orderBy: { createdAt: "asc" },
    take: batchSize,
  });

  let cancelled = 0;
  for (const order of expired) {
    if (await cancelOrder(order.vendorId, order.id)) {
      cancelled++;
    }
  }

  return cancelled;
}