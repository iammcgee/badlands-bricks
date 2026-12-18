-- CreateTable
CREATE TABLE "PlanPayment" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "stripeInvoiceId" TEXT NOT NULL,
    "stripeSubscriptionId" TEXT,
    "stripeCustomerId" TEXT,
    "customerEmail" TEXT,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'usd',
    "paidAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlanPayment_stripeInvoiceId_key" ON "PlanPayment"("stripeInvoiceId");

-- CreateIndex
CREATE INDEX "PlanPayment_userId_idx" ON "PlanPayment"("userId");

-- CreateIndex
CREATE INDEX "PlanPayment_paidAt_idx" ON "PlanPayment"("paidAt");

-- CreateIndex
CREATE INDEX "PlanPayment_stripeCustomerId_idx" ON "PlanPayment"("stripeCustomerId");

-- AddForeignKey
ALTER TABLE "PlanPayment" ADD CONSTRAINT "PlanPayment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
