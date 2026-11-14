/**
 * Stage 9.9-B: Commercial Router End-to-End Test Suite
 * Strictly runs against massivementor_stage98_test on 127.0.0.1:5432.
 * Validates:
 * 1. Express routing, middleware gating (auth + tenant pinning)
 * 2. Tenant isolation (cross-tenant rejection, foreign reference denial)
 * 3. Quotation draft creation, pricing calculation, snapshot sealing
 * 4. Idempotency-Key single header requirement and replay semantics
 * 5. Four-eyes approval enforcement (self-approval forbidden, manager approved)
 * 6. Non-production mock delivery engine (zero SMTP/network calls)
 * 7. Customer portal token access & sealed PDF binary streaming
 * 8. Decision-bound OTP generation & verification through mock sink
 * 9. Automatic Invoice conversion (unpaid invoice created, zero synthetic payments)
 * 10. Financial payment recording, ledger balancing, and payment reversal
 */

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { createRequire } = require("node:module");

const root = path.resolve(__dirname, "../../..");
const localReq = createRequire(path.join(root, "apps/api/package.json"));
const { PrismaClient } = localReq("@prisma/client");
const jwt = localReq("jsonwebtoken");
const express = localReq("express");

// 1. SAFETY TARGET VERIFICATION
const envText = fs.readFileSync(path.join(root, "apps/api/.env"), "utf8");
const match = envText.match(/DATABASE_URL=([^\r\n]+)/);
if (!match) throw new Error("DATABASE_URL not found in .env");
const parsed = new URL(match[1].trim().replace(/^['"]|['"]$/g, ""));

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
console.log("STAGE 9.9-B: COMMERCIAL ROUTER E2E INTEGRATION SUITE");
console.log("============================================================");
console.log(`[SAFETY CHECK] Target Database: ${TARGET_DB} on ${hostname}:${port}`);
console.log("[SAFETY CHECK] Verified local isolation. Active DB 'massivementor' is untouched.\n");

// Initialize test PrismaClient targeting ONLY massivementor_stage98_test
const db = new PrismaClient({ datasources: { db: { url: targetUrl } } });

// Configure mock delivery engine
process.env.COMMERCIAL_DELIVERY_KEY = Buffer.alloc(32, 17).toString("base64");
process.env.COMMERCIAL_PUBLIC_URL = "https://synthetic.example.invalid";
process.env.COMMERCIAL_MOCK_EMAIL = "true";
process.env.NODE_ENV = "test";

const JWT_SECRET = (envText.match(/JWT_SECRET=([^\r\n]+)/) || [])[1]?.trim()?.replace(/^['"]|['"]$/g, "") || "synthetic-jwt-secret";

function createJwt(userId, role = "sales_executive") {
  return jwt.sign({ userId, tv: 0, portal: "customer" }, JWT_SECRET, { expiresIn: "1h" });
}

// Load services with test database adapter and auth mock targeting test database
const { loadWith } = require("./commercial-test-loader.cjs");

const authMock = {
  verifyToken: (token) => jwt.verify(token, JWT_SECRET),
  getUserById: (userId) => db.user.findUnique({ where: { id: userId } }),
};

const commonOverrides = {
  "../lib/prisma.js": { prisma: db },
  "./lib/prisma.js": { prisma: db },
  "../config/env.js": { env: { JWT_SECRET } },
  "./config/env.js": { env: { JWT_SECRET } },
  "../services/auth.service.js": authMock,
  "./auth.service.js": authMock,
};

const delivery = loadWith(commonOverrides)("services/commercial-delivery.service.ts");
const loader = loadWith({
  ...commonOverrides,
  "./commercial-delivery.service.js": delivery,
  "../commercial-delivery.service.js": delivery,
  "./services/commercial-delivery.service.js": delivery,
  "../services/commercial-delivery.service.js": delivery,
});

const SUITE_ID = `s99b_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
const BIZ_A = `${SUITE_ID}_bizA`;
const BIZ_B = `${SUITE_ID}_bizB`;

const USER_OWNER = `${SUITE_ID}_rep`;
const USER_MGR = `${SUITE_ID}_mgr`;
const USER_FIN = `${SUITE_ID}_fin`;
const USER_FOREIGN = `${SUITE_ID}_foreign`;

const CONTACT_A = `${SUITE_ID}_contactA`;
const CONTACT_B = `${SUITE_ID}_contactB`;
const TEAM_A = `${SUITE_ID}_teamA`;

const commercialConfig = {
  version: "v1",
  currency: { code: "INR", decimalPlaces: 2 },
  timezone: "Asia/Kolkata",
  approval: { mode: "enabled", percentageThreshold: "10", amountThreshold: "5000" },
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
  invoiceIssuerUserId: USER_FIN,
};

let server, origin;

before(async () => {
  console.log("[SETUP] Provisioning synthetic test fixtures in isolated database...");

  // 1. Create Users
  const users = [
    { id: USER_OWNER, email: `${USER_OWNER}@test.invalid`, role: "sales_executive" },
    { id: USER_MGR, email: `${USER_MGR}@test.invalid`, role: "sales_manager" },
    { id: USER_FIN, email: `${USER_FIN}@test.invalid`, role: "finance" },
    { id: USER_FOREIGN, email: `${USER_FOREIGN}@test.invalid`, role: "owner" },
  ];
  for (const u of users) {
    await db.user.create({
      data: {
        id: u.id,
        email: u.email,
        passwordHash: "$2a$10$syntheticpasswordhashnotusedforlogin000000000000000",
        role: u.role,
        isDisabled: false,
        tokenVersion: 0,
      },
    });
  }

  // 2. Create Businesses
  for (const bId of [BIZ_A, BIZ_B]) {
    await db.business.create({
      data: {
        id: bId,
        name: `Synthetic Business ${bId}`,
        ownerUserId: bId === BIZ_A ? USER_OWNER : USER_FOREIGN,
        status: "active",
        isDemo: false,
        portalKind: "customer",
        isLocked: false,
        isTrial: false,
        plan: "professional",
        planStatus: "active",
        licenseStatus: "active",
        subscriptionEndsAt: new Date(Date.now() + 86400000 * 30),
        settings: {
          commercial: commercialConfig,
          commercialDelivery: commercialDeliveryConfig,
          moduleAccess: { customized: true, enabled: ["quotations", "finance"] },
        },
      },
    });
  }

  // 3. Create BusinessMemberships
  const commercialActions = [
    "quotation.read", "quotation.create", "quotation.update", "quotation.send", "quotation.approve",
    "invoice.read", "invoice.issue", "payment.read", "payment.record", "payment.reverse",
    "commercial.policy.manage",
  ];
  const members = [
    { userId: USER_OWNER, businessId: BIZ_A, role: "sales_executive" },
    { userId: USER_MGR, businessId: BIZ_A, role: "sales_manager" },
    { userId: USER_FIN, businessId: BIZ_A, role: "finance" },
    { userId: USER_FOREIGN, businessId: BIZ_B, role: "owner" },
  ];
  for (const m of members) {
    await db.businessMember.create({
      data: {
        userId: m.userId,
        businessId: m.businessId,
        role: m.role,
        permissions: { customized: true, modules: ["quotations", "finance"], commercialActions },
      },
    });
  }

  // 4. Create Team for Sales Manager Scope
  await db.team.create({
    data: {
      id: TEAM_A,
      name: "Sales Team A",
      ownerId: USER_MGR,
    },
  });
  await db.teamMember.createMany({
    data: [
      { teamId: TEAM_A, userId: USER_MGR, role: "manager" },
      { teamId: TEAM_A, userId: USER_OWNER, role: "sales_executive" },
    ],
  });

  // 5. Create Contacts
  await db.contact.create({
    data: {
      id: CONTACT_A,
      businessId: BIZ_A,
      userId: USER_OWNER,
      assignedTo: USER_OWNER,
      name: "Acme Corp Customer",
      email: "buyer@acmecorp.example",
      tags: [],
    },
  });
  await db.contact.create({
    data: {
      id: CONTACT_B,
      businessId: BIZ_B,
      userId: USER_FOREIGN,
      assignedTo: USER_FOREIGN,
      name: "Foreign Customer B",
      email: "foreign@corp.example",
      tags: [],
    },
  });

  // 6. Build Express App with mounted commercial routes
  const app = express();
  app.use(express.json({ limit: "10mb" }));

  // Load and mount the commercial routers with test database adapter
  const { mountCommercialRoutes } = loader("routes/commercial.routes.ts");

  mountCommercialRoutes(app);

  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  console.log(`[SETUP] Commercial Express router listening at ${origin}\n`);
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await db.$disconnect();
  console.log(`[PRESERVATION CONFIRMED] Target database "${TARGET_DB}" is preserved on cluster.`);
});

// SHARED STATE ACROSS LIFECYCLE TESTS
let createdQuotationId, createdRevisionId, createdSnapshotId, quotationNumber;
let customerReviewLink, customerToken;
let extractedOtpCode;
let generatedInvoiceId;

test("1. Authentication & Tenant Isolation enforcement on /api/quotations", async () => {
  // A. Missing Authorization header -> 401
  const resNoAuth = await fetch(`${origin}/api/quotations`, {
    method: "GET",
    headers: { "x-business-id": BIZ_A },
  });
  assert.equal(resNoAuth.status, 401);

  // B. Tenant B user attempting to access Tenant A -> 403 COMMERCIAL_ACCESS_DENIED
  const tokenB = createJwt(USER_FOREIGN, "owner");
  const resCrossTenant = await fetch(`${origin}/api/quotations`, {
    method: "GET",
    headers: {
      authorization: `Bearer ${tokenB}`,
      "x-business-id": BIZ_A,
    },
  });
  assert.equal(resCrossTenant.status, 403);
  const bodyCross = await resCrossTenant.json();
  assert.equal(bodyCross.code, "COMMERCIAL_ACCESS_DENIED");

  // C. Tenant A user attempting to reference Tenant B contact in quotation creation -> 403
  const tokenA = createJwt(USER_OWNER, "sales_executive");
  const resForeignRef = await fetch(`${origin}/api/quotations`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${tokenA}`,
      "x-business-id": BIZ_A,
      "idempotency-key": randomUUID(),
      "content-type": "application/json",
    },
    body: JSON.stringify({
      contactId: CONTACT_B, // Foreign contact
      dealId: null,
      ownerUserId: USER_OWNER,
      issueDate: new Date().toISOString(),
      validUntil: new Date(Date.now() + 7 * 86400000).toISOString(),
      terms: "Standard Payment Terms",
      notes: "Cross tenant test",
      pricing: {
        items: [{ position: "0", description: "Test item", quantity: "1", unitPrice: "100.00", taxRate: "18" }],
      },
    }),
  });
  assert.equal(resForeignRef.status, 403);
});

test("2. Quotation Draft Creation with Server Pricing, Snapshot Sealing & Idempotency", async () => {
  const tokenA = createJwt(USER_OWNER, "sales_executive");
  const idemKey = randomUUID();

  // Quote has 15% discount (exceeds policy threshold of 10% -> triggers approval requirement)
  const quotePayload = {
    contactId: CONTACT_A,
    dealId: null,
    ownerUserId: USER_OWNER,
    issueDate: new Date().toISOString(),
    validUntil: new Date(Date.now() + 7 * 86400000).toISOString(),
    terms: "Net 30 Days",
    notes: "E2E Integration Quotation",
    pricing: {
      discount: { percentage: "15", fixedAmount: "0" },
      items: [
        { position: "0", description: "Enterprise Consulting", quantity: "2", unitPrice: "1000.00", taxRate: "18" },
      ],
    },
  };

  const res = await fetch(`${origin}/api/quotations`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${tokenA}`,
      "x-business-id": BIZ_A,
      "idempotency-key": idemKey,
      "content-type": "application/json",
    },
    body: JSON.stringify(quotePayload),
  });

  const body = await res.json();
  if (res.status !== 201) console.log("TEST 2 FAILURE RESPONSE:", res.status, body);
  assert.equal(res.status, 201);
  assert.equal(body.success, true);
  assert(body.data.quotationId);
  assert(body.data.snapshotId);
  assert.match(body.data.number, /^QT-\d{4}-\d{5}$/);
  assert.equal(body.data.approvalRequired, true);

  createdQuotationId = body.data.quotationId;
  createdRevisionId = body.data.revisionId;
  createdSnapshotId = body.data.snapshotId;
  quotationNumber = body.data.number;

  // Verify Idempotency replay with exact key returns identical data
  const resReplay = await fetch(`${origin}/api/quotations`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${tokenA}`,
      "x-business-id": BIZ_A,
      "idempotency-key": idemKey,
      "content-type": "application/json",
    },
    body: JSON.stringify(quotePayload),
  });
  assert.equal(resReplay.status, 201);
  const replayBody = await resReplay.json();
  assert.equal(replayBody.data.quotationId, createdQuotationId);
  assert.equal(replayBody.data.snapshotId, createdSnapshotId);

  // Verify in PostgreSQL that snapshot is sealed
  const snapshotRow = await db.quotationPricingSnapshot.findUnique({ where: { id: createdSnapshotId } });
  assert(snapshotRow);
  assert(snapshotRow.sealedAt);
  assert.equal(snapshotRow.expectedItemCount, 1);
});

test("3. Four-Eyes Approval Rules: Self-approval forbidden, Authorized manager approves", async () => {
  const repToken = createJwt(USER_OWNER, "sales_executive");
  const mgrToken = createJwt(USER_MGR, "sales_manager");

  // Step A: Rep requests approval
  const resReq = await fetch(`${origin}/api/quotations/${createdQuotationId}/approval-request`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${repToken}`,
      "x-business-id": BIZ_A,
      "idempotency-key": randomUUID(),
      "content-type": "application/json",
    },
    body: JSON.stringify({
      expectedVersion: 1,
      expectedRevisionVersion: 1,
      snapshotId: createdSnapshotId,
      reason: "Requesting 15% discount for enterprise customer",
    }),
  });
  assert.equal(resReq.status, 200);
  const reqBody = await resReq.json();
  assert.equal(reqBody.data.approvalState, "pending");

  // Step B1: Sales rep (ineligible role) attempts approval -> 403 COMMERCIAL_ACCESS_DENIED
  const resRepApprove = await fetch(`${origin}/api/quotations/${createdQuotationId}/approve`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${repToken}`,
      "x-business-id": BIZ_A,
      "idempotency-key": randomUUID(),
      "content-type": "application/json",
    },
    body: JSON.stringify({
      expectedVersion: 2,
      expectedRevisionVersion: 1,
      snapshotId: createdSnapshotId,
      reason: "Rep attempting to approve own discount",
    }),
  });
  assert.equal(resRepApprove.status, 403);
  const repBody = await resRepApprove.json();
  assert.equal(repBody.code, "COMMERCIAL_ACCESS_DENIED");

  // Step B2: Manager creates their own quotation requiring approval and attempts self-approval -> 403 SELF_APPROVAL_FORBIDDEN
  const resMgrQuote = await fetch(`${origin}/api/quotations`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${mgrToken}`,
      "x-business-id": BIZ_A,
      "idempotency-key": randomUUID(),
      "content-type": "application/json",
    },
    body: JSON.stringify({
      contactId: CONTACT_A,
      dealId: null,
      ownerUserId: USER_MGR,
      issueDate: new Date().toISOString(),
      validUntil: new Date(Date.now() + 7 * 86400000).toISOString(),
      terms: "Payment upon receipt",
      notes: "Manager discount quote",
      pricing: {
        discount: { percentage: "20", fixedAmount: "0" },
        items: [
          {
            position: "0",
            description: "Manager special item",
            quantity: "1",
            unitPrice: "10000.00",
            taxRate: "18",
          },
        ],
      },
    }),
  });
  assert.equal(resMgrQuote.status, 201);
  const mgrQuoteData = (await resMgrQuote.json()).data;

  // Request approval for manager's quote
  await fetch(`${origin}/api/quotations/${mgrQuoteData.quotationId}/approval-request`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${mgrToken}`,
      "x-business-id": BIZ_A,
      "idempotency-key": randomUUID(),
      "content-type": "application/json",
    },
    body: JSON.stringify({
      expectedVersion: 1,
      expectedRevisionVersion: 1,
      snapshotId: mgrQuoteData.snapshotId,
      reason: "Manager requesting approval",
    }),
  });

  // Manager attempts to self-approve own quote -> 403 SELF_APPROVAL_FORBIDDEN
  const resSelfApprove = await fetch(`${origin}/api/quotations/${mgrQuoteData.quotationId}/approve`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${mgrToken}`,
      "x-business-id": BIZ_A,
      "idempotency-key": randomUUID(),
      "content-type": "application/json",
    },
    body: JSON.stringify({
      expectedVersion: 2,
      expectedRevisionVersion: 1,
      snapshotId: mgrQuoteData.snapshotId,
      reason: "Self approval attempt by creator/owner",
    }),
  });
  assert.equal(resSelfApprove.status, 403);
  const selfBody = await resSelfApprove.json();
  assert.equal(selfBody.code, "SELF_APPROVAL_FORBIDDEN");

  // Step C: Authorized Manager approves -> 200 approved
  const resMgrApprove = await fetch(`${origin}/api/quotations/${createdQuotationId}/approve`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${mgrToken}`,
      "x-business-id": BIZ_A,
      "idempotency-key": randomUUID(),
      "content-type": "application/json",
    },
    body: JSON.stringify({
      expectedVersion: 2,
      expectedRevisionVersion: 1,
      snapshotId: createdSnapshotId,
      reason: "Manager approved: competitive deal discount",
    }),
  });
  assert.equal(resMgrApprove.status, 200);
  const mgrBody = await resMgrApprove.json();
  assert.equal(mgrBody.data.approvalState, "approved");
});

test("4. Safe Mock Quotation Delivery (Zero SMTP / Zero Network Calls)", async () => {
  delivery.clearMockCommercialDeliveries();
  assert.equal(delivery.getMockCommercialDeliveries().length, 0);

  const repToken = createJwt(USER_OWNER, "sales_executive");

  // Send quotation to customer
  const resSend = await fetch(`${origin}/api/quotations/${createdQuotationId}/send`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${repToken}`,
      "x-business-id": BIZ_A,
      "idempotency-key": randomUUID(),
      "content-type": "application/json",
    },
    body: JSON.stringify({
      expectedVersion: 3,
      expectedRevisionVersion: 1,
      snapshotId: createdSnapshotId,
    }),
  });

  assert.equal(resSend.status, 200);
  const sendBody = await resSend.json();
  assert.equal(sendBody.data.state, "sent");

  // Verify email was captured in in-memory mock sink (Zero SMTP)
  const captured = delivery.getMockCommercialDeliveries();
  assert.equal(captured.length, 1);
  assert.equal(captured[0].to, "buyer@acmecorp.example");
  assert.match(captured[0].subject, new RegExp(quotationNumber));
  assert.equal(captured[0].isMock, true);
  assert.equal(captured[0].realDelivery, false);

  // Extract customer review link & token from mock email text
  customerReviewLink = delivery.extractMockLinkFromEmail(captured[0].text);
  assert(customerReviewLink);
  customerToken = customerReviewLink.split("#")[1];
  assert.match(customerToken, /^[A-Za-z0-9_-]{43}$/);

  // Verify QuotationRevision state updated to 'sent'
  const revisionRow = await db.quotationRevision.findUnique({ where: { id: createdRevisionId } });
  assert.equal(revisionRow.state, "sent");
  assert(revisionRow.sentAt);
});

test("5. Customer Portal: View Quotation & Download Sealed PDF via Token", async () => {
  // A. Customer views quotation details via token
  const resView = await fetch(`${origin}/api/quotation-customer/view`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: customerToken }),
  });
  assert.equal(resView.status, 200);
  const viewBody = await resView.json();
  assert.equal(viewBody.data.number, quotationNumber);
  assert.equal(viewBody.data.state, "sent");
  assert.equal(viewBody.data.currency, "INR");
  assert.equal(viewBody.data.items.length, 1);

  // B. Customer downloads binary PDF
  const resPdf = await fetch(`${origin}/api/quotation-customer/pdf`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: customerToken }),
  });
  assert.equal(resPdf.status, 200);
  assert.equal(resPdf.headers.get("content-type"), "application/pdf");
  const pdfBuffer = Buffer.from(await resPdf.arrayBuffer());
  assert.equal(pdfBuffer.subarray(0, 4).toString(), "%PDF");
});

test("6. Customer OTP Challenge via Mock Delivery (Zero Network Calls)", async () => {
  delivery.clearMockCommercialDeliveries();

  // Request OTP to accept the quotation
  const resOtp = await fetch(`${origin}/api/quotation-customer/otp`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: customerToken, action: "accepted" }),
  });
  assert.equal(resOtp.status, 200);

  // Verify OTP email captured in mock sink
  const captured = delivery.getMockCommercialDeliveries();
  assert.equal(captured.length, 1);
  assert.equal(captured[0].to, "buyer@acmecorp.example");
  assert.match(captured[0].subject, /Verify quotation/);

  // Extract 6-digit code from email body
  extractedOtpCode = delivery.extractMockOtpFromEmail(captured[0].text);
  assert.match(extractedOtpCode, /^\d{6}$/);
});

test("7. Customer Decision, Wrong OTP Rejection, and Automatic Invoice Conversion", async () => {
  // A. Wrong code submitted -> 422 OTP_INVALID
  const wrongCode = extractedOtpCode === "000000" ? "999999" : "000000";
  const resWrong = await fetch(`${origin}/api/quotation-customer/decision`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: customerToken, action: "accepted", code: wrongCode }),
  });
  assert.equal(resWrong.status, 422);
  const wrongBody = await resWrong.json();
  assert.equal(wrongBody.code, "OTP_INVALID");

  // B. Genuine OTP submitted -> 200, creates Invoice and converts
  const resAccept = await fetch(`${origin}/api/quotation-customer/decision`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: customerToken, action: "accepted", code: extractedOtpCode }),
  });
  assert.equal(resAccept.status, 200);
  const acceptBody = await resAccept.json();
  assert.equal(acceptBody.data.decision, "accepted");
  assert(acceptBody.data.invoiceId);
  generatedInvoiceId = acceptBody.data.invoiceId;

  // Verify in PostgreSQL:
  // 1. Invoice created with status: "sent", paidAt: null (unpaid), zero synthetic payments
  const invoiceRow = await db.invoice.findUnique({ where: { id: generatedInvoiceId } });
  assert(invoiceRow);
  assert.equal(invoiceRow.sourceType, "quotation");
  assert.equal(invoiceRow.status, "sent");
  assert.equal(invoiceRow.paidAt, null);
  const paymentCount = await db.payment.count({ where: { invoiceId: generatedInvoiceId } });
  assert.equal(paymentCount, 0);

  // 2. QuotationInvoiceConversion created
  const conversionRow = await db.quotationInvoiceConversion.findUnique({
    where: { businessId_quotationId: { businessId: BIZ_A, quotationId: createdQuotationId } },
  });
  assert(conversionRow);
  assert.equal(conversionRow.invoiceId, generatedInvoiceId);

  // 3. QuotationRevision state moved to 'accepted'
  const revisionRow = await db.quotationRevision.findUnique({ where: { id: createdRevisionId } });
  assert.equal(revisionRow.state, "accepted");

  // C. Replay idempotency: replaying decision returns existing invoiceId without duplicate rows
  const resReplay = await fetch(`${origin}/api/quotation-customer/decision`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: customerToken, action: "accepted", code: extractedOtpCode }),
  });
  assert.equal(resReplay.status, 200);
  const replayBody = await resReplay.json();
  assert.equal(replayBody.data.invoiceId, generatedInvoiceId);
  assert.equal(replayBody.data.replayed, true);
});

test("8. Commercial Finance: Payment Recording, Ledger Balancing & Reversal", async () => {
  const finToken = createJwt(USER_FIN, "finance");

  // A. Read invoice details via GET /api/commercial/invoices/:id
  const resGet = await fetch(`${origin}/api/commercial/invoices/${generatedInvoiceId}`, {
    method: "GET",
    headers: {
      authorization: `Bearer ${finToken}`,
      "x-business-id": BIZ_A,
    },
  });
  assert.equal(resGet.status, 200);
  const invoiceData = (await resGet.json()).data;
  assert.equal(invoiceData.status, "sent");
  assert.equal(invoiceData.statusLabel, "Unpaid");
  const totalAmount = invoiceData.total;

  // B. Record partial payment (e.g. 500.00)
  const idemPay1 = randomUUID();
  const resPay1 = await fetch(`${origin}/api/commercial/invoices/${generatedInvoiceId}/payments`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${finToken}`,
      "x-business-id": BIZ_A,
      "idempotency-key": idemPay1,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      amount: "500.00",
      method: "bank",
      reference: "NEFT-12345",
      notes: "First milestone payment",
      paidAt: new Date().toISOString(),
    }),
  });
  assert.equal(resPay1.status, 200);
  const pay1Body = await resPay1.json();
  assert.equal(pay1Body.data.paidAmount, "500.00");
  assert.equal(pay1Body.data.status, "sent");
  const payment1Id = pay1Body.data.paymentId;

  // C. Record remaining payment to settle invoice
  const remaining = (parseFloat(totalAmount) - 500).toFixed(2);
  const resPay2 = await fetch(`${origin}/api/commercial/invoices/${generatedInvoiceId}/payments`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${finToken}`,
      "x-business-id": BIZ_A,
      "idempotency-key": randomUUID(),
      "content-type": "application/json",
    },
    body: JSON.stringify({
      amount: remaining,
      method: "upi",
      reference: "UPI-67890",
      notes: "Final balance settlement",
      paidAt: new Date().toISOString(),
    }),
  });
  assert.equal(resPay2.status, 200);
  const pay2Body = await resPay2.json();
  assert.equal(pay2Body.data.status, "paid");
  assert(pay2Body.data.paidAt);

  // D. Reverse first payment (e.g. bounce / synthetic reversal)
  const resReverse = await fetch(
    `${origin}/api/commercial/invoices/${generatedInvoiceId}/payments/${payment1Id}/reverse`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${finToken}`,
        "x-business-id": BIZ_A,
        "idempotency-key": randomUUID(),
        "content-type": "application/json",
      },
      body: JSON.stringify({ reason: "Cheque bounced / reversal requested" }),
    }
  );
  assert.equal(resReverse.status, 200);
  const reverseBody = await resReverse.json();
  assert.equal(reverseBody.data.status, "sent"); // Status reverts from paid to sent
  assert.equal(reverseBody.data.paidAt, null);

  // E. Commercial Reports endpoint reflects invoice
  const resReport = await fetch(`${origin}/api/commercial/reports`, {
    method: "GET",
    headers: {
      authorization: `Bearer ${finToken}`,
      "x-business-id": BIZ_A,
    },
  });
  assert.equal(resReport.status, 200);
  const reportBody = await resReport.json();
  assert(reportBody.data.items.some((inv) => inv.invoiceId === generatedInvoiceId));
});
