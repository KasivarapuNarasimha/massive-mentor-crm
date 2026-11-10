# Phased Implementation Roadmap & Phase 1 Execution Plan (Revised)

**Document Reference:** `docs/AI_GROWTH_ENGINE_ROADMAP.md`
**Date:** November 2, 2026 (Revised & Refined)
**Status:** Approved Roadmap Specification — Implementation Halted Pending Approval

---

## 1. High-Level Multi-Phase Overview

```
+-----------------------------------------------------------------------------------------------+
|                                    IMPLEMENTATION ROADMAP                                     |
+---------+----------------------------+--------------------------------------------------------+
| Phase   | Focus Area                 | Key Milestone Deliverables                             |
+---------+----------------------------+--------------------------------------------------------+
| Phase 0 | Architecture & Audit       | Complete 10-system codebase audit, 7 strategy docs     |
|         | (COMPLETED)                | written in docs/, zero code changes.                  |
+---------+----------------------------+--------------------------------------------------------+
| Phase 1 | Core Unification &         | - Additive migration: MarketingContent.businessId      |
|         | Multi-Tenant Safety        | - Multi-workspace tenant isolation in history queries  |
|         | (READY FOR APPROVAL)       | - Wire /dashboard/mentor to ai-command engine          |
|         |                            | - Versioned Zod schema for ChatMessage cards           |
|         |                            | - Safe confirmation token lifecycle (10-min, replay)   |
|         |                            | - 8 automated security & isolation regression tests    |
+---------+----------------------------+--------------------------------------------------------+
| Phase 2 | Marketing Agent &          | - BaseAgent & MarketingAgent runtime                   |
|         | Media DAM Convergence      | - Media Library connector (media_search_assets tool)   |
|         |                            | - MarketingCampaign & AiAgentRun schema migration      |
|         |                            | - MockAdsAdapter for zero-spend development            |
+---------+----------------------------+--------------------------------------------------------+
| Phase 3 | Approval Center &          | - Connect ad spend to existing ApprovalWorkflow        |
|         | Budget Envelope Engine     | - "Approve Once, Execute Within Limits" implementation |
|         |                            | - UI approvals preview cards with creative thumbnails  |
+---------+----------------------------+--------------------------------------------------------+
| Phase 4 | Sales Follow-up &          | - Meta lead gen webhook parser & auto-assignment       |
|         | WhatsApp Pipeline          | - WhatsApp sales follow-up agent (sandbox drafts)      |
|         |                            | - Meeting scheduler agent                              |
+---------+----------------------------+--------------------------------------------------------+
| Phase 5 | Production Readiness,      | - Gated Meta Marketing API adapter                     |
|         | Analytics & Hardening      | - Ad Spend vs. Revenue ROI & CAC reporting             |
|         |                            | - End-to-end security pentesting & load testing        |
+---------+----------------------------+--------------------------------------------------------+
```

---

## 2. Detailed Phase 1 Implementation Plan

### 2.1 Exact Files to Modify

#### 1. Database & Schema (`apps/api`):
- **[`apps/api/prisma/schema.prisma`](file:///C:/Users/acer/massive-mentor/apps/api/prisma/schema.prisma):**
  - Add `businessId String?` and `business Business? @relation(fields: [businessId], references: [id], onDelete: Cascade)` to `model MarketingContent`.
  - Add index: `@@index([businessId, createdAt])`.
- **Migration SQL:**
  - Create `apps/api/prisma/migrations/20261102120000_marketing_content_business_id/migration.sql` with non-destructive additive column and foreign key constraint.

#### 2. Backend Services & Controllers (`apps/api`):
- **[`apps/api/src/controllers/marketing.controller.ts`](file:///C:/Users/acer/massive-mentor/apps/api/src/controllers/marketing.controller.ts):**
  - Resolve active `businessId` via `req.strictBusinessContext?.businessId || await getUserBusinessId(req.user.id)`.
  - Save generated marketing packages to `prisma.marketingContent.create({ data: { ...inputs, businessId, ... } })`.
  - Add `getMarketingHistory`: query strictly with `where: { businessId: activeBusinessId }`.
- **[`apps/api/src/routes/marketing.routes.ts`](file:///C:/Users/acer/massive-mentor/apps/api/src/routes/marketing.routes.ts):**
  - Add `GET /api/marketing/history` protected by `requireAuth` and `requireModule("marketing")`.
- **[`apps/api/src/controllers/mentor.controller.ts`](file:///C:/Users/acer/massive-mentor/apps/api/src/controllers/mentor.controller.ts):**
  - In `chatWithMentor()`, evaluate incoming messages through intent classifier:
    - If operational command, invoke `runAiCommand()`.
    - If advisory question, invoke conversational coaching.
  - Serialize output into `ChatMessage.content` as a versioned JSON envelope (`MentorEnvelopeSchema`).
  - In `getMentorHistory()`, return chat history with structured envelopes.
- **[`apps/api/src/services/ai-command/registry.ts`](file:///C:/Users/acer/massive-mentor/apps/api/src/services/ai-command/registry.ts):**
  - Add `get_recent_marketing_content` tool scoped strictly by `ctx.businessId`.
- **[`apps/api/src/services/ai-command/confirm-store.ts`](file:///C:/Users/acer/massive-mentor/apps/api/src/services/ai-command/confirm-store.ts):**
  - Enforce explicit verification that `payload.businessId === activeBusinessId`.

#### 3. Frontend Pages & Components (`apps/web`):
- **[`apps/web/app/dashboard/mentor/page.tsx`](file:///C:/Users/acer/massive-mentor/apps/web/app/dashboard/mentor/page.tsx):**
  - Integrate `MentorEnvelopeSchema.safeParse()` for message history.
  - Render interactive `ResultCard` components, choice chips, and confirmation buttons.
  - Enforce expiration guardrail: if `confirmState.expiresAt < Date.now()`, disable the confirmation button and show *"Confirmation Expired"*.
- **[`apps/web/app/dashboard/marketing/page.tsx`](file:///C:/Users/acer/massive-mentor/apps/web/app/dashboard/marketing/page.tsx):**
  - Add Historical Campaign Drawer fetching past marketing packages from `/api/marketing/history`.
- **[`apps/web/lib/api.ts`](file:///C:/Users/acer/massive-mentor/apps/web/lib/api.ts):**
  - Add `getMarketingHistory(token)` and update `sendMentorMessage()` return types.

---

### 2.2 Automated Security & Isolation Test Suite Specification

A dedicated automated test suite [`apps/api/scripts/ai-growth-engine-phase1.test.cjs`](file:///C:/Users/acer/massive-mentor/apps/api/scripts) will be written and executed:

```typescript
// Test Coverage Matrix (8 Tests):
1. testMultiWorkspaceMarketingIsolation()
   - User X belongs to Business A (Interior Design) and Business B (Dental Clinic).
   - User X creates marketing content in Business A.
   - User X switches context to Business B and queries /api/marketing/history.
   - ASSERT: Exactly 0 items from Business A appear in Business B.
   - User X switches back to Business A.
   - ASSERT: Business A marketing content is returned.

2. testExpiredConfirmationToken()
   - Generate confirm token with exp = Date.now() - 5000 (expired).
   - Call verifyConfirmToken().
   - ASSERT: Returns { ok: false, error: "Confirmation token has expired" }.

3. testReplayConfirmationToken()
   - Generate valid confirm token.
   - Verify token once -> succeeds, burns nonce.
   - Attempt to verify token a second time.
   - ASSERT: Returns { ok: false, error: "Token has already been used" }.

4. testForgedConfirmationToken()
   - Tamper with HMAC signature or token body.
   - ASSERT: Returns { ok: false, error: "Invalid confirmation token" }.

5. testCrossWorkspaceConfirmationBypass()
   - Issue confirm token in Business A.
   - Attempt verification in Business B.
   - ASSERT: Returns { ok: false, error: "Workspace mismatch" }.

6. testRbacModulePermissionEnforcement()
   - User with role lacking "finance" attempts to execute "list_overdue_invoices".
   - ASSERT: assertActionAllowed rejects with clear permission error.

7. testAmbiguousCommandClarification()
   - User issues incomplete command: "Update contact".
   - ASSERT: Planner returns status "needs_input" or "needs_choice" instead of guessing.

8. testGeneralCoachingFallback()
   - User asks: "How can I improve customer retention?".
   - ASSERT: Routes to coaching response without executing CRM tools.
```

---

### 2.3 Existing Functionality That Must Remain Unchanged

1. **All CRM Operations:** Leads, Clients, Deals, Tasks, Meetings, Notes, Documents remain untouched.
2. **All ERP Operations:** Products, Warehouses, Inventory, Purchase Orders, Sales Orders remain untouched.
3. **All Finance Operations:** Invoices, Payments, Expenses remain untouched.
4. **Existing Approvals:** `/dashboard/approvals` continues to operate without changes.
5. **Existing Dashboard Widget:** `AiCommandCenter.tsx` continues normal operation.

---

### 2.4 Acceptance Criteria for Phase 1

- [ ] Multi-workspace isolation mathematically verified by automated test (0% data bleed).
- [ ] Confirmation tokens cannot be executed if expired, replayed, forged, or from a different workspace.
- [ ] Page reload safely restores pending confirmation cards with disabled state if expired.
- [ ] Structured messages validated via versioned Zod schema (`MentorEnvelopeSchema`).
- [ ] Ambiguous commands request clarification instead of executing assumed mutations.
- [ ] General coaching prompts route cleanly to advisory responses.
- [ ] All 8 automated test suites pass with 100% success.
- [ ] TypeScript (`npx tsc --noEmit`) and ESLint (`npm run lint`) pass with 0 errors.
