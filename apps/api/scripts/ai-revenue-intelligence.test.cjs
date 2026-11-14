/**
 * Stage 9.13: AI Revenue Intelligence Agent Integration Test Suite
 * Strictly runs against massivementor_stage98_test on 127.0.0.1:5432.
 *
 * Validates:
 * 1. Agent Manifests & Least Privilege (REVENUE_INTELLIGENCE_AGENT_MANIFEST, AI_CRO_AGENT_MANIFEST).
 * 2. Policy Engine Risk & Category Classification (all 7 tools classified as TIER_1_LOW, insights, non-destructive, zero financial commitment).
 * 3. Revenue Performance Analysis (actuals vs run-rate forecasts, strictly verified payments, zero fabricated revenue).
 * 4. Conversion Funnel Analysis (CRM Lead-to-Client and Commercial Quotation-to-Payment funnels).
 * 5. Sales Team Performance Analysis (reps, won value, win rates, demos, tasks hygiene).
 * 6. Marketing ROI & Attribution Analysis (verified revenue per source, zero fabricated ad spend / CAC).
 * 7. Churn & Customer Retention Analysis (retention rate, churn rate, at-risk accounts detection).
 * 8. Business Bottleneck Detection (stale deals, unaccepted quotes, stalled high-intent leads, value at risk).
 * 9. Executive Brief Dispatch & Advisory Task Creation (non-financial tasks tagged [AI Intelligence]).
 * 10. End-to-End Orchestrator Pipeline (executeAutonomousRevenueIntelligenceWorkflow coordinating AI CRO and Specialist).
 * 11. Multi-Tenant Isolation Enforcement (no cross-workspace data bleed).
 * 12. Safety Controls: Emergency Stop tripwire (agentExecutionPaused) and zero external communications / financial commitments.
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
console.log("STAGE 9.13: AI REVENUE INTELLIGENCE AGENT TEST SUITE");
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
let REVENUE_INTELLIGENCE_AGENT_MANIFEST;
let AI_CRO_AGENT_MANIFEST;
let evaluateActionPolicy;
let ACTION_POLICY_CLASSIFICATION;
let executeAutonomousRevenueIntelligenceWorkflow;

let testBizId;
let altBizId;
let croUserId;
let salesUserId;
let altUserId;
let contactLeadId;
let contactClientId;
let staleDealId;
let activeDealId;
let invoice1Id;
let payment1Id;
let quote1Id;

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
  REVENUE_INTELLIGENCE_AGENT_MANIFEST = registryMod.REVENUE_INTELLIGENCE_AGENT_MANIFEST;
  AI_CRO_AGENT_MANIFEST = registryMod.AI_CRO_AGENT_MANIFEST;

  const policyMod = await import("../dist/services/agent-runtime/policy-engine.service.js");
  evaluateActionPolicy = policyMod.evaluateActionPolicy;
  ACTION_POLICY_CLASSIFICATION = policyMod.ACTION_POLICY_CLASSIFICATION;

  const croMod = await import("../dist/services/revenue-cro-orchestrator.service.js");
  executeAutonomousRevenueIntelligenceWorkflow = croMod.executeAutonomousRevenueIntelligenceWorkflow;

  // Setup / Seed isolated test entities in massivementor_stage98_test
  const nonce = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
  testBizId = `biz_rev_${nonce}`;
  altBizId = `biz_alt_rev_${nonce}`;
  croUserId = `user_cro_${nonce}`;
  salesUserId = `user_sales_${nonce}`;
  altUserId = `user_alt_${nonce}`;

  commercialDeliveryConfig.invoiceIssuerUserId = croUserId;

  // 1. Create Users
  await prisma.user.createMany({
    data: [
      {
        id: croUserId,
        email: `cro-${nonce}@example.invalid`,
        name: "Chief Revenue Officer",
        role: "admin",
        passwordHash: "$2a$10$syntheticpasswordhashnotusedforlogin000000000000000",
        isDisabled: false,
      },
      {
        id: salesUserId,
        email: `sales-${nonce}@example.invalid`,
        name: "Enterprise Sales Rep",
        role: "sales_executive",
        passwordHash: "$2a$10$syntheticpasswordhashnotusedforlogin000000000000000",
        isDisabled: false,
      },
      {
        id: altUserId,
        email: `alt-${nonce}@example.invalid`,
        name: "Alternative Tenant User",
        role: "admin",
        passwordHash: "$2a$10$syntheticpasswordhashnotusedforlogin000000000000000",
        isDisabled: false,
      },
    ],
  });

  // 2. Create Businesses
  await prisma.business.create({
    data: {
      id: testBizId,
      name: `Revenue Intelligence Test Corp ${nonce}`,
      ownerUserId: croUserId,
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
      name: `Alternative Corp ${nonce}`,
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

  // 3. Create Business Memberships
  await prisma.businessMember.createMany({
    data: [
      {
        businessId: testBizId,
        userId: croUserId,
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

  // 4. Seed CRM Contacts (Lead & Client)
  const lead = await prisma.contact.create({
    data: {
      businessId: testBizId,
      userId: croUserId,
      name: "Stalled High-Intent Prospect",
      email: `prospect-${nonce}@example.invalid`,
      phone: "+919876543210",
      type: "lead",
      status: "qualified",
      source: "google_ads",
      aiScore: 92,
      priority: "urgent",
      assignedTo: salesUserId,
      createdAt: new Date(Date.now() - 10 * 86400000),
      lastContactedAt: null, // stalled lead gap
    },
  });
  contactLeadId = lead.id;

  const client = await prisma.contact.create({
    data: {
      businessId: testBizId,
      userId: croUserId,
      name: "Acme Industrial Client",
      email: `acme-${nonce}@example.invalid`,
      phone: "+919876543211",
      type: "client",
      status: "active",
      source: "referral",
      aiScore: 88,
      priority: "high",
      assignedTo: salesUserId,
      createdAt: new Date(Date.now() - 45 * 86400000),
      lastContactedAt: new Date(Date.now() - 35 * 86400000), // inactive > 30 days -> at risk
    },
  });
  contactClientId = client.id;

  // 5. Seed CRM Deals
  const dWon = await prisma.deal.create({
    data: {
      businessId: testBizId,
      userId: salesUserId,
      contactId: contactClientId,
      title: "Acme Enterprise AI Deployment",
      value: 120000.0,
      stage: "closed_won",
    },
  });
  activeDealId = dWon.id;

  const dStale = await prisma.deal.create({
    data: {
      businessId: testBizId,
      userId: salesUserId,
      contactId: contactLeadId,
      title: "Prospect Growth Tier Package",
      value: 45000.0,
      stage: "negotiation",
      updatedAt: new Date(Date.now() - 14 * 86400000), // Stale negotiation deal (> 7 days)
    },
  });
  staleDealId = dStale.id;

  // 6. Seed Meetings & Tasks
  await prisma.meeting.create({
    data: {
      businessId: testBizId,
      userId: salesUserId,
      contactId: contactLeadId,
      dealId: staleDealId,
      title: "Product Architecture Walkthrough Demo",
      scheduledAt: new Date(Date.now() - 2 * 86400000),
      durationMin: 45,
    },
  });

  await prisma.task.create({
    data: {
      businessId: testBizId,
      userId: salesUserId,
      contactId: contactClientId,
      title: "Deliver Q3 Architecture Performance Report",
      priority: "high",
      status: "todo",
      dueDate: new Date(Date.now() - 3 * 86400000), // Overdue high-priority task
    },
  });

  // 7. Seed Invoices and Verified Payments
  const invoice = await prisma.invoice.create({
    data: {
      businessId: testBizId,
      userId: croUserId,
      number: `INV-${nonce}-01`,
      clientName: "Acme Industrial Client",
      contactId: contactClientId,
      amount: 100000.0,
      taxRate: 0.18,
      taxAmount: 18000.0,
      total: 118000.0,
      currency: "INR",
      status: "sent",
      issueDate: new Date(Date.now() - 20 * 86400000),
    },
  });
  invoice1Id = invoice.id;

  const payment = await prisma.payment.create({
    data: {
      businessId: testBizId,
      userId: croUserId,
      invoiceId: invoice.id,
      amount: 60000.0, // Partial verified payment
      method: "bank",
      reference: `UTR-REV-${nonce}-01`,
      paidAt: new Date(Date.now() - 15 * 86400000),
      notes: "First milestone payment via RTGS",
    },
  });
  payment1Id = payment.id;

  // 8. Seed Commercial Product & Quotation via Commercial Tools
  const product = await prisma.product.create({
    data: {
      businessId: testBizId,
      name: "Starter Diagnostic Package",
      sellingPrice: 450.0,
      costPrice: 200.0,
      sku: `SKU-REV-${nonce}`,
      taxRate: 0.18,
      isActive: true,
    },
  });

  const registry = AgentToolRegistry.getInstance();
  const draftTool = registry.getTool("draft_quotation");
  const dispatchTool = registry.getTool("dispatch_quotation_link");

  const draftRes = await draftTool.execute(
    {
      businessId: testBizId,
      userId: salesUserId,
      runId: `run_init_${nonce}`,
      agentType: "SALES_AGENT",
      userRole: "sales_executive",
      delegationDepth: 1,
      maxBudgetInr: 1000,
    },
    {
      contactId: contactLeadId,
      dealId: staleDealId,
      items: [{ productId: product.id, quantity: 1 }],
    }
  );
  quote1Id = draftRes.data.quotationId;

  await dispatchTool.execute(
    {
      businessId: testBizId,
      userId: salesUserId,
      runId: `run_disp_${nonce}`,
      agentType: "SALES_AGENT",
      userRole: "sales_executive",
      delegationDepth: 1,
      maxBudgetInr: 1000,
    },
    { quotationId: quote1Id }
  );

  // Mark revision updatedAt in the past (> 7 days) for stale quotation bottleneck detection
  await prisma.quotationRevision.updateMany({
    where: { quotationId: quote1Id },
    data: { updatedAt: new Date(Date.now() - 12 * 86400000) },
  });
});

after(async () => {
  await prisma.$disconnect();
});

// ============================================================================
// TEST SUITE
// ============================================================================

test("1. Agent Manifests & Least Privilege", () => {
  assert.equal(REVENUE_INTELLIGENCE_AGENT_MANIFEST.type, "AI_CRO_AGENT");
  assert.equal(REVENUE_INTELLIGENCE_AGENT_MANIFEST.maxSteps, 20);
  assert.equal(REVENUE_INTELLIGENCE_AGENT_MANIFEST.autoApproveCeilingInr, 500);

  const reqTools = [
    "analyze_revenue_performance",
    "analyze_conversion_funnel",
    "analyze_sales_team_performance",
    "analyze_marketing_roi",
    "analyze_churn_and_retention",
    "detect_business_bottlenecks",
    "dispatch_revenue_intelligence_brief",
  ];

  for (const t of reqTools) {
    assert.ok(
      REVENUE_INTELLIGENCE_AGENT_MANIFEST.allowedToolNames.includes(t),
      `REVENUE_INTELLIGENCE_AGENT_MANIFEST missing ${t}`
    );
    assert.ok(
      AI_CRO_AGENT_MANIFEST.allowedToolNames.includes(t),
      `AI_CRO_AGENT_MANIFEST missing ${t}`
    );
  }

  // Least privilege check: verify no direct external comms or payment tools
  const forbiddenTools = ["send_email", "send_whatsapp_message", "send_revenue_email_mock", "record_payment"];
  for (const ft of forbiddenTools) {
    assert.ok(
      !REVENUE_INTELLIGENCE_AGENT_MANIFEST.allowedToolNames.includes(ft),
      `Least privilege violation: ${ft} in REVENUE_INTELLIGENCE_AGENT_MANIFEST`
    );
  }
});

test("2. Policy Engine Risk Classification (All 7 Tools Tier 1 Low)", () => {
  const reqTools = [
    "analyze_revenue_performance",
    "analyze_conversion_funnel",
    "analyze_sales_team_performance",
    "analyze_marketing_roi",
    "analyze_churn_and_retention",
    "detect_business_bottlenecks",
    "dispatch_revenue_intelligence_brief",
  ];

  for (const toolName of reqTools) {
    const policy = ACTION_POLICY_CLASSIFICATION[toolName];
    assert.ok(policy, `Missing policy for ${toolName}`);
    assert.equal(policy.category, "insights", `${toolName} category should be insights`);
    assert.equal(policy.riskTier, "TIER_1_LOW", `${toolName} should be TIER_1_LOW`);
    assert.equal(policy.isDestructive, false, `${toolName} should not be destructive`);
    assert.equal(policy.isExternalAction, false, `${toolName} should not be external action`);
    assert.equal(policy.isFinancialCommitment, false, `${toolName} should not be financial commitment`);
    assert.equal(policy.requiresStrictApproval, false, `${toolName} should not require strict approval`);
  }
});

test("3. Tool 1 — analyze_revenue_performance (Actuals vs Run-Rate Forecast)", async () => {
  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("analyze_revenue_performance");
  assert.ok(tool, "analyze_revenue_performance tool missing");

  const ctx = {
    runId: "run_test_rev_1",
    businessId: testBizId,
    userId: croUserId,
    role: "admin",
    now: new Date(),
    stepNumber: 1,
    spentBudgetInr: 0,
    maxBudgetInr: 500,
    currency: "INR",
    killSwitchTriggered: false,
    variables: {},
    commandContext: { userId: croUserId, businessId: testBizId, actionName: "analyze_revenue_performance" },
  };

  const res = await tool.execute(ctx, { timeframe: "monthly" });
  assert.ok(res);
  const data = res.data;

  // Assert actual collected matches verified payment only
  assert.equal(data.actualCollectedRevenueInr, 60000.0);
  assert.equal(data.totalInvoicedRevenueInr, 118000.0);
  assert.equal(data.uncollectedOutstandingInr, 58000.0);
  assert.equal(data.collectionRatePercent, 50.85); // 60000/118000 = 50.85%
  assert.equal(data.verifiedPaymentCount, 1);

  // Assert forecast distinction
  assert.equal(data.forecast.isForecast, true);
  assert.equal(data.forecast.actual, false);
  assert.ok(data.forecast.forecastMonthlyRevenueInr > 0);
  assert.ok(data.historicalDailyRunRateInr > 0);

  // Assert audit guarantees
  assert.equal(data.audit.actualCollectedIsVerified, true);
  assert.equal(data.audit.zeroFabricatedRevenue, true);
  assert.equal(data.audit.onlyVerifiedPaymentsCounted, true);
});

test("4. Tool 1 — Revenue Performance Timeframes (Daily & Weekly Breakdowns)", async () => {
  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("analyze_revenue_performance");

  const ctx = {
    runId: "run_test_rev_2",
    businessId: testBizId,
    userId: croUserId,
    role: "admin",
    now: new Date(),
    stepNumber: 1,
    spentBudgetInr: 0,
    maxBudgetInr: 500,
    currency: "INR",
    killSwitchTriggered: false,
    variables: {},
    commandContext: { userId: croUserId, businessId: testBizId, actionName: "analyze_revenue_performance" },
  };

  const dailyRes = await tool.execute(ctx, { timeframe: "daily" });
  assert.equal(dailyRes.data.timeframe, "daily");
  assert.equal(dailyRes.data.breakdown.length, 7);

  const weeklyRes = await tool.execute(ctx, { timeframe: "weekly" });
  assert.equal(weeklyRes.data.timeframe, "weekly");
  assert.equal(weeklyRes.data.breakdown.length, 4);
});

test("5. Tool 2 — analyze_conversion_funnel (CRM & Quotation-to-Payment)", async () => {
  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("analyze_conversion_funnel");
  assert.ok(tool, "analyze_conversion_funnel tool missing");

  const ctx = {
    runId: "run_test_funnel_1",
    businessId: testBizId,
    userId: croUserId,
    role: "admin",
    now: new Date(),
    stepNumber: 1,
    spentBudgetInr: 0,
    maxBudgetInr: 500,
    currency: "INR",
    killSwitchTriggered: false,
    variables: {},
    commandContext: { userId: croUserId, businessId: testBizId, actionName: "analyze_conversion_funnel" },
  };

  const res = await tool.execute(ctx, {});
  assert.ok(res);
  const data = res.data;

  // CRM Funnel
  assert.equal(data.crmFunnel.totalContacts, 2);
  assert.equal(data.crmFunnel.leadsCount, 1);
  assert.equal(data.crmFunnel.clientsCount, 1);
  assert.equal(data.crmFunnel.leadToClientConversionRatePercent, 50.0);
  assert.equal(data.crmFunnel.totalDeals, 2);
  assert.equal(data.crmFunnel.wonDealsCount, 1);
  assert.equal(data.crmFunnel.dealWinRatePercent, 100.0); // 1 won, 0 lost (1 open in negotiation)

  // Quotation Funnel
  assert.equal(data.commercialQuotationFunnel.quotationsDrafted, 1);
  assert.equal(data.commercialQuotationFunnel.quotationsSent, 1);
  assert.equal(data.commercialQuotationFunnel.quoteDraftToSentPercent, 100.0);
});

test("6. Tool 3 — analyze_sales_team_performance", async () => {
  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("analyze_sales_team_performance");
  assert.ok(tool, "analyze_sales_team_performance tool missing");

  const ctx = {
    runId: "run_test_sales_1",
    businessId: testBizId,
    userId: croUserId,
    role: "admin",
    now: new Date(),
    stepNumber: 1,
    spentBudgetInr: 0,
    maxBudgetInr: 500,
    currency: "INR",
    killSwitchTriggered: false,
    variables: {},
    commandContext: { userId: croUserId, businessId: testBizId, actionName: "analyze_sales_team_performance" },
  };

  const res = await tool.execute(ctx, {});
  assert.ok(res);
  const data = res.data;

  assert.ok(data.repCount >= 1);
  assert.equal(data.totalTeamWonValueInr, 120000.0);
  assert.ok(data.topPerformer);
  assert.equal(data.topPerformer.wonValueInr, 120000.0);

  const rep = data.representatives.find((r) => r.userId === salesUserId);
  assert.ok(rep, "Sales rep metrics found");
  assert.equal(rep.dealsCount, 2);
  assert.equal(rep.dealsWonCount, 1);
  assert.equal(rep.wonValueInr, 120000.0);
  assert.equal(rep.openPipelineValueInr, 45000.0);
  assert.equal(rep.demosScheduledCount, 1);
  assert.equal(rep.tasksOverdueCount, 1);
});

test("7. Tool 4 — analyze_marketing_roi (Strict Zero Fabrication of Ad Spend & CAC)", async () => {
  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("analyze_marketing_roi");
  assert.ok(tool, "analyze_marketing_roi tool missing");

  const ctx = {
    runId: "run_test_mktg_1",
    businessId: testBizId,
    userId: croUserId,
    role: "admin",
    now: new Date(),
    stepNumber: 1,
    spentBudgetInr: 0,
    maxBudgetInr: 500,
    currency: "INR",
    killSwitchTriggered: false,
    variables: {},
    commandContext: { userId: croUserId, businessId: testBizId, actionName: "analyze_marketing_roi" },
  };

  const res = await tool.execute(ctx, {});
  assert.ok(res);
  const data = res.data;

  assert.equal(data.zeroFabricatedMetrics, true);
  assert.equal(data.totalAttributedRevenueInr, 120000.0);

  const gAds = data.sources.find((s) => s.source === "google_ads");
  assert.ok(gAds, "google_ads channel found");
  assert.equal(gAds.leadsCount, 1);
  assert.equal(gAds.adSpendInr, null); // Zero fabrication
  assert.equal(gAds.cacInr, null); // Zero fabrication

  const ref = data.sources.find((s) => s.source === "referral");
  assert.ok(ref, "referral channel found");
  assert.equal(ref.clientsCount, 1);
  assert.equal(ref.wonDealsCount, 1);
  assert.equal(ref.attributedWonRevenueInr, 120000.0);
  assert.equal(ref.adSpendInr, null);
  assert.equal(ref.cacInr, null);
});

test("8. Tool 5 — analyze_churn_and_retention (At-Risk Account Detection)", async () => {
  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("analyze_churn_and_retention");
  assert.ok(tool, "analyze_churn_and_retention tool missing");

  const ctx = {
    runId: "run_test_churn_1",
    businessId: testBizId,
    userId: croUserId,
    role: "admin",
    now: new Date(),
    stepNumber: 1,
    spentBudgetInr: 0,
    maxBudgetInr: 500,
    currency: "INR",
    killSwitchTriggered: false,
    variables: {},
    commandContext: { userId: croUserId, businessId: testBizId, actionName: "analyze_churn_and_retention" },
  };

  const res = await tool.execute(ctx, { thresholdDaysInactive: 30 });
  assert.ok(res);
  const data = res.data;

  assert.equal(data.totalClients, 1);
  assert.equal(data.activeClients, 1);
  assert.equal(data.churnedClients, 0);
  assert.equal(data.retentionRatePercent, 100.0);
  assert.equal(data.churnRatePercent, 0.0);
  assert.equal(data.atRiskAccountCount, 1); // Acme has >30 days inactivity + overdue task

  const atRisk = data.atRiskAccounts[0];
  assert.equal(atRisk.id, contactClientId);
  assert.equal(atRisk.riskTier, "HIGH");
  assert.ok(atRisk.riskReasons.some((r) => r.includes("30 days")));
  assert.ok(atRisk.riskReasons.some((r) => r.includes("overdue task")));
});

test("9. Tool 6 — detect_business_bottlenecks (Value at Risk & Stalled Pipeline)", async () => {
  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("detect_business_bottlenecks");
  assert.ok(tool, "detect_business_bottlenecks tool missing");

  const ctx = {
    runId: "run_test_bottleneck_1",
    businessId: testBizId,
    userId: croUserId,
    role: "admin",
    now: new Date(),
    stepNumber: 1,
    spentBudgetInr: 0,
    maxBudgetInr: 500,
    currency: "INR",
    killSwitchTriggered: false,
    variables: {},
    commandContext: { userId: croUserId, businessId: testBizId, actionName: "detect_business_bottlenecks" },
  };

  const res = await tool.execute(ctx, { staleDaysThreshold: 7 });
  assert.ok(res);
  const data = res.data;

  assert.equal(data.staleDealCount, 1); // Stale negotiation deal
  assert.equal(data.totalValueAtRiskInr, 45000.0);
  assert.equal(data.staleQuotationCount, 1); // Stale sent quotation
  assert.equal(data.stalledHighIntentLeadCount, 1); // Stalled lead gap
  assert.equal(data.overdueTaskCount, 1); // Overdue high-priority task

  assert.equal(data.bottlenecks.length, 4);
  assert.ok(data.bottlenecks.every((b) => typeof b.remediation === "string" && b.remediation.length > 5));
});

test("10. Tool 7 — dispatch_revenue_intelligence_brief (Advisory Task Creation)", async () => {
  const registry = AgentToolRegistry.getInstance();
  const tool = registry.getTool("dispatch_revenue_intelligence_brief");
  assert.ok(tool, "dispatch_revenue_intelligence_brief tool missing");

  const ctx = {
    runId: "run_test_brief_1",
    businessId: testBizId,
    userId: croUserId,
    role: "admin",
    now: new Date(),
    stepNumber: 1,
    spentBudgetInr: 0,
    maxBudgetInr: 500,
    currency: "INR",
    killSwitchTriggered: false,
    variables: {},
    commandContext: { userId: croUserId, businessId: testBizId, actionName: "dispatch_revenue_intelligence_brief" },
  };

  const res = await tool.execute(ctx, {
    title: "Executive Revenue Intelligence Brief",
    executiveSummary: "Pipeline diagnostic summary with advisory recommendations.",
    keyInsights: ["Collection rate at 50.85%", "Value at risk ₹45,000"],
    recommendations: [
      {
        category: "Sales Pipeline",
        title: "Re-engage Stalled Deals",
        rationale: "Stale negotiation deals detected",
        priority: "high",
        suggestedAction: "Trigger objection review",
      },
      {
        category: "Customer Success",
        title: "Account Health Review",
        rationale: "Client inactive over 30 days",
        priority: "medium",
        suggestedAction: "Schedule QBR meeting",
      },
    ],
    createRecommendationTasks: true,
    targetUserId: croUserId,
  });

  assert.ok(res);
  const data = res.data;
  assert.equal(data.keyInsightsCount, 2);
  assert.equal(data.recommendationCount, 2);
  assert.equal(data.tasksCreated, true);
  assert.equal(data.createdTaskIds.length, 2);

  // Verify created advisory tasks in database
  const createdTasks = await prisma.task.findMany({
    where: { id: { in: data.createdTaskIds } },
  });
  assert.equal(createdTasks.length, 2);
  assert.ok(createdTasks.every((t) => t.title.startsWith("[AI Intelligence]")));
  assert.ok(createdTasks.every((t) => t.businessId === testBizId));
});

test("11. End-to-End Autonomous Revenue Intelligence Workflow", async () => {
  const result = await executeAutonomousRevenueIntelligenceWorkflow({
    businessId: testBizId,
    userId: croUserId,
    timeframe: "monthly",
    staleDaysThreshold: 7,
    thresholdDaysInactive: 30,
    createRecommendationTasks: true,
    targetUserId: croUserId,
  });

  assert.equal(result.ok, true, `Workflow failed: ${result.error}`);
  assert.ok(result.croRunId);
  assert.ok(result.specialistRunId);

  // Verify runs completed in database
  const croRun = await prisma.agentRun.findUnique({ where: { id: result.croRunId } });
  assert.equal(croRun?.status, "COMPLETED");

  const specRun = await prisma.agentRun.findUnique({ where: { id: result.specialistRunId } });
  assert.equal(specRun?.status, "COMPLETED");

  // Verify 7 recorded tool call steps on specialist run
  const steps = await prisma.agentStep.findMany({
    where: { runId: result.specialistRunId },
    orderBy: { stepNumber: "asc" },
  });
  assert.equal(steps.length, 7);
  assert.equal(steps[0].toolName, "analyze_revenue_performance");
  assert.equal(steps[1].toolName, "analyze_conversion_funnel");
  assert.equal(steps[2].toolName, "analyze_sales_team_performance");
  assert.equal(steps[3].toolName, "analyze_marketing_roi");
  assert.equal(steps[4].toolName, "analyze_churn_and_retention");
  assert.equal(steps[5].toolName, "detect_business_bottlenecks");
  assert.equal(steps[6].toolName, "dispatch_revenue_intelligence_brief");

  // Verify returned summary structure
  assert.equal(result.revenueMetrics?.actualCollectedRevenueInr, 60000.0);
  assert.equal(result.revenueMetrics?.onlyVerifiedPaymentsCounted, true);
  assert.equal(result.salesMetrics?.totalTeamWonValueInr, 120000.0);
  assert.equal(result.marketingMetrics?.zeroFabricatedMetrics, true);
  assert.equal(result.retentionMetrics?.atRiskAccountCount, 1);
  assert.equal(result.bottlenecks?.staleDealCount, 1);
  assert.ok(result.brief?.tasksCreated);
  assert.ok(result.summary.includes("Autonomous Revenue Intelligence workflow completed"));
});

test("12. Tenant Isolation Enforcement (Zero Cross-Workspace Leakage)", async () => {
  const resultAlt = await executeAutonomousRevenueIntelligenceWorkflow({
    businessId: altBizId,
    userId: altUserId,
    timeframe: "monthly",
    createRecommendationTasks: false,
  });

  assert.equal(resultAlt.ok, true);
  // Alternative workspace has zero payments, deals, or contacts
  assert.equal(resultAlt.revenueMetrics?.actualCollectedRevenueInr, 0);
  assert.equal(resultAlt.revenueMetrics?.totalInvoicedRevenueInr, 0);
  assert.equal(resultAlt.salesMetrics?.totalTeamWonValueInr, 0);
  assert.equal(resultAlt.marketingMetrics?.totalAttributedRevenueInr, 0);
  assert.equal(resultAlt.bottlenecks?.totalValueAtRiskInr, 0);
});

test("13. Emergency Stop Safety Tripwire (agentExecutionPaused)", async () => {
  // Set Emergency Stop active on test business
  await prisma.business.update({
    where: { id: testBizId },
    data: { agentExecutionPaused: true },
  });

  try {
    await assert.rejects(
      async () => {
        await executeAutonomousRevenueIntelligenceWorkflow({
          businessId: testBizId,
          userId: croUserId,
        });
      },
      /EMERGENCY_STOP/i
    );
  } finally {
    // Restore normal execution state
    await prisma.business.update({
      where: { id: testBizId },
      data: { agentExecutionPaused: false },
    });
  }
});

test("14. Boundary Enforcement: Zero Autonomous Payments or External Comms", async () => {
  // Verify no new payments were autonomously created during intelligence runs
  const payments = await prisma.payment.findMany({ where: { businessId: testBizId } });
  assert.equal(payments.length, 1, "Only pre-seeded verified payment must exist");
  assert.equal(payments[0].id, payment1Id);

  // Verify no activities recorded live outbound messaging
  const commActivities = await prisma.activity.findMany({
    where: {
      businessId: testBizId,
      action: { in: ["email_sent", "whatsapp_sent", "call_placed"] },
    },
  });
  assert.equal(commActivities.length, 0, "Zero outbound communications permitted");
});
