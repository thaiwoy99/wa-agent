/*
  Warnings:

  - A unique constraint covering the columns `[payment_reference]` on the table `orders` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "payment_account_name" TEXT,
ADD COLUMN     "payment_account_number" TEXT,
ADD COLUMN     "payment_bank_name" TEXT,
ADD COLUMN     "payment_expires_at" TIMESTAMP(3),
ADD COLUMN     "payment_reference" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "orders_payment_reference_key" ON "orders"("payment_reference");
