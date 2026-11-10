-- AlterTable: Add businessId to MarketingContent (nullable, non-destructive)
ALTER TABLE "MarketingContent" ADD COLUMN IF NOT EXISTS "businessId" TEXT;

-- CreateIndex: Tenant index for fast historical lookups
CREATE INDEX IF NOT EXISTS "MarketingContent_businessId_createdAt_idx"
  ON "MarketingContent"("businessId", "createdAt");

-- AddForeignKey: Cascade delete on business deletion
DO $$ BEGIN
  ALTER TABLE "MarketingContent"
    ADD CONSTRAINT "MarketingContent_businessId_fkey"
    FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
