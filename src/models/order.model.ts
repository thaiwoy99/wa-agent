import { prisma } from "../config/db";
import { Prisma } from "../generated/prisma/client";
import * as productModel from "./product.model";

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

export async function createOrder(input: CreateOrderInput) {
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

        const reserved = await productModel.reserveStock(
          tx,
          input.vendorId,
          product.id,
          line.quantity,
        );

        if (!reserved) {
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

      return tx.order.create({
        data: {
          vendorId: input.vendorId,
          customerId: input.customerId,
          sourceMessageId: input.sourceMessageId,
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
