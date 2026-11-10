# System Architecture Specification: Massive Mentor AI Growth Engine (Revised)

**Document Reference:** `docs/AI_GROWTH_ENGINE_ARCHITECTURE.md`
**Date:** November 2, 2026 (Revised & Refined)
**Status:** Approved Architecture Specification
**Target Platform:** Massive Mentor CRM + ERP (`apps/web`, `apps/api`)

---

## 1. Hub-and-Spoke Intelligence Architecture

Massive Mentor AI is designed as a **Hierarchical Hub-and-Spoke Orchestration System**:
- **The Central Hub:** **AI Mentor (`/dashboard/mentor`)** is the single conversational interface and master orchestrator.
- **Independent & Callable Workspace:** **Marketing AI (`/dashboard/marketing`)** functions as both an independent human workspace and a callable sub-agent for the orchestrator.
- **Execution Substrate:** The existing **AI Command Engine** and its **26 production actions** execute all underlying business primitives.
- **Safety Subsystems:** The **Approval Workflow Engine**, **HMAC Confirmation Store**, and **Mock Ads Sandbox Adapter** enforce strict financial and communication guardrails.

```mermaid
graph TD
    subgraph Presentation["Presentation Layer (apps/web)"]
        UI_Mentor["AI Mentor Chat Page<br/>(Single Central Conversational Hub)<br/>/dashboard/mentor"]
        UI_Command["AI Command Center<br/>(Dashboard Widget)<br/>/dashboard"]
        UI_Marketing["Marketing AI Workbench<br/>(Independent Workspace & History)<br/>/dashboard/marketing"]
        UI_Approvals["Approval Center<br/>(Human-in-the-Loop Gate)<br/>/dashboard/approvals"]
    end

    subgraph OrchestrationLayer["Central AI Orchestration Core (apps/api)"]
        IntentRouter["Intent Classifier & Router<br/>(Coaching vs. Command vs. Ambiguous)"]
        Orchestrator["Central AI Orchestrator<br/>(ai-command/service.ts)"]
        Planner["Natural Language Planner<br/>(ai-command/planner.ts)"]
        EntityResolver["Entity Fuzzy Resolver<br/>(entity-resolver.ts)"]
        ConfirmStore["HMAC Confirmation Store<br/>(confirm-store.ts)"]
        SessionStore["Multi-Turn Context Store<br/>(session-store.ts)"]
    end

    subgraph AgentRuntimeLayer["Specialized Agent Runtime Engine"]
        LifecycleManager["Agent Lifecycle & State Machine<br/>(Runs, Steps, Retries, Verification)"]
        Agent_Mktg["Marketing Agent<br/>(Campaigns, Copy, Media, Ads)"]
        Agent_Sales["Sales & Follow-up Agent<br/>(Deals, WhatsApp, NBA)"]
    end

    subgraph ToolRegistry["Secure Tool Registry (26 Production Actions Reused)"]
        Tool_CRM["CRM Tools (Leads, Deals, Tasks, Notes)"]
        Tool_ERP["ERP Tools (Products, Stock, Warehouses)"]
        Tool_Finance["Finance Tools (Invoices, Payments, Expenses)"]
        Tool_Media["Media Tools (Assets, Folders, Kits)"]
        Tool_WhatsApp["WhatsApp Tools (Templates, Inbound, Outbound)"]
    end

    subgraph SafetyAndIntegrations["Safety, Governance & Integrations"]
        BudgetEngine["Budget Envelope Engine<br/>(Approve Once, Execute Within Limits)"]
        ApprovalEngine["Approval Engine<br/>(approval.service.ts)"]
        MockAds["Mock Ads Sandbox Adapter<br/>(Zero Real Spend in Dev)"]
        QuotaEngine["Token Quota & Cost Ledger<br/>(AiUsageEvent)"]
    end

    UI_Mentor --> IntentRouter
    IntentRouter -->|Operational Command| Orchestrator
    IntentRouter -->|Business Coaching| Orchestrator
    UI_Command --> Orchestrator
    UI_Marketing --> Agent_Mktg
    UI_Approvals --> ApprovalEngine

    Orchestrator --> Planner
    Orchestrator --> EntityResolver
    Orchestrator --> ConfirmStore
    Orchestrator --> SessionStore
    Orchestrator -->|Delegate Tasks| LifecycleManager

    LifecycleManager --> Agent_Mktg
    LifecycleManager --> Agent_Sales

    Agent_Mktg --> ToolRegistry
    Agent_Sales --> ToolRegistry
    Orchestrator -->|Direct Execution| ToolRegistry

    Agent_Mktg --> BudgetEngine
    BudgetEngine --> ApprovalEngine
    Agent_Mktg --> MockAds
    ToolRegistry --> QuotaEngine
```

---

## 2. Intent Routing & Ambiguity Resolution

```mermaid
flowchart TD
    A["Incoming Message at /api/mentor/chat"] --> B["Build ActionContext (Resolved active businessId, Role, Modules)"]
    B --> C{"Classify Message Intent"}

    C -->|"Conversational / Advisory Query<br/>('How can I increase sales?')"| D["Route to Business Advisor Pipeline (mentor.service.ts)"]
    D --> E["Generate Coaching Text with BusinessProfile context"]

    C -->|"Explicit CRM/ERP Command<br/>('Show overdue invoices')"| F["Route to Action Planner (planner.ts)"]
    F --> G["Parse Steps, Actions & Target Arguments"]

    C -->|"Ambiguous or Incomplete Command<br/>('Update contact', 'Create deal')"| H["Flag Missing Required Arguments"]
    H --> I["Return 'needs_input' or 'needs_choice' Card requesting clarification"]

    G --> J{"Risk Tier Evaluation"}
    J -->|"Low / Read-only"| K["Execute Action immediately via Registry"]
    J -->|"Destructive / High Risk"| L["Issue HMAC Confirmation Challenge (confirm-store.ts)"]

    K --> M["Serialize to Versioned Zod Envelope (MentorEnvelopeSchema)"]
    L --> M
    I --> M
    E --> M
    M --> N["Store in ChatMessage & Deliver to UI"]
```

---

## 3. Pending Confirmation Lifecycle & Page Reload Safety

```mermaid
sequenceDiagram
    autonumber
    actor User as Sales Executive
    participant UI as /dashboard/mentor UI
    participant Orch as Central AI Orchestrator
    participant Store as HMAC Confirm Store
    participant Sess as Session Memory

    User->>UI: "Delete contact Rajesh Kumar"
    UI->>Orch: POST /api/mentor/chat { message }
    Orch->>Store: issueConfirmToken({ userId, businessId, action: "delete_contact", args })
    Store-->>Orch: Returns signed HMAC token (TTL: 10 min)
    Orch->>Sess: Store pending action state
    Orch-->>UI: Returns Envelope with status: "needs_confirmation", confirmState: { expiresAt }
    UI-->>User: Renders Red Confirmation Card with active "Confirm Delete" button

    Note over User, UI: Scenario A: User Confirms within 10 minutes
    User->>UI: Clicks "Confirm Delete"
    UI->>Orch: POST /api/ai-command/confirm { token }
    Orch->>Store: verifyConfirmToken(token, currentUserId, currentBusinessId)
    Store-->>Orch: Token Verified -> Burn Nonce (Replay Protection)
    Orch->>Orch: Execute delete_contact in DB
    Orch-->>UI: "Contact Rajesh Kumar permanently deleted."

    Note over User, UI: Scenario B: User reloads page after 11 minutes
    User->>UI: Reloads browser
    UI->>Orch: GET /api/mentor/history
    Orch-->>UI: Returns ChatMessage history
    UI->>UI: MentorEnvelopeSchema.safeParse() detects confirmState.expiresAt < Date.now()
    UI-->>User: Renders Card as EXPIRED: [Confirmation Expired — Request Again in Chat]
```

---

## 4. Dual-Mode Marketing AI Architecture

The Marketing AI module functions in two harmonious modes:
1. **Independent Workspace Mode (`/dashboard/marketing`):**
   - Directly accessed by human marketing leads.
   - Allows manual creation of marketing briefs, inspection of generated reel ideas, and manual selection of photos from the Media Library.
   - All generated packages are persisted to `MarketingContent` scoped strictly by `businessId`.
2. **Callable Sub-Agent Mode (`MarketingAgent.executeTask`):**
   - Invoked programmatically by the Central AI Orchestrator when a user makes a request in `/dashboard/mentor`.
   - Assembles the campaign package autonomously, links media assets, requests approval for the budget envelope, and returns an interactive preview card to the chat UI.
   - The resulting campaign is immediately viewable and editable within `/dashboard/marketing`.
