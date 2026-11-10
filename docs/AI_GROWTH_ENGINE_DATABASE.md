# Database Architecture & Persistence Specification: Massive Mentor AI Growth Engine (Revised)

**Document Reference:** `docs/AI_GROWTH_ENGINE_DATABASE.md`
**Date:** November 2, 2026 (Revised & Refined)
**Status:** Approved Database Specification
**ORM:** Prisma with PostgreSQL 15+
**Target File:** `apps/api/prisma/schema.prisma`

---

## 1. Multi-Workspace Tenant Isolation: `MarketingContent.businessId`

To satisfy the critical requirement of **guaranteed multi-workspace isolation** (where a user belonging to Business 1 and Business 2 must never see mixed marketing history), we introduce a clean, non-destructive additive migration.

### 1.1 Updated Model Definition
```prisma
model MarketingContent {
  id               String   @id @default(cuid())
  userId           String
  user             User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  // ADDITIVE: Strict multi-tenant business binding
  businessId       String?
  business         Business? @relation(fields: [businessId], references: [id], onDelete: Cascade)

  // User-provided brief inputs
  businessName     String?
  industry         String?
  location         String?
  targetAudience   String?
  goal             String?

  // Generated creative content
  reelIdeas        String[] // 10 reel ideas
  adCopies         Json     // { facebook: string[], instagram: string[], google: string[] }
  hashtags         String[] // 20 hashtags
  marketingPlan    Json     // 4-week structured plan

  aiModel          String
  createdAt        DateTime @default(now())

  @@index([businessId, createdAt])
  @@index([userId, createdAt])
}
```

### 1.2 Additive Migration SQL (`20261102120000_marketing_content_business_id/migration.sql`)
Following the proven pattern of `20260903120000_activity_business_id`:
```sql
-- AlterTable: Add businessId to MarketingContent (nullable, non-destructive)
ALTER TABLE "MarketingContent" ADD COLUMN IF NOT EXISTS "businessId" TEXT;

-- CreateIndex: Tenant index for fast historical lookups
CREATE INDEX IF NOT EXISTS "MarketingContent_businessId_createdAt_idx"
  ON "MarketingContent"("businessId", "createdAt");

-- AddForeignKey: Cascade delete on business deletion
DO $$ BEGIN
  ALTER TABLE "MarketingContent"
    ADD CONSTRAINT "MarketingContent_businessId_fkey"
    FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
```

---

## 2. Zero-Migration Envelope Persistence for `ChatMessage`

`ChatMessage` stores both unstructured conversational text and structured tool-execution envelopes in its existing `@db.Text` column `content`:

### 2.1 The Versioned JSON Envelope Contract
```typescript
interface CommandResultEnvelope {
  version: 1;
  kind: "command_result" | "pending_confirmation" | "coaching_response" | "error";
  summary: string;
  status: "completed" | "partial" | "needs_confirmation" | "needs_choice" | "needs_input" | "failed" | "unsupported";
  toolCalls?: Array<{ action: string; args: Record<string, unknown> }>;
  cards?: Array<{
    title: string;
    subtitle?: string;
    fields?: Array<{ label: string; value: string }>;
    actions?: Array<{ label: string; href?: string; command?: string }>;
  }>;
  confirmState?: {
    action: string;
    args: Record<string, unknown>;
    expiresAt: number;
  };
  choices?: Array<{ id: string; label: string; sublabel?: string }>;
  missingFields?: string[];
  sessionId?: string;
}
```

### 2.2 Rehydration & Rendering Logic
- When `content` parses as JSON and passes `MentorEnvelopeSchema.safeParse()`:
  - The chat renders interactive cards, field rows, status badges, and action buttons.
  - If `confirmState` is present and `Date.now() > confirmState.expiresAt`, the confirmation button is automatically disabled as expired.
- When `content` is plain Markdown text (coaching or older messages):
  - Renders directly in `MarkdownContent`.

---

## 3. Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    Business ||--o{ User : "has members via BusinessMember"
    Business ||--o{ MarketingContent : "owns (strict isolation)"
    Business ||--o{ Contact : "owns"
    Business ||--o{ Deal : "owns"
    Business ||--o{ Invoice : "owns"

    User ||--o{ ChatMessage : "has messages"
    User ||--o{ MarketingContent : "author of"
```
