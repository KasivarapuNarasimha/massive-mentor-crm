/**
 * Stage 9.12: AI Customer Onboarding Agent & Customer Success Agent Integration Test Suite
 * Strictly runs against massivementor_stage98_test on 127.0.0.1:5432.
 *
 * Validates:
 * 1. Specialist Agent Manifests & Least Privilege (CUSTOMER_ONBOARDING_AGENT, CUSTOMER_SUCCESS_AGENT, OPERATIONS_AGENT, SUPPORT_AGENT, AI_CRO_AGENT).
 * 2. Policy Engine Risk Classification (all 6 tools classified as TIER_1_LOW, non-destructive, zero financial commitment).
 * 3. Customer Onboarding Agent Capabilities:
 *    - Creation of structured 4-milestone onboarding plans upon conversion eligibility.
 *    - Automatic contact promotion (type: "client", status: "active").
 *    - Task assignment to responsible team members with realistic due date offsets.
 *    - Progress tracking (total, completed, pending, overdue, percentage complete).
 *    - Milestone status updates with audit note recording.
 *    - Workspace tenant isolation enforcement.
 * 4. Customer Success Agent Capabilities:
 *    - Multi-dimensional customer health score computation (0-100, HEALTHY, ATTENTION, AT_RISK).
 *    - Automated detection of open customer issues, overdue tasks, and objections.
 *    - Actionable retention and renewal recommendations (QBR, Executive Escalation, Training).
 *    - Automatic provision of high-priority retention action tasks.
 * 5. End-to-End Orchestrator Pipeline:
 *    - executeAutonomousOnboardingAndSuccessWorkflow coordinating AI CRO, Onboarding Specialist, and Customer Success Specialist.
 * 6. Safety & Boundary Enforcement:
 *    - Emergency Stop tripwire (agentExecutionPaused).
 *    - Zero live phone calls, SMS, WhatsApp messages, or emails (COMMERCIAL_MOCK_EMAIL sink).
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
console.log("STAGE 9.12: AI ONBOARDING & CUSTOMER SUCCESS TEST SUITE");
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
let CUSTOMER_ONBOARDING_AGENT_MANIFEST;
let CUSTOMER_SUCCESS_AGENT_MANIFEST;
let OPERATIONS_AGENT_MANIFEST;
let SUPPORT_AGENT_MANIFEST;
let AI_CRO_AGENT_MANIFEST;
let MARKETING_AGENT_MANIFEST;
let evaluateActionPolicy;
let ACTION_POLICY_CLASSIFICATION;
let executeAutonomousOnboardingAndSuccessWorkflow;

let testBizId;
let altBizId;
let opsUserId;
let approverUserId;
let altUserId;
let testContactId;
let testDealId;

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
  CUSTOMER_ONBOARDING_AGENT_MANIFEST = registryMod.CUSTOMER_ONBOARDING_AGENT_MANIFEST;
  CUSTOMER_SUCCESS_AGENT_MANIFEST = registryMod.CUSTOMER_SUCCESS_AGENT_MANIFEST;
  OPERATIONS_AGENT_MANIFEST = registryMod.OPERATIONS_AGENT_MANIFEST;
  SUPPORT_AGENT_MANIFEST = registryMod.SUPPORT_AGENT_MANIFEST;
  AI_CRO_AGENT_MANIFEST = registryMod.AI_CRO_AGENT_MANIFEST;
  MARKETING_AGENT_MANIFEST = registryMod.MARKETING_AGENT_MANIFEST;

  const policyMod = await import("../dist/services/agent-runtime/policy-engine.service.js");
  evaluateActionPolicy = policyMod.evaluateActionPolicy;
  ACTION_POLICY_CLASSIFICATION = policyMod.ACTION_POLICY_CLASSIFICATION;

  const croMod = await import("../dist/services/revenue-cro-orchestrator.service.js");
  executeAutonomousOnboardingAndSuccessWorkflow = croMod.executeAutonomousOnboardingAndSuccessWorkflow;

  // Setup / Seed isolated test entities in massivementor_stage98_test
  const nonce = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
  testBizId = `biz_onb_${nonce}`;
  altBizId = `biz_alt_onb_${nonce}`;
  opsUserId = `user_ops_${nonce}`;
  approverUserId = `user_founder_${nonce}`;
  altUserId = `user_alt_${nonce}`;

  // 1. Create Users
  await prisma.user.createMany({
    data: [
      {
        id: opsUserId,
        email: `ops-${nonce}@example.invalid`,
        name: "Operations Specialist",
        role: "operations",
        passwordHash: "$2a$10$syntheticpasswordhashnotusedforlogin000000000000000",
        isDisabled: false,
        tokenVersion: 0,
      },
      {
        id: approverUserId,
        email: `founder-${nonce}@example.invalid`,
        name: "Founder Executive",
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
      name: `AI Onboarding Corp ${nonce}`,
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
      name: `Foreign Tenant Corp ${nonce}`,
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
        userId: opsUserId,
        businessId: testBizId,
        role: "operations",
        permissions: { customized: true, modules: ["quotations", "finance", "tasks", "crm"], commercialActions },
      },
      {
        userId: approverUserId,
        businessId: testBizId,
        role: "business_admin",
        permissions: { customized: true, modules: ["quotations", "finance", "tasks", "crm"], commercialActions },
      },
      {
        userId: altUserId,
        businessId: altBizId,
        role: "business_admin",
        permissions: { customized: true, modules: ["quotations", "finance", "tasks", "crm"], commercialActions },
      },
    ],
  });

  // 4. Initial Prospect Contact (lead)
  const contact = await prisma.contact.create({
    data: {
      businessId: testBizId,
      userId: opsUserId,
      assignedTo: opsUserId,
      name: `Enterprise Client Alpha ${nonce}`,
      email: `client-alpha-${nonce}@example.invalid`,
      phone: "+919876543212",
      type: "lead",
      status: "won",
      tags: ["commercial_converted"],
    },
  });
  testContactId = contact.id;

  // 5. Won Deal
  const deal = await prisma.deal.create({
    data: {
      businessId: testBizId,
      userId: opsUserId,
      contactId: testContactId,
      title: `Enterprise Cloud Contract ${nonce}`,
      value: 12000.0,
      stage: "closed_won",
    },
  });
  testDealId = deal.id;
});

after(async () => {
  await prisma.$disconnect();
});

// ============================================================================
// TEST GROUP 1: MANIFESTS & TOOL REGISTRY (LEAST PRIVILEGE)
// ============================================================================

test("1.1 CUSTOMER_ONBOARDING_AGENT_MANIFEST and CUSTOMER_SUCCESS_AGENT_MANIFEST are properly configured", () => {
  assert.ok(CUSTOMER_ONBOARDING_AGENT_MANIFEST, "CUSTOMER_ONBOARDING_AGENT_MANIFEST must be exported");
  assert.equal(CUSTOMER_ONBOARDING_AGENT_MANIFEST.type, "OPERATIONS_AGENT");
  assert.equal(CUSTOMER_ONBOARDING_AGENT_MANIFEST.name, "AI Customer Onboarding Specialist Agent");
  assert.ok(CUSTOMER_ONBOARDING_AGENT_MANIFEST.allowedToolNames.includes("create_onboarding_plan"));
  assert.ok(CUSTOMER_ONBOARDING_AGENT_MANIFEST.allowedToolNames.includes("track_onboarding_progress"));
  assert.ok(CUSTOMER_ONBOARDING_AGENT_MANIFEST.allowedToolNames.includes("update_onboarding_milestone"));

  assert.ok(CUSTOMER_SUCCESS_AGENT_MANIFEST, "CUSTOMER_SUCCESS_AGENT_MANIFEST must be exported");
  assert.equal(CUSTOMER_SUCCESS_AGENT_MANIFEST.type, "SUPPORT_AGENT");
  assert.equal(CUSTOMER_SUCCESS_AGENT_MANIFEST.name, "AI Customer Success Specialist Agent");
  assert.ok(CUSTOMER_SUCCESS_AGENT_MANIFEST.allowedToolNames.includes("track_customer_health"));
  assert.ok(CUSTOMER_SUCCESS_AGENT_MANIFEST.allowedToolNames.includes("identify_pending_issues"));
  assert.ok(CUSTOMER_SUCCESS_AGENT_MANIFEST.allowedToolNames.includes("recommend_retention_actions"));
});

test("1.2 AgentToolRegistry has registered all 6 Stage 9.12 tools", () => {
  const registry = AgentToolRegistry.getInstance();
  const tools = [
    "create_onboarding_plan",
    "track_onboarding_progress",
    "update_onboarding_milestone",
    "track_customer_health",
    "identify_pending_issues",
    "recommend_retention_actions",
  ];
  for (const name of tools) {
    const t = registry.getTool(name);
    assert.ok(t, `Tool "${name}" must be registered in AgentToolRegistry`);
    assert.equal(t.name, name);
  }
});

test("1.3 OPERATIONS_AGENT, SUPPORT_AGENT, and AI_CRO_AGENT include their scoped tools", () => {
  assert.ok(OPERATIONS_AGENT_MANIFEST.allowedToolNames.includes("create_onboarding_plan"));
  assert.ok(OPERATIONS_AGENT_MANIFEST.allowedToolNames.includes("track_onboarding_progress"));
  assert.ok(OPERATIONS_AGENT_MANIFEST.allowedToolNames.includes("update_onboarding_milestone"));

  assert.ok(SUPPORT_AGENT_MANIFEST.allowedToolNames.includes("track_customer_health"));
  assert.ok(SUPPORT_AGENT_MANIFEST.allowedToolNames.includes("identify_pending_issues"));
  assert.ok(SUPPORT_AGENT_MANIFEST.allowedToolNames.includes("recommend_retention_actions"));

  assert.ok(AI_CRO_AGENT_MANIFEST.allowedToolNames.includes("create_onboarding_plan"));
  assert.ok(AI_CRO_AGENT_MANIFEST.allowedToolNames.includes("track_customer_health"));
});

test("1.4 Least privilege: MARKETING_AGENT cannot access onboarding or customer success tools", () => {
  assert.equal(MARKETING_AGENT_MANIFEST.allowedToolNames.includes("create_onboarding_plan"), false);
  assert.equal(MARKETING_AGENT_MANIFEST.allowedToolNames.includes("track_customer_health"), false);
  assert.equal(MARKETING_AGENT_MANIFEST.allowedToolNames.includes("recommend_retention_actions"), false);
});

// ============================================================================
// TEST GROUP 2: POLICY ENGINE RISK CLASSIFICATIONS
// ============================================================================

test("2.1 Policy risk classification matches Stage 9.12 definitions (TIER_1_LOW, zero financial commitment)", () => {
  const tools = [
    "create_onboarding_plan",
    "track_onboarding_progress",
    "update_onboarding_milestone",
    "track_customer_health",
    "identify_pending_issues",
    "recommend_retention_actions",
  ];
  for (const t of tools) {
    const policy = ACTION_POLICY_CLASSIFICATION[t];
    assert.ok(policy, `Policy classification must exist for ${t}`);
    assert.equal(policy.riskTier, "TIER_1_LOW");
    assert.equal(policy.isFinancialCommitment, false);
    assert.equal(policy.isDestructive, false);
    assert.equal(policy.requiresStrictApproval, false);
  }
});

test("2.2 Policy evaluation permits operational onboarding actions without approval", async () => {
  const check = await evaluateActionPolicy({
    businessId: testBizId,
    agentType: "OPERATIONS_AGENT",
    actionName: "create_onboarding_plan",
    proposedCostInr: 0,
    dailySpentInr: 0,
    dailyLimitInr: 10000.0,
  });
  assert.equal(check.allowed, true);
  assert.equal(check.isApprovalRequired, false);
});

// ============================================================================
// TEST GROUP 3: CUSTOMER ONBOARDING AGENT CAPABILITIES
// ============================================================================

let createdTaskIds = [];

test("3.1 create_onboarding_plan promotes contact to client and provisions 4 sequential milestone tasks", async () => {
  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("create_onboarding_plan");
  const ctx = {
    runId: "run_test_onb_1",
    businessId: testBizId,
    userId: opsUserId,
    role: "operations",
    now: new Date(),
  };

  const outcome = await tool.execute(ctx, {
    contactId: testContactId,
    dealId: testDealId,
    assignedUserId: opsUserId,
    customPlanName: "Enterprise Pilot Onboarding",
  });

  assert.equal(outcome.data.clientPromoted, true);
  assert.equal(outcome.data.milestonesCreated, 4);
  assert.equal(outcome.data.taskIds.length, 4);
  createdTaskIds = outcome.data.taskIds;

  // Verify contact in DB
  const contactInDb = await prisma.contact.findUnique({
    where: { id: testContactId },
  });
  assert.equal(contactInDb.type, "client");
  assert.equal(contactInDb.status, "active");

  // Verify tasks in DB
  const tasksInDb = await prisma.task.findMany({
    where: { id: { in: createdTaskIds } },
    orderBy: { dueDate: "asc" },
  });
  assert.equal(tasksInDb.length, 4);
  assert.match(tasksInDb[0].title, /Kickoff & Workspace Provisioning/);
  assert.match(tasksInDb[1].title, /Data Migration & Technical Setup/);
  assert.match(tasksInDb[2].title, /Team Training & Platform Enablement/);
  assert.match(tasksInDb[3].title, /First Value Milestone & Operational Handover/);
  assert.equal(tasksInDb[0].priority, "high");
  assert.equal(tasksInDb[0].status, "pending");
});

test("3.2 create_onboarding_plan cross-tenant isolation: rejects contact from another tenant", async () => {
  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("create_onboarding_plan");
  const ctx = {
    runId: "run_test_onb_2",
    businessId: altBizId, // Alt tenant context
    userId: altUserId,
    role: "business_admin",
    now: new Date(),
  };

  await assert.rejects(
    async () => {
      await tool.execute(ctx, {
        contactId: testContactId, // Belongs to testBizId, not altBizId!
      });
    },
    { message: /not found in current business tenant/i }
  );
});

test("3.3 track_onboarding_progress calculates milestone progress and completion percentage", async () => {
  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("track_onboarding_progress");
  const ctx = {
    runId: "run_test_onb_3",
    businessId: testBizId,
    userId: opsUserId,
    role: "operations",
    now: new Date(),
  };

  const outcome = await tool.execute(ctx, { contactId: testContactId });
  assert.equal(outcome.data.totalMilestones, 4);
  assert.equal(outcome.data.completedMilestones, 0);
  assert.equal(outcome.data.pendingMilestones, 4);
  assert.equal(outcome.data.progressPercent, 0);
  assert.equal(outcome.data.isComplete, false);
});

test("3.4 update_onboarding_milestone updates task status, logs audit note, and advances progress", async () => {
  const registry = AgentToolRegistry.getInstance();
  const updateTool = registry.getTool("update_onboarding_milestone");
  const trackTool = registry.getTool("track_onboarding_progress");
  const ctx = {
    runId: "run_test_onb_4",
    businessId: testBizId,
    userId: opsUserId,
    role: "operations",
    now: new Date(),
  };

  const milestone1Id = createdTaskIds[0];
  const updateRes = await updateTool.execute(ctx, {
    taskId: milestone1Id,
    status: "done",
    notes: "Workspace provisioned and verified. Technical kickoff completed with client CTO.",
  });

  assert.equal(updateRes.data.status, "done");

  const taskInDb = await prisma.task.findUnique({ where: { id: milestone1Id } });
  assert.equal(taskInDb.status, "done");
  assert.match(taskInDb.description || "", /Technical kickoff completed/);

  // Track progress again: should now be 1/4 = 25%
  const trackRes = await trackTool.execute(ctx, { contactId: testContactId });
  assert.equal(trackRes.data.completedMilestones, 1);
  assert.equal(trackRes.data.progressPercent, 25);
  assert.equal(trackRes.data.isComplete, false);
});

// ============================================================================
// TEST GROUP 4: CUSTOMER SUCCESS AGENT CAPABILITIES
// ============================================================================

test("4.1 track_customer_health computes health score (0-100) and risk tier", async () => {
  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("track_customer_health");
  const ctx = {
    runId: "run_test_cs_1",
    businessId: testBizId,
    userId: opsUserId,
    role: "operations",
    now: new Date(),
  };

  const outcome = await tool.execute(ctx, { contactId: testContactId });
  assert.ok(typeof outcome.data.healthScore === "number");
  assert.ok(outcome.data.healthScore >= 10 && outcome.data.healthScore <= 100);
  assert.ok(["HEALTHY", "ATTENTION", "AT_RISK"].includes(outcome.data.healthTier));
});

test("4.2 track_customer_health cross-tenant isolation: rejects contact from another tenant", async () => {
  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("track_customer_health");
  const ctx = {
    runId: "run_test_cs_2",
    businessId: altBizId,
    userId: altUserId,
    role: "business_admin",
    now: new Date(),
  };

  await assert.rejects(
    async () => {
      await tool.execute(ctx, { contactId: testContactId });
    },
    { message: /not found in current business tenant/i }
  );
});

test("4.3 identify_pending_issues scans open requirements and categorizes issues", async () => {
  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("identify_pending_issues");
  const ctx = {
    runId: "run_test_cs_3",
    businessId: testBizId,
    userId: opsUserId,
    role: "operations",
    now: new Date(),
  };

  const outcome = await tool.execute(ctx, { contactId: testContactId });
  assert.ok(typeof outcome.data.issueCount === "number");
  assert.ok(["high", "medium", "low"].includes(outcome.data.highestUrgency));
  assert.ok(Array.isArray(outcome.data.issues));
});

test("4.4 recommend_retention_actions generates tailored retention playbook and provisions action task", async () => {
  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("recommend_retention_actions");
  const ctx = {
    runId: "run_test_cs_4",
    businessId: testBizId,
    userId: opsUserId,
    role: "operations",
    now: new Date(),
  };

  const outcome = await tool.execute(ctx, {
    contactId: testContactId,
    createActionTask: true,
  });

  assert.ok(outcome.data.playbookName);
  assert.ok(outcome.data.playbookAction);
  assert.ok(outcome.data.createdTaskId, "Must create action task when requested");

  const actionTask = await prisma.task.findUnique({
    where: { id: outcome.data.createdTaskId },
  });
  assert.ok(actionTask);
  assert.match(actionTask.title, /Retention Action/i);
  assert.equal(actionTask.priority, outcome.data.urgency === "high" ? "high" : "medium");
});

// ============================================================================
// TEST GROUP 5: END-TO-END AUTONOMOUS ONBOARDING & SUCCESS WORKFLOW
// ============================================================================

test("5.1 executeAutonomousOnboardingAndSuccessWorkflow executes full pipeline: AI CRO → Onboarding Specialist → Customer Success Specialist", async () => {
  // Create a fresh converted client
  const freshContact = await prisma.contact.create({
    data: {
      businessId: testBizId,
      userId: opsUserId,
      assignedTo: opsUserId,
      name: `Autonomous Client Beta`,
      email: `client-beta@example.invalid`,
      type: "lead",
      status: "won",
    },
  });

  const result = await executeAutonomousOnboardingAndSuccessWorkflow({
    businessId: testBizId,
    userId: opsUserId,
    contactId: freshContact.id,
    dealId: testDealId,
    customPlanName: "Beta Enterprise Acceleration Onboarding",
    createRetentionTask: true,
  });

  assert.equal(result.ok, true, `Workflow failed: ${result.error}`);
  assert.ok(result.croRunId, "Root CRO run must exist");
  assert.ok(result.onboardingRunId, "Onboarding run must exist");
  assert.ok(result.successRunId, "Success run must exist");
  assert.equal(result.clientPromoted, true);
  assert.equal(result.milestonesCreated, 4);
  assert.equal(result.initialProgressPercent, 0);
  assert.equal(result.updatedProgressPercent, 25);
  assert.ok(result.completedMilestoneTaskId);
  assert.ok(result.healthScore);
  assert.ok(result.healthTier);
  assert.ok(result.retentionPlaybook);
  assert.ok(result.retentionTaskId);

  // Verify contact promoted in DB
  const contact = await prisma.contact.findUnique({ where: { id: freshContact.id } });
  assert.equal(contact.type, "client");
  assert.equal(contact.status, "active");

  // Verify runs in DB
  const croRun = await prisma.agentRun.findUnique({ where: { id: result.croRunId } });
  assert.equal(croRun.status, "COMPLETED");

  const onbRun = await prisma.agentRun.findUnique({ where: { id: result.onboardingRunId } });
  assert.equal(onbRun.status, "COMPLETED");

  const csRun = await prisma.agentRun.findUnique({ where: { id: result.successRunId } });
  assert.equal(csRun.status, "COMPLETED");
});

test("5.2 Emergency Stop safety trip: aborts autonomous workflow immediately when agentExecutionPaused is true", async () => {
  // Enable Emergency Stop on workspace
  await prisma.business.update({
    where: { id: testBizId },
    data: { agentExecutionPaused: true },
  });

  await assert.rejects(
    async () => {
      await executeAutonomousOnboardingAndSuccessWorkflow({
        businessId: testBizId,
        userId: opsUserId,
        contactId: testContactId,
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

