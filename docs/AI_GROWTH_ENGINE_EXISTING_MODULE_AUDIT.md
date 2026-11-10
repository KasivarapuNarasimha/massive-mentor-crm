# Massive Mentor CRM — Existing AI & Platform Module Audit (Revised)

**Document Reference:** `docs/AI_GROWTH_ENGINE_EXISTING_MODULE_AUDIT.md`
**Date:** November 1, 2026 (Revised & Refined)
**Auditor:** Principal AI Architect & Senior SaaS Engineer
**Repository:** `C:\Users\acer\massive-mentor`
**Status:** Architecture Baseline Complete — Implementation Halted Pending Approval

---

## 1. Functionality Classification Matrix

To eliminate ambiguity, every capability across Massive Mentor is strictly classified into one of three tiers:
1. **Existing Working Functionality:** Empirically verified in the active codebase with functional controllers, services, routes, and UI.
2. **Proposed Functionality:** Architecturally designed to reuse and extend existing modules; implementation not yet started.
3. **Unverified Assumptions / External Dependencies:** Third-party APIs, vendor credentials, or assumptions requiring live validation or sandbox mocking.

```
+---------------------------------------------------------------------------------------------------------+
|                                    FUNCTIONALITY CLASSIFICATION MATRIX                                  |
+------------------------------+--------------------+-----------------------------------------------------+
| Feature / Subsystem          | Status             | Codebase Evidence & Verification                    |
+------------------------------+--------------------+-----------------------------------------------------+
| Conversational Chat UI       | Existing Working   | apps/web/app/dashboard/mentor/page.tsx (Active UI)   |
| Marketing Generator UI       | Existing Working   | apps/web/app/dashboard/marketing/page.tsx (Form)     |
| AI Command Engine            | Existing Working   | apps/api/src/services/ai-command/ (Full Engine)     |
| 26 Core CRM/ERP Actions      | Existing Working   | apps/api/src/services/ai-command/registry.ts        |
| HMAC 2-Step Confirmation     | Existing Working   | apps/api/src/services/ai-command/confirm-store.ts    |
| Fuzzy Entity Resolution      | Existing Working   | apps/api/src/services/ai-command/entity-resolver.ts |
| LLM Providers (OpenAI & Groq)| Existing Working   | apps/api/src/services/ai.service.ts                 |
| Media Library & DAM          | Existing Working   | apps/api/src/services/media.service.ts (Folders/DAM)|
| Approval Workflow Engine     | Existing Working   | apps/api/src/services/approval.service.ts           |
| Token Quota & Cost Ledger    | Existing Working   | apps/api/prisma/schema.prisma (AiUsageEvent)        |
| WhatsApp Outbound & Webhook  | Existing Working   | apps/api/src/services/whatsapp-enterprise.service.ts|
| Background Job Monitor       | Existing Working   | apps/api/src/lib/job-monitor.ts (runMonitoredJob)   |
+------------------------------+--------------------+-----------------------------------------------------+
| Persistent Marketing Storage | Proposed           | Prisma model MarketingContent exists, unused        |
| Interactive Cards in Mentor  | Proposed           | AiCommandCenter has cards; Mentor chat lacks cards  |
| Marketing Agent Runtime      | Proposed           | Standardized agent interface & task lifecycle       |
| Media Asset AI Connector     | Proposed           | Connecting MediaAsset queries to AI copy prompts    |
| Campaign Data Models         | Proposed           | MarketingCampaign & AiAgentRun schema models        |
| Autonomous Budget Envelope   | Proposed           | "Approve Once, Execute Within Limits" engine        |
| Inbound Lead Webhook Auto-Seq| Proposed           | Triggering AI WhatsApp draft on new lead webhook    |
+------------------------------+--------------------+-----------------------------------------------------+
| Meta Marketing API           | Unverified/Mock    | NO Meta Marketing SDK in codebase; MOCK required    |
| Live Ad Account Credentials  | Unverified Assump. | No ad_account_id configured in database             |
| WhatsApp 24h Template Rules  | External Dep.      | Governed by Meta API approval & business policies   |
| Production Groq TPM Limits   | External Dep.      | Subject to Groq cloud tier rate limits              |
+------------------------------+--------------------+-----------------------------------------------------+
```

---

## 2. Audit of Existing AI Assistant / AI Mentor (`/dashboard/mentor`)

### 2.1 Frontend Implementation
- **File:** [`apps/web/app/dashboard/mentor/page.tsx`](file:///C:/Users/acer/massive-mentor/apps/web/app/dashboard/mentor/page.tsx)
- **UI Architecture:**
  - Full-page conversational interface with message history scroll, optimistic UI updates, Markdown rendering via `MarkdownContent`, and suggested prompt chips.
  - Quota handling integrated with `useAiQuotaModalOptional`.
  - API methods invoked: `api.getMentorHistory(token)` and `api.sendMentorMessage(messageText, token)` in [`apps/web/lib/api.ts`](file:///C:/Users/acer/massive-mentor/apps/web/lib/api.ts).
- **Current Limitations:**
  - Chat interface only handles plain text / Markdown responses; cannot render structured tool cards, interactive confirmation buttons, or entity links.
  - Does NOT call the `ai-command` planning and tool execution engine.

### 2.2 Backend Implementation
- **Controller:** [`apps/api/src/controllers/mentor.controller.ts`](file:///C:/Users/acer/massive-mentor/apps/api/src/controllers/mentor.controller.ts)
  - Endpoints: `POST /api/mentor/chat`, `GET /api/mentor/history`.
- **Service:** [`apps/api/src/services/mentor.service.ts`](file:///C:/Users/acer/massive-mentor/apps/api/src/services/mentor.service.ts)
  - Reads `BusinessProfile` for basic business context (industry, revenue, target market).
  - Fetches last 10 messages from `ChatMessage` table.
  - Formats a single text prompt and calls `ai.generateText()` via Groq or OpenAI.
  - Saves assistant response to `ChatMessage`.
- **Database Model:**
  ```prisma
  model ChatMessage {
    id        String   @id @default(cuid())
    userId    String
    user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
    role      String   // "user" | "assistant"
    content   String   @db.Text
    createdAt DateTime @default(now())
  }
  ```
- **Reuse vs. Enhancement:**
  - **REUSE:** Frontend chat layout, Markdown renderer, `ChatMessage` database model, suggested prompts pattern, quota interception.
  - **ENHANCE:** Connect `mentor.service.ts` to `ai-command` planner and executor so user chat can seamlessly execute actions, search entities, and coordinate subordinate agents.

---

## 3. Audit of Marketing AI (`/dashboard/marketing`)

### 3.1 Frontend Implementation
- **File:** [`apps/web/app/dashboard/marketing/page.tsx`](file:///C:/Users/acer/massive-mentor/apps/web/app/dashboard/marketing/page.tsx)
- **UI Architecture:**
  - Input brief form collecting `businessName`, `industry`, `location`, `targetAudience`, and `goal`.
  - Displays generated output divided into 4 tabs:
    1. **Reel Ideas:** 10 short-form video hooks & descriptions.
    2. **Ad Copies:** Multi-platform copy tabs (Facebook, Instagram, Google) with one-click copy.
    3. **Hashtags:** 20 curated hashtags.
    4. **30-Day Plan:** 4-week structured marketing strategy with weekly tasks and KPIs.
- **Current Limitations:**
  - Ephemeral state: Refreshing the page wipes the generated output unless manually copied.
  - No link to the Media Library: Cannot attach product photography or video creatives to ad copies.
  - No Meta Ads integration: Ad copy cannot be pushed to draft ad sets.

### 3.2 Backend Implementation
- **Controller:** [`apps/api/src/controllers/marketing.controller.ts`](file:///C:/Users/acer/massive-mentor/apps/api/src/controllers/marketing.controller.ts)
  - Endpoint: `POST /api/marketing/generate`.
- **Service:** [`apps/api/src/services/marketing.service.ts`](file:///C:/Users/acer/massive-mentor/apps/api/src/services/marketing.service.ts)
  - Uses `ai.generateJSON<MarketingAIResult>()` with strict JSON schema instructions.
- **Database Model (Existing in Schema, but UNUSED by Service):**
  ```prisma
  model MarketingContent {
    id             String   @id @default(cuid())
    userId         String
    user           User     @relation(fields: [userId], references: [id], onDelete: Cascade)
    businessName   String?
    industry       String?
    location       String?
    targetAudience String?
    goal           String?
    reelIdeas      String[]
    adCopies       Json     // { facebook: string[], instagram: string[], google: string[] }
    hashtags       String[]
    marketingPlan  Json     // Week-by-week plan structure
    aiModel        String
    createdAt      DateTime @default(now())
  }
  ```
- **Reuse vs. Enhancement:**
  - **REUSE:** Prompt design, generation schema, JSON extraction, UI copy/render components.
  - **ENHANCE:** Save runs to the existing `MarketingContent` table; add campaign persistence; link assets from `MediaAsset`; expose marketing generation as callable tools in the Central AI Orchestrator.

---

## 4. Audit of the Existing `ai-command` Engine

The repository contains an advanced command planning and tool registry engine:
- **Location:** [`apps/api/src/services/ai-command/`](file:///C:/Users/acer/massive-mentor/apps/api/src/services/ai-command)
- **Key Modules:**
  1. [`planner.ts`](file:///C:/Users/acer/massive-mentor/apps/api/src/services/ai-command/planner.ts): Parses natural language into multi-step execution plans (`intent`, `steps[]`, `ask`).
  2. [`registry.ts`](file:///C:/Users/acer/massive-mentor/apps/api/src/services/ai-command/registry.ts): **26 production actions** already implemented:
     - CRM: `search_contacts`, `create_lead`, `create_client`, `update_contact`, `assign_contact`, `delete_contact`, `create_deal`, `update_deal`, `change_deal_stage`, `delete_deal`, `create_task`, `complete_task`, `update_task`, `delete_task`, `create_meeting`, `create_note`.
     - Finance: `create_invoice`, `list_overdue_invoices`, `record_payment`, `create_expense`.
     - ERP: `create_product`, `adjust_stock`, `list_low_stock`, `search_products`.
     - Communications: `draft_whatsapp`.
     - Intelligence: `priority_focus_today`.
  3. [`entity-resolver.ts`](file:///C:/Users/acer/massive-mentor/apps/api/src/services/ai-command/entity-resolver.ts): Fuzzy resolves contacts, deals, invoices, and users by name, company, or phone.
  4. [`confirm-store.ts`](file:///C:/Users/acer/massive-mentor/apps/api/src/services/ai-command/confirm-store.ts): Cryptographic HMAC token store for destructive/high-risk actions requiring explicit 2-step confirmation.
  5. [`permissions.ts`](file:///C:/Users/acer/massive-mentor/apps/api/src/services/ai-command/permissions.ts): Enforces module allowlists and role-based permissions per step.
- **Architectural Assessment:**
  - **This engine IS the Central AI Orchestrator's execution backbone.**
  - Instead of writing a new orchestrator, we elevate `ai-command` to power both the `/dashboard` widget and the full `/dashboard/mentor` conversational assistant.

---

## 5. Audit of Media Library, Approvals & Integrations

1. **Media Library (`/dashboard/media`):**
   - Implemented in [`media.service.ts`](file:///C:/Users/acer/massive-mentor/apps/api/src/services/media.service.ts).
   - Manages `MediaFolder`, `MediaAsset`, `MediaKit`, `MediaShareLink`.
   - Reused as the central visual asset repository for marketing copy.
2. **Approval Workflow Engine (`/dashboard/approvals`):**
   - Implemented in [`approval.service.ts`](file:///C:/Users/acer/massive-mentor/apps/api/src/services/approval.service.ts).
   - Manages `ApprovalWorkflow`, `ApprovalRequest`, `ApprovalAction`.
   - Reused for budget envelope approvals, discount approvals, and mass outreach gates.
3. **WhatsApp Business API:**
   - Implemented in [`whatsapp-enterprise.service.ts`](file:///C:/Users/acer/massive-mentor/apps/api/src/services/whatsapp-enterprise.service.ts).
   - Reused for compliant sales follow-up delivery.
4. **Ad Platforms (Meta / Google):**
   - **NOT present in codebase.**
   - A mock/sandbox adapter is required to prevent accidental financial spend during development.
