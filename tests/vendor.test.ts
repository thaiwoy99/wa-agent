import jwt from "jsonwebtoken";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { env } from "../src/config/env";
import { prisma } from "../src/config/db";

describe("PUT /vendors/me/bank-details", () => {
  let vendorId: string;

  function auth(role: "owner" | "staff") {
    const token = jwt.sign({ sub: "user-1", vendorId, role }, env.JWT_SECRET, {
      expiresIn: "1d",
    });
    return { Authorization: `Bearer ${token}` };
  }

  const details = {
    bankName: "GTBank",
    bankAccountNumber: "0123456789",
    bankAccountName: "Mama Tunde Foods",
  };

  beforeEach(async () => {
    const vendor = await prisma.vendor.create({
      data: { name: "Mama Tunde Foods", waPhoneNumberId: "wa-bank" },
    });
    vendorId = vendor.id;
  });

  it("lets the owner save bank details", async () => {
    const res = await request(app)
      .put("/vendors/me/bank-details")
      .set(auth("owner"))
      .send(details);

    expect(res.status).toBe(200);
    expect(res.body.vendor.bankAccountNumber).toBe("0123456789");
  });

  it("blocks staff with 403", async () => {
    const res = await request(app)
      .put("/vendors/me/bank-details")
      .set(auth("staff"))
      .send(details);

    expect(res.status).toBe(403);
  });

  it("rejects an account number that is not 10 digits", async () => {
    const res = await request(app)
      .put("/vendors/me/bank-details")
      .set(auth("owner"))
      .send({ ...details, bankAccountNumber: "12345" });

    expect(res.status).toBe(400);
  });

  it("blocks a request with no token", async () => {
    const res = await request(app).put("/vendors/me/bank-details").send(details);

    expect(res.status).toBe(401);
  });
});