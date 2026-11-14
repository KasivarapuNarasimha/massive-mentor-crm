-- AlterTable: AgentRun (Lease generation fencing token)
ALTER TABLE "AgentRun"
  ADD COLUMN IF NOT EXISTS "leaseGeneration" INTEGER NOT NULL DEFAULT 0;

-- AlterTable: AgentApproval (Consumed timestamp to prevent replay)
ALTER TABLE "AgentApproval"
  ADD COLUMN IF NOT EXISTS "consumedAt" TIMESTAMP(3);

-- CreateTable: AgentBudgetReservation (Atomic reservations)
CREATE TABLE IF NOT EXISTS "AgentBudgetReservation" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "runId" TEXT NOT NULL,
  "stepNumber" INTEGER NOT NULL,
  "amountInr" DECIMAL(12,2) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'HELD',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AgentBudgetReservation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AgentBudgetReservation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AgentBudgetReservation_runId_fkey" FOREIGN KEY ("runId") REFERENCES "AgentRun"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "AgentBudgetReservation_businessId_status_createdAt_idx" ON "AgentBudgetReservation"("businessId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "AgentBudgetReservation_runId_stepNumber_idx" ON "AgentBudgetReservation"("runId", "stepNumber");
