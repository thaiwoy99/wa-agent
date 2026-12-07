-- CreateEnum
CREATE TYPE "ConversationMode" AS ENUM ('ai', 'human');

-- AlterTable
ALTER TABLE "conversations" ADD COLUMN     "mode" "ConversationMode" NOT NULL DEFAULT 'ai';
