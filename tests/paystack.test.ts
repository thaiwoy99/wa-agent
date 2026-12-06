import { afterEach, describe, expect, it, vi } from "vitest";
import { PaystackError, createPaystack } from "../src/payments/paystack";

const paystack = createPaystack("sk_test_fake");

function fakeResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Paystack client", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates a temporary transfer account", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      fakeResponse(200, {
        status: true,
        message: "Charge attempted",
        data: {
          reference: "ref_123",
          status: "pending_bank_transfer",
          account_number: "1260257501",
          account_name: "TEST-MANAGED-ACCOUNT",
          bank: { name: "Test Bank" },
          account_expires_at: "2026-12-06T18:00:00.000Z",
        },
      }),
    );

    const account = await paystack.createTransferAccount({
      email: "customer@example.com",
      amountKobo: 360000,
      orderId: "order-1",
      expiresAt: new Date("2026-12-06T18:00:00.000Z"),
    });

    expect(account).toEqual({
      reference: "ref_123",
      bankName: "Test Bank",
      accountNumber: "1260257501",
      accountName: "TEST-MANAGED-ACCOUNT",
      expiresAt: new Date("2026-12-06T18:00:00.000Z"),
    });

    const [url, options] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.paystack.co/charge");
    expect(options?.headers).toMatchObject({ Authorization: "Bearer sk_test_fake" });
    expect(JSON.parse(options?.body as string)).toMatchObject({
      amount: "360000",
      metadata: { order_id: "order-1" },
    });
  });

  it("verifies a successful payment", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      fakeResponse(200, {
        status: true,
        data: { reference: "ref_123", status: "success", amount: 360000, currency: "NGN" },
      }),
    );

    const payment = await paystack.verifyPayment("ref_123");

    expect(payment).toEqual({
      reference: "ref_123",
      succeeded: true,
      amountKobo: 360000,
      currency: "NGN",
    });
  });

  it("reports a payment that did not succeed", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      fakeResponse(200, {
        status: true,
        data: { reference: "ref_123", status: "abandoned", amount: 360000, currency: "NGN" },
      }),
    );

    const payment = await paystack.verifyPayment("ref_123");

    expect(payment.succeeded).toBe(false);
  });

  it("throws when Paystack answers with an error", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(fakeResponse(401, { status: false }));

    await expect(paystack.verifyPayment("ref_123")).rejects.toBeInstanceOf(PaystackError);
  });

  it("throws when Paystack cannot be reached", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed"));

    await expect(paystack.verifyPayment("ref_123")).rejects.toBeInstanceOf(PaystackError);
  });

  it("throws on an unexpected response shape", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(fakeResponse(200, { weird: true }));

    await expect(paystack.verifyPayment("ref_123")).rejects.toBeInstanceOf(PaystackError);
  });
});