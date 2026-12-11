import * as customerModel from "../models/customer.model";
import * as ledgerModel from "../models/ledger.model";
import type { Totals } from "../models/ledger.model";
import { AppError } from "../utils/AppError";

export type CreditStatus = "none" | "owes" | "partial" | "cleared" | "advance";

/**
 * The badge rules:
 * - no entries at all               → none    ("No transactions yet")
 * - owes, has paid nothing          → owes
 * - owes, has paid something        → partial
 * - had debt, paid it all           → cleared
 * - paid more than they took        → advance (money in hand)
 * A customer with no entries can never be "cleared".
 */
export function creditStatus(totals: Totals): CreditStatus {
  if (totals.entryCount === 0) return "none";
  const balance = totals.creditKobo - totals.paymentKobo;
  if (balance > 0) return totals.paymentKobo === 0 ? "owes" : "partial";
  if (balance === 0) return "cleared";
  return "advance";
}

function summarize(totals: Totals) {
  return {
    balanceKobo: totals.creditKobo - totals.paymentKobo,
    totalCreditKobo: totals.creditKobo,
    totalPaidKobo: totals.paymentKobo,
    status: creditStatus(totals),
  };
}

async function getCustomerOr404(vendorId: string, customerId: string) {
  const customer = await customerModel.findCustomerForVendor(vendorId, customerId);
  if (!customer) throw new AppError(404, "Customer not found");
  return customer;
}

export async function listCustomers(
  vendorId: string,
  query: { search?: string; status?: CreditStatus; sort: "most_owed" | "name" },
) {
  const [customers, totals] = await Promise.all([
    customerModel.listCustomers(vendorId),
    ledgerModel.totalsByCustomer(vendorId),
  ]);

  const search = query.search?.toLowerCase();
  const searchDigits = query.search?.replace(/\D/g, "");

  const rows = customers
    .map((c) => ({ ...c, ...summarize(ledgerModel.totalsFor(totals, c.id)) }))
    .filter((c) => !query.status || c.status === query.status)
    .filter(
      (c) =>
        !search ||
        (c.name?.toLowerCase().includes(search) ?? false) ||
        (!!searchDigits && c.waNumber.includes(searchDigits.replace(/^0/, ""))),
    );

  rows.sort((a, b) =>
    query.sort === "name"
      ? (a.name ?? a.waNumber).localeCompare(b.name ?? b.waNumber)
      : b.balanceKobo - a.balanceKobo,
  );

  return rows;
}

export async function getCustomer(vendorId: string, customerId: string) {
  const customer = await getCustomerOr404(vendorId, customerId);
  const entries = await ledgerModel.listEntries(vendorId, customerId);

  let running = 0;
  let totals: Totals = { creditKobo: 0, paymentKobo: 0, entryCount: 0 };
  const withRunning = entries.map((e) => {
    running += e.type === "credit" ? e.amountKobo : -e.amountKobo;
    totals = {
      creditKobo: totals.creditKobo + (e.type === "credit" ? e.amountKobo : 0),
      paymentKobo: totals.paymentKobo + (e.type === "payment" ? e.amountKobo : 0),
      entryCount: totals.entryCount + 1,
    };
    return { ...e, runningBalanceKobo: running };
  });

  return { customer: { ...customer, ...summarize(totals) }, entries: withRunning };
}

export async function createCustomer(vendorId: string, name: string, waNumber: string) {
  const existing = await customerModel.findCustomerByPhone(vendorId, waNumber);
  if (existing) {
    // Already chatted on WhatsApp but has no name yet: give them the name.
    if (!existing.name) {
      await customerModel.updateCustomer(vendorId, existing.id, { name });
      return { customer: { ...existing, name }, created: false };
    }
    throw new AppError(409, `${existing.name} already uses this phone number`);
  }
  return { customer: await customerModel.createCustomer(vendorId, name, waNumber), created: true };
}

export async function updateCustomer(
  vendorId: string,
  customerId: string,
  data: { name?: string; phone?: string },
) {
  const result = await customerModel.updateCustomer(vendorId, customerId, {
    name: data.name,
    waNumber: data.phone,
  });
  if (result === "not_found") throw new AppError(404, "Customer not found");
  if (result === "phone_taken") throw new AppError(409, "Another customer already uses this phone number");
  return getCustomerOr404(vendorId, customerId);
}

export async function deleteCustomer(vendorId: string, customerId: string) {
  await getCustomerOr404(vendorId, customerId);

  // Customers with WhatsApp orders or chats are kept; we only clear their credit book.
  if (await customerModel.hasWhatsAppHistory(customerId)) {
    await ledgerModel.softDeleteCustomerEntries(vendorId, customerId);
    return { deleted: false, clearedCreditBook: true };
  }

  await customerModel.deleteCustomer(customerId);
  return { deleted: true, clearedCreditBook: true };
}

export async function addEntry(
  vendorId: string,
  customerId: string,
  input: { type: "credit" | "payment"; amountKobo: number; note?: string; occurredAt?: Date; idempotencyKey: string },
) {
  await getCustomerOr404(vendorId, customerId);
  return ledgerModel.createEntry({ vendorId, customerId, ...input });
}

export async function recordSale(
  vendorId: string,
  input: { customerId: string; note?: string; totalKobo: number; paidNowKobo: number; idempotencyKey: string },
) {
  await getCustomerOr404(vendorId, input.customerId);
  return ledgerModel.createSale({ vendorId, ...input });
}

export async function deleteEntry(vendorId: string, entryId: string) {
  const entry = await ledgerModel.findEntryForVendor(vendorId, entryId);
  if (!entry) throw new AppError(404, "Entry not found");
  if (entry.source === "paystack") {
    throw new AppError(409, "Paystack payments are real money received, so they cannot be deleted");
  }
  await ledgerModel.softDeleteEntry(vendorId, entryId);
}

export async function summary(vendorId: string) {
  const [customers, totals, recent] = await Promise.all([
    customerModel.listCustomers(vendorId),
    ledgerModel.totalsByCustomer(vendorId),
    ledgerModel.recentEntries(vendorId),
  ]);

  const rows = customers.map((c) => ({ ...c, ...summarize(ledgerModel.totalsFor(totals, c.id)) }));
  const owing = rows.filter((r) => r.balanceKobo > 0);

  return {
    totalOwedKobo: owing.reduce((sum, r) => sum + r.balanceKobo, 0),
    customersOwing: owing.length,
    clearedCount: rows.filter((r) => r.status === "cleared").length,
    totalCollectedKobo: rows.reduce((sum, r) => sum + r.totalPaidKobo, 0),
    topDebtors: owing.sort((a, b) => b.balanceKobo - a.balanceKobo).slice(0, 5),
    recent,
  };
}
