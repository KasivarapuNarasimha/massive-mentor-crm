-- Idempotent baseline migration for AgentChatConversation and AgentChatMessage
-- Preserves all existing tables and rows when applied to databases where these tables were already created.

CREATE TABLE IF NOT EXISTS "AgentChatConversation" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'New AI Mission',
    "mode" TEXT NOT NULL DEFAULT 'AUTO',
    "selectedAgents" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "currentPlan" JSONB,
    "linkedRunId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentChatConversation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AgentChatMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentChatMessage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "AgentChatConversation_businessId_updatedAt_idx"
    ON "AgentChatConversation"("businessId", "updatedAt");

CREATE INDEX IF NOT EXISTS "AgentChatConversation_businessId_userId_updatedAt_idx"
    ON "AgentChatConversation"("businessId", "userId", "updatedAt");

CREATE INDEX IF NOT EXISTS "AgentChatMessage_conversationId_createdAt_idx"
    ON "AgentChatMessage"("conversationId", "createdAt");

CREATE INDEX IF NOT EXISTS "AgentChatMessage_businessId_conversationId_idx"
    ON "AgentChatMessage"("businessId", "conversationId");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'AgentChatConversation_businessId_fkey'
    ) THEN
        ALTER TABLE "AgentChatConversation"
            ADD CONSTRAINT "AgentChatConversation_businessId_fkey"
            FOREIGN KEY ("businessId") REFERENCES "Business"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'AgentChatMessage_conversationId_fkey'
    ) THEN
        ALTER TABLE "AgentChatMessage"
            ADD CONSTRAINT "AgentChatMessage_conversationId_fkey"
            FOREIGN KEY ("conversationId") REFERENCES "AgentChatConversation"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
