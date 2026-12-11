import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { env } from "../src/config/env";
import { prisma } from "../src/config/db";

function authFor(vendorId: string, role: "owner" | "staff" = "owner") {
  const token = jwt.sign({ sub: "user-1", vendorId, role }, env.JWT_SECRET, { expiresIn: "1d" });
  return { Authorization: `Bearer ${token}` };
}

describe("credit book API", () => {
  let vendorId: string;
  let otherVendorId: string;

  beforeEach(async () => {
    vendorId = (await prisma.vendor.create({ data: { name: "Mama Tunde Foods", waPhoneNumberId: "wa-credit" } })).id;
    otherVendorId = (await prisma.vendor.create({ data: { name: "Shop B", waPhoneNumberId: "wa-credit-b" } })).id;
  });

  async function addCustomer(name: string, phone: string, asVendor = vendorId) {
    const res = await request(app).post("/credit/customers").set(authFor(asVendor)).send({ name, phone });
    return res.body.customer as { id: string; waNumber: string };
  }

  function addEntry(customerId: string, type: "credit" | "payment", amountKobo: number, key = randomUUID()) {
    return request(app)
      .post(`/credit/customers/${customerId}/entries`)
      .set(authFor(vendorId, "staff"))
      .send({ type, amountKobo, note: type === "credit" ? "Rice" : "Cash", idempotencyKey: key });
  }

  it("adds a customer and stores the phone in 234 format", async () => {
    const res = await request(app)
      .post("/credit/customers")
      .set(authFor(vendorId))
      .send({ name: "Bola", phone: "0803 123 4567" });

    expect(res.status).toBe(201);
    expect(res.body.customer.waNumber).toBe("2348031234567");
  });

  it("links to the existing WhatsApp customer with the same number", async () => {
    const whatsapp = await prisma.customer.create({ data: { vendorId, waNumber: "2348031234567" } });

    const res = await request(app)
      .post("/credit/customers")
      .set(authFor(vendorId))
      .send({ name: "Bola", phone: "+234 803 123 4567" });

    expect(res.status).toBe(200);
    expect(res.body.customer.id).toBe(whatsapp.id);
    expect((await prisma.customer.findUniqueOrThrow({ where: { id: whatsapp.id } })).name).toBe("Bola");
  });

  it("rejects a phone number that is not Nigerian", async () => {
    const res = await request(app).post("/credit/customers").set(authFor(vendorId)).send({ name: "X", phone: "12345" });

    expect(res.status).toBe(400);
  });

  it("works out balance, status and running balance from the entries", async () => {
    const bola = await addCustomer("Bola", "08031234567");
    await addEntry(bola.id, "credit", 1_200_000);
    await addEntry(bola.id, "payment", 500_000);

    const res = await request(app).get(`/credit/customers/${bola.id}`).set(authFor(vendorId));

    expect(res.body.customer).toMatchObject({ balanceKobo: 700_000, status: "partial" });
    expect(res.body.entries.map((e: { runningBalanceKobo: number }) => e.runningBalanceKobo)).toEqual([
      1_200_000, 700_000,
    ]);
  });

  it("a double tap with the same key records only one payment", async () => {
    const bola = await addCustomer("Bola", "08031234567");
    await addEntry(bola.id, "credit", 1_000_000);
    const key = randomUUID();

    const first = await addEntry(bola.id, "payment", 400_000, key);
    const second = await addEntry(bola.id, "payment", 400_000, key);

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.entry.id).toBe(first.body.entry.id);
    const detail = await request(app).get(`/credit/customers/${bola.id}`).set(authFor(vendorId));
    expect(detail.body.customer.balanceKobo).toBe(600_000);
  });

  it("records a shop sale with a part payment as one action", async () => {
    const bola = await addCustomer("Bola", "08031234567");

    const res = await request(app)
      .post("/credit/sales")
      .set(authFor(vendorId, "staff"))
      .send({ customerId: bola.id, note: "2 bags of rice", totalKobo: 1_000_000, paidNowKobo: 400_000, idempotencyKey: randomUUID() });

    expect(res.status).toBe(201);
    const detail = await request(app).get(`/credit/customers/${bola.id}`).set(authFor(vendorId));
    expect(detail.body.entries).toHaveLength(2);
    expect(detail.body.customer).toMatchObject({ balanceKobo: 600_000, status: "partial" });
  });

  it("refuses a sale where 'paid now' is more than the total", async () => {
    const bola = await addCustomer("Bola", "08031234567");

    const res = await request(app)
      .post("/credit/sales")
      .set(authFor(vendorId))
      .send({ customerId: bola.id, totalKobo: 100_000, paidNowKobo: 200_000, idempotencyKey: randomUUID() });

    expect(res.status).toBe(400);
  });

  it("lists customers with filters and most-owed first", async () => {
    const bola = await addCustomer("Bola", "08031234567");
    const ada = await addCustomer("Ada", "08051234567");
    await addCustomer("Chidi", "08061234567");
    await addEntry(bola.id, "credit", 300_000);
    await addEntry(ada.id, "credit", 900_000);
    await addEntry(ada.id, "payment", 900_000);

    const all = await request(app).get("/credit/customers").set(authFor(vendorId));
    const cleared = await request(app).get("/credit/customers?status=cleared").set(authFor(vendorId));
    const search = await request(app).get("/credit/customers?search=0806").set(authFor(vendorId));

    expect(all.body.customers[0].name).toBe("Bola");
    expect(all.body.customers.find((c: { name: string }) => c.name === "Chidi").status).toBe("none");
    expect(cleared.body.customers.map((c: { name: string }) => c.name)).toEqual(["Ada"]);
    expect(search.body.customers.map((c: { name: string }) => c.name)).toEqual(["Chidi"]);
  });

  it("deleting an entry crosses it out but keeps it in the database", async () => {
    const bola = await addCustomer("Bola", "08031234567");
    const entry = await addEntry(bola.id, "credit", 500_000);

    const res = await request(app).delete(`/credit/entries/${entry.body.entry.id}`).set(authFor(vendorId));

    expect(res.status).toBe(204);
    const detail = await request(app).get(`/credit/customers/${bola.id}`).set(authFor(vendorId));
    expect(detail.body.customer.status).toBe("none");
    expect(await prisma.ledgerEntry.count({ where: { id: entry.body.entry.id } })).toBe(1);
  });

  it("only the owner can delete entries", async () => {
    const bola = await addCustomer("Bola", "08031234567");
    const entry = await addEntry(bola.id, "credit", 500_000);

    const res = await request(app).delete(`/credit/entries/${entry.body.entry.id}`).set(authFor(vendorId, "staff"));

    expect(res.status).toBe(403);
  });

  it("another vendor cannot see or add to this credit book", async () => {
    const bola = await addCustomer("Bola", "08031234567");

    const read = await request(app).get(`/credit/customers/${bola.id}`).set(authFor(otherVendorId));
    const write = await request(app)
      .post(`/credit/customers/${bola.id}/entries`)
      .set(authFor(otherVendorId))
      .send({ type: "credit", amountKobo: 100, idempotencyKey: randomUUID() });

    expect(read.status).toBe(404);
    expect(write.status).toBe(404);
  });

  it("summary shows total owed and the top debtors", async () => {
    const bola = await addCustomer("Bola", "08031234567");
    const ada = await addCustomer("Ada", "08051234567");
    await addEntry(bola.id, "credit", 300_000);
    await addEntry(ada.id, "credit", 900_000);
    await addEntry(ada.id, "payment", 200_000);

    const res = await request(app).get("/credit/summary").set(authFor(vendorId));

    expect(res.body).toMatchObject({ totalOwedKobo: 1_000_000, customersOwing: 2, totalCollectedKobo: 200_000 });
    expect(res.body.topDebtors.map((d: { name: string }) => d.name)).toEqual(["Ada", "Bola"]);
    expect(res.body.recent).toHaveLength(3);
  });

  it("keeps WhatsApp customers when deleted, but clears their credit book", async () => {
    const bola = await addCustomer("Bola", "08031234567");
    await addEntry(bola.id, "credit", 300_000);
    await prisma.conversation.create({ data: { vendorId, customerId: bola.id } });

    const res = await request(app).delete(`/credit/customers/${bola.id}`).set(authFor(vendorId));

    expect(res.body).toEqual({ deleted: false, clearedCreditBook: true });
    expect(await prisma.customer.count({ where: { id: bola.id } })).toBe(1);
    const detail = await request(app).get(`/credit/customers/${bola.id}`).set(authFor(vendorId));
    expect(detail.body.customer.status).toBe("none");
  });
});
