-- CreateEnum: AgentType
DO $$ BEGIN
  CREATE TYPE "AgentType" AS ENUM ('MARKETING_AGENT', 'SALES_AGENT', 'OPERATIONS_AGENT', 'SUPPORT_AGENT');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum: AgentRunStatus
DO $$ BEGIN
  CREATE TYPE "AgentRunStatus" AS ENUM ('QUEUED', 'RUNNING', 'WAITING_FOR_APPROVAL', 'PAUSED', 'COMPLETED', 'FAILED', 'KILLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum: AgentStepType
DO $$ BEGIN
  CREATE TYPE "AgentStepType" AS ENUM ('PLAN', 'TOOL_CALL', 'OBSERVATION', 'DECISION', 'APPROVAL_REQUEST', 'FINAL_OUTPUT');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum: StepStatus
DO $$ BEGIN
  CREATE TYPE "StepStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCESS', 'FAILED', 'SKIPPED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum: ApprovalStatus
DO $$ BEGIN
  CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AlterTable: Business (Budget and Emergency Stop controls)
ALTER TABLE "Business" 
  ADD COLUMN IF NOT EXISTS "agentDailySpendLimitInr" DECIMAL(12,2) NOT NULL DEFAULT 2500.00,
  ADD COLUMN IF NOT EXISTS "agentMonthlySpendLimitInr" DECIMAL(12,2) NOT NULL DEFAULT 50000.00,
  ADD COLUMN IF NOT EXISTS "agentAutoApproveCeiling" DECIMAL(12,2) NOT NULL DEFAULT 500.00,
  ADD COLUMN IF NOT EXISTS "agentExecutionPaused" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable: AiUsageEvent (Agent Token & External Spend tracking)
ALTER TABLE "AiUsageEvent" 
  ADD COLUMN IF NOT EXISTS "runId" TEXT,
  ADD COLUMN IF NOT EXISTS "costType" TEXT DEFAULT 'AI_TOKENS',
  ADD COLUMN IF NOT EXISTS "promptTokens" INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "completionTokens" INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "costInr" DECIMAL(10,4) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS "externalCostInr" DECIMAL(12,2) DEFAULT 0.00;

-- CreateTable: AgentRun
CREATE TABLE IF NOT EXISTS "AgentRun" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "agentType" "AgentType" NOT NULL,
  "goal" TEXT NOT NULL,
  "status" "AgentRunStatus" NOT NULL DEFAULT 'QUEUED',
  "inputParams" JSONB DEFAULT '{}',
  "outputResult" JSONB,
  "failureReason" TEXT,
  "maxBudgetInr" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  "spentBudgetInr" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "maxSteps" INTEGER NOT NULL DEFAULT 15,
  "currentStepNum" INTEGER NOT NULL DEFAULT 0,
  "killSwitchTriggered" BOOLEAN NOT NULL DEFAULT false,
  "idempotencyKey" TEXT,
  "lockToken" TEXT,
  "lockedUntil" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),

  CONSTRAINT "AgentRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable: AgentStep
CREATE TABLE IF NOT EXISTS "AgentStep" (
  "id" TEXT NOT NULL,
  "runId" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "stepNumber" INTEGER NOT NULL,
  "stepType" "AgentStepType" NOT NULL,
  "status" "StepStatus" NOT NULL DEFAULT 'PENDING',
  "summary" TEXT,
  "toolName" TEXT,
  "toolInput" JSONB,
  "toolOutput" JSONB,
  "errorMessage" TEXT,
  "tokensUsed" INTEGER NOT NULL DEFAULT 0,
  "latencyMs" INTEGER NOT NULL DEFAULT 0,
  "retryCount" INTEGER NOT NULL DEFAULT 0,
  "maxRetries" INTEGER NOT NULL DEFAULT 3,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AgentStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable: AgentApproval
CREATE TABLE IF NOT EXISTS "AgentApproval" (
  "id" TEXT NOT NULL,
  "runId" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "stepNumber" INTEGER NOT NULL,
  "actionName" TEXT NOT NULL,
  "actionSummary" TEXT NOT NULL,
  "proposedCostInr" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  "payload" JSONB NOT NULL,
  "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
  "approvedByUserId" TEXT,
  "rejectedReason" TEXT,
  "challengeNonce" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "respondedAt" TIMESTAMP(3),

  CONSTRAINT "AgentApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable: AgentAuditLog
CREATE TABLE IF NOT EXISTS "AgentAuditLog" (
  "id" TEXT NOT NULL,
  "runId" TEXT,
  "businessId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "severity" TEXT NOT NULL DEFAULT 'INFO',
  "metadata" JSONB NOT NULL,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AgentAuditLog_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE UNIQUE INDEX IF NOT EXISTS "AgentRun_idempotencyKey_key" ON "AgentRun"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "AgentRun_businessId_status_createdAt_idx" ON "AgentRun"("businessId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "AgentRun_userId_createdAt_idx" ON "AgentRun"("userId", "createdAt");

CREATE UNIQUE INDEX IF NOT EXISTS "AgentStep_runId_stepNumber_key" ON "AgentStep"("runId", "stepNumber");
CREATE INDEX IF NOT EXISTS "AgentStep_businessId_createdAt_idx" ON "AgentStep"("businessId", "createdAt");

CREATE UNIQUE INDEX IF NOT EXISTS "AgentApproval_challengeNonce_key" ON "AgentApproval"("challengeNonce");
CREATE INDEX IF NOT EXISTS "AgentApproval_businessId_status_idx" ON "AgentApproval"("businessId", "status");
CREATE INDEX IF NOT EXISTS "AgentApproval_runId_idx" ON "AgentApproval"("runId");

CREATE INDEX IF NOT EXISTS "AgentAuditLog_businessId_eventType_createdAt_idx" ON "AgentAuditLog"("businessId", "eventType", "createdAt");
CREATE INDEX IF NOT EXISTS "AgentAuditLog_runId_idx" ON "AgentAuditLog"("runId");

CREATE INDEX IF NOT EXISTS "AiUsageEvent_runId_idx" ON "AiUsageEvent"("runId");

-- Foreign Keys
DO $$ BEGIN
  ALTER TABLE "AgentRun" 
    ADD CONSTRAINT "AgentRun_businessId_fkey" 
    FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "AgentRun" 
    ADD CONSTRAINT "AgentRun_userId_fkey" 
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "AgentStep" 
    ADD CONSTRAINT "AgentStep_runId_fkey" 
    FOREIGN KEY ("runId") REFERENCES "AgentRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "AgentStep" 
    ADD CONSTRAINT "AgentStep_businessId_fkey" 
    FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "AgentApproval" 
    ADD CONSTRAINT "AgentApproval_runId_fkey" 
    FOREIGN KEY ("runId") REFERENCES "AgentRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "AgentApproval" 
    ADD CONSTRAINT "AgentApproval_businessId_fkey" 
    FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "AgentAuditLog" 
    ADD CONSTRAINT "AgentAuditLog_runId_fkey" 
    FOREIGN KEY ("runId") REFERENCES "AgentRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "AgentAuditLog" 
    ADD CONSTRAINT "AgentAuditLog_businessId_fkey" 
    FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "AgentAuditLog" 
    ADD CONSTRAINT "AgentAuditLog_userId_fkey" 
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "AiUsageEvent" 
    ADD CONSTRAINT "AiUsageEvent_runId_fkey" 
    FOREIGN KEY ("runId") REFERENCES "AgentRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
