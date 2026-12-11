-- CreateEnum
CREATE TYPE "LedgerEntryType" AS ENUM ('credit', 'payment');

-- CreateEnum
CREATE TYPE "LedgerSource" AS ENUM ('shop', 'paystack');

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "name" TEXT;

-- CreateTable
CREATE TABLE "ledger_entries" (
    "id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "type" "LedgerEntryType" NOT NULL,
    "amount_kobo" INTEGER NOT NULL,
    "note" TEXT,
    "source" "LedgerSource" NOT NULL DEFAULT 'shop',
    "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),
    "idempotency_key" TEXT,
    "payment_reference" TEXT,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ledger_entries_payment_reference_key" ON "ledger_entries"("payment_reference");

-- CreateIndex
CREATE INDEX "ledger_entries_vendor_id_customer_id_occurred_at_idx" ON "ledger_entries"("vendor_id", "customer_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_entries_vendor_id_idempotency_key_key" ON "ledger_entries"("vendor_id", "idempotency_key");

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
