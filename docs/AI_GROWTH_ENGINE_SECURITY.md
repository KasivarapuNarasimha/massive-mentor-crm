# Security, Multi-Workspace Isolation & Confirmation Lifecycle (Revised)

**Document Reference:** `docs/AI_GROWTH_ENGINE_SECURITY.md`
**Date:** November 2, 2026 (Revised & Refined)
**Status:** Approved Security Specification

---

## 1. Multi-Workspace Tenant Isolation Specification

In Massive Mentor, a single `User` account may belong to multiple organizations (`Business`) through `BusinessMember` associations.

### 1.1 The Multi-Workspace Leakage Vulnerability
If an entity is scoped only by `userId`:
- `User A` generates marketing content while active in **Business 1 (Retail)**.
- `User A` switches active workspace context to **Business 2 (Healthcare)**.
- If the system queries `MarketingContent WHERE userId = User A`, the retail content leaks into the healthcare workspace.

### 1.2 The Definitive Solution: First-Class `businessId` Binding
To guarantee **100% mathematical tenant isolation**:
1. **Schema Level:** `MarketingContent` is bound to `Business` via an additive foreign key `businessId`:
   ```prisma
   model MarketingContent {
     id         String   @id @default(cuid())
     userId     String
     user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)

     businessId String?
     business   Business? @relation(fields: [businessId], references: [id], onDelete: Cascade)

     ...
     @@index([businessId, createdAt])
     @@index([userId, createdAt])
   }
   ```
2. **Context Pinned at Middleware:** Every request resolves the active tenant via `req.strictBusinessContext?.businessId` (bound to `AsyncLocalStorage`).
3. **Write Isolation:** Every new `MarketingContent` record must insert `businessId: ctx.businessId`.
4. **Read Isolation:** History queries enforce `WHERE businessId = ctx.businessId`. Even if a user belongs to 10 workspaces, they only ever see data belonging to their currently active workspace.
5. **Cross-Tenant Collaboration:** Other authorized members of Business 1 can see Business 1's marketing plans; members of Business 2 cannot.

---

## 2. Cryptographic Confirmation Token Lifecycle & State Machine

HMAC confirmation tokens protect high-risk CRM/ERP operations (`delete_contact`, `delete_deal`, `adjust_stock`). The token lifecycle is engineered to survive page reloads safely without allowing stale or forged execution.

```mermaid
stateDiagram-v2
    [*] --> Planned: High-Risk Action Planned (e.g. delete_contact)
    Planned --> ChallengeIssued: Server issues HMAC Token & Stores Pending State in Session

    ChallengeIssued --> UI_Prompt: UI renders Confirmation Card with Expiration Timer

    UI_Prompt --> Confirmed: User clicks "Confirm" within 10 minutes
    Confirmed --> Validated: Backend verifies HMAC sig, userId, businessId & exp
    Validated --> NonceBurned: Nonce recorded in usedNonces (Replay Protection)
    Validated --> ActionExecuted: Operation executed in Database
    ActionExecuted --> [*]

    UI_Prompt --> Expired: Clock exceeds 10 minutes (exp < Date.now())
    Expired --> StaleCard: UI disables button: "Action Expired — Request Again"
    StaleCard --> [*]

    UI_Prompt --> WorkspaceSwitched: User switches workspace while prompt pending
    WorkspaceSwitched --> Rejected: Backend catches businessId mismatch -> 403 Forbidden
    Rejected --> [*]
```

### 2.1 Confirmation Security Properties
1. **Signature Integrity:** Token is an HMAC SHA256 of `userId`, `businessId`, `action`, `args`, `exp` (10-min TTL), and a random 12-byte `nonce`.
2. **Cryptographic Workspace Binding:** If a user generates a token in Business A and attempts to confirm in Business B, `verifyConfirmToken` detects `payload.businessId !== currentBusinessId` and aborts.
3. **Replay Protection:** Once a token is verified, its `nonce` is recorded in `usedNonces`. A replay attack returns `HTTP 400: "Token has already been used"`.
4. **Zero Raw Token Persistence in DB:** Raw authorization tokens are NEVER written to `ChatMessage.content`. The database stores only the action metadata and `expiresAt` timestamp. The cryptographic token exists only in transient server memory and client session memory.
5. **Safe Page Reload Restoration:**
   - When `/dashboard/mentor` reloads, the chat envelope parser inspects `confirmState.expiresAt`.
   - If expired, the button is rendered disabled with text: *"Confirmation Expired — Please request action again"*.
   - If still valid, the client prompts the user to re-validate, preventing stale or out-of-context execution.

---

## 3. Versioned Envelope Schema Validation (Zod)

Rather than naive string-prefix detection (`content.startsWith('{"version":1')`), all structured AI Mentor messages are validated using a strict, versioned Zod schema:

```typescript
export const MentorEnvelopeSchema = z.object({
  version: z.literal(1),
  kind: z.enum(["command_result", "coaching_response", "pending_confirmation", "error"]),
  summary: z.string(),
  status: z.enum([
    "completed",
    "partial",
    "needs_confirmation",
    "needs_choice",
    "needs_input",
    "failed",
    "unsupported",
  ]),
  toolCalls: z.array(z.object({
    action: z.string(),
    args: z.record(z.unknown()),
  })).optional(),
  cards: z.array(z.object({
    title: z.string(),
    subtitle: z.string().optional(),
    fields: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
    actions: z.array(z.object({
      label: z.string(),
      href: z.string().optional(),
      command: z.string().optional(),
    })).optional(),
  })).optional(),
  confirmState: z.object({
    action: z.string(),
    args: z.record(z.unknown()),
    expiresAt: z.number(),
  }).optional(),
  choices: z.array(z.object({
    id: z.string(),
    label: z.string(),
    sublabel: z.string().optional(),
  })).optional(),
  missingFields: z.array(z.string()).optional(),
  sessionId: z.string().optional(),
});
```
- If JSON parsing and `MentorEnvelopeSchema.safeParse()` succeed, the message is treated as a typed interactive envelope.
- If it fails (or the message is plain text), the UI renders it safely as standard Markdown.

---

## 4. Separation of Advisory vs. Operational Commands

To prevent accidental mutations from ambiguous phrasing:
1. **Pure Advisory Queries:** Phrases seeking guidance, explanations, or strategies (*"How can I improve my pipeline conversion rate?"*) route directly to the conversational business coach. No CRM tools are executed.
2. **Explicit Operational Commands:** Phrases requesting specific data lookups or state changes (*"Show overdue invoices"*, *"Create lead Rajesh at TechCorp"*) route to the Action Planner.
3. **Ambiguous or Incomplete Queries:** Phrases with missing required parameters (*"Update deal"*, *"Delete contact"*) return `status: "needs_input"` or `status: "needs_choice"` asking the user for clarification. The engine **never assumes or fabricates missing entities**.
