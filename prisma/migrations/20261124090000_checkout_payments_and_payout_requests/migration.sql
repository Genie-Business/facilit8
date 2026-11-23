-- CreateEnum
CREATE TYPE "CheckoutPurpose" AS ENUM ('EVENT_FUNDING', 'MERGED_FUNDING', 'CHAT_ACCESS', 'AWE_SUBSCRIPTION');

-- CreateEnum
CREATE TYPE "CheckoutStatus" AS ENUM ('PENDING', 'PAID', 'APPLIED', 'FAILED', 'NEEDS_ATTENTION', 'REFUNDED');

-- CreateEnum
CREATE TYPE "PayoutRequestKind" AS ENUM ('FACILITATOR_PAYOUT', 'REFUND');

-- CreateEnum
CREATE TYPE "PayoutRequestStatus" AS ENUM ('PENDING', 'PAID');

-- CreateTable
CREATE TABLE "CheckoutPayment" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "purpose" "CheckoutPurpose" NOT NULL,
    "userId" TEXT NOT NULL,
    "trainingEventId" TEXT,
    "mergedTrainingEventId" TEXT,
    "conversationId" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "grossAmount" DECIMAL(14,2) NOT NULL,
    "paystackFee" DECIMAL(14,2),
    "paystackTransactionId" TEXT,
    "channel" TEXT,
    "status" "CheckoutStatus" NOT NULL DEFAULT 'PENDING',
    "failureReason" TEXT,
    "paidAt" TIMESTAMP(3),
    "appliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CheckoutPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayoutRequest" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "kind" "PayoutRequestKind" NOT NULL,
    "userId" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "description" TEXT NOT NULL,
    "status" "PayoutRequestStatus" NOT NULL DEFAULT 'PENDING',
    "trainingEventId" TEXT,
    "mergedTrainingEventId" TEXT,
    "bankName" TEXT,
    "bankCode" TEXT,
    "accountNumber" TEXT,
    "accountName" TEXT,
    "bankReference" TEXT,
    "paidAt" TIMESTAMP(3),
    "paidById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayoutRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CheckoutPayment_reference_key" ON "CheckoutPayment"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "CheckoutPayment_paystackTransactionId_key" ON "CheckoutPayment"("paystackTransactionId");

-- CreateIndex
CREATE INDEX "CheckoutPayment_status_createdAt_idx" ON "CheckoutPayment"("status", "createdAt");

-- CreateIndex
CREATE INDEX "CheckoutPayment_userId_createdAt_idx" ON "CheckoutPayment"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PayoutRequest_reference_key" ON "PayoutRequest"("reference");

-- CreateIndex
CREATE INDEX "PayoutRequest_status_createdAt_idx" ON "PayoutRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "PayoutRequest_userId_createdAt_idx" ON "PayoutRequest"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "CheckoutPayment" ADD CONSTRAINT "CheckoutPayment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayoutRequest" ADD CONSTRAINT "PayoutRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

