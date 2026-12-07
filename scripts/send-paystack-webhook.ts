import "dotenv/config";
import crypto from "node:crypto";

async function main() {
  const reference = process.argv[2];
  if (!reference) {
    console.error("Usage: npx tsx scripts/send-paystack-webhook.ts <reference>");
    process.exit(1);
  }

  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) {
    console.error("PAYSTACK_SECRET_KEY is missing in .env");
    process.exit(1);
  }

  const body = JSON.stringify({ event: "charge.success", data: { reference } });
  const signature = crypto.createHmac("sha512", secret).update(body).digest("hex");

  const res = await fetch("http://localhost:3000/webhooks/paystack", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-paystack-signature": signature },
    body,
  });

  console.log(`Webhook answered: ${res.status}`);
}

main();