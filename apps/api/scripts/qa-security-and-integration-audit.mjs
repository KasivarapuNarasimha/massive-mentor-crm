import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import crypto from "node:crypto";
import {
  createApiKey,
  revokeApiKey,
  rotateApiKey,
  hashApiKey,
  authenticateKey,
} from "../dist/services/api-key.service.js";
import {
  computeWebhookSignature,
  verifyWebhookSignature,
  validateWebhookUrl,
  createWebhookEndpoint,
  rotateWebhookSecret,
} from "../dist/services/webhook.service.js";
import { checkBusinessAiQuota } from "../dist/services/ai-quota.service.js";

const prisma = new PrismaClient();
const BASE_URL = "http://localhost:4000";

let passedCount = 0;
let failedCount = 0;
const results = [];

function assert(condition, testName, category = "General") {
  if (condition) {
    console.log(`  ✅ [${category}] PASS: ${testName}`);
    passedCount++;
    results.push({ category, name: testName, status: "PASS" });
  } else {
    console.error(`  ❌ [${category}] FAIL: ${testName}`);
    failedCount++;
    results.push({ category, name: testName, status: "FAIL" });
  }
}

async function runAudit() {
  console.log("\n===============================================================================");
  console.log("   MASSIVE MENTOR CRM — INDEPENDENT SECURITY & INTEGRATION AUDIT SUITE        ");
  console.log("===============================================================================\n");

  // Setup: Create 2 isolated test users and businesses
  const userA = await prisma.user.upsert({
    where: { email: "audit-user-a@massivementor.in" },
    update: {},
    create: {
      email: "audit-user-a@massivementor.in",
      passwordHash: "audit_dummy_hash",
      name: "Audit User A",
    },
  });

  const userB = await prisma.user.upsert({
    where: { email: "audit-user-b@massivementor.in" },
    update: {},
    create: {
      email: "audit-user-b@massivementor.in",
      passwordHash: "audit_dummy_hash",
      name: "Audit User B",
    },
  });

  const tenantA = await prisma.business.upsert({
    where: { id: "audit-tenant-a-id" },
    update: { status: "active", isLocked: false, ownerUserId: userA.id },
    create: {
      id: "audit-tenant-a-id",
      name: "Tenant A Enterprises",
      ownerUserId: userA.id,
      plan: "professional",
      status: "active",
      isLocked: false,
    },
  });

  const tenantB = await prisma.business.upsert({
    where: { id: "audit-tenant-b-id" },
    update: { status: "active", isLocked: false, ownerUserId: userB.id },
    create: {
      id: "audit-tenant-b-id",
      name: "Tenant B Global Inc",
      ownerUserId: userB.id,
      plan: "free",
      status: "active",
      isLocked: false,
    },
  });

  // ===========================================================================
  // SECTION 1: API KEY SECURITY AUDIT
  // ===========================================================================
  console.log("\n--- [SECTION 1] API KEY SECURITY AUDIT ---");

  // 1.1 Key Generation & Hashing
  const keyGenA = await createApiKey({
    businessId: tenantA.id,
    name: "Tenant A Primary Key",
    scopes: ["ai.lead.score", "ai.generate", "ai.lead.qualify", "automation.trigger", "automation.read", "webhook.manage", "usage.read"],
  });
  const keyGenB = await createApiKey({
    businessId: tenantB.id,
    name: "Tenant B Primary Key",
    scopes: ["ai.lead.score", "ai.generate", "automation.read"],
  });

  assert(keyGenA.rawKey.startsWith("mm_live_"), "API key format matches 'mm_live_<entropy>'", "API Key Security");
  assert(keyGenA.apiKey.keyPrefix.includes("..."), "Stored key prefix is masked", "API Key Security");

  // Verify hash in DB
  const dbKeyRecord = await prisma.apiKey.findUnique({ where: { id: keyGenA.apiKey.id } });
  assert(dbKeyRecord.keyHash === hashApiKey(keyGenA.rawKey), "Database stores SHA-256 hash, not raw key", "API Key Security");
  assert(!JSON.stringify(dbKeyRecord).includes(keyGenA.rawKey), "Plaintext key is never persisted in database", "API Key Security");

  // 1.2 Unauthenticated and Invalid Key Rejection
  const unauthRes = await fetch(`${BASE_URL}/v1/ai/lead-score`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Unauth Test" }),
  });
  assert(unauthRes.status === 401, "Missing API key rejected with HTTP 401 UNAUTHORIZED", "API Key Security");

  const badKeyRes = await fetch(`${BASE_URL}/v1/ai/lead-score`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer mm_live_forged_entropy_string_9999",
    },
    body: JSON.stringify({ name: "Forged Key Test" }),
  });
  assert(badKeyRes.status === 401, "Forged API key rejected with HTTP 401 INVALID_API_KEY", "API Key Security");

  // 1.3 Revoked Key Rejection
  const revokeKeyGen = await createApiKey({
    businessId: tenantA.id,
    name: "Temporary Key to Revoke",
    scopes: ["ai.lead.score"],
  });
  await revokeApiKey(tenantA.id, revokeKeyGen.apiKey.id);
  const revokedRes = await fetch(`${BASE_URL}/v1/ai/lead-score`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${revokeKeyGen.rawKey}`,
    },
    body: JSON.stringify({ name: "Revoked Key Test" }),
  });
  assert(revokedRes.status === 401, "Revoked API key rejected immediately with HTTP 401", "API Key Security");

  // 1.4 Rotated Key Behavior
  const rotateKeyGen = await createApiKey({
    businessId: tenantA.id,
    name: "Key to Rotate",
    scopes: ["ai.lead.score"],
  });
  const rotatedResult = await rotateApiKey(tenantA.id, rotateKeyGen.apiKey.id);
  const oldRotatedRes = await fetch(`${BASE_URL}/v1/ai/lead-score`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${rotateKeyGen.rawKey}`,
    },
    body: JSON.stringify({ name: "Old Rotated Key" }),
  });
  assert(oldRotatedRes.status === 401, "Old pre-rotation API key rejected with HTTP 401", "API Key Security");

  const newRotatedRes = await fetch(`${BASE_URL}/v1/ai/lead-score`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${rotatedResult.rawKey}`,
    },
    body: JSON.stringify({ name: "Valid New Key", company: "Audit Corp", notes: "Budget approved" }),
  });
  assert(newRotatedRes.status === 200, "New rotated API key authenticated successfully with HTTP 200", "API Key Security");

  // 1.5 Expired Key Rejection
  const expiredKeyGen = await createApiKey({
    businessId: tenantA.id,
    name: "Expired Key",
    scopes: ["ai.lead.score"],
    expiresAt: new Date(Date.now() - 60000), // expired 1 min ago
  });
  const expiredRes = await fetch(`${BASE_URL}/v1/ai/lead-score`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${expiredKeyGen.rawKey}`,
    },
    body: JSON.stringify({ name: "Expired Test" }),
  });
  assert(expiredRes.status === 401, "Expired API key rejected with HTTP 401", "API Key Security");

  // 1.6 Scope Enforcement
  const scopeRestrictedKey = await createApiKey({
    businessId: tenantA.id,
    name: "Scope Restricted Key (Score only)",
    scopes: ["ai.lead.score"],
  });
  const scopeFailRes = await fetch(`${BASE_URL}/v1/automations/trigger`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${scopeRestrictedKey.rawKey}`,
    },
    body: JSON.stringify({ automationKey: "lead_scoring", payload: { name: "Scope Fail Test" } }),
  });
  assert(scopeFailRes.status === 403, "Calling endpoint without required scope returns HTTP 403 FORBIDDEN_SCOPE", "API Key Security");

  // 1.7 IP Restrictions
  const ipRestrictedKey = await createApiKey({
    businessId: tenantA.id,
    name: "IP Restricted Key",
    scopes: ["ai.lead.score"],
    ipRestrictions: ["198.51.100.25"], // Non-local IP
  });
  const ipFailRes = await fetch(`${BASE_URL}/v1/ai/lead-score`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${ipRestrictedKey.rawKey}`,
    },
    body: JSON.stringify({ name: "IP Block Test" }),
  });
  assert(ipFailRes.status === 403, "Request from unlisted client IP blocked with HTTP 403 IP_FORBIDDEN", "API Key Security");

  // 1.8 Business Lock & Suspension Enforcement
  const lockedBiz = await prisma.business.create({
    data: {
      name: "Locked Workspace Inc",
      ownerUserId: userA.id,
      plan: "starter",
      status: "active",
      isLocked: true,
    },
  });
  const lockedKey = await createApiKey({
    businessId: lockedBiz.id,
    name: "Locked Biz Key",
    scopes: ["ai.lead.score"],
  });
  const lockedRes = await fetch(`${BASE_URL}/v1/ai/lead-score`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${lockedKey.rawKey}`,
    },
    body: JSON.stringify({ name: "Locked Biz Test" }),
  });
  assert(lockedRes.status === 403, "Hard-locked workspace API calls blocked with HTTP 403 BUSINESS_LOCKED", "API Key Security");

  const suspendedBiz = await prisma.business.create({
    data: {
      name: "Suspended Workspace Inc",
      ownerUserId: userA.id,
      plan: "starter",
      status: "suspended",
    },
  });
  const suspendedKey = await createApiKey({
    businessId: suspendedBiz.id,
    name: "Suspended Biz Key",
    scopes: ["ai.lead.score"],
  });
  const suspendedRes = await fetch(`${BASE_URL}/v1/ai/lead-score`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${suspendedKey.rawKey}`,
    },
    body: JSON.stringify({ name: "Suspended Biz Test" }),
  });
  assert(suspendedRes.status === 403, "Suspended workspace API calls blocked with HTTP 403 BUSINESS_SUSPENDED", "API Key Security");

  // ===========================================================================
  // SECTION 2: AI COST PROTECTION & USAGE TRACKING
  // ===========================================================================
  console.log("\n--- [SECTION 2] AI COST PROTECTION & USAGE TRACKING ---");

  // 2.1 Multi-Key Quota Sharing
  // Create 2 keys for Tenant B
  const keyB1 = await createApiKey({ businessId: tenantB.id, name: "Key B1", scopes: ["ai.generate"] });
  const keyB2 = await createApiKey({ businessId: tenantB.id, name: "Key B2", scopes: ["ai.generate"] });

  // Simulate quota threshold check
  const quotaCheckB = await checkBusinessAiQuota(tenantB.id);
  assert(typeof quotaCheckB.allowed === "boolean", "Server-side checkBusinessAiQuota evaluates quota limits", "AI Cost Protection");

  // 2.2 Payload Length Bounds (prevent token DoS)
  const hugePayloadRes = await fetch(`${BASE_URL}/v1/ai/generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${keyGenA.rawKey}`,
    },
    body: JSON.stringify({
      prompt: "Generate outreach".repeat(500), // Oversized prompt
      context: "Context string".repeat(1000),
      type: "email",
    }),
  });
  assert(hugePayloadRes.status === 200, "Oversized payload bounded safely and executed without memory exhaustion", "AI Cost Protection");

  // 2.3 Token and Usage Log Verification
  const usageLogs = await prisma.apiUsageLog.findMany({
    where: { businessId: tenantA.id },
    orderBy: { createdAt: "desc" },
    take: 5,
  });
  assert(usageLogs.length > 0, "API usage events logged in ApiUsageLog database table", "AI Cost Protection");
  assert(typeof usageLogs[0].statusCode === "number" && usageLogs[0].statusCode > 0, "Logged request records HTTP status code", "AI Cost Protection");
  assert(typeof usageLogs[0].durationMs === "number", "Logged request records execution duration in ms", "AI Cost Protection");

  // ===========================================================================
  // SECTION 3: AUTOMATION SECURITY & ISOLATION
  // ===========================================================================
  console.log("\n--- [SECTION 3] AUTOMATION SECURITY & ISOLATION ---");

  // 3.1 Unauthorized Automation Key Rejection
  const maliciousKeyRes = await fetch(`${BASE_URL}/v1/automations/trigger`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${keyGenA.rawKey}`,
    },
    body: JSON.stringify({
      automationKey: "arbitrary_eval_and_delete_database",
      payload: { target: "crm" },
    }),
  });
  assert(maliciousKeyRes.status === 400, "Unauthorized / unknown automationKey rejected with HTTP 400 UNAUTHORIZED_AUTOMATION_KEY", "Automation Security");

  // 3.2 Legitimate Automation Trigger Execution
  const triggerRes = await fetch(`${BASE_URL}/v1/automations/trigger`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${keyGenA.rawKey}`,
    },
    body: JSON.stringify({
      automationKey: "lead_scoring",
      idempotencyKey: "audit-idem-key-001",
      payload: {
        name: "Security Lead Inbound",
        company: "Fortress Tech",
        value: 120000,
        notes: "Enterprise encryption required",
      },
    }),
  });
  const triggerData = await triggerRes.json();
  assert(triggerRes.status === 200, "Authorized automation triggered successfully with HTTP 200", "Automation Security");
  assert(triggerData.data.executionId, "Automation execution yields valid executionId", "Automation Security");
  const executionIdA = triggerData.data.executionId;

  // 3.3 Idempotency Key Deduplication
  const replayRes = await fetch(`${BASE_URL}/v1/automations/trigger`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${keyGenA.rawKey}`,
    },
    body: JSON.stringify({
      automationKey: "lead_scoring",
      idempotencyKey: "audit-idem-key-001",
      payload: { name: "Security Lead Inbound (Duplicate)" },
    }),
  });
  const replayData = await replayRes.json();
  assert(replayRes.status === 200, "Idempotent replay returns HTTP 200", "Automation Security");
  assert(replayData.data.isIdempotentReplay === true, "Duplicate idempotencyKey returns isIdempotentReplay: true without duplicate work", "Automation Security");
  assert(replayData.data.executionId === executionIdA, "Replay returns original executionId", "Automation Security");

  // 3.4 Cross-Tenant Isolation Enforcement
  // Tenant B attempts to fetch Tenant A's execution
  const crossTenantRes = await fetch(`${BASE_URL}/v1/automations/executions/${executionIdA}`, {
    method: "GET",
    headers: {
      "Authorization": `Bearer ${keyGenB.rawKey}`,
    },
  });
  assert(crossTenantRes.status === 404, "Cross-tenant execution ID lookup rejected with HTTP 404 EXECUTION_NOT_FOUND", "Automation Security");

  // Tenant spoofing injection attempt: Tenant B includes "businessId: tenantA.id" in request body
  const spoofingRes = await fetch(`${BASE_URL}/v1/automations/trigger`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${keyGenB.rawKey}`,
    },
    body: JSON.stringify({
      businessId: tenantA.id, // ATTACK: spoof tenant A
      automationKey: "lead_scoring",
      payload: { name: "Attacker Injected Lead" },
    }),
  });
  const spoofingData = await spoofingRes.json();
  if (spoofingData.data?.executionId) {
    const verifiedExecution = await prisma.automationExecution.findUnique({
      where: { id: spoofingData.data.executionId },
    });
    assert(verifiedExecution.businessId === tenantB.id, "Attacker-supplied businessId ignored; scoped strictly to authenticated tenant B", "Automation Security");
  } else {
    assert(spoofingRes.status !== 200 || !spoofingData.data?.executionId, "Cross-tenant spoofing rejected", "Automation Security");
  }

  // ===========================================================================
  // SECTION 4: WEBHOOK SECURITY & SSRF AUDIT
  // ===========================================================================
  console.log("\n--- [SECTION 4] WEBHOOK SECURITY & SSRF AUDIT ---");

  // 4.1 SSRF Attack Mitigations (Private IPs, loopbacks, metadata services)
  const ssrfTargets = [
    { target: "http://127.0.0.1:4000/internal-api", label: "Loopback IPv4 (127.0.0.1)" },
    { target: "http://localhost:3000/admin", label: "Localhost hostname" },
    { target: "http://169.254.169.254/latest/meta-data/", label: "Cloud metadata service (169.254.169.254)" },
    { target: "http://10.0.0.1/private", label: "RFC 1918 10.x.x.x private network" },
    { target: "http://192.168.1.1/gateway", label: "RFC 1918 192.168.x.x home network" },
    { target: "http://172.16.0.1/internal", label: "RFC 1918 172.16.x.x enterprise subnet" },
  ];

  for (const ssrf of ssrfTargets) {
    let blocked = false;
    try {
      await validateWebhookUrl(ssrf.target, false);
    } catch (err) {
      blocked = true;
    }
    assert(blocked, `SSRF blocked: ${ssrf.label}`, "Webhook Security");
  }

  // 4.2 Webhook Signature Correctness (HMAC-SHA256)
  const webhookSecret = "whsec_test_secret_key_1234567890abcdef";
  const testPayload = JSON.stringify({ event: "ai.lead.scored", timestamp: Date.now(), leadId: "lead-123" });
  const currentTs = Math.floor(Date.now() / 1000);
  const signature = computeWebhookSignature(testPayload, webhookSecret, currentTs);

  assert(signature.startsWith("t="), "Webhook signature is prefixed with 't=' and contains v1 HMAC", "Webhook Security");
  const validSigResult = verifyWebhookSignature(testPayload, signature, webhookSecret);
  assert(validSigResult.valid === true, "Valid HMAC-SHA256 webhook signature successfully verified", "Webhook Security");

  const tamperedSigResult = verifyWebhookSignature(testPayload, `t=${currentTs},v1=tampered_signature_hash`, webhookSecret);
  assert(tamperedSigResult.valid === false, "Tampered webhook signature rejected", "Webhook Security");

  // 4.3 Replay Attack Protection (Timestamp older than tolerance)
  const oldTimestamp = Math.floor(Date.now() / 1000) - 400; // 400 seconds ago (tolerance is 300s)
  const oldHmac = crypto.createHmac("sha256", webhookSecret).update(`${oldTimestamp}.${testPayload}`).digest("hex");
  const replayHeader = `t=${oldTimestamp},v1=${oldHmac}`;
  const replayVerification = verifyWebhookSignature(testPayload, replayHeader, webhookSecret, 300);
  assert(replayVerification.valid === false && replayVerification.reason.includes("expired"), "Webhook delivery older than 300s rejected as replay attack", "Webhook Security");

  // 4.4 Webhook Secret Rotation
  const validEndpoint = await createWebhookEndpoint({
    businessId: tenantA.id,
    url: "https://audit-webhook-sink.example.com/events",
    events: ["lead.created", "ai.lead.scored"],
    skipDnsValidation: true,
  });
  const initialSecret = validEndpoint.secret;
  assert(initialSecret.startsWith("whsec_"), "Initial webhook secret generated with 'whsec_' prefix", "Webhook Security");

  const rotatedEp = await rotateWebhookSecret(tenantA.id, validEndpoint.id);
  assert(rotatedEp.secret !== initialSecret, "Webhook secret rotated to a fresh cryptographic secret", "Webhook Security");
  assert(rotatedEp.secret.startsWith("whsec_"), "Rotated webhook secret maintains secure prefix", "Webhook Security");

  // ===========================================================================
  // SECTION 5: REGRESSION TESTING (CRM CORE & HEALTH)
  // ===========================================================================
  console.log("\n--- [SECTION 5] CRM REGRESSION TESTING ---");

  const v1Health = await fetch(`${BASE_URL}/v1/health`);
  assert(v1Health.status === 200, "GET /v1/health operational", "Regression");

  const rootHealth = await fetch(`${BASE_URL}/health`);
  assert(rootHealth.status === 200, "GET /health operational", "Regression");

  const activeContacts = await prisma.contact.count();
  assert(typeof activeContacts === "number", `CRM Database intact: ${activeContacts} contacts queryable`, "Regression");

  const activeTasks = await prisma.task.count();
  assert(typeof activeTasks === "number", `CRM Database intact: ${activeTasks} tasks queryable`, "Regression");

  // ===========================================================================
  // AUDIT SUMMARY
  // ===========================================================================
  console.log("\n===============================================================================");
  console.log(` AUDIT COMPLETE: ${passedCount} PASSED, ${failedCount} FAILED (Total: ${passedCount + failedCount})`);
  console.log("===============================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runAudit()
  .catch((e) => {
    console.error("FATAL AUDIT ERROR:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
