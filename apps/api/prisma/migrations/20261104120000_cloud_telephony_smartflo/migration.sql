-- CreateEnum
CREATE TYPE "TelephonyProviderType" AS ENUM ('SMARTFLO', 'EXOTEL', 'TWILIO', 'CUSTOM_SIP');

-- CreateEnum
CREATE TYPE "CallDirection" AS ENUM ('OUTBOUND', 'INBOUND');

-- CreateEnum
CREATE TYPE "CallStatus" AS ENUM ('INITIATED', 'RINGING_AGENT', 'RINGING_CUSTOMER', 'IN_PROGRESS', 'COMPLETED', 'BUSY', 'NO_ANSWER', 'FAILED', 'CANCELED');

-- CreateTable
CREATE TABLE "TelephonyConfiguration" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "provider" "TelephonyProviderType" NOT NULL DEFAULT 'SMARTFLO',
    "apiKeyEncrypted" TEXT NOT NULL,
    "apiSecretEncrypted" TEXT,
    "callerId" TEXT NOT NULL,
    "callTimeoutSec" INTEGER NOT NULL DEFAULT 120,
    "recordCalls" BOOLEAN NOT NULL DEFAULT true,
    "maxChannels" INTEGER NOT NULL DEFAULT 8,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelephonyConfiguration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TelephonyAgent" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "configId" TEXT NOT NULL,
    "agentExtension" TEXT NOT NULL,
    "agentNumber" TEXT,
    "smartfloAgentId" TEXT,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "currentCallId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelephonyAgent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TelephonyCall" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "configId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "agentId" TEXT,
    "contactId" TEXT,
    "dealId" TEXT,
    "direction" "CallDirection" NOT NULL DEFAULT 'OUTBOUND',
    "status" "CallStatus" NOT NULL DEFAULT 'INITIATED',
    "callerNumber" TEXT NOT NULL,
    "destinationNumber" TEXT NOT NULL,
    "providerRefId" TEXT,
    "providerCallId" TEXT,
    "initiatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "durationSec" INTEGER NOT NULL DEFAULT 0,
    "billableSec" INTEGER NOT NULL DEFAULT 0,
    "hangupCause" TEXT,
    "recordingUrl" TEXT,
    "recordingLocalPath" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelephonyCall_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TelephonyCallEvent" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelephonyCallEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TelephonyCallNote" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "disposition" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelephonyCallNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TelephonyWebhookEvent" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "provider" TEXT NOT NULL DEFAULT 'SMARTFLO',
    "eventId" TEXT,
    "eventType" TEXT NOT NULL,
    "rawPayload" JSONB NOT NULL,
    "processed" BOOLEAN NOT NULL DEFAULT false,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelephonyWebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TelephonyConfiguration_businessId_key" ON "TelephonyConfiguration"("businessId");
CREATE INDEX "TelephonyConfiguration_businessId_idx" ON "TelephonyConfiguration"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "TelephonyAgent_businessId_userId_key" ON "TelephonyAgent"("businessId", "userId");
CREATE UNIQUE INDEX "TelephonyAgent_businessId_agentExtension_key" ON "TelephonyAgent"("businessId", "agentExtension");
CREATE INDEX "TelephonyAgent_businessId_userId_idx" ON "TelephonyAgent"("businessId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "TelephonyCall_providerRefId_key" ON "TelephonyCall"("providerRefId");
CREATE INDEX "TelephonyCall_businessId_userId_createdAt_idx" ON "TelephonyCall"("businessId", "userId", "createdAt");
CREATE INDEX "TelephonyCall_businessId_contactId_idx" ON "TelephonyCall"("businessId", "contactId");
CREATE INDEX "TelephonyCall_providerRefId_idx" ON "TelephonyCall"("providerRefId");
CREATE INDEX "TelephonyCall_providerCallId_idx" ON "TelephonyCall"("providerCallId");

-- CreateIndex
CREATE INDEX "TelephonyCallEvent_callId_createdAt_idx" ON "TelephonyCallEvent"("callId", "createdAt");

-- CreateIndex
CREATE INDEX "TelephonyCallNote_callId_idx" ON "TelephonyCallNote"("callId");

-- CreateIndex
CREATE UNIQUE INDEX "TelephonyWebhookEvent_provider_eventId_key" ON "TelephonyWebhookEvent"("provider", "eventId");
CREATE INDEX "TelephonyWebhookEvent_createdAt_idx" ON "TelephonyWebhookEvent"("createdAt");

-- AddForeignKey
ALTER TABLE "TelephonyConfiguration" ADD CONSTRAINT "TelephonyConfiguration_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TelephonyAgent" ADD CONSTRAINT "TelephonyAgent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TelephonyAgent" ADD CONSTRAINT "TelephonyAgent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TelephonyAgent" ADD CONSTRAINT "TelephonyAgent_configId_fkey" FOREIGN KEY ("configId") REFERENCES "TelephonyConfiguration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TelephonyCall" ADD CONSTRAINT "TelephonyCall_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TelephonyCall" ADD CONSTRAINT "TelephonyCall_configId_fkey" FOREIGN KEY ("configId") REFERENCES "TelephonyConfiguration"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TelephonyCall" ADD CONSTRAINT "TelephonyCall_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TelephonyCall" ADD CONSTRAINT "TelephonyCall_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "TelephonyAgent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TelephonyCall" ADD CONSTRAINT "TelephonyCall_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TelephonyCall" ADD CONSTRAINT "TelephonyCall_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TelephonyCallEvent" ADD CONSTRAINT "TelephonyCallEvent_callId_fkey" FOREIGN KEY ("callId") REFERENCES "TelephonyCall"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TelephonyCallNote" ADD CONSTRAINT "TelephonyCallNote_callId_fkey" FOREIGN KEY ("callId") REFERENCES "TelephonyCall"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TelephonyCallNote" ADD CONSTRAINT "TelephonyCallNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
