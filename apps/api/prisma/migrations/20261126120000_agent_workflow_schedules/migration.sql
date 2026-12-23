-- CreateTable
CREATE TABLE IF NOT EXISTS "AgentWorkflowSchedule" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "workflowName" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "scheduleType" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "runAt" TIMESTAMP(3),
    "timeOfDay" TEXT,
    "dayOfWeek" INTEGER,
    "dayOfMonth" INTEGER,
    "intervalMinutes" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "nextRunAt" TIMESTAMP(3),
    "lastRunAt" TIMESTAMP(3),
    "lastRunId" TEXT,
    "lastRunStatus" TEXT,
    "lastError" TEXT,
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "maxRetries" INTEGER NOT NULL DEFAULT 3,
    "lastIdempotencyKey" TEXT,
    "lockToken" TEXT,
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentWorkflowSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AgentWorkflowSchedule_status_nextRunAt_idx" ON "AgentWorkflowSchedule"("status", "nextRunAt");
CREATE INDEX IF NOT EXISTS "AgentWorkflowSchedule_businessId_status_idx" ON "AgentWorkflowSchedule"("businessId", "status");

-- AddForeignKey
ALTER TABLE "AgentWorkflowSchedule" ADD CONSTRAINT "AgentWorkflowSchedule_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
