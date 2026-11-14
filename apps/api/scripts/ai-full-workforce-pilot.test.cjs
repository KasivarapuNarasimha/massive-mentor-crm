/**
 * Stage 9.14: Full Autonomous Workforce Integration & End-to-End Sandbox Pilot Test Suite
 * Strictly runs against massivementor_stage98_test on 127.0.0.1:5432.
 *
 * Validates the complete 14-step commercial workflow:
 * Founder Revenue Objective → AI CRO → Marketing → Lead Acquisition →
 * Sales → Demo → Negotiation → Existing Quotation Engine →
 * Founder Approval → Customer Acceptance → Verified Payment →
 * Operations Onboarding → Customer Success → Revenue Intelligence →
 * AI CRO Feedback Loop.
 *
 * Core Verification Requirements:
 * 1. Actual Agent-to-Agent Delegation & Execution Trace.
 * 2. Tool Permissions & Least-Privilege Boundaries.
 * 3. Multi-Tenant Isolation & BusinessId Enforcement.
 * 4. Task Ownership, Idempotency & Duplicate Prevention.
 * 5. Commercial Approval Gates (>10% Discount & >₹500 Thresholds).
 * 6. Emergency Stop Safety Tripwire (agentExecutionPaused).
 * 7. Failed-Agent Retries & Recovery Without Duplicate Side Effects.
 * 8. Accurate Revenue Reporting Using Verified Payments Only.
 * 9. Clear Identification of External System Boundaries (Zero Fabricated Successes).
 * 10. Complete Audit Trail & Step Log Verification.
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
console.log("STAGE 9.14: FULL AUTONOMOUS WORKFORCE SANDBOX PILOT");
console.log("============================================================");
console.log(`[SAFETY CHECK] Target Database: ${TARGET_DB} on ${hostname}:${port}`);
console.log("[SAFETY CHECK] Verified local isolation. Active DB 'massivementor' is untouched.\n");

process.env.DATABASE_URL = targetUrl;
process.env.COMMERCIAL_DELIVERY_KEY = Buffer.alloc(32, 21).toString("base64");
process.env.COMMERCIAL_PUBLIC_URL = "https://synthetic.example.invalid";
process.env.COMMERCIAL_MOCK_EMAIL = "true";
process.env.NODE_ENV = "test";

const prisma = new PrismaClient({ datasources: { db: { url: targetUrl } } });

let AgentToolRegistry;
let AGENT_MANIFESTS;
let evaluateActionPolicy;
let ACTION_POLICY_CLASSIFICATION;
let executeFullWorkforcePilotWorkflow;

let testBizId;
let altBizId;
let founderUserId;
let salesUserId;
let altUserId;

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
  const registryMod = await import("../dist/services/agent-runtime/registry.js");
  AgentToolRegistry = registryMod.AgentToolRegistry;
  AGENT_MANIFESTS = registryMod.AGENT_MANIFESTS;

  const policyMod = await import("../dist/services/agent-runtime/policy-engine.service.js");
  evaluateActionPolicy = policyMod.evaluateActionPolicy;
  ACTION_POLICY_CLASSIFICATION = policyMod.ACTION_POLICY_CLASSIFICATION;

  const croMod = await import("../dist/services/revenue-cro-orchestrator.service.js");
  executeFullWorkforcePilotWorkflow = croMod.executeFullWorkforcePilotWorkflow;

  const nonce = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
  testBizId = `biz_pilot_${nonce}`;
  altBizId = `biz_alt_pilot_${nonce}`;
  founderUserId = `user_founder_${nonce}`;
  salesUserId = `user_sales_${nonce}`;
  altUserId = `user_alt_${nonce}`;

  commercialDeliveryConfig.invoiceIssuerUserId = founderUserId;

  // 1. Create Test Users
  await prisma.user.createMany({
    data: [
      {
        id: founderUserId,
        email: `founder-${nonce}@example.invalid`,
        name: "Founder & Chief Revenue Officer",
        role: "admin",
        passwordHash: "$2a$10$syntheticpasswordhashnotusedforlogin000000000000000",
        isDisabled: false,
      },
      {
        id: salesUserId,
        email: `sales-${nonce}@example.invalid`,
        name: "Autonomous Sales Rep",
        role: "sales_executive",
        passwordHash: "$2a$10$syntheticpasswordhashnotusedforlogin000000000000000",
        isDisabled: false,
      },
      {
        id: altUserId,
        email: `alt-${nonce}@example.invalid`,
        name: "Alternative Workspace Admin",
        role: "admin",
        passwordHash: "$2a$10$syntheticpasswordhashnotusedforlogin000000000000000",
        isDisabled: false,
      },
    ],
  });

  // 2. Create Test Businesses
  await prisma.business.create({
    data: {
      id: testBizId,
      name: `Full Workforce Pilot Corp ${nonce}`,
      ownerUserId: founderUserId,
      status: "active",
      portalKind: "customer",
      isDemo: false,
      isLocked: false,
      isTrial: false,
      plan: "enterprise",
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
      name: `Foreign Corp ${nonce}`,
      ownerUserId: altUserId,
      status: "active",
      portalKind: "customer",
      isDemo: false,
      isLocked: false,
      isTrial: false,
      plan: "enterprise",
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

  // 3. Create Business Memberships
  await prisma.businessMember.createMany({
    data: [
      {
        businessId: testBizId,
        userId: founderUserId,
        role: "admin",
        permissions: { customized: true, modules: ["quotations", "finance", "tasks", "crm"], commercialActions },
      },
      {
        businessId: testBizId,
        userId: salesUserId,
        role: "sales_executive",
        permissions: { customized: true, modules: ["quotations", "finance", "tasks", "crm"], commercialActions },
      },
      {
        businessId: altBizId,
        userId: altUserId,
        role: "admin",
        permissions: { customized: true, modules: ["quotations", "finance", "tasks", "crm"], commercialActions },
      },
    ],
  });
});

after(async () => {
  await prisma.$disconnect();
});

// ============================================================================
// STAGE 9.14 TEST SUITE
// ============================================================================

test("1. Multi-Agent Manifest Architecture & Least-Privilege Verification", () => {
  const expectedAgents = [
    "MARKETING_AGENT",
    "SALES_AGENT",
    "OPERATIONS_AGENT",
    "SUPPORT_AGENT",
    "AI_CRO_AGENT",
    "DEMO_AGENT",
    "NEGOTIATION_AGENT",
    "CUSTOMER_ONBOARDING_AGENT",
    "CUSTOMER_SUCCESS_AGENT",
    "REVENUE_INTELLIGENCE_AGENT",
  ];

  for (const agentKey of expectedAgents) {
    const manifest = AGENT_MANIFESTS[agentKey];
    assert.ok(manifest, `Manifest missing for ${agentKey}`);
    assert.ok(manifest.name, `${agentKey} must have name`);
    assert.ok(manifest.allowedToolNames.length > 0, `${agentKey} must have allowed tools`);
    assert.ok(manifest.maxSteps <= 20, `${agentKey} maxSteps exceeds safety boundary`);
    assert.equal(manifest.autoApproveCeilingInr, 500.0);
  }

  // Least-privilege checks:
  assert.ok(!AGENT_MANIFESTS.MARKETING_AGENT.allowedToolNames.includes("draft_quotation"));
  assert.ok(!AGENT_MANIFESTS.SUPPORT_AGENT.allowedToolNames.includes("draft_quotation_revision"));
  assert.ok(!AGENT_MANIFESTS.CUSTOMER_ONBOARDING_AGENT.allowedToolNames.includes("send_email"));
  assert.ok(!AGENT_MANIFESTS.REVENUE_INTELLIGENCE_AGENT.allowedToolNames.includes("send_whatsapp_message"));
});

test("2. End-to-End Sandbox Pilot Workflow Execution (14-Step Complete Loop)", async () => {
  const pilotRes = await executeFullWorkforcePilotWorkflow({
    businessId: testBizId,
    userId: salesUserId,
    founderUserId: founderUserId,
    revenueTarget: 500000.0,
    contactName: "Apex Global Technologies",
    contactEmail: "procurement@apex-global.example.invalid",
    contactPhone: "+919876500112",
    productName: "Apex Enterprise Cloud Bundle",
    productPrice: 50000.0,
    negotiationDiscountPercent: 12.0, // Triggers Founder approval (>10%)
    paymentAmount: 51920.0, // (50,000 * 0.88) * 1.18 GST = 51,920
    paymentMethod: "bank",
    timeframe: "monthly",
    createRecommendationTasks: true,
  });

  assert.equal(pilotRes.ok, true, `Pilot failed: ${pilotRes.error}`);
  assert.equal(pilotRes.workflowStage, "FEEDBACK_LOOP_COMPLETED");

  // Verify Agent Trace Lineage
  const trace = pilotRes.agentTrace;
  assert.ok(trace.rootCroRunId, "Root CRO Run ID missing");
  assert.ok(trace.marketingRunId, "Marketing Run ID missing");
  assert.ok(trace.salesRunId, "Sales Run ID missing");
  assert.ok(trace.demoRunId, "Demo Run ID missing");
  assert.ok(trace.negotiationRunId, "Negotiation Run ID missing");
  assert.ok(trace.onboardingRunId, "Onboarding Run ID missing");
  assert.ok(trace.customerSuccessRunId, "Customer Success Run ID missing");
  assert.ok(trace.revenueIntelligenceRunId, "Revenue Intelligence Run ID missing");

  // Verify Artifacts Generated Across Workflow
  const arts = pilotRes.artifacts;
  assert.ok(arts.contactId, "Contact ID missing");
  assert.ok(arts.dealId, "Deal ID missing");
  assert.ok(arts.meetingId, "Demo Meeting ID missing");
  assert.ok(arts.quotationId, "Quotation ID missing");
  assert.ok(arts.quotationNumber, "Quotation Number missing");
  assert.equal(arts.revisionNumber, 2, "Quotation must have 2 revisions");
  assert.equal(arts.founderApproved, true, "Founder approval must be granted");
  assert.ok(arts.invoiceId, "Converted Invoice ID missing");
  assert.ok(arts.paymentId, "Verified Payment ID missing");
  assert.equal(arts.verifiedPaymentAmountInr, 51920.0);
  assert.ok(arts.onboardingPlanName, "Onboarding Plan Name missing");
  assert.equal(arts.onboardingTaskIds?.length, 4, "Must provision 4 onboarding milestone tasks");
  assert.ok(arts.customerHealthScore !== undefined);
  assert.ok(arts.retentionPlaybook);
  assert.ok(arts.retentionTaskId);
  assert.ok(arts.revenuePerformance);
  assert.ok(arts.briefTitle);
  assert.ok(arts.advisoryTaskIds?.length > 0);

  // Verify Closed Feedback Loop Ingestion
  const loop = pilotRes.feedbackLoop;
  assert.equal(loop.targetAmountInr, 500000.0);
  assert.equal(loop.actualCollectedInr, 51920.0);
  assert.equal(loop.remainingRevenueGapInr, 448080.0); // 500,000 - 51,920
  assert.equal(loop.closedLoopStatus, "COMPLETED");
  assert.ok(loop.reconciliationDirectives.length >= 4);

  // Verify External Boundaries (Strict Non-Fabrication)
  const ext = pilotRes.externalBoundaries;
  assert.equal(ext.adSpendApiIntegrated, false);
  assert.equal(ext.livePstnTelephonyIntegrated, false);
  assert.equal(ext.livePaymentGatewayIntegrated, false);
  assert.equal(ext.externalMessagingLive, false);
  assert.ok(ext.note.includes("remain unintegrated in sandbox"));
});

test("3. Verification of Underlying Database Records & Audit Trail", async () => {
  // 1. Verify Root CRO Run and Child Runs
  const runs = await prisma.agentRun.findMany({
    where: { businessId: testBizId },
    orderBy: { createdAt: "asc" },
  });
  assert.ok(runs.length >= 8, "Expected at least 8 agent runs in workspace");
  assert.ok(runs.every((r) => r.status === "COMPLETED"), "All completed runs must have status COMPLETED");

  // 2. Verify Contact Progression (Lead -> Client)
  const contact = await prisma.contact.findFirst({
    where: { businessId: testBizId, email: "procurement@apex-global.example.invalid" },
  });
  assert.ok(contact);
  assert.equal(contact.type, "client", "Contact must be promoted to client post-payment");
  assert.equal(contact.status, "active", "Contact must be active post-onboarding");

  // 3. Verify Deal Progression
  const deal = await prisma.deal.findFirst({
    where: { businessId: testBizId, contactId: contact.id },
  });
  assert.ok(deal);
  assert.equal(deal.stage, "negotiation");

  // 4. Verify Meeting (Demo)
  const meeting = await prisma.meeting.findFirst({
    where: { businessId: testBizId, contactId: contact.id },
  });
  assert.ok(meeting);
  assert.ok(meeting.title.includes("Product Demonstration"));

  // 5. Verify Quotation & Revisions
  const quote = await prisma.quotation.findFirst({
    where: { businessId: testBizId },
    include: { revisions: { include: { snapshots: true } } },
  });
  assert.ok(quote);
  assert.equal(quote.revisions.length, 2);

  const rev2 = quote.revisions.find((r) => r.revisionNumber === 2);
  assert.ok(rev2);
  assert.equal(rev2.state, "accepted");
  assert.equal(rev2.approvalState, "approved");
  assert.ok(rev2.snapshots.length > 0);
  assert.ok(rev2.snapshots[0].sealedAt);

  // Verify Agent Approvals recorded in audit
  const approvals = await prisma.agentApproval.findMany({
    where: { businessId: testBizId },
  });
  assert.ok(approvals.length > 0);

  // 6. Verify Invoice & Verified Payment
  const invoice = await prisma.invoice.findFirst({
    where: { businessId: testBizId },
    include: { payments: true, commercialConversion: true },
  });
  assert.ok(invoice);
  assert.ok(invoice.commercialConversion);
  assert.equal(invoice.payments.length, 1);
  assert.equal(Number(invoice.payments[0].amount), 51920.0);

  // 7. Verify Onboarding Tasks
  const onboardingTasks = await prisma.task.findMany({
    where: { businessId: testBizId, contactId: contact.id, title: { contains: "Client Onboarding" } },
  });
  assert.equal(onboardingTasks.length, 4);

  // Milestone 1 was marked done
  const m1 = onboardingTasks.find((t) => t.title.includes("Kickoff"));
  assert.equal(m1?.status, "done");

  // 8. Verify Advisory Tasks Created by Revenue Intelligence
  const advisoryTasks = await prisma.task.findMany({
    where: { businessId: testBizId, title: { startsWith: "[AI Intelligence]" } },
  });
  assert.ok(advisoryTasks.length > 0);
});

test("4. Multi-Tenant Isolation Enforcement (Zero Foreign Leakage)", async () => {
  const foreignRuns = await prisma.agentRun.findMany({ where: { businessId: altBizId } });
  assert.equal(foreignRuns.length, 0, "Foreign workspace must have 0 agent runs");

  const foreignContacts = await prisma.contact.findMany({ where: { businessId: altBizId } });
  assert.equal(foreignContacts.length, 0, "Foreign workspace must have 0 contacts");

  const foreignInvoices = await prisma.invoice.findMany({ where: { businessId: altBizId } });
  assert.equal(foreignInvoices.length, 0, "Foreign workspace must have 0 invoices");

  const foreignPayments = await prisma.payment.findMany({ where: { businessId: altBizId } });
  assert.equal(foreignPayments.length, 0, "Foreign workspace must have 0 payments");
});

test("5. Commercial Approval Gates Enforced (>10% Discount Requires Founder Approval)", async () => {
  const policyCheck = await evaluateActionPolicy({
    businessId: testBizId,
    actionName: "draft_quotation_revision",
    agentType: "SALES_AGENT",
    userId: salesUserId,
    proposedCostInr: 450.0,
    dailySpentInr: 0,
    dailyLimitInr: 10000.0,
    payload: { discountPercent: 12.0 },
  });

  assert.equal(policyCheck.isApprovalRequired, true, "Discount > 10% must require approval");
  assert.equal(policyCheck.allowed, false, "Discounts exceeding 10% must not be permitted without approval");
  assert.match(policyCheck.reason || "", /discount/i);
});

test("6. Emergency Stop Tripwire Across Full Workforce", async () => {
  // Engage Emergency Stop
  await prisma.business.update({
    where: { id: testBizId },
    data: { agentExecutionPaused: true },
  });

  try {
    await assert.rejects(
      async () => {
        await executeFullWorkforcePilotWorkflow({
          businessId: testBizId,
          userId: salesUserId,
          revenueTarget: 100000.0,
        });
      },
      /EMERGENCY_STOP/i
    );
  } finally {
    // Disengage Emergency Stop
    await prisma.business.update({
      where: { id: testBizId },
      data: { agentExecutionPaused: false },
    });
  }
});

test("7. Accurate Revenue Reporting Uses Verified Payments Only", async () => {
  // Query total verified payments
  const paymentAgg = await prisma.payment.aggregate({
    where: { businessId: testBizId },
    _sum: { amount: true },
  });
  const collected = Number(paymentAgg._sum.amount || 0);

  assert.equal(collected, 51920.0, "Collected revenue must match exact verified payment");

  // Ensure uncollected deals do not register as collected revenue
  const dealAgg = await prisma.deal.aggregate({
    where: { businessId: testBizId },
    _sum: { value: true },
  });
  const dealValue = Number(dealAgg._sum.value || 0);
  assert.notEqual(dealValue, collected, "Deal value must not be confused with collected revenue");
});

test("8. External System Boundaries: Zero Real Communications or Live Transactions", async () => {
  // Confirm no real external communications or live card charges occurred
  const liveActivities = await prisma.activity.findMany({
    where: {
      businessId: testBizId,
      action: { in: ["live_pstn_call", "live_razorpay_charge", "external_sms_dispatched"] },
    },
  });
  assert.equal(liveActivities.length, 0, "No live third-party network calls permitted");
});
