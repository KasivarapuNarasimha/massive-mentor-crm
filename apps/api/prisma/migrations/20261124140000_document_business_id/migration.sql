-- AlterTable
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "businessId" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Document_businessId_createdAt_idx" ON "Document"("businessId", "createdAt");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Document" ADD CONSTRAINT "Document_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
