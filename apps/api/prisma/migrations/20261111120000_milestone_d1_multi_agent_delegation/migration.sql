-- Milestone D.1: Multi-Agent Collaboration & Delegation Hierarchy Additive Migration
-- 1. Add parent-child delegation fields to AgentRun
ALTER TABLE "AgentRun" ADD COLUMN IF NOT EXISTS "parentRunId" TEXT;
ALTER TABLE "AgentRun" ADD COLUMN IF NOT EXISTS "parentStepNumber" INTEGER;
ALTER TABLE "AgentRun" ADD COLUMN IF NOT EXISTS "delegationDepth" INTEGER NOT NULL DEFAULT 0;

-- 2. Create index on parentRunId for fast tree queries
CREATE INDEX IF NOT EXISTS "AgentRun_parentRunId_idx" ON "AgentRun"("parentRunId");

-- 3. Add self-referencing foreign key constraint for cascading cleanup
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'AgentRun_parentRunId_fkey'
    ) THEN
        ALTER TABLE "AgentRun" ADD CONSTRAINT "AgentRun_parentRunId_fkey"
        FOREIGN KEY ("parentRunId") REFERENCES "AgentRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
