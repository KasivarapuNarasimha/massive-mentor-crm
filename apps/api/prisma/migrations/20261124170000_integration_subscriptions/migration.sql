-- CreateTable
CREATE TABLE IF NOT EXISTS "IntegrationSubscription" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "monthlyPrice" INTEGER NOT NULL DEFAULT 599,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "startDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "renewalDate" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "paymentId" TEXT,
    "autoRenew" BOOLEAN NOT NULL DEFAULT true,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IntegrationSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "IntegrationSubscription_businessId_provider_key" ON "IntegrationSubscription"("businessId", "provider");
CREATE INDEX IF NOT EXISTS "IntegrationSubscription_businessId_status_idx" ON "IntegrationSubscription"("businessId", "status");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "IntegrationSubscription" ADD CONSTRAINT "IntegrationSubscription_businessId_fkey"
    FOREIGN KEY ("businessId") REFERENCES "Business"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
