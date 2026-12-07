import crypto from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../src/app";
import { paymentQueue } from "../src/queues/payment.queue";

function signPaystack(body: string) {
  return crypto
    .createHmac("sha512", process.env.PAYSTACK_SECRET_KEY!)
    .update(body)
    .digest("hex");
}

function chargeSuccess(reference: string) {
  return JSON.stringify({
    event: "charge.success",
    data: { reference, status: "success", amount: 360000, currency: "NGN" },
  });
}

function postToPaystackWebhook(body: string, signature: string) {
  return request(app)
    .post("/webhooks/paystack")
    .set("Content-Type", "application/json")
    .set("x-paystack-signature", signature)
    .send(body);
}

describe("POST /webhooks/paystack", () => {
  it("queues a signed charge.success event", async () => {
    const body = chargeSuccess("ref_123");

    const res = await postToPaystackWebhook(body, signPaystack(body));

    expect(res.status).toBe(200);
    const job = await paymentQueue.getJob("paystack-ref_123");
    expect(job?.data).toEqual({ reference: "ref_123" });
  });

  it("rejects a wrong signature", async () => {
    const body = chargeSuccess("ref_123");

    const res = await postToPaystackWebhook(body, "f".repeat(128));

    expect(res.status).toBe(401);
    expect(await paymentQueue.getJobCounts()).toMatchObject({ waiting: 0 });
  });

  it("rejects a body that was changed after signing", async () => {
    const original = chargeSuccess("ref_123");
    const changed = original.replace("360000", "100");

    const res = await postToPaystackWebhook(changed, signPaystack(original));

    expect(res.status).toBe(401);
  });

  it("answers 200 but ignores events we do not handle", async () => {
    const body = JSON.stringify({ event: "transfer.success", data: { reference: "trf_1" } });

    const res = await postToPaystackWebhook(body, signPaystack(body));

    expect(res.status).toBe(200);
    expect(await paymentQueue.getJobCounts()).toMatchObject({ waiting: 0 });
  });

  it("queues the same payment only once when Paystack sends it twice", async () => {
    const body = chargeSuccess("ref_456");

    await postToPaystackWebhook(body, signPaystack(body));
    await postToPaystackWebhook(body, signPaystack(body));

    expect(await paymentQueue.getJobCounts()).toMatchObject({ waiting: 1 });
  });
});