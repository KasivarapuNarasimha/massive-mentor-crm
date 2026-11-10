# Product Requirements Document (PRD): Massive Mentor AI Growth Engine (Revised)

**Document Reference:** `docs/AI_GROWTH_ENGINE_PRD.md`
**Date:** November 1, 2026 (Revised & Refined)
**Status:** Approved Product Specification
**Version:** 1.1.0
**Target Platform:** Massive Mentor CRM + ERP (`apps/web`, `apps/api`)

---

## 1. Executive Summary & Vision

Massive Mentor is evolving from a traditional record-keeping CRM + ERP into a **unified AI-powered business operating system**.

Rather than introducing another generic chatbot, the **Massive Mentor AI Growth Engine** establishes a unified intelligence layer built directly upon existing platform investments:
- **AI Mentor (`/dashboard/mentor`)** is the **single central conversational interface and orchestrator** for the company.
- **Marketing AI (`/dashboard/marketing`)** remains an **independent specialized workspace** for deep marketing strategy and ad creation, while simultaneously functioning as a specialized agent callable directly from the AI Mentor.
- **AI Command Engine** and its **26 existing production actions** serve as the verified tool execution substrate.
- **Autonomous Execution within Approved Limits:** The founder approves a campaign budget envelope once (e.g. ₹500/day for 7 days = ₹3,500 total). The system operates autonomously within these boundaries, halting and requesting explicit re-approval only if a limit violation or parameter shift occurs.
- **Development Safety:** All external marketing and customer integrations default to **Mock/Sandbox mode**, guaranteeing zero accidental ad spending and zero unauthorized customer messaging.

---

## 2. Core Architectural Principles

```
+-----------------------------------------------------------------------------------------+
|                                CORE ARCHITECTURAL PRINCIPLES                            |
+--------------------------+--------------------------------------------------------------+
| 1. Single Central UI     | AI Mentor (/dashboard/mentor) is the sole conversational      |
|                          | entrypoint and orchestrator across all CRM/ERP domains.      |
| 2. Dual-Mode Marketing   | Independent workbench (/dashboard/marketing) for humans;     |
|                          | Callable sub-agent for the Central Orchestrator.            |
| 3. Zero Redundant Tools  | Reuse existing 26 actions in ai-command/registry.ts.         |
| 4. Budget Envelope Model | "Approve Once, Execute Within Limits". Any budget or policy  |
|                          | violation triggers immediate freeze and human re-approval.   |
| 5. Full Persistence      | Briefs, copy, campaigns, creative assets, metrics, and agent |
|                          | execution runs are durably recorded in PostgreSQL.           |
| 6. Mock-First Sandbox    | Dev/test runs in Mock mode; cannot spend real funds or text. |
| 7. Explicit Taxonomy     | Strict distinction between working, proposed & assumed code. |
+--------------------------+--------------------------------------------------------------+
```

---

## 3. User Personas & Real-World Workflows

### 3.1 Personas
- **The Founder / CEO:** Issues high-level strategic mandates ("Launch a ₹500/day lead campaign for interior designers"). Approves the campaign budget once, reviews aggregated metrics, and delegates operational execution.
- **The Marketing Lead:** Operates in `/dashboard/marketing` to fine-tune ad copy variations, select media assets from the Media Library, adjust target audiences, and inspect performance.
- **The Sales Representative:** Receives hot, AI-scored inbound leads, reviews automated WhatsApp follow-up drafts, and executes client outreach with one click.

### 3.2 Autonomous Budget Envelope Journey

```mermaid
sequenceDiagram
    autonumber
    actor Founder as Founder / CEO
    participant Mentor as AI Mentor (Central Orchestrator)
    participant MktgAgent as Marketing Agent
    participant Media as Media Library
    participant Approval as Approval Center (/dashboard/approvals)
    participant Sandbox as Meta Ads Sandbox Adapter
    participant Job as Metric Monitor Job

    Founder->>Mentor: "Create a marketing campaign for Villa Design with ₹500/day budget for 7 days"
    Note over Mentor: Evaluates intent, delegates to Marketing Agent
    MktgAgent->>Media: Query approved photos tagged "Villa"
    Media-->>MktgAgent: Returns 3 verified high-res assets
    MktgAgent->>MktgAgent: Compose ad copies, reel hooks, and target audience
    MktgAgent->>Approval: Create ApprovalRequest (Daily: ₹500, Cap: ₹3,500, Type: "ad_spend")
    Approval-->>Mentor: Request #appr_101 created (PENDING)
    Mentor-->>Founder: Shows Campaign Preview Card + "Review & Approve Budget" button

    Founder->>Approval: Reviews creative + budget envelope (₹3,500 total) -> Clicks "Approve"
    Note over Approval: Single Approval Granted! Autonomous Execution Loop Begins
    Approval->>MktgAgent: onApprovalGranted(#appr_101)
    MktgAgent->>Sandbox: Create Draft Campaign (Daily Cap: ₹500)
    Sandbox-->>MktgAgent: Campaign Active (act_sandbox_992)

    loop Every 2 Hours (Autonomous Execution within Limit)
        Job->>Sandbox: Check spend & impressions
        Sandbox-->>Job: Spend = ₹420 (Within ₹500/day limit) -> CONTINUE
    end

    Note over Job: Anomaly / Limit Exceeded Detection
    Job->>Sandbox: Spend = ₹520 OR Bid spikes -> FREEZE CAMPAIGN
    Job->>Approval: Flag limit violation & notify Founder
    Job->>Mentor: Alert: "Campaign paused: daily limit reached. Re-approve to continue."
```

---

## 4. Functional Requirements

### 4.1 Feature Block 1: AI Mentor as Central Orchestrator
- **Single Conversational Hub:** `/dashboard/mentor` handles natural language queries, multi-step actions, and sub-agent delegation.
- **Interactive UI Payloads:** Chat message stream renders rich cards:
  - Lead, Deal, and Invoice summary cards with status indicators.
  - Interactive selection chips for ambiguous searches.
  - Cryptographic 2-step confirmation dialogs for destructive actions.
  - Approval request triggers for financial commitments.
- **Context & Entity Binding:** Seamlessly propagates context across turns ("Create lead Rajesh", followed by "Assign him to Priya", followed by "Send him a quote").

### 4.2 Feature Block 2: Marketing AI as Independent Workspace & Callable Agent
- **Independent Workspace (`/dashboard/marketing`):**
  - Marketing brief form persists all runs to PostgreSQL (`MarketingContent`).
  - Historical drawer displaying past marketing packages, reel scripts, and ad copies.
  - Direct integration with Media Library asset selector.
- **Callable Agent Mode:**
  - AI Mentor can invoke `MarketingAgent.executeTask({ goal, budget, audience })`.
  - The agent generates the full creative package and returns a summary card to chat.
  - Updates are visible simultaneously in both AI Mentor chat and `/dashboard/marketing`.

### 4.3 Feature Block 3: Pre-Approved Budget Envelope Engine
- **One-Time Envelope Approval:** The founder approves the total budget envelope once (`dailyBudget`, `totalBudgetCap`, `durationDays`).
- **Autonomous Execution:** The system deploys creatives, tests copy variations, and monitors performance without asking for micro-approvals.
- **Hard Circuit Breakers:**
  - If daily spend reaches 100% of `dailyBudget`, the campaign is paused until the next UTC day.
  - If lifetime spend reaches `totalBudgetCap`, the campaign terminates.
  - Any parameter change (increasing budget, changing target audience, adding channels) automatically suspends the campaign and requests human re-approval.

### 4.4 Feature Block 4: Persistent Data Model
Every operational output must be durably stored in PostgreSQL:
1. **Marketing Briefs & Creatives:** Stored in `MarketingContent` linked to `Business` and `MarketingCampaign`.
2. **Campaign Structures:** Stored in `MarketingCampaign` with budget ceilings, status, and linked `ApprovalRequest`.
3. **Creative File Links:** Linked via `mediaAssetIds` pointing to `MediaAsset`.
4. **Ad Performance Snapshots:** Stored in `AdPerformanceMetric` recording hourly/daily spend, impressions, clicks, leads, and CAC.
5. **Agent Task Runs & Steps:** Stored in `AiAgentRun` and `AiAgentStep` tracking execution telemetry.

---

## 5. Development Safety: Mock/Sandbox Guarantee

To guarantee financial safety and data integrity:
1. **Global Default:** `AD_SANDBOX_MODE = true` and `WHATSAPP_SANDBOX_MODE = true` in all non-production environments.
2. **No Real Ad Spend:** `MockAdsAdapter` intercepts all campaign creation calls, returning simulated campaign IDs (`act_mock_...`) and generating simulated performance metrics.
3. **No Unintended Customer Messaging:** Outbound WhatsApp calls in sandbox log to disk/database without hitting Meta Cloud API live phone numbers.
4. **Isolated Test Leads:** Simulated leads generated in sandbox carry tag `[SANDBOX_TEST]` and do not contaminate production reporting.
