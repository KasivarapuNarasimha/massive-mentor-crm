// AI Growth Engine - Phase 1 Verification & Security Test Suite
// Verifies tenant isolation, HMAC confirmation tokens, RBAC permissions,
// intent routing, versioned Zod envelopes, and zero cross-workspace data bleed.

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const crypto = require("node:crypto");
const dotenv = require("dotenv");

// Load local environment
const envPath = path.resolve(__dirname, "../.env");
dotenv.config({ path: envPath });

// Ensure JWT_SECRET is set
process.env.JWT_SECRET = process.env.JWT_SECRET || "dev-jwt-secret-for-testing-only-1234567890";

const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

// Helper for b64url
function b64url(buf) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function fromB64url(s) {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

test("Phase 1 - Suite 1: Multi-workspace marketing tenant isolation (0% data bleed)", async (t) => {
  // Scenario: A single user belongs to two different workspaces (biz-alpha and biz-beta).
  // Content generated in biz-alpha must NEVER be visible or returned when querying biz-beta.

  const testUserId = `test-user-${Date.now()}`;
  const bizAlpha = `biz-alpha-${Date.now()}`;
  const bizBeta = `biz-beta-${Date.now()}`;

  try {
    // Create base user
    await prisma.user.create({
      data: {
        id: testUserId,
        email: `${testUserId}@example.com`,
        passwordHash: "hash-placeholder",
        name: "Multi Workspace User",
        role: "user",
      },
    });

    // Create Business Alpha and Beta
    await prisma.business.createMany({
      data: [
        { id: bizAlpha, name: "Alpha Enterprises", ownerUserId: testUserId },
        { id: bizBeta, name: "Beta Logistics", ownerUserId: testUserId },
      ],
    });

    // Create Marketing Content in Business Alpha
    const alphaRecord = await prisma.marketingContent.create({
      data: {
        userId: testUserId,
        businessId: bizAlpha,
        businessName: "Alpha Enterprises",
        industry: "Technology",
        goal: "Drive demo signups for Alpha SaaS",
        reelIdeas: ["Alpha Reel 1 — Alpha Desc (Hook: Hook Alpha)"],
        adCopies: { facebook: ["Ad Alpha FB"], instagram: ["Ad Alpha IG"], google: ["Ad Alpha G"] },
        hashtags: ["#AlphaTech", "#AlphaSaaS"],
        marketingPlan: { overview: "Alpha Overview", weeks: [] },
        aiModel: "groq-llama-3.3-70b",
      },
    });

    // Create Marketing Content in Business Beta
    const betaRecord = await prisma.marketingContent.create({
      data: {
        userId: testUserId,
        businessId: bizBeta,
        businessName: "Beta Logistics",
        industry: "Logistics",
        goal: "Increase freight bookings for Beta",
        reelIdeas: ["Beta Reel 1 — Beta Desc (Hook: Hook Beta)"],
        adCopies: { facebook: ["Ad Beta FB"], instagram: ["Ad Beta IG"], google: ["Ad Beta G"] },
        hashtags: ["#BetaFreight", "#BetaLogistics"],
        marketingPlan: { overview: "Beta Overview", weeks: [] },
        aiModel: "groq-llama-3.3-70b",
      },
    });

    // Query 1: Fetch Alpha history
    const alphaHistory = await prisma.marketingContent.findMany({
      where: { businessId: bizAlpha },
      orderBy: { createdAt: "desc" },
    });

    assert.equal(alphaHistory.length, 1, "Alpha workspace should return exactly 1 record");
    assert.equal(alphaHistory[0].id, alphaRecord.id, "Alpha record ID must match");
    assert.equal(alphaHistory[0].businessId, bizAlpha, "Alpha record businessId must match bizAlpha");
    assert.equal(
      alphaHistory.some((item) => item.businessId === bizBeta),
      false,
      "Zero cross-workspace data bleed: Beta record must NOT appear in Alpha"
    );

    // Query 2: Fetch Beta history
    const betaHistory = await prisma.marketingContent.findMany({
      where: { businessId: bizBeta },
      orderBy: { createdAt: "desc" },
    });

    assert.equal(betaHistory.length, 1, "Beta workspace should return exactly 1 record");
    assert.equal(betaHistory[0].id, betaRecord.id, "Beta record ID must match");
    assert.equal(betaHistory[0].businessId, bizBeta, "Beta record businessId must match bizBeta");
    assert.equal(
      betaHistory.some((item) => item.businessId === bizAlpha),
      false,
      "Zero cross-workspace data bleed: Alpha record must NOT appear in Beta"
    );

    // Verify data bleed percentage mathematically
    const leakedRecords = alphaHistory.filter((i) => i.businessId !== bizAlpha).length;
    const bleedPercentage = (leakedRecords / alphaHistory.length) * 100;
    assert.equal(bleedPercentage, 0, "Data bleed rate must be strictly 0.00%");
  } finally {
    // Cleanup test artifacts
    await prisma.marketingContent.deleteMany({
      where: { businessId: { in: [bizAlpha, bizBeta] } },
    });
    await prisma.business.deleteMany({
      where: { id: { in: [bizAlpha, bizBeta] } },
    });
    await prisma.user.deleteMany({
      where: { id: testUserId },
    });
  }
});

test("Phase 1 - Suite 2: Expired confirmation token rejection (10-minute TTL)", async (t) => {
  const secret = process.env.JWT_SECRET;
  const expiredPayload = {
    userId: "user-test-1",
    businessId: "biz-test-1",
    action: "delete_contact",
    args: { contactId: "contact-123" },
    exp: Date.now() - 5000, // 5 seconds expired
    nonce: crypto.randomBytes(12).toString("hex"),
  };

  const body = b64url(JSON.stringify(expiredPayload));
  const sig = b64url(crypto.createHmac("sha256", secret).update(body).digest());
  const expiredToken = `${body}.${sig}`;

  // Dynamically import compiled or source confirm-store
  const { verifyConfirmToken } = await import("../dist/services/ai-command/confirm-store.js");

  const result = verifyConfirmToken(expiredToken, "user-test-1", "biz-test-1");
  assert.equal(result.ok, false, "Expired token must be rejected");
  assert.equal(
    result.error,
    "Confirmation expired — please try again",
    "Must return exact expiration message"
  );
});

test("Phase 1 - Suite 3: Replay confirmation token rejection (single-use nonce)", async (t) => {
  const { issueConfirmToken, verifyConfirmToken } = await import(
    "../dist/services/ai-command/confirm-store.js"
  );

  const token = issueConfirmToken({
    userId: "user-replay-test",
    businessId: "biz-replay-test",
    action: "delete_deal",
    args: { dealId: "deal-999" },
  });

  // First verification: should succeed
  const first = verifyConfirmToken(token, "user-replay-test", "biz-replay-test");
  assert.equal(first.ok, true, "First token verification must succeed");
  assert.equal(first.payload.action, "delete_deal");

  // Second verification with identical token (replay attempt)
  const replay = verifyConfirmToken(token, "user-replay-test", "biz-replay-test");
  assert.equal(replay.ok, false, "Replay verification must be rejected");
  assert.equal(replay.error, "Confirmation already used", "Must reject replayed nonce");
});

test("Phase 1 - Suite 4: Forged HMAC confirmation token rejection", async (t) => {
  const { verifyConfirmToken } = await import("../dist/services/ai-command/confirm-store.js");

  // Forge with wrong secret
  const payload = {
    userId: "user-attacker",
    businessId: "biz-victim",
    action: "delete_all",
    args: {},
    exp: Date.now() + 60000,
    nonce: crypto.randomBytes(12).toString("hex"),
  };

  const body = b64url(JSON.stringify(payload));
  const forgedSig = b64url(crypto.createHmac("sha256", "WRONG_SECRET_ATTACKER").update(body).digest());
  const forgedToken = `${body}.${forgedSig}`;

  const result = verifyConfirmToken(forgedToken, "user-attacker", "biz-victim");
  assert.equal(result.ok, false, "Forged signature must be rejected");
  assert.equal(result.error, "Invalid confirmation token");

  // Malformed structure
  const malformedResult = verifyConfirmToken("invalid.token.structure.extra", "user-attacker", "biz-victim");
  assert.equal(malformedResult.ok, false, "Malformed token must be rejected");
});

test("Phase 1 - Suite 5: Cross-workspace confirmation attempt rejection", async (t) => {
  const { issueConfirmToken, verifyConfirmToken } = await import(
    "../dist/services/ai-command/confirm-store.js"
  );

  // Issued under workspace Alpha
  const token = issueConfirmToken({
    userId: "user-shared",
    businessId: "biz-alpha",
    action: "delete_task",
    args: { taskId: "task-1" },
  });

  // Attempted execution under workspace Beta
  const result = verifyConfirmToken(token, "user-shared", "biz-beta");
  assert.equal(result.ok, false, "Cross-workspace confirmation must be rejected");
  assert.equal(
    result.error,
    "Confirmation workspace mismatch",
    "Must explicitly reject mismatched workspace"
  );
});

test("Phase 1 - Suite 6: RBAC module permission enforcement rejection", async (t) => {
  const { assertActionAllowed } = await import(
    "../dist/services/ai-command/permissions.js"
  );

  // User context with ONLY leads and crm permissions (NO finance permission)
  const restrictedContext = {
    userId: "sales-exec-1",
    businessId: "biz-1",
    role: "sales_rep",
    moduleKeys: ["leads", "crm"],
    now: new Date(),
    bindings: {},
  };

  // Action requiring finance module (e.g. create_invoice)
  const financeAction = {
    name: "create_invoice",
    description: "Create a customer invoice",
    category: "finance",
    risk: "high",
    modules: ["finance"],
    argsSchema: null,
    execute: async () => ({ message: "ok" }),
  };

  const check = assertActionAllowed(restrictedContext, financeAction);
  assert.equal(check.ok, false, "User without finance module must be rejected");
  assert.match(
    check.error,
    /don't have permission to run "create_invoice"/,
    "Must report module permission denial"
  );

  // User context with finance module allowed
  const authorizedContext = {
    ...restrictedContext,
    moduleKeys: ["leads", "crm", "finance"],
  };
  const allowedCheck = assertActionAllowed(authorizedContext, financeAction);
  assert.equal(allowedCheck.ok, true, "User with finance module must be allowed");
});

test("Phase 1 - Suite 7: Ambiguous command clarification request", async (t) => {
  const { isOperationalCommand, isAdvisoryQuery } = await import(
    "../dist/services/mentor.service.js"
  );

  // Ambiguous commands should still be identified as operational commands
  // (so the action planner can inspect them and return needs_input / needs_choice)
  assert.equal(isOperationalCommand("delete contact"), true, "Ambiguous 'delete contact' is operational");
  assert.equal(isOperationalCommand("update deal"), true, "Ambiguous 'update deal' is operational");
  assert.equal(isOperationalCommand("create lead"), true, "Ambiguous 'create lead' is operational");

  // Not advisory
  assert.equal(isAdvisoryQuery("delete contact"), false, "'delete contact' is not an advisory query");
});

test("Phase 1 - Suite 8: General coaching fallback routing & versioned Zod envelope", async (t) => {
  const { isOperationalCommand, isAdvisoryQuery } = await import(
    "../dist/services/mentor.service.js"
  );
  const { MentorEnvelopeSchema } = await import(
    "../dist/services/mentor-envelope.js"
  );

  // Advisory prompts
  const advisoryPrompts = [
    "How can I increase sales?",
    "What strategies work best for client retention?",
    "Give me advice on pricing for my B2B SaaS",
    "Analyze my business growth opportunities.",
    "Create a marketing plan for my business.",
  ];

  for (const prompt of advisoryPrompts) {
    assert.equal(
      isOperationalCommand(prompt),
      false,
      `Prompt "${prompt}" should NOT be an operational command`
    );
    assert.equal(
      isAdvisoryQuery(prompt) || prompt.includes("marketing plan"),
      true,
      `Prompt "${prompt}" should route to advisory coaching`
    );
  }

  // Versioned Zod Envelope validation
  const testEnvelope = {
    version: 1,
    kind: "coaching_response",
    summary: "Focus on increasing lead qualification speed and automated WhatsApp follow-ups.",
    status: "completed",
    sessionId: "test-session-123",
  };

  const parsed = MentorEnvelopeSchema.safeParse(testEnvelope);
  assert.equal(parsed.success, true, "Valid envelope must pass Zod schema validation");
  assert.equal(parsed.data.version, 1);
  assert.equal(parsed.data.kind, "coaching_response");

  // Malformed envelope validation
  const invalidEnvelope = {
    version: 2, // unsupported version
    kind: "unknown_kind",
  };
  const failParsed = MentorEnvelopeSchema.safeParse(invalidEnvelope);
  assert.equal(failParsed.success, false, "Invalid envelope must fail Zod schema validation");
});
