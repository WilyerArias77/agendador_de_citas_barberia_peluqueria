-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "appSuspended" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "assistantPaidUntil" TIMESTAMP(3),
ADD COLUMN     "assistantSuspended" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "PaymentReport" ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'app';

