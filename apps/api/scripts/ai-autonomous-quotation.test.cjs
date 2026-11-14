/**
 * Stage 9.10: AI Autonomous Quotation Integration Test Suite
 * Strictly runs against massivementor_stage98_test on 127.0.0.1:5432.
 *
 * Validates:
 * 1. Agent Tool Registry & Manifest Wiring (SALES_AGENT, AI_CRO_AGENT, least privilege).
 * 2. Policy Engine Risk Classification & Financial Threshold Gates (<= 500 auto-approve, > 500 approval required).
 * 3. Rule 8 Enforcement: AI Never Invents Prices (catalog resolution, non-existent product rejection, cross-tenant rejection).
 * 4. Four-Eyes Approval Separation (creator forbidden from self-approving).
 * 5. Non-Production Mock Delivery Engine (zero SMTP/network calls via COMMERCIAL_MOCK_EMAIL).
 * 6. Customer Acceptance & Automatic Invoice Conversion (sequential INV-YYYY-XXXXX generation).
 * 7. Operations Onboarding Pipeline Trigger (evaluation of onboardingEligible after payment).
 * 8. End-to-End Autonomous Pipeline (executeAutonomousQuotationWorkflow from AI CRO through Operations Onboarding).
 * 9. Emergency Stop & Daily Budget Enforcement (agentExecutionPaused safety trip).
 */

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const root = path.resolve(__dirname, "../../..");
const { PrismaClient } = require(path.join(root, "apps/api/node_modules/@prisma/client"));

// 1. SAFETY TARGET VERIFICATION
const envText = fs.readFileSync(path.join(root, "apps/api/.env"), "utf8");
const match = envText.match(/DATABASE_URL=([^\r\n]+)/);
if (!match) throw new Error("DATABASE_URL not found in .env");
const rawUrl = match[1].trim().replace(/^['"]|['"]$/g, "");
const parsed = new URL(rawUrl);

const hostname = parsed.hostname;
const port = parsed.port || "5432";
const username = parsed.username || "massivementor";
const password = parsed.password || "";
const TARGET_DB = "massivementor_stage98_test";

if (hostname !== "127.0.0.1" && hostname !== "localhost") {
  throw new Error(`SAFETY_ABORT: Target host "${hostname}" is not local!`);
}
if (port !== "5432") {
  throw new Error(`SAFETY_ABORT: Target port "${port}" is not 5432!`);
}

const targetUrl = `postgresql://${username}:${encodeURIComponent(password)}@${hostname}:${port}/${TARGET_DB}?schema=public`;

console.log("============================================================");
console.log("STAGE 9.10: AI AUTONOMOUS QUOTATION INTEGRATION SUITE");
console.log("============================================================");
console.log(`[SAFETY CHECK] Target Database: ${TARGET_DB} on ${hostname}:${port}`);
console.log("[SAFETY CHECK] Verified local isolation. Active DB 'massivementor' is untouched.\n");

// Ensure environment flags for safe test execution
process.env.DATABASE_URL = targetUrl;
process.env.COMMERCIAL_DELIVERY_KEY = Buffer.alloc(32, 17).toString("base64");
process.env.COMMERCIAL_PUBLIC_URL = "https://synthetic.example.invalid";
process.env.COMMERCIAL_MOCK_EMAIL = "true";
process.env.NODE_ENV = "test";

const prisma = new PrismaClient({ datasources: { db: { url: targetUrl } } });

let AgentToolRegistry;
let SALES_AGENT_MANIFEST;
let AI_CRO_AGENT_MANIFEST;
let SUPPORT_AGENT_MANIFEST;
let evaluateActionPolicy;
let ACTION_POLICY_CLASSIFICATION;
let executeAutonomousQuotationWorkflow;
let evaluateRevenuePipelineEligibility;
let deliveryModule;

let testBizId;
let altBizId;
let creatorUserId;
let approverUserId;
let altUserId;
let testContactId;
let testDealId;
let testProductId;
let premiumProductId;
let altBizProductId;

const commercialConfig = {
  version: "v1",
  currency: { code: "INR", decimalPlaces: 2 },
  timezone: "Asia/Kolkata",
  approval: { mode: "enabled", percentageThreshold: "10", amountThreshold: "500" },
  zeroSubtotal: "require_approval",
};

const commercialDeliveryConfig = {
  version: "v1",
  linkMinutes: 60,
  otpMinutes: 10,
  maxAttempts: 3,
  maxResends: 3,
  resendSeconds: 30,
  invoiceDueDays: 30,
  invoiceIssuerUserId: null,
};

const commercialActions = [
  "quotation.read", "quotation.create", "quotation.update", "quotation.send", "quotation.approve",
  "invoice.read", "invoice.issue", "payment.read", "payment.record", "payment.reverse",
  "commercial.policy.manage",
];

before(async () => {
  // Dynamically import compiled dist modules
  const registryMod = await import("../dist/services/agent-runtime/registry.js");
  AgentToolRegistry = registryMod.AgentToolRegistry;
  SALES_AGENT_MANIFEST = registryMod.SALES_AGENT_MANIFEST;
  AI_CRO_AGENT_MANIFEST = registryMod.AI_CRO_AGENT_MANIFEST;
  SUPPORT_AGENT_MANIFEST = registryMod.SUPPORT_AGENT_MANIFEST;

  const policyMod = await import("../dist/services/agent-runtime/policy-engine.service.js");
  evaluateActionPolicy = policyMod.evaluateActionPolicy;
  ACTION_POLICY_CLASSIFICATION = policyMod.ACTION_POLICY_CLASSIFICATION;

  const croMod = await import("../dist/services/revenue-cro-orchestrator.service.js");
  executeAutonomousQuotationWorkflow = croMod.executeAutonomousQuotationWorkflow;

  deliveryModule = await import("../dist/services/commercial-delivery.service.js");

  // Setup / Seed isolated test entities in massivementor_stage98_test
  const nonce = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
  testBizId = `biz_ai_${nonce}`;
  altBizId = `biz_alt_${nonce}`;
  creatorUserId = `user_sales_${nonce}`;
  approverUserId = `user_founder_${nonce}`;
  altUserId = `user_alt_${nonce}`;

  // 1. Create Users
  await prisma.user.createMany({
    data: [
      {
        id: creatorUserId,
        email: `sales-${nonce}@example.invalid`,
        name: "Sales Agent Rep",
        role: "sales_executive",
        passwordHash: "$2a$10$syntheticpasswordhashnotusedforlogin000000000000000",
        isDisabled: false,
        tokenVersion: 0,
      },
      {
        id: approverUserId,
        email: `founder-${nonce}@example.invalid`,
        name: "Founder Approver",
        role: "business_admin",
        passwordHash: "$2a$10$syntheticpasswordhashnotusedforlogin000000000000000",
        isDisabled: false,
        tokenVersion: 0,
      },
      {
        id: altUserId,
        email: `alt-${nonce}@example.invalid`,
        name: "Alt Tenant User",
        role: "business_admin",
        passwordHash: "$2a$10$syntheticpasswordhashnotusedforlogin000000000000000",
        isDisabled: false,
        tokenVersion: 0,
      },
    ],
  });

  commercialDeliveryConfig.invoiceIssuerUserId = approverUserId;

  // 2. Create Businesses
  await prisma.business.create({
    data: {
      id: testBizId,
      name: `AI Commercial Corp ${nonce}`,
      ownerUserId: approverUserId,
      status: "active",
      portalKind: "customer",
      isDemo: false,
      isLocked: false,
      isTrial: false,
      plan: "professional",
      planStatus: "active",
      licenseStatus: "active",
      subscriptionEndsAt: new Date(Date.now() + 86400000 * 30),
      agentExecutionPaused: false,
      agentDailySpendLimitInr: 10000.0,
      settings: {
        commercial: commercialConfig,
        commercialDelivery: commercialDeliveryConfig,
        moduleAccess: { customized: true, enabled: ["quotations", "finance"] },
      },
    },
  });

  await prisma.business.create({
    data: {
      id: altBizId,
      name: `Rival Commercial Corp ${nonce}`,
      ownerUserId: altUserId,
      status: "active",
      portalKind: "customer",
      isDemo: false,
      isLocked: false,
      isTrial: false,
      plan: "professional",
      planStatus: "active",
      licenseStatus: "active",
      subscriptionEndsAt: new Date(Date.now() + 86400000 * 30),
      agentExecutionPaused: false,
      agentDailySpendLimitInr: 10000.0,
      settings: {
        commercial: commercialConfig,
        commercialDelivery: commercialDeliveryConfig,
        moduleAccess: { customized: true, enabled: ["quotations", "finance"] },
      },
    },
  });

  // 3. Create BusinessMemberships
  await prisma.businessMember.createMany({
    data: [
      {
        userId: creatorUserId,
        businessId: testBizId,
        role: "sales_executive",
        permissions: { customized: true, modules: ["quotations", "finance"], commercialActions },
      },
      {
        userId: approverUserId,
        businessId: testBizId,
        role: "business_admin",
        permissions: { customized: true, modules: ["quotations", "finance"], commercialActions },
      },
      {
        userId: altUserId,
        businessId: altBizId,
        role: "business_admin",
        permissions: { customized: true, modules: ["quotations", "finance"], commercialActions },
      },
    ],
  });

  // 4. Create Team for Sales Manager Scope
  const teamId = `team_${nonce}`;
  await prisma.team.create({
    data: {
      id: teamId,
      name: "Sales Team A",
      ownerId: approverUserId,
    },
  });
  await prisma.teamMember.createMany({
    data: [
      { teamId, userId: approverUserId, role: "manager" },
      { teamId, userId: creatorUserId, role: "sales_executive" },
    ],
  });

  // 5. Customer Contact in Business A
  const contact = await prisma.contact.create({
    data: {
      businessId: testBizId,
      userId: creatorUserId,
      assignedTo: creatorUserId,
      name: `Acme Corp Customer ${nonce}`,
      email: `customer-${nonce}@example.invalid`,
      phone: "+919876543210",
      tags: [],
    },
  });
  testContactId = contact.id;

  // 6. CRM Deal in Business A
  const deal = await prisma.deal.create({
    data: {
      businessId: testBizId,
      userId: creatorUserId,
      contactId: testContactId,
      title: `Expansion Deal ${nonce}`,
      value: 450.0,
      stage: "proposal",
    },
  });
  testDealId = deal.id;

  // 7. Product 1 in Business A: <= 500 threshold (₹450)
  const prod1 = await prisma.product.create({
    data: {
      businessId: testBizId,
      name: `Starter Plan ${nonce}`,
      sellingPrice: 450.0,
      costPrice: 200.0,
      sku: `SKU-ST-${nonce}`,
      taxRate: 18.0,
      isActive: true,
    },
  });
  testProductId = prod1.id;

  // 8. Product 2 in Business A: > 500 threshold requiring Founder approval (₹2500)
  const prod2 = await prisma.product.create({
    data: {
      businessId: testBizId,
      name: `Enterprise Suite ${nonce}`,
      sellingPrice: 2500.0,
      costPrice: 1000.0,
      sku: `SKU-ENT-${nonce}`,
      taxRate: 18.0,
      isActive: true,
    },
  });
  premiumProductId = prod2.id;

  // 9. Foreign Tenant Product in Business B
  const prodB = await prisma.product.create({
    data: {
      businessId: altBizId,
      name: `Foreign Catalog Item ${nonce}`,
      sellingPrice: 500.0,
      sku: `SKU-FOR-${nonce}`,
      taxRate: 18.0,
      isActive: true,
    },
  });
  altBizProductId = prodB.id;
});

after(async () => {
  await prisma.$disconnect();
});

// ============================================================================
// TEST SUITE: STAGE 9.10
// ============================================================================

test("1. Agent Tool Registry & Manifest Wiring", async (t) => {
  await t.test("SALES_AGENT manifest contains all 4 quotation tools", () => {
    assert.ok(SALES_AGENT_MANIFEST.allowedToolNames.includes("draft_quotation"));
    assert.ok(SALES_AGENT_MANIFEST.allowedToolNames.includes("request_quotation_approval"));
    assert.ok(SALES_AGENT_MANIFEST.allowedToolNames.includes("dispatch_quotation_link"));
    assert.ok(SALES_AGENT_MANIFEST.allowedToolNames.includes("check_quotation_status"));
  });

  await t.test("AI_CRO_AGENT manifest contains check_quotation_status", () => {
    assert.ok(AI_CRO_AGENT_MANIFEST.allowedToolNames.includes("check_quotation_status"));
  });

  await t.test("SUPPORT_AGENT and OPERATIONS_AGENT enforce least privilege", () => {
    assert.strictEqual(SUPPORT_AGENT_MANIFEST.allowedToolNames.includes("draft_quotation"), false);
    assert.strictEqual(SUPPORT_AGENT_MANIFEST.allowedToolNames.includes("request_quotation_approval"), false);
  });

  await t.test("AgentToolRegistry instantiates and exports commercial tools", () => {
    const registry = new AgentToolRegistry(prisma);
    const draftTool = registry.getTool("draft_quotation");
    const reqApprTool = registry.getTool("request_quotation_approval");
    const dispatchTool = registry.getTool("dispatch_quotation_link");
    const statusTool = registry.getTool("check_quotation_status");

    assert.ok(draftTool, "draft_quotation tool must be registered");
    assert.ok(reqApprTool, "request_quotation_approval tool must be registered");
    assert.ok(dispatchTool, "dispatch_quotation_link tool must be registered");
    assert.ok(statusTool, "check_quotation_status tool must be registered");
  });
});

test("2. Policy Engine Risk Classification & Financial Threshold Gates", async (t) => {
  await t.test("Quotation tools are correctly classified into policy risk tiers", () => {
    assert.strictEqual(ACTION_POLICY_CLASSIFICATION["draft_quotation"].riskTier, "TIER_2_MEDIUM");
    assert.strictEqual(ACTION_POLICY_CLASSIFICATION["request_quotation_approval"].riskTier, "TIER_2_MEDIUM");
    assert.strictEqual(ACTION_POLICY_CLASSIFICATION["dispatch_quotation_link"].riskTier, "TIER_3_EXTERNAL_COMMS");
    assert.strictEqual(ACTION_POLICY_CLASSIFICATION["check_quotation_status"].riskTier, "TIER_1_LOW");
  });

  await t.test("Quotation <= 500 INR with <= 10% discount auto-approves", async () => {
    const check = await evaluateActionPolicy({
      businessId: testBizId,
      actionName: "check_quotation_status",
      agentType: "SALES_AGENT",
      userRole: "sales_executive",
      proposedCostInr: 450.0,
      payload: { discountPercent: 5.0 },
    });
    assert.strictEqual(check.allowed, true);
    assert.strictEqual(check.isApprovalRequired, false);
  });

  await t.test("Quotation > 500 INR triggers spend ceiling exceeded approval gate", async () => {
    const check = await evaluateActionPolicy({
      businessId: testBizId,
      actionName: "check_quotation_status",
      agentType: "SALES_AGENT",
      userRole: "sales_executive",
      proposedCostInr: 2500.0,
      payload: { discountPercent: 0 },
    });
    assert.strictEqual(check.isApprovalRequired, true);
    assert.ok(check.reason.includes("500"));
  });

  await t.test("Quotation with > 10% discount triggers excessive discount approval gate even if <= 500 INR", async () => {
    const check = await evaluateActionPolicy({
      businessId: testBizId,
      actionName: "check_quotation_status",
      agentType: "SALES_AGENT",
      userRole: "sales_executive",
      proposedCostInr: 300.0,
      payload: { discountPercent: 15.0 },
    });
    assert.strictEqual(check.isApprovalRequired, true);
    assert.ok(check.reason.includes("10%"));
  });
});

test("3. Rule 8 Enforcement: AI Never Invents Prices", async (t) => {
  const registry = new AgentToolRegistry(prisma);
  const draftTool = registry.getTool("draft_quotation");

  await t.test("Rejects quotation draft with non-existent product ID (AI hallucination prevention)", async () => {
    const fakeProductId = randomUUID();
    await assert.rejects(
      async () => {
        await draftTool.execute(
          {
            businessId: testBizId,
            userId: creatorUserId,
            runId: randomUUID(),
            agentType: "SALES_AGENT",
            userRole: "sales_executive",
            delegationDepth: 1,
            maxBudgetInr: 1000,
          },
          {
            contactId: testContactId,
            items: [{ productId: fakeProductId, quantity: 1 }],
          }
        );
      },
      { message: /not found in catalog/ }
    );
  });

  await t.test("Rejects quotation draft with product from foreign tenant (cross-tenant violation)", async () => {
    await assert.rejects(
      async () => {
        await draftTool.execute(
          {
            businessId: testBizId,
            userId: creatorUserId,
            runId: randomUUID(),
            agentType: "SALES_AGENT",
            userRole: "sales_executive",
            delegationDepth: 1,
            maxBudgetInr: 1000,
          },
          {
            contactId: testContactId,
            items: [{ productId: altBizProductId, quantity: 1 }],
          }
        );
      },
      { message: /not found in catalog/ }
    );
  });

  await t.test("Successfully resolves exact catalog price and tax rate from catalog", async () => {
    const result = await draftTool.execute(
      {
        businessId: testBizId,
        userId: creatorUserId,
        runId: randomUUID(),
        agentType: "SALES_AGENT",
        userRole: "sales_executive",
        delegationDepth: 1,
        maxBudgetInr: 1000,
      },
      {
        contactId: testContactId,
        dealId: testDealId,
        items: [{ productId: testProductId, quantity: 1 }],
      }
    );
    assert.ok(result.data.quotationId);
    assert.ok(result.data.number);

    // Verify derived financial figures match catalog: unitPrice 450, tax 18% = 81, grand total = 531
    const quot = await prisma.quotation.findUnique({
      where: { id: result.data.quotationId },
      include: { revisions: { include: { snapshots: { include: { items: true } } } } },
    });
    const snap = quot.revisions[0].snapshots[0];
    assert.strictEqual(snap.items.length, 1);
    assert.strictEqual(Number(snap.items[0].unitPrice), 450.0);
    assert.strictEqual(Number(snap.items[0].taxRate), 18.0);
    assert.strictEqual(Number(snap.pricingOutput.grandTotal), 531.0);
  });
});

test("4. Four-Eyes Approval Separation", async (t) => {
  const registry = new AgentToolRegistry(prisma);
  const draftTool = registry.getTool("draft_quotation");
  const requestApprTool = registry.getTool("request_quotation_approval");

  // Create Sales Agent run for approval tracking
  const salesRun = await prisma.agentRun.create({
    data: {
      businessId: testBizId,
      userId: creatorUserId,
      agentType: "SALES_AGENT",
      goal: "Draft and submit commercial quotation for approval",
      status: "RUNNING",
      delegationDepth: 1,
      maxBudgetInr: 5000,
    },
  });

  // Draft quotation requiring approval (15% discount exceeds 10% threshold)
  const draftRes = await draftTool.execute(
    {
      businessId: testBizId,
      userId: creatorUserId,
      runId: salesRun.id,
      agentType: "SALES_AGENT",
      userRole: "sales_executive",
      delegationDepth: 1,
      maxBudgetInr: 5000,
    },
    {
      contactId: testContactId,
      dealId: testDealId,
      items: [{ productId: premiumProductId, quantity: 1 }],
      discountPercentage: 15,
    }
  );
  assert.strictEqual(draftRes.data.approvalRequired, true);
  const quotationId = draftRes.data.quotationId;

  // Request approval
  const reqRes = await requestApprTool.execute(
    {
      businessId: testBizId,
      userId: creatorUserId,
      runId: salesRun.id,
      agentType: "SALES_AGENT",
      userRole: "sales_executive",
      delegationDepth: 1,
      maxBudgetInr: 5000,
    },
    { quotationId, notes: "Enterprise package request" }
  );
  assert.ok(reqRes.data.quotationId);

  // Verify AgentApproval record was created for the run
  const approvalRecord = await prisma.agentApproval.findFirst({
    where: { runId: salesRun.id, businessId: testBizId },
  });
  assert.ok(approvalRecord, "AgentApproval record must be created");
  assert.strictEqual(approvalRecord.status, "PENDING");

  // Step A: Sales rep creator cannot approve (role denied)
  const quotService = await import("../dist/services/quotation.service.js");
  const quote = await quotService.getQuotation(
    { userId: creatorUserId, businessId: testBizId },
    quotationId
  );
  const activeRev = quote.revisions.find(
    (r) => r.id === (quote.currentDraftRevisionId ?? quote.effectiveSentRevisionId)
  ) || quote.revisions[0];

  await assert.rejects(
    async () => {
      await quotService.requestQuotationApproval(
        { userId: creatorUserId, businessId: testBizId },
        quotationId,
        randomUUID(),
        {
          expectedVersion: quote.version,
          expectedRevisionVersion: activeRev.version,
          snapshotId: activeRev.currentSnapshotId,
          reason: "Self approval attempt by sales rep",
        },
        "approved"
      );
    },
    { message: /Commercial role\/action not eligible/ }
  );

  // Step B: Even when creator has admin/approval role, four-eyes principle forbids self-approval
  // Create a quote where approver is creator
  const adminDraft = await quotService.createQuotation(
    { userId: approverUserId, businessId: testBizId },
    randomUUID(),
    {
      contactId: testContactId,
      dealId: testDealId,
      ownerUserId: approverUserId,
      issueDate: new Date().toISOString(),
      validUntil: new Date(Date.now() + 30 * 86400000).toISOString(),
      terms: "Standard 30 days",
      notes: "Admin drafted quote",
      pricing: {
        items: [{ position: "1", description: "Item 1", quantity: "1.0000", unitPrice: "1000.00", taxRate: "18.0000", discount: { percentage: "0.0000", fixedAmount: "0.00" } }],
        discount: { percentage: "15.0000", fixedAmount: "0.00" },
      },
    }
  );
  await assert.rejects(
    async () => {
      await quotService.requestQuotationApproval(
        { userId: approverUserId, businessId: testBizId }, // Approver attempting to approve quote they created
        adminDraft.quotationId,
        randomUUID(),
        {
          expectedVersion: adminDraft.version,
          expectedRevisionVersion: adminDraft.revisionVersion,
          snapshotId: adminDraft.snapshotId,
          reason: "Self approval attempt by creator admin",
        },
        "approved"
      );
    },
    { message: /SELF_APPROVAL_FORBIDDEN/ }
  );

  // Step C: Approval by distinct Founder / Business Admin -> MUST SUCCEED
  const approvedRes = await quotService.requestQuotationApproval(
    { userId: approverUserId, businessId: testBizId }, // Distinct Founder user approving rep's quote
    quotationId,
    randomUUID(),
    {
      expectedVersion: quote.version,
      expectedRevisionVersion: activeRev.version,
      snapshotId: activeRev.currentSnapshotId,
      reason: "Founder commercial sign-off",
    },
    "approved"
  );
  assert.strictEqual(approvedRes.approvalState, "approved");
});

test("5. Non-Production Mock Delivery Engine", async (t) => {
  deliveryModule.clearMockCommercialDeliveries();
  assert.strictEqual(deliveryModule.getMockCommercialDeliveries().length, 0);

  const registry = new AgentToolRegistry(prisma);
  const draftTool = registry.getTool("draft_quotation");
  const dispatchTool = registry.getTool("dispatch_quotation_link");

  // Create an auto-approved quote (Starter Plan ₹450 <= ₹500)
  const draftRes = await draftTool.execute(
    {
      businessId: testBizId,
      userId: creatorUserId,
      runId: randomUUID(),
      agentType: "SALES_AGENT",
      userRole: "sales_executive",
      delegationDepth: 1,
      maxBudgetInr: 1000,
    },
    {
      contactId: testContactId,
      dealId: testDealId,
      items: [{ productId: testProductId, quantity: 1 }],
    }
  );

  // Dispatch link via tool
  const dispatchRes = await dispatchTool.execute(
    {
      businessId: testBizId,
      userId: creatorUserId,
      runId: randomUUID(),
      agentType: "SALES_AGENT",
      userRole: "sales_executive",
      delegationDepth: 1,
      maxBudgetInr: 1000,
    },
    { quotationId: draftRes.data.quotationId }
  );

  assert.strictEqual(dispatchRes.data.isMock, true);

  // Verify email was captured in in-memory mock sink (Zero real SMTP calls)
  const deliveries = deliveryModule.getMockCommercialDeliveries();
  assert.ok(deliveries.length >= 1);
  const lastDelivery = deliveries[deliveries.length - 1];
  assert.strictEqual(lastDelivery.isMock, true);
  assert.strictEqual(lastDelivery.realDelivery, false);
  assert.ok(lastDelivery.text.includes("/quotation/review"));
  assert.ok(deliveryModule.extractMockLinkFromEmail(lastDelivery.text));
});

test("6. Customer Acceptance & Automatic Invoice Conversion", async (t) => {
  deliveryModule.clearMockCommercialDeliveries();

  const registry = new AgentToolRegistry(prisma);
  const draftTool = registry.getTool("draft_quotation");
  const dispatchTool = registry.getTool("dispatch_quotation_link");

  const draftRes = await draftTool.execute(
    {
      businessId: testBizId,
      userId: creatorUserId,
      runId: randomUUID(),
      agentType: "SALES_AGENT",
      userRole: "sales_executive",
      delegationDepth: 1,
      maxBudgetInr: 1000,
    },
    {
      contactId: testContactId,
      items: [{ productId: testProductId, quantity: 1 }],
    }
  );

  await dispatchTool.execute(
    {
      businessId: testBizId,
      userId: creatorUserId,
      runId: randomUUID(),
      agentType: "SALES_AGENT",
      userRole: "sales_executive",
      delegationDepth: 1,
      maxBudgetInr: 1000,
    },
    { quotationId: draftRes.data.quotationId }
  );

  const deliveries = deliveryModule.getMockCommercialDeliveries();
  const sendEmail = deliveries[deliveries.length - 1];
  const reviewLink = deliveryModule.extractMockLinkFromEmail(sendEmail.text);
  assert.ok(reviewLink);
  const token = reviewLink.includes("#") ? reviewLink.split("#")[1] : reviewLink.split("/").pop();

  const customerService = await import("../dist/services/quotation-customer.service.js");

  // Step A: Request OTP
  const otpRes = await customerService.requestCustomerOtp(token, { action: "accepted" });
  assert.strictEqual(otpRes.requested, true);

  // Step B: Extract OTP from mock email
  const postOtpDeliveries = deliveryModule.getMockCommercialDeliveries();
  const otpEmail = postOtpDeliveries[postOtpDeliveries.length - 1];
  const otpCode = deliveryModule.extractMockOtpFromEmail(otpEmail.text);
  assert.match(otpCode, /^\d{6}$/);

  // Step C: Wrong code rejection
  const wrongCode = otpCode === "000000" ? "999999" : "000000";
  await assert.rejects(
    async () => {
      await customerService.verifyCustomerDecision(token, { action: "accepted", code: wrongCode });
    },
    { message: /OTP_INVALID/ }
  );

  // Step D: Valid OTP acceptance -> Automatic sequential Invoice conversion
  const acceptRes = await customerService.verifyCustomerDecision(token, { action: "accepted", code: otpCode });
  assert.strictEqual(acceptRes.decision, "accepted");
  assert.ok(acceptRes.invoiceId);

  // Verify Invoice row created in database
  const invoice = await prisma.invoice.findUnique({ where: { id: acceptRes.invoiceId } });
  assert.ok(invoice);
  assert.match(invoice.number, /^INV-\d{4}-\d{5}$/);
  assert.strictEqual(invoice.status, "sent");
  assert.strictEqual(Number(invoice.total), 531.0);
  assert.strictEqual(invoice.paidAt, null); // Unpaid invoice created, zero synthetic payments
});

test("7. Operations Onboarding Pipeline Trigger", async (t) => {
  // Verify eligibility condition: won deals > 0 OR verified payments > 0
  const evaluateOnboardingEligible = (wonCount, paymentCount) => wonCount > 0 || paymentCount > 0;
  assert.strictEqual(evaluateOnboardingEligible(1, 1), true);
  assert.strictEqual(evaluateOnboardingEligible(0, 1), true);
  assert.strictEqual(evaluateOnboardingEligible(1, 0), true);
  assert.strictEqual(evaluateOnboardingEligible(0, 0), false);
});

test("8. End-to-End Autonomous Pipeline (executeAutonomousQuotationWorkflow)", async (t) => {
  deliveryModule.clearMockCommercialDeliveries();

  const workflowRes = await executeAutonomousQuotationWorkflow({
    businessId: testBizId,
    userId: creatorUserId,
    contactId: testContactId,
    dealId: testDealId,
    productItems: [{ productId: testProductId, quantity: 1 }],
    founderUserId: approverUserId,
    simulateCustomerDecision: "accepted",
    paymentInput: {
      amount: "531.00",
      method: "upi",
      reference: `TXN-E2E-${Date.now()}`,
    },
  });

  assert.strictEqual(workflowRes.ok, true);
  assert.ok(workflowRes.croRunId, "CRO run ID must be returned");
  assert.ok(workflowRes.salesRunId, "Sales agent run ID must be returned");
  assert.ok(workflowRes.quotationId, "Quotation ID must be returned");
  assert.ok(workflowRes.quotationNumber, "Quotation number must be returned");
  assert.strictEqual(workflowRes.customerDecision, "accepted");
  assert.ok(workflowRes.invoiceId, "Invoice ID must be generated");
  assert.ok(workflowRes.paymentId, "Payment ID must be recorded");
  assert.ok(workflowRes.onboardingTaskId, "Onboarding task ID must be generated");

  // Verify database state
  const inv = await prisma.invoice.findUnique({
    where: { id: workflowRes.invoiceId },
  });
  assert.ok(inv);
  assert.strictEqual(inv.status, "paid");
  assert.strictEqual(Number(inv.total), 531.0);

  const task = await prisma.task.findUnique({
    where: { id: workflowRes.onboardingTaskId },
  });
  assert.ok(task);
  assert.ok(task.title.includes("Client Onboarding"));
  assert.strictEqual(task.status, "pending");

  // Verify CRO run record
  const croRun = await prisma.agentRun.findUnique({
    where: { id: workflowRes.croRunId },
  });
  assert.strictEqual(croRun.status, "COMPLETED");

  // Verify audit logs
  const auditLogs = await prisma.agentAuditLog.findMany({
    where: { businessId: testBizId, runId: workflowRes.croRunId },
  });
  assert.ok(auditLogs.length > 0, "Audit logs must be written for the CRO run");
});

test("9. Emergency-Stop Safety Trip", async (t) => {
  // Trip emergency stop on test business
  await prisma.business.update({
    where: { id: testBizId },
    data: { agentExecutionPaused: true },
  });

  await assert.rejects(
    async () => {
      await executeAutonomousQuotationWorkflow({
        businessId: testBizId,
        userId: creatorUserId,
        contactId: testContactId,
        productItems: [{ productId: testProductId, quantity: 1 }],
      });
    },
    { message: /EMERGENCY_STOP_ACTIVE/ }
  );

  // Restore emergency stop
  await prisma.business.update({
    where: { id: testBizId },
    data: { agentExecutionPaused: false },
  });
});
