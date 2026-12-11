import { Prisma, type LedgerEntryType } from "../generated/prisma/client";
import { prisma } from "../config/db";

export type Totals = { creditKobo: number; paymentKobo: number; entryCount: number };

const EMPTY: Totals = { creditKobo: 0, paymentKobo: 0, entryCount: 0 };

/** Credit and payment totals per customer, ignoring crossed-out (deleted) entries. */
export async function totalsByCustomer(vendorId: string, customerIds?: string[]) {
  const rows = await prisma.ledgerEntry.groupBy({
    by: ["customerId", "type"],
    where: { vendorId, deletedAt: null, ...(customerIds ? { customerId: { in: customerIds } } : {}) },
    _sum: { amountKobo: true },
    _count: { _all: true },
  });

  const totals = new Map<string, Totals>();
  for (const row of rows) {
    const t = totals.get(row.customerId) ?? { ...EMPTY };
    const sum = row._sum.amountKobo ?? 0;
    if (row.type === "credit") t.creditKobo += sum;
    else t.paymentKobo += sum;
    t.entryCount += row._count._all;
    totals.set(row.customerId, t);
  }
  return totals;
}

export function totalsFor(totals: Map<string, Totals>, customerId: string): Totals {
  return totals.get(customerId) ?? EMPTY;
}

export function listEntries(vendorId: string, customerId: string) {
  return prisma.ledgerEntry.findMany({
    where: { vendorId, customerId, deletedAt: null },
    orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
    select: { id: true, type: true, amountKobo: true, note: true, source: true, occurredAt: true },
  });
}

export function recentEntries(vendorId: string, take = 10) {
  return prisma.ledgerEntry.findMany({
    where: { vendorId, deletedAt: null },
    orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
    take,
    select: {
      id: true,
      type: true,
      amountKobo: true,
      note: true,
      source: true,
      occurredAt: true,
      customer: { select: { id: true, name: true, waNumber: true } },
    },
  });
}

type NewEntry = {
  vendorId: string;
  customerId: string;
  type: LedgerEntryType;
  amountKobo: number;
  note?: string;
  occurredAt?: Date;
  idempotencyKey: string;
};

function isUniqueViolation(err: unknown) {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

/**
 * Adds one entry. If the same idempotency key was already used (a double tap),
 * returns the existing entry instead of creating a second one.
 */
export async function createEntry(entry: NewEntry) {
  try {
    return { entry: await prisma.ledgerEntry.create({ data: entry }), created: true };
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    const existing = await prisma.ledgerEntry.findUniqueOrThrow({
      where: { vendorId_idempotencyKey: { vendorId: entry.vendorId, idempotencyKey: entry.idempotencyKey } },
    });
    return { entry: existing, created: false };
  }
}

/**
 * A sale in the shop: one credit for the full price and, if they paid something now,
 * one payment. Both are saved together or not at all.
 */
export async function createSale(sale: {
  vendorId: string;
  customerId: string;
  note?: string;
  totalKobo: number;
  paidNowKobo: number;
  idempotencyKey: string;
}) {
  const occurredAt = new Date();
  try {
    await prisma.$transaction(async (tx) => {
      await tx.ledgerEntry.create({
        data: {
          vendorId: sale.vendorId,
          customerId: sale.customerId,
          type: "credit",
          amountKobo: sale.totalKobo,
          note: sale.note,
          occurredAt,
          idempotencyKey: `${sale.idempotencyKey}:credit`,
        },
      });
      if (sale.paidNowKobo > 0) {
        await tx.ledgerEntry.create({
          data: {
            vendorId: sale.vendorId,
            customerId: sale.customerId,
            type: "payment",
            amountKobo: sale.paidNowKobo,
            note: "Paid at purchase",
            occurredAt,
            idempotencyKey: `${sale.idempotencyKey}:payment`,
          },
        });
      }
    });
    return { created: true };
  } catch (err) {
    if (isUniqueViolation(err)) return { created: false };
    throw err;
  }
}

export function findEntryForVendor(vendorId: string, entryId: string) {
  return prisma.ledgerEntry.findFirst({ where: { id: entryId, vendorId, deletedAt: null } });
}

/** Crosses an entry out. It leaves the balance but stays in the database. */
export async function softDeleteEntry(vendorId: string, entryId: string) {
  const result = await prisma.ledgerEntry.updateMany({
    where: { id: entryId, vendorId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  return result.count === 1;
}

export async function softDeleteCustomerEntries(vendorId: string, customerId: string) {
  await prisma.ledgerEntry.updateMany({
    where: { vendorId, customerId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
}
