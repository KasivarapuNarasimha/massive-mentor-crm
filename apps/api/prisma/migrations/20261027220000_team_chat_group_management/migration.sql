-- Team Chat Group Management: Additive soft deletion / archiving columns
BEGIN;

ALTER TABLE "TeamChatConversation" 
  ADD COLUMN IF NOT EXISTS "isArchived" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3) WITHOUT TIME ZONE,
  ADD COLUMN IF NOT EXISTS "deletedById" TEXT;

CREATE INDEX IF NOT EXISTS "TeamChatConversation_businessId_isArchived_deletedAt_idx" 
  ON "TeamChatConversation"("businessId", "isArchived", "deletedAt");

COMMIT;
