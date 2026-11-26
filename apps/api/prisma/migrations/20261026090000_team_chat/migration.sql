-- Additive internal messaging only. Review and apply through approved migration
-- process; never db push. Existing AI/WhatsApp/CRM/Finance tables are unchanged.
BEGIN;
CREATE TABLE IF NOT EXISTS "TeamChatConversation" (
 "id" TEXT PRIMARY KEY,"businessId" TEXT NOT NULL,"kind" TEXT NOT NULL,
 "directKey" TEXT,"name" TEXT,"description" TEXT,"creatorId" TEXT,
 "lastSequence" INTEGER NOT NULL DEFAULT 0,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "tc_business" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "tc_creator" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 CONSTRAINT "tc_kind" CHECK (("kind"='direct' AND "directKey" IS NOT NULL AND length("directKey")<=257 AND "name" IS NULL) OR ("kind"='group' AND "directKey" IS NULL AND "name" IS NOT NULL AND length(trim("name")) BETWEEN 1 AND 100)),
 CONSTRAINT "tc_sequence" CHECK ("lastSequence">=0),
 CONSTRAINT "tc_description" CHECK (length("description")<=500)
);
CREATE UNIQUE INDEX IF NOT EXISTS "TeamChatConversation_businessId_id_key" ON "TeamChatConversation"("businessId","id");
CREATE UNIQUE INDEX IF NOT EXISTS "TeamChatConversation_businessId_directKey_key" ON "TeamChatConversation"("businessId","directKey");
CREATE INDEX IF NOT EXISTS "TeamChatConversation_businessId_updatedAt_id_idx" ON "TeamChatConversation"("businessId","updatedAt","id");
CREATE TABLE IF NOT EXISTS "TeamChatParticipant" (
 "businessId" TEXT NOT NULL,"conversationId" TEXT NOT NULL,"userId" TEXT NOT NULL,
 "lastReadSequence" INTEGER NOT NULL DEFAULT 0,"joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY ("businessId","conversationId","userId"),
 CONSTRAINT "tcp_conversation" FOREIGN KEY ("businessId","conversationId") REFERENCES "TeamChatConversation"("businessId","id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "tcp_user" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "tcp_read" CHECK ("lastReadSequence">=0)
);
CREATE INDEX IF NOT EXISTS "TeamChatParticipant_businessId_userId_conversationId_idx" ON "TeamChatParticipant"("businessId","userId","conversationId");
CREATE TABLE IF NOT EXISTS "TeamChatMessage" (
 "id" TEXT PRIMARY KEY,"businessId" TEXT NOT NULL,"conversationId" TEXT NOT NULL,"senderId" TEXT,
 "senderName" TEXT NOT NULL,"clientMessageId" TEXT NOT NULL,"sequence" INTEGER NOT NULL,
 "content" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "tcm_conversation" FOREIGN KEY ("businessId","conversationId") REFERENCES "TeamChatConversation"("businessId","id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "tcm_sender" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 CONSTRAINT "tcm_content" CHECK (length(trim("content")) BETWEEN 1 AND 4000),
 CONSTRAINT "tcm_sequence" CHECK ("sequence">0),
 CONSTRAINT "tcm_client" CHECK (length("clientMessageId") BETWEEN 8 AND 128)
);
CREATE UNIQUE INDEX IF NOT EXISTS "TeamChatMessage_businessId_conversationId_sequence_key" ON "TeamChatMessage"("businessId","conversationId","sequence");
CREATE UNIQUE INDEX IF NOT EXISTS "TeamChatMessage_businessId_senderId_clientMessageId_key" ON "TeamChatMessage"("businessId","senderId","clientMessageId");
CREATE INDEX IF NOT EXISTS "TeamChatMessage_businessId_conversationId_sequence_idx" ON "TeamChatMessage"("businessId","conversationId","sequence");
CREATE INDEX IF NOT EXISTS "TeamChatMessage_businessId_senderId_createdAt_idx" ON "TeamChatMessage"("businessId","senderId","createdAt");

INSERT INTO "CrmModule" (id,key,label,"routePrefix","apiPrefixes",category,"sortOrder","isActive","alwaysOn","updatedAt")
VALUES ('module_team_chat','team_chat','Team Chat','/dashboard/team-chat','["/api/team-chat"]'::jsonb,'crm',29,true,false,CURRENT_TIMESTAMP)
ON CONFLICT (key) DO NOTHING;
COMMIT;
