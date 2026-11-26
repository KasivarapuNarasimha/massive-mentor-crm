import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { createApiKey } from "../dist/services/api-key.service.js";
import { computeWebhookSignature } from "../dist/services/webhook.service.js";

const prisma = new PrismaClient();
const BASE_URL = "http://localhost:4000";

let passedCount = 0;
let failedCount = 0;

function assert(condition, testName) {
  if (condition) {
    console.log(`  ✅ PASS: ${testName}`);
    passedCount++;
  } else {
    console.error(`  ❌ FAIL: ${testName}`);
    failedCount++;
  }
}

async function run() {
  console.log("\n========================================================");
  console.log("   MASSIVE MENTOR CRM — PUBLIC API & AI PLATFORM QA    ");
  console.log("========================================================\n");

  // 1. Health check
  console.log("[1/9] Testing GET /v1/health...");
  const healthRes = await fetch(`${BASE_URL}/v1/health`);
  const healthData = await healthRes.json();
  assert(healthRes.status === 200, "GET /v1/health returns HTTP 200");
  assert(healthData.status === "ok", "Status is 'ok'");
  assert(healthData.service === "public-api-v1", "Service matches public-api-v1");

  // Find or create test business
  let testBiz = await prisma.business.findFirst({ where: { status: "active", isLocked: false } });
  if (!testBiz) {
    const defaultUser = await prisma.user.findFirst();
    testBiz = await prisma.business.create({
      data: {
        name: "Acme Automation Labs",
        ownerUserId: defaultUser?.id || "test-user-id",
        plan: "professional",
        status: "active",
        isLocked: false,
      },
    });
  }

  // 2. Key Generation & Auth rejection checks
  console.log("\n[2/9] Testing API Key Authentication & Scope Checks...");
  const { apiKey: keyMeta, rawKey } = await createApiKey({
    businessId: testBiz.id,
    name: "QA Automated Test Key",
    scopes: ["ai.lead.score", "ai.generate", "ai.lead.qualify", "automation.trigger", "automation.read"],
  });

  assert(rawKey.startsWith("mm_live_"), "API key begins with 'mm_live_'");
  assert(keyMeta.keyPrefix.includes("..."), "Masked key prefix stored correctly");

  // Request without key
  const noKeyRes = await fetch(`${BASE_URL}/v1/ai/lead-score`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Test Lead" }),
  });
  assert(noKeyRes.status === 401, "Missing API key returns 401 UNAUTHORIZED");

  // Request with invalid key
  const badKeyRes = await fetch(`${BASE_URL}/v1/ai/lead-score`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer mm_live_invalidkey1234567890",
    },
    body: JSON.stringify({ name: "Test Lead" }),
  });
  assert(badKeyRes.status === 401, "Invalid API key returns 401 INVALID_API_KEY");

  // 3. POST /v1/ai/lead-score
  console.log("\n[3/9] Testing POST /v1/ai/lead-score...");
  const leadScoreRes = await fetch(`${BASE_URL}/v1/ai/lead-score`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${rawKey}`,
    },
    body: JSON.stringify({
      name: "Rahul Verma",
      company: "Apex Global Software Pvt Ltd",
      email: "rahul.verma@apexglobal.example",
      phone: "+919876543210",
      industry: "Information Technology",
      value: 150000,
      source: "Inbound Website Demo Request",
      notes: "Evaluating CRM migration from legacy system. Need 50 user licenses by next quarter. Budget already approved.",
    }),
  });

  const leadScoreData = await leadScoreRes.json();
  assert(leadScoreRes.status === 200, "POST /v1/ai/lead-score returns HTTP 200");
  assert(leadScoreData.success === true, "Response has success: true");
  assert(typeof leadScoreData.data.score === "number" && leadScoreData.data.score >= 0, `Score is valid number: ${leadScoreData.data?.score}`);
  assert(["hot", "warm", "cold"].includes(leadScoreData.data.classification), `Classification is valid: ${leadScoreData.data?.classification}`);
  assert(Array.isArray(leadScoreData.data.recommendedActions) && leadScoreData.data.recommendedActions.length > 0, "Recommended actions returned");
  assert(leadScoreRes.headers.get("x-ratelimit-remaining-minute") !== null, "Rate limit headers included");

  // 4. POST /v1/ai/generate
  console.log("\n[4/9] Testing POST /v1/ai/generate (WhatsApp & Email)...");
  const generateRes = await fetch(`${BASE_URL}/v1/ai/generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": rawKey, // test X-API-Key header variant
    },
    body: JSON.stringify({
      type: "whatsapp",
      tone: "consultative",
      language: "English",
      targetAudience: "VP of Sales",
      context: "Quick follow up after product demo yesterday highlighting AI lead qualification and CRM automation benefits.",
      leadData: { name: "Rahul Verma", company: "Apex Global" },
    }),
  });

  const generateData = await generateRes.json();
  assert(generateRes.status === 200, "POST /v1/ai/generate returns HTTP 200");
  assert(generateData.success === true, "Generate response has success: true");
  assert(typeof generateData.data.content === "string" && generateData.data.content.length > 20, "Content generated successfully");
  assert(generateData.data.type === "whatsapp", "Type matches 'whatsapp'");

  // 5. POST /v1/ai/qualify
  console.log("\n[5/9] Testing POST /v1/ai/qualify...");
  const qualifyRes = await fetch(`${BASE_URL}/v1/ai/qualify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${rawKey}`,
    },
    body: JSON.stringify({
      lead: {
        name: "Rahul Verma",
        company: "Apex Global",
        notes: "Budget 1.5 Lakh INR approved, timeline 30 days, CTO is signing authority.",
      },
      criteria: {
        budgetConfirmed: true,
        hasAuthority: true,
        urgencyLevel: "immediate",
      },
    }),
  });

  const qualifyData = await qualifyRes.json();
  assert(qualifyRes.status === 200, "POST /v1/ai/qualify returns HTTP 200");
  assert(qualifyData.data.qualified !== undefined, "Qualification boolean evaluated");
  assert(typeof qualifyData.data.qualityGrade === "string", `Quality grade: ${qualifyData.data?.qualityGrade}`);

  // 6. POST /v1/automations/trigger
  console.log("\n[6/9] Testing POST /v1/automations/trigger & Idempotency...");
  const idempotencyKey = `qa_idempotency_${Date.now()}`;
  const triggerRes = await fetch(`${BASE_URL}/v1/automations/trigger`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${rawKey}`,
    },
    body: JSON.stringify({
      automationKey: "lead_scoring_and_task",
      idempotencyKey,
      payload: {
        name: "Vikram Malhotra",
        company: "Malhotra Enterprises",
        email: "vikram@malhotra.example",
        phone: "+919811122233",
        notes: "Interested in CRM enterprise licensing. Urgent contact requested.",
        createTask: true,
      },
    }),
  });

  const triggerData = await triggerRes.json();
  assert(triggerRes.status === 200, "POST /v1/automations/trigger returns HTTP 200");
  assert(triggerData.success === true, "Trigger response success: true");
  const executionId = triggerData.data.executionId;
  assert(typeof executionId === "string", `Execution ID returned: ${executionId}`);
  assert(triggerData.data.status === "completed", `Status is completed: ${triggerData.data.status}`);

  // Test idempotency replay
  const replayRes = await fetch(`${BASE_URL}/v1/automations/trigger`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${rawKey}`,
    },
    body: JSON.stringify({
      automationKey: "lead_scoring_and_task",
      idempotencyKey,
      payload: { name: "Vikram Malhotra" },
    }),
  });
  const replayData = await replayRes.json();
  assert(replayRes.status === 200, "Idempotent replay returns HTTP 200");
  assert(replayData.data.isIdempotentReplay === true, "Idempotent replay detected correctly");
  assert(replayData.data.executionId === executionId, "Execution ID matches original");

  // 7. GET /v1/automations/executions/:id
  console.log("\n[7/9] Testing GET /v1/automations/executions/:executionId...");
  const execFetchRes = await fetch(`${BASE_URL}/v1/automations/executions/${executionId}`, {
    headers: { "Authorization": `Bearer ${rawKey}` },
  });
  const execFetchData = await execFetchRes.json();
  assert(execFetchRes.status === 200, "GET /v1/automations/executions/:id returns HTTP 200");
  assert(execFetchData.data.executionId === executionId, "Execution ID matches");
  assert(Array.isArray(execFetchData.data.steps) && execFetchData.data.steps.length > 0, "Execution step logs preserved");

  // 8. Multi-Tenant Isolation Enforcement
  console.log("\n[8/9] Testing Multi-Tenant Security & Isolation...");
  // Find a second existing user or create one
  let user2 = await prisma.user.findFirst({
    where: { NOT: { id: testBiz.ownerUserId } },
  });
  if (!user2) {
    user2 = await prisma.user.create({
      data: {
        email: `qa_tenant2_${Date.now()}@example.com`,
        name: "Tenant 2 Admin",
        passwordHash: "dummyhash1234567890",
      },
    });
  }

  const tenant2 = await prisma.business.create({
    data: {
      name: `Tenant 2 Security Check ${Date.now()}`,
      ownerUserId: user2.id,
      plan: "starter",
    },
  });

  const { rawKey: tenant2Key } = await createApiKey({
    businessId: tenant2.id,
    name: "Tenant 2 Key",
    scopes: ["automation.read"],
  });

  // Tenant 2 attempts to query Tenant 1's executionId
  const crossTenantRes = await fetch(`${BASE_URL}/v1/automations/executions/${executionId}`, {
    headers: { "Authorization": `Bearer ${tenant2Key}` },
  });
  assert(crossTenantRes.status === 404, "Cross-tenant execution access returns 404 (strictly blocked)");

  // 9. Webhook Signature Verification Check
  console.log("\n[9/9] Testing Webhook Signature Algorithm...");
  const mockPayload = { event: "lead.created", id: "lead_123", email: "test@example.com" };
  const mockSecret = "whsec_0123456789abcdef0123456789abcdef";
  const timestamp = 1732185600;
  const sig = computeWebhookSignature(JSON.stringify(mockPayload), mockSecret, timestamp);
  assert(sig.startsWith("t=1732185600,v1="), "Webhook signature format is correct (t=...,v1=...)");

  console.log("\n========================================================");
  console.log(`  QA SUMMARY: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log("========================================================\n");

  if (failedCount > 0) process.exit(1);
}

run()
  .catch((e) => {
    console.error("FATAL QA TEST ERROR:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
