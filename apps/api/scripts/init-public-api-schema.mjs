import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Applying additive migration for Public API & Automation platform...");

  const queries = [
    // 1. ApiKey
    `CREATE TABLE IF NOT EXISTS "ApiKey" (
      "id" TEXT NOT NULL,
      "businessId" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "keyPrefix" TEXT NOT NULL,
      "keyHash" TEXT NOT NULL,
      "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
      "status" TEXT NOT NULL DEFAULT 'active',
      "ipRestrictions" TEXT[] DEFAULT ARRAY[]::TEXT[],
      "expiresAt" TIMESTAMP(3),
      "lastUsedAt" TIMESTAMP(3),
      "createdByUserId" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
    );`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "ApiKey_keyHash_key" ON "ApiKey"("keyHash");`,
    `CREATE INDEX IF NOT EXISTS "ApiKey_businessId_status_idx" ON "ApiKey"("businessId", "status");`,
    `CREATE INDEX IF NOT EXISTS "ApiKey_keyHash_idx" ON "ApiKey"("keyHash");`,

    // 2. WebhookEndpoint
    `CREATE TABLE IF NOT EXISTS "WebhookEndpoint" (
      "id" TEXT NOT NULL,
      "businessId" TEXT NOT NULL,
      "url" TEXT NOT NULL,
      "secret" TEXT NOT NULL,
      "events" TEXT[] DEFAULT ARRAY[]::TEXT[],
      "isActive" BOOLEAN NOT NULL DEFAULT true,
      "failureCount" INTEGER NOT NULL DEFAULT 0,
      "description" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "WebhookEndpoint_pkey" PRIMARY KEY ("id")
    );`,
    `CREATE INDEX IF NOT EXISTS "WebhookEndpoint_businessId_isActive_idx" ON "WebhookEndpoint"("businessId", "isActive");`,

    // 3. WebhookDelivery
    `CREATE TABLE IF NOT EXISTS "WebhookDelivery" (
      "id" TEXT NOT NULL,
      "endpointId" TEXT NOT NULL,
      "businessId" TEXT NOT NULL,
      "event" TEXT NOT NULL,
      "payload" JSONB NOT NULL,
      "statusCode" INTEGER,
      "responseBody" TEXT,
      "durationMs" INTEGER NOT NULL DEFAULT 0,
      "status" TEXT NOT NULL DEFAULT 'pending',
      "attempts" INTEGER NOT NULL DEFAULT 1,
      "nextRetryAt" TIMESTAMP(3),
      "error" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "WebhookDelivery_pkey" PRIMARY KEY ("id")
    );`,
    `CREATE INDEX IF NOT EXISTS "WebhookDelivery_endpointId_createdAt_idx" ON "WebhookDelivery"("endpointId", "createdAt");`,
    `CREATE INDEX IF NOT EXISTS "WebhookDelivery_businessId_status_idx" ON "WebhookDelivery"("businessId", "status");`,

    // 4. AutomationExecution
    `CREATE TABLE IF NOT EXISTS "AutomationExecution" (
      "id" TEXT NOT NULL,
      "businessId" TEXT NOT NULL,
      "automationId" TEXT,
      "automationKey" TEXT NOT NULL,
      "triggerSource" TEXT NOT NULL DEFAULT 'api',
      "idempotencyKey" TEXT,
      "status" TEXT NOT NULL DEFAULT 'queued',
      "inputPayload" JSONB NOT NULL DEFAULT '{}'::jsonb,
      "outputPayload" JSONB,
      "steps" JSONB NOT NULL DEFAULT '[]'::jsonb,
      "durationMs" INTEGER NOT NULL DEFAULT 0,
      "error" TEXT,
      "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "completedAt" TIMESTAMP(3),
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "AutomationExecution_pkey" PRIMARY KEY ("id")
    );`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "AutomationExecution_businessId_idempotencyKey_key" ON "AutomationExecution"("businessId", "idempotencyKey");`,
    `CREATE INDEX IF NOT EXISTS "AutomationExecution_businessId_status_createdAt_idx" ON "AutomationExecution"("businessId", "status", "createdAt");`,
    `CREATE INDEX IF NOT EXISTS "AutomationExecution_automationKey_idx" ON "AutomationExecution"("automationKey");`,

    // 5. ApiUsageLog
    `CREATE TABLE IF NOT EXISTS "ApiUsageLog" (
      "id" TEXT NOT NULL,
      "businessId" TEXT NOT NULL,
      "apiKeyId" TEXT,
      "endpoint" TEXT NOT NULL,
      "method" TEXT NOT NULL,
      "statusCode" INTEGER NOT NULL,
      "durationMs" INTEGER NOT NULL DEFAULT 0,
      "tokensUsed" INTEGER NOT NULL DEFAULT 0,
      "ip" TEXT,
      "userAgent" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "ApiUsageLog_pkey" PRIMARY KEY ("id")
    );`,
    `CREATE INDEX IF NOT EXISTS "ApiUsageLog_businessId_createdAt_idx" ON "ApiUsageLog"("businessId", "createdAt");`,
    `CREATE INDEX IF NOT EXISTS "ApiUsageLog_apiKeyId_createdAt_idx" ON "ApiUsageLog"("apiKeyId", "createdAt");`,
  ];

  for (const q of queries) {
    await prisma.$executeRawUnsafe(q);
  }

  // Add foreign keys safely if not exist
  const foreignKeys = [
    `DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ApiKey_businessId_fkey') THEN
        ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
      END IF;
    END $$;`,
    `DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WebhookEndpoint_businessId_fkey') THEN
        ALTER TABLE "WebhookEndpoint" ADD CONSTRAINT "WebhookEndpoint_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
      END IF;
    END $$;`,
    `DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WebhookDelivery_endpointId_fkey') THEN
        ALTER TABLE "WebhookDelivery" ADD CONSTRAINT "WebhookDelivery_endpointId_fkey" FOREIGN KEY ("endpointId") REFERENCES "WebhookEndpoint"("id") ON DELETE CASCADE ON UPDATE CASCADE;
      END IF;
    END $$;`,
    `DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WebhookDelivery_businessId_fkey') THEN
        ALTER TABLE "WebhookDelivery" ADD CONSTRAINT "WebhookDelivery_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
      END IF;
    END $$;`,
    `DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AutomationExecution_businessId_fkey') THEN
        ALTER TABLE "AutomationExecution" ADD CONSTRAINT "AutomationExecution_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
      END IF;
    END $$;`,
    `DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ApiUsageLog_businessId_fkey') THEN
        ALTER TABLE "ApiUsageLog" ADD CONSTRAINT "ApiUsageLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
      END IF;
    END $$;`,
  ];

  for (const fk of foreignKeys) {
    await prisma.$executeRawUnsafe(fk);
  }

  console.log("Additive schema migration successfully applied!");
}

main()
  .catch((e) => {
    console.error("Migration error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
