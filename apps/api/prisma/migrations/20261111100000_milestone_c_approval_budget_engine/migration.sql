-- Milestone C: Approval & Budget Engine Additive Migration
-- 1. Add payloadHash to AgentApproval for cryptographic argument binding
ALTER TABLE "AgentApproval" ADD COLUMN IF NOT EXISTS "payloadHash" VARCHAR(64);

-- 2. Create AgentPolicyConfig table for workspace policy customization
CREATE TABLE IF NOT EXISTS "AgentPolicyConfig" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL UNIQUE,
    "requireAllApproval" BOOLEAN NOT NULL DEFAULT false,
    "autoApproveCeilingInr" DECIMAL(12,2) NOT NULL DEFAULT 500.00,
    "allowedAutoTools" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AgentPolicyConfig_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- 3. Create AgentSseConnection table for multi-instance distributed SSE throttling
CREATE TABLE IF NOT EXISTS "AgentSseConnection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "heartbeatAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "AgentSseConnection_userId_idx" ON "AgentSseConnection"("userId");
CREATE INDEX IF NOT EXISTS "AgentSseConnection_businessId_idx" ON "AgentSseConnection"("businessId");
CREATE INDEX IF NOT EXISTS "AgentSseConnection_heartbeatAt_idx" ON "AgentSseConnection"("heartbeatAt");
