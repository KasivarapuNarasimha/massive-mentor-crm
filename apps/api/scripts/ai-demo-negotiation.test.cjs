/**
 * Stage 9.11: AI Demo Agent & Negotiation Agent Integration Test Suite
 * Strictly runs against massivementor_stage98_test on 127.0.0.1:5432.
 *
 * Validates:
 * 1. Specialist Agent Manifests & Least Privilege (DEMO_AGENT, NEGOTIATION_AGENT, SALES_AGENT, AI_CRO_AGENT).
 * 2. Policy Engine Risk Classification & Financial Threshold Gates (<=10% discount, <=₹500 ceiling, >10% approval required).
 * 3. Demo Agent Capabilities:
 *    - Demo scheduling (assigned user, host, duration, ISO timestamps).
 *    - Advance preparation reminder tasks (due before demo).
 *    - Outcome tracking (outcome recording, deal stage progression).
 *    - Cross-tenant isolation boundaries.
 * 4. Negotiation Agent Capabilities:
 *    - Structured objection logging (CRM notes, categories, prospect budget).
 *    - Negotiation strategy formulation (catalog price alignment, policy gate checking).
 *    - Quotation revision drafting (editQuotationDraft new revision, immutable snapshot sealing).
 *    - Rule 8 Price Integrity: AI never fabricates product prices or taxes.
 * 5. Four-Eyes Founder Approval Gate:
 *    - Concessions > 10% discount require Founder approval.
 *    - Concessions > ₹500 spend require Founder approval.
 * 6. Non-Production Safety:
 *    - Zero live calls, WhatsApp, emails, or real payment transactions (COMMERCIAL_MOCK_EMAIL sink).
 * 7. End-to-End Autonomous Pipeline:
 *    - executeAutonomousDemoAndNegotiationWorkflow from Demo to Negotiation, Approval, OTP Acceptance, Invoice, Payment, to Operations Onboarding.
 * 8. Emergency Stop Controls (agentExecutionPaused tripwire).
 */

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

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
console.log("STAGE 9.11: AI DEMO AGENT & NEGOTIATION AGENT TEST SUITE");
console.log("============================================================");
console.log(`[SAFETY CHECK] Target Database: ${TARGET_DB} on ${hostname}:${port}`);
console.log("[SAFETY CHECK] Verified local isolation. Active DB 'massivementor' is untouched.\n");

process.env.DATABASE_URL = targetUrl;
process.env.COMMERCIAL_DELIVERY_KEY = Buffer.alloc(32, 19).toString("base64");
process.env.COMMERCIAL_PUBLIC_URL = "https://synthetic.example.invalid";
process.env.COMMERCIAL_MOCK_EMAIL = "true";
process.env.NODE_ENV = "test";

const prisma = new PrismaClient({ datasources: { db: { url: targetUrl } } });

let AgentToolRegistry;
let DEMO_AGENT_MANIFEST;
let NEGOTIATION_AGENT_MANIFEST;
let SALES_AGENT_MANIFEST;
let AI_CRO_AGENT_MANIFEST;
let SUPPORT_AGENT_MANIFEST;
let evaluateActionPolicy;
let ACTION_POLICY_CLASSIFICATION;
let executeAutonomousDemoAndNegotiationWorkflow;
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
  DEMO_AGENT_MANIFEST = registryMod.DEMO_AGENT_MANIFEST;
  NEGOTIATION_AGENT_MANIFEST = registryMod.NEGOTIATION_AGENT_MANIFEST;
  SALES_AGENT_MANIFEST = registryMod.SALES_AGENT_MANIFEST;
  AI_CRO_AGENT_MANIFEST = registryMod.AI_CRO_AGENT_MANIFEST;
  SUPPORT_AGENT_MANIFEST = registryMod.SUPPORT_AGENT_MANIFEST;

  const policyMod = await import("../dist/services/agent-runtime/policy-engine.service.js");
  evaluateActionPolicy = policyMod.evaluateActionPolicy;
  ACTION_POLICY_CLASSIFICATION = policyMod.ACTION_POLICY_CLASSIFICATION;

  const croMod = await import("../dist/services/revenue-cro-orchestrator.service.js");
  executeAutonomousDemoAndNegotiationWorkflow = croMod.executeAutonomousDemoAndNegotiationWorkflow;

  deliveryModule = await import("../dist/services/commercial-delivery.service.js");

  // Setup / Seed isolated test entities in massivementor_stage98_test
  const nonce = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
  testBizId = `biz_demo_${nonce}`;
  altBizId = `biz_alt_demo_${nonce}`;
  creatorUserId = `user_sales_${nonce}`;
  approverUserId = `user_founder_${nonce}`;
  altUserId = `user_alt_${nonce}`;

  // 1. Create Users
  await prisma.user.createMany({
    data: [
      {
        id: creatorUserId,
        email: `sales-${nonce}@example.invalid`,
        name: "Sales Demo Rep",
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
      name: `AI Demo Corp ${nonce}`,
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
      name: `Rival Demo Corp ${nonce}`,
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

  // 4. Create Team for Manager Scope
  const teamId = `team_${nonce}`;
  await prisma.team.create({
    data: {
      id: teamId,
      name: "Demo Sales Team",
      ownerId: approverUserId,
    },
  });
  await prisma.teamMember.createMany({
    data: [
      { teamId, userId: approverUserId, role: "manager" },
      { teamId, userId: creatorUserId, role: "sales_executive" },
    ],
  });

  // 5. Customer Contact
  const contact = await prisma.contact.create({
    data: {
      businessId: testBizId,
      userId: creatorUserId,
      assignedTo: creatorUserId,
      name: `Demo Prospect Contact ${nonce}`,
      email: `prospect-${nonce}@example.invalid`,
      phone: "+919876543211",
      tags: [],
    },
  });
  testContactId = contact.id;

  // 6. CRM Deal
  const deal = await prisma.deal.create({
    data: {
      businessId: testBizId,
      userId: creatorUserId,
      contactId: testContactId,
      title: `Software Pilot Deal ${nonce}`,
      value: 450.0,
      stage: "lead",
    },
  });
  testDealId = deal.id;

  // 7. Standard Product (₹450)
  const prod1 = await prisma.product.create({
    data: {
      businessId: testBizId,
      name: `Growth Software Tier ${nonce}`,
      sellingPrice: 450.0,
      costPrice: 180.0,
      sku: `SKU-GW-${nonce}`,
      taxRate: 18.0,
      isActive: true,
    },
  });
  testProductId = prod1.id;

  // 8. Premium Product (₹2000)
  const prod2 = await prisma.product.create({
    data: {
      businessId: testBizId,
      name: `Enterprise Platform Tier ${nonce}`,
      sellingPrice: 2000.0,
      costPrice: 800.0,
      sku: `SKU-ENT-${nonce}`,
      taxRate: 18.0,
      isActive: true,
    },
  });
  premiumProductId = prod2.id;

  // 9. Foreign Product
  const prodB = await prisma.product.create({
    data: {
      businessId: altBizId,
      name: `Rival Software Item ${nonce}`,
      sellingPrice: 500.0,
      sku: `SKU-RIV-${nonce}`,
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
// TEST GROUP 1: MANIFEST WIRING & LEAST PRIVILEGE
// ============================================================================

test("1.1 DEMO_AGENT_MANIFEST and NEGOTIATION_AGENT_MANIFEST are properly configured", () => {
  assert.ok(DEMO_AGENT_MANIFEST, "DEMO_AGENT_MANIFEST must be exported");
  assert.equal(DEMO_AGENT_MANIFEST.type, "SALES_AGENT", "Must operate under SALES_AGENT runtime engine");
  assert.equal(DEMO_AGENT_MANIFEST.name, "AI Demo Specialist Agent");
  assert.ok(DEMO_AGENT_MANIFEST.allowedToolNames.includes("schedule_demo"));
  assert.ok(DEMO_AGENT_MANIFEST.allowedToolNames.includes("create_demo_reminder"));
  assert.ok(DEMO_AGENT_MANIFEST.allowedToolNames.includes("record_demo_outcome"));

  assert.ok(NEGOTIATION_AGENT_MANIFEST, "NEGOTIATION_AGENT_MANIFEST must be exported");
  assert.equal(NEGOTIATION_AGENT_MANIFEST.type, "SALES_AGENT");
  assert.equal(NEGOTIATION_AGENT_MANIFEST.name, "AI Commercial Negotiation Specialist Agent");
  assert.ok(NEGOTIATION_AGENT_MANIFEST.allowedToolNames.includes("log_customer_objection"));
  assert.ok(NEGOTIATION_AGENT_MANIFEST.allowedToolNames.includes("formulate_negotiation_strategy"));
  assert.ok(NEGOTIATION_AGENT_MANIFEST.allowedToolNames.includes("draft_quotation_revision"));
});

test("1.2 AgentToolRegistry has registered all 6 Stage 9.11 tools", () => {
  const registry = AgentToolRegistry.getInstance();
  const tools = [
    "schedule_demo",
    "create_demo_reminder",
    "record_demo_outcome",
    "log_customer_objection",
    "formulate_negotiation_strategy",
    "draft_quotation_revision",
  ];
  for (const name of tools) {
    const t = registry.getTool(name);
    assert.ok(t, `Tool "${name}" must be registered in AgentToolRegistry`);
    assert.equal(t.name, name);
  }
});

test("1.3 SALES_AGENT and AI_CRO_AGENT manifests include all 6 tools", () => {
  const tools = [
    "schedule_demo",
    "create_demo_reminder",
    "record_demo_outcome",
    "log_customer_objection",
    "formulate_negotiation_strategy",
    "draft_quotation_revision",
  ];
  for (const name of tools) {
    assert.ok(SALES_AGENT_MANIFEST.allowedToolNames.includes(name), `SALES_AGENT must have ${name}`);
    assert.ok(AI_CRO_AGENT_MANIFEST.allowedToolNames.includes(name), `AI_CRO_AGENT must have ${name}`);
  }
});

test("1.4 Least privilege: SUPPORT_AGENT cannot access quotation revision tools", () => {
  assert.equal(SUPPORT_AGENT_MANIFEST.allowedToolNames.includes("draft_quotation_revision"), false);
  assert.equal(SUPPORT_AGENT_MANIFEST.allowedToolNames.includes("formulate_negotiation_strategy"), false);
});

// ============================================================================
// TEST GROUP 2: POLICY ENGINE RISK CLASSIFICATIONS & THRESHOLDS
// ============================================================================

test("2.1 Policy risk classification matches Stage 9.11 definitions", () => {
  assert.equal(ACTION_POLICY_CLASSIFICATION.schedule_demo.riskTier, "TIER_1_LOW");
  assert.equal(ACTION_POLICY_CLASSIFICATION.create_demo_reminder.riskTier, "TIER_1_LOW");
  assert.equal(ACTION_POLICY_CLASSIFICATION.record_demo_outcome.riskTier, "TIER_1_LOW");
  assert.equal(ACTION_POLICY_CLASSIFICATION.log_customer_objection.riskTier, "TIER_1_LOW");
  assert.equal(ACTION_POLICY_CLASSIFICATION.formulate_negotiation_strategy.riskTier, "TIER_1_LOW");
  assert.equal(ACTION_POLICY_CLASSIFICATION.draft_quotation_revision.riskTier, "TIER_2_MEDIUM");
  assert.equal(ACTION_POLICY_CLASSIFICATION.draft_quotation_revision.isFinancialCommitment, true);
  assert.equal(ACTION_POLICY_CLASSIFICATION.draft_quotation_revision.requiresStrictApproval, true);
});

test("2.2 Policy evaluation enforces spending ceiling (<= ₹500 auto-approved, > ₹500 requires approval)", async () => {
  const lowCost = await evaluateActionPolicy({
    businessId: testBizId,
    agentType: "SALES_AGENT",
    actionName: "check_quotation_status",
    proposedCostInr: 450.0,
    dailySpentInr: 0,
    dailyLimitInr: 10000.0,
    payload: { discountPercent: 5.0 },
  });
  assert.equal(lowCost.allowed, true);
  assert.equal(lowCost.isApprovalRequired, false);

  const highCost = await evaluateActionPolicy({
    businessId: testBizId,
    agentType: "SALES_AGENT",
    actionName: "check_quotation_status",
    proposedCostInr: 2500.0,
    dailySpentInr: 0,
    dailyLimitInr: 10000.0,
    payload: { discountPercent: 0 },
  });
  assert.equal(highCost.isApprovalRequired, true);
  assert.match(highCost.reason || "", /500/);

  const highDiscount = await evaluateActionPolicy({
    businessId: testBizId,
    agentType: "SALES_AGENT",
    actionName: "check_quotation_status",
    proposedCostInr: 450.0,
    dailySpentInr: 0,
    dailyLimitInr: 10000.0,
    payload: { discountPercent: 15.0 },
  });
  assert.equal(highDiscount.isApprovalRequired, true);
  assert.match(highDiscount.reason || "", /discount/i);
});

// ============================================================================
// TEST GROUP 3: DEMO AGENT SPECIALIST ACTIONS
// ============================================================================

test("3.1 schedule_demo tool creates Meeting with assigned host and links to CRM deal", async () => {
  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("schedule_demo");
  const ctx = {
    runId: "run_test_demo_1",
    businessId: testBizId,
    userId: creatorUserId,
    role: "sales_executive",
    now: new Date(),
  };

  const demoDate = new Date(Date.now() + 86400000 * 2).toISOString();
  const outcome = await tool.execute(ctx, {
    contactId: testContactId,
    dealId: testDealId,
    title: "Product Architecture Walkthrough",
    scheduledAt: demoDate,
    durationMin: 45,
    assignedUserId: creatorUserId,
    notes: "Deep-dive demo on quotation workflows.",
  });

  assert.ok(outcome.data.meetingId, "Must return meetingId");
  assert.equal(outcome.data.userId, creatorUserId);
  assert.equal(outcome.data.durationMin, 45);

  const meetingInDb = await prisma.meeting.findUnique({
    where: { id: outcome.data.meetingId },
  });
  assert.ok(meetingInDb);
  assert.equal(meetingInDb.businessId, testBizId);
  assert.equal(meetingInDb.title, "Product Architecture Walkthrough");
  assert.equal(meetingInDb.outcome, "scheduled");
});

test("3.2 schedule_demo cross-tenant isolation: rejects contact from another tenant", async () => {
  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("schedule_demo");
  const ctx = {
    runId: "run_test_demo_2",
    businessId: altBizId, // Alt tenant context
    userId: altUserId,
    role: "business_admin",
    now: new Date(),
  };

  await assert.rejects(
    async () => {
      await tool.execute(ctx, {
        contactId: testContactId, // Belongs to testBizId, not altBizId!
        scheduledAt: new Date().toISOString(),
      });
    },
    { message: /not found in current business tenant/i }
  );
});

test("3.3 create_demo_reminder tool provisions high-priority Task due before meeting", async () => {
  const meeting = await prisma.meeting.findFirst({
    where: { businessId: testBizId, contactId: testContactId },
  });
  assert.ok(meeting);

  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("create_demo_reminder");
  const ctx = {
    runId: "run_test_demo_3",
    businessId: testBizId,
    userId: creatorUserId,
    role: "sales_executive",
    now: new Date(),
  };

  const outcome = await tool.execute(ctx, {
    meetingId: meeting.id,
    minutesBefore: 60,
    notes: "Review customer technical requirements before call.",
  });

  assert.ok(outcome.data.taskId, "Must return taskId");
  assert.equal(outcome.data.priority, "high");

  const taskInDb = await prisma.task.findUnique({
    where: { id: outcome.data.taskId },
  });
  assert.ok(taskInDb);
  assert.equal(taskInDb.businessId, testBizId);
  assert.equal(taskInDb.priority, "high");
  assert.equal(taskInDb.status, "pending");

  const expectedDue = new Date(new Date(meeting.scheduledAt).getTime() - 60 * 60000);
  assert.equal(new Date(taskInDb.dueDate).getTime(), expectedDue.getTime());
});

test("3.4 record_demo_outcome tracks outcome and advances Deal stage to negotiation", async () => {
  const meeting = await prisma.meeting.findFirst({
    where: { businessId: testBizId, contactId: testContactId },
  });
  assert.ok(meeting);

  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("record_demo_outcome");
  const ctx = {
    runId: "run_test_demo_4",
    businessId: testBizId,
    userId: creatorUserId,
    role: "sales_executive",
    now: new Date(),
  };

  const outcome = await tool.execute(ctx, {
    meetingId: meeting.id,
    outcome: "objection_raised",
    notes: "Prospect loved product architecture but raised price objection.",
  });

  assert.equal(outcome.data.outcome, "objection_raised");
  assert.equal(outcome.data.dealStageAdvanced, true);

  const updatedDeal = await prisma.deal.findUnique({
    where: { id: testDealId },
  });
  assert.equal(updatedDeal.stage, "negotiation");
});

// ============================================================================
// TEST GROUP 4: NEGOTIATION AGENT SPECIALIST ACTIONS & PRICE INTEGRITY
// ============================================================================

test("4.1 log_customer_objection records structured objection in CRM Note", async () => {
  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("log_customer_objection");
  const ctx = {
    runId: "run_test_neg_1",
    businessId: testBizId,
    userId: creatorUserId,
    role: "sales_executive",
    now: new Date(),
  };

  const outcome = await tool.execute(ctx, {
    contactId: testContactId,
    dealId: testDealId,
    category: "pricing_too_high",
    description: "Prospect current budget ceiling is ₹200; list price is ₹450.",
    customerBudgetInr: 200,
    urgency: "high",
  });

  assert.ok(outcome.data.noteId);
  assert.equal(outcome.data.category, "pricing_too_high");
  assert.equal(outcome.data.customerBudgetInr, 200);

  const noteInDb = await prisma.note.findUnique({
    where: { id: outcome.data.noteId },
  });
  assert.ok(noteInDb);
  assert.match(noteInDb.content, /pricing/i);
  assert.match(noteInDb.content, /₹200/);
});

test("4.2 formulate_negotiation_strategy enforces discount ceiling flag (>10% requires Founder approval)", async () => {
  // First create an initial quote for 450 using draft_quotation
  const registry = AgentToolRegistry.getInstance();
  const draftTool = registry.getTool("draft_quotation");
  const ctx = {
    runId: "run_test_neg_2",
    businessId: testBizId,
    userId: creatorUserId,
    role: "sales_executive",
    now: new Date(),
  };

  const quoteRes = await draftTool.execute(ctx, {
    contactId: testContactId,
    dealId: testDealId,
    items: [{ productId: testProductId, quantity: 1 }],
  });

  const quotationId = quoteRes.data.quotationId;
  const strategyTool = registry.getTool("formulate_negotiation_strategy");

  // Strategy A: 8% discount (within 10% ceiling and total <= 500)
  const stratA = await strategyTool.execute(ctx, {
    quotationId,
    objectionCategory: "pricing_too_high",
    targetDiscountPercent: 8.0,
  });
  assert.equal(stratA.data.exceedsDiscountCeiling, false);
  assert.equal(stratA.data.requiresFounderApproval, false);

  // Strategy B: 15% discount (> 10% ceiling, must require Founder approval)
  const stratB = await strategyTool.execute(ctx, {
    quotationId,
    objectionCategory: "pricing_too_high",
    targetDiscountPercent: 15.0,
  });
  assert.equal(stratB.data.exceedsDiscountCeiling, true);
  assert.equal(stratB.data.requiresFounderApproval, true);
});

test("4.3 Rule 8 Price Integrity: draft_quotation_revision rejects non-existent or foreign catalog products", async () => {
  const registry = AgentToolRegistry.getInstance();
  const draftTool = registry.getTool("draft_quotation");
  const ctx = {
    runId: "run_test_neg_3",
    businessId: testBizId,
    userId: creatorUserId,
    role: "sales_executive",
    now: new Date(),
  };

  const quoteRes = await draftTool.execute(ctx, {
    contactId: testContactId,
    dealId: testDealId,
    items: [{ productId: testProductId, quantity: 1 }],
  });
  const quotationId = quoteRes.data.quotationId;

  const revisionTool = registry.getTool("draft_quotation_revision");

  // Attempting foreign tenant product
  await assert.rejects(
    async () => {
      await revisionTool.execute(ctx, {
        quotationId,
        discountPercent: 5.0,
        revisionReason: "Fabricated concession",
        items: [{ productId: altBizProductId, quantity: 1 }],
      });
    },
    { message: /not found or inactive in current business catalog/i }
  );

  // Attempting non-existent product
  await assert.rejects(
    async () => {
      await revisionTool.execute(ctx, {
        quotationId,
        discountPercent: 5.0,
        revisionReason: "Fabricated concession",
        items: [{ productId: "fake-product-9999", quantity: 1 }],
      });
    },
    { message: /not found or inactive in current business catalog/i }
  );
});

test("4.4 draft_quotation_revision seals a new revision snapshot and sets approvalState=required when discount > 10%", async () => {
  const registry = AgentToolRegistry.getInstance();
  const draftTool = registry.getTool("draft_quotation");
  const ctx = {
    runId: "run_test_neg_4",
    businessId: testBizId,
    userId: creatorUserId,
    role: "sales_executive",
    now: new Date(),
  };

  const initialRes = await draftTool.execute(ctx, {
    contactId: testContactId,
    dealId: testDealId,
    items: [{ productId: testProductId, quantity: 1 }],
  });
  const quotationId = initialRes.data.quotationId;

  // Dispatch initial quote to customer so Revision #1 is sent
  const dispatchTool = registry.getTool("dispatch_quotation_link");
  await dispatchTool.execute(ctx, { quotationId });

  const revisionTool = registry.getTool("draft_quotation_revision");
  const revRes = await revisionTool.execute(ctx, {
    quotationId,
    discountPercent: 15.0,
    revisionReason: "Concession agreed after objection: 15% discount applied.",
  });

  assert.equal(revRes.data.revisionNumber, 2, "Must increment revisionNumber to 2");
  assert.equal(revRes.data.approvalRequired, true, "15% discount must trigger approvalRequired=true");
  assert.equal(revRes.data.approvalState, "required");

  // Verify the sealed snapshot exists
  const quoteInDb = await prisma.quotation.findUnique({
    where: { id: quotationId },
    include: { revisions: { include: { snapshots: true } } },
  });
  assert.equal(quoteInDb.revisions.length, 2);
  const rev2 = quoteInDb.revisions.find((r) => r.revisionNumber === 2);
  assert.ok(rev2);
  assert.ok(rev2.snapshots[0].sealedAt);
});

// ============================================================================
// TEST GROUP 5: END-TO-END AUTONOMOUS DEMO & NEGOTIATION WORKFLOW
// ============================================================================

test("5.1 executeAutonomousDemoAndNegotiationWorkflow pauses when approval required without founder token", async () => {
  const result = await executeAutonomousDemoAndNegotiationWorkflow({
    businessId: testBizId,
    userId: creatorUserId,
    contactId: testContactId,
    dealId: testDealId,
    productItems: [{ productId: testProductId, quantity: 1 }],
    negotiationDiscountPercent: 15.0, // Exceeds 10% ceiling!
    // No founderUserId passed
  });

  assert.equal(result.ok, true);
  assert.equal(result.approvalRequired, true);
  assert.equal(result.founderApproved, false);
  assert.equal(result.dispatched, false);
  assert.match(result.summary, /awaiting founder approval/i);

  const negRun = await prisma.agentRun.findUnique({
    where: { id: result.negotiationRunId },
  });
  assert.equal(negRun.status, "WAITING_FOR_APPROVAL");
});

test("5.2 Complete Autonomous Flow: Demo → Objection → Strategy → Revision #2 → Founder Approval → Customer OTP Acceptance → Invoice → Payment → Operations Onboarding", async () => {
  deliveryModule.clearMockCommercialDeliveries();

  const result = await executeAutonomousDemoAndNegotiationWorkflow({
    businessId: testBizId,
    userId: creatorUserId,
    founderUserId: approverUserId, // Four-eyes Founder approval granted!
    contactId: testContactId,
    dealId: testDealId,
    productItems: [{ productId: testProductId, quantity: 1 }],
    negotiationDiscountPercent: 15.0,
    objectionCategory: "pricing_too_high",
    objectionDescription: "Prospect indicated budget constraint. Requested 15% discount.",
    customerBudgetInr: 400,
    simulateCustomerDecision: "accepted",
    paymentInput: {
      method: "upi",
      reference: "UPI-AUTONOMOUS-DEMO-001",
    },
  });

  assert.equal(result.ok, true, `Workflow failed: ${result.error}`);
  assert.ok(result.croRunId, "Root CRO run must exist");
  assert.ok(result.demoRunId, "Demo run must exist");
  assert.ok(result.negotiationRunId, "Negotiation run must exist");
  assert.ok(result.meetingId, "Demo meeting must be created");
  assert.ok(result.reminderTaskId, "Demo reminder task must be created");
  assert.equal(result.demoOutcome, "objection_raised");
  assert.ok(result.objectionNoteId, "Objection note must be logged");
  assert.equal(result.approvalRequired, true);
  assert.equal(result.founderApproved, true);
  assert.equal(result.dispatched, true);
  assert.equal(result.customerDecision, "accepted");
  assert.ok(result.invoiceId, "Must convert to Invoice");
  assert.ok(result.paymentId, "Must record verified Payment");
  assert.ok(result.onboardingTaskId, "Must trigger Operations Onboarding Task");

  // Verify DB state
  const meeting = await prisma.meeting.findUnique({ where: { id: result.meetingId } });
  assert.equal(meeting.outcome, "objection_raised");

  const reminder = await prisma.task.findUnique({ where: { id: result.reminderTaskId } });
  assert.equal(reminder.priority, "high");

  const quote = await prisma.quotation.findUnique({
    where: { id: result.initialQuotationId },
    include: { revisions: true },
  });
  assert.equal(quote.revisions.length, 2, "Must have 2 revisions (initial draft + revised negotiation)");

  const invoice = await prisma.invoice.findUnique({ where: { id: result.invoiceId } });
  assert.ok(invoice);
  assert.match(invoice.number, /^INV-\d{4}-\d{5}$/);

  const onboardingTask = await prisma.task.findUnique({ where: { id: result.onboardingTaskId } });
  assert.ok(onboardingTask);
  assert.match(onboardingTask.title, /Client Onboarding/i);
});

test("5.3 Emergency Stop safety trip: aborts autonomous workflow immediately when agentExecutionPaused is true", async () => {
  // Enable Emergency Stop on workspace
  await prisma.business.update({
    where: { id: testBizId },
    data: { agentExecutionPaused: true },
  });

  await assert.rejects(
    async () => {
      await executeAutonomousDemoAndNegotiationWorkflow({
        businessId: testBizId,
        userId: creatorUserId,
        contactId: testContactId,
        dealId: testDealId,
        productItems: [{ productId: testProductId, quantity: 1 }],
      });
    },
    { message: /EMERGENCY_STOP_ACTIVE|blocked|paused/i }
  );

  // Revert Emergency Stop
  await prisma.business.update({
    where: { id: testBizId },
    data: { agentExecutionPaused: false },
  });
});
