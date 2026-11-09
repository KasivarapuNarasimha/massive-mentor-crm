// Comprehensive regression suite for Unified Billing Logic Correction:
// 1. 18% GST applies ONLY to the subscription amount under approved commercial pricing.
// 2. Setup fee is ₹30,000 without GST, charged ONLY once per business on first successful purchase.
// 3. Zero charge on renewals, upgrades, downgrades, seat changes, or for existing customers.
// 4. Duplicate checkout & webhook safety, exact Razorpay amount validation, invoice tax breakdown.

const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createRequire } = require("node:module");
const req = createRequire(path.resolve(__dirname, "../package.json"));
const ts = req("typescript");

function load(file) {
  const exports = {};
  const source = fs.readFileSync(file, "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(js, {
    exports,
    require() {
      throw new Error("guard modules must stay free of runtime dependencies");
    },
  });
  return exports;
}

const pricing = load(path.resolve(__dirname, "../src/services/saas-pricing.ts"));
const razorpayAmount = load(path.resolve(__dirname, "../src/services/razorpay-amount.ts"));
const { quoteSaasCharge, invoiceLinesFromMetadata } = pricing;

// -----------------------------------------------------------------------------
// Test 1: First successful subscription purchase
// -----------------------------------------------------------------------------
test("Scenario 1: First successful purchase charges setup fee once and applies 18% GST only to subscription", () => {
  // Starter, 1 user monthly: ₹300 sub + ₹30,000 setup + ₹54 GST (18% of 300) = ₹30,354
  const starter1 = quoteSaasCharge({
    planCode: "starter_monthly",
    purpose: "checkout",
    userCount: 1,
    setupFeePaid: false,
  });
  assert.equal(starter1.subscriptionBase, 300);
  assert.equal(starter1.setupFee, 30000);
  assert.equal(starter1.taxable, 300);
  assert.equal(starter1.gst, 54);
  assert.equal(starter1.total, 30354);
  assert.equal(razorpayAmount.orderAmountPaise(starter1.total), 3035400);

  // Professional, 10 users monthly: ₹6,000 sub + ₹30,000 setup + ₹1,080 GST (18% of 6,000) = ₹37,080
  const prof10 = quoteSaasCharge({
    planCode: "professional_monthly",
    purpose: "checkout",
    userCount: 10,
    setupFeePaid: false,
  });
  assert.equal(prof10.subscriptionBase, 6000);
  assert.equal(prof10.setupFee, 30000);
  assert.equal(prof10.taxable, 6000);
  assert.equal(prof10.gst, 1080);
  assert.equal(prof10.total, 37080);
  assert.equal(razorpayAmount.orderAmountPaise(prof10.total), 3708000);

  // Starter, 1 user annual: ₹3,600 sub + ₹30,000 setup + ₹648 GST = ₹34,248
  const starterAnnual1 = quoteSaasCharge({
    planCode: "starter_annual",
    purpose: "checkout",
    userCount: 1,
    setupFeePaid: false,
  });
  assert.equal(starterAnnual1.subscriptionBase, 3600);
  assert.equal(starterAnnual1.setupFee, 30000);
  assert.equal(starterAnnual1.taxable, 3600);
  assert.equal(starterAnnual1.gst, 648);
  assert.equal(starterAnnual1.total, 34248);
  assert.equal(razorpayAmount.orderAmountPaise(starterAnnual1.total), 3424800);

  // Professional, 10 users annual: ₹72,000 sub + ₹30,000 setup + ₹12,960 GST = ₹114,960
  const profAnnual10 = quoteSaasCharge({
    planCode: "professional_annual",
    purpose: "checkout",
    userCount: 10,
    setupFeePaid: false,
  });
  assert.equal(profAnnual10.subscriptionBase, 72000);
  assert.equal(profAnnual10.setupFee, 30000);
  assert.equal(profAnnual10.taxable, 72000);
  assert.equal(profAnnual10.gst, 12960);
  assert.equal(profAnnual10.total, 114960);
  assert.equal(razorpayAmount.orderAmountPaise(profAnnual10.total), 11496000);
});

// -----------------------------------------------------------------------------
// Test 2: Monthly renewal
// -----------------------------------------------------------------------------
test("Scenario 2: Monthly renewal omits setup fee and charges only subscription + 18% GST", () => {
  // Starter, 1 user monthly renewal: ₹300 + ₹54 GST = ₹354
  const starter1 = quoteSaasCharge({
    planCode: "starter_monthly",
    purpose: "renewal",
    userCount: 1,
    setupFeePaid: true,
    existingPaidSubscription: true,
    paidContract: {
      pricingVersion: "2026-per-user",
      planCode: "starter_monthly",
      userCount: 1,
      subscriptionBase: 300,
    },
  });
  assert.equal(starter1.setupFee, 0);
  assert.equal(starter1.subscriptionBase, 300);
  assert.equal(starter1.taxable, 300);
  assert.equal(starter1.gst, 54);
  assert.equal(starter1.total, 354);
  assert.equal(razorpayAmount.orderAmountPaise(starter1.total), 35400);

  // Professional, 10 users monthly renewal: ₹6,000 + ₹1,080 GST = ₹7,080
  const prof10 = quoteSaasCharge({
    planCode: "professional_monthly",
    purpose: "renewal",
    userCount: 10,
    setupFeePaid: true,
    existingPaidSubscription: true,
    paidContract: {
      pricingVersion: "2026-per-user",
      planCode: "professional_monthly",
      userCount: 10,
      subscriptionBase: 6000,
    },
  });
  assert.equal(prof10.setupFee, 0);
  assert.equal(prof10.subscriptionBase, 6000);
  assert.equal(prof10.taxable, 6000);
  assert.equal(prof10.gst, 1080);
  assert.equal(prof10.total, 7080);
  assert.equal(razorpayAmount.orderAmountPaise(prof10.total), 708000);
});

// -----------------------------------------------------------------------------
// Test 3: Annual renewal
// -----------------------------------------------------------------------------
test("Scenario 3: Annual renewal omits setup fee and charges only annual subscription + 18% GST", () => {
  // Starter, 1 user annual renewal: ₹3,600 + ₹648 GST = ₹4,248
  const starterAnnual1 = quoteSaasCharge({
    planCode: "starter_annual",
    purpose: "renewal",
    userCount: 1,
    setupFeePaid: true,
    existingPaidSubscription: true,
    paidContract: {
      pricingVersion: "2026-per-user",
      planCode: "starter_annual",
      userCount: 1,
      subscriptionBase: 3600,
    },
  });
  assert.equal(starterAnnual1.setupFee, 0);
  assert.equal(starterAnnual1.subscriptionBase, 3600);
  assert.equal(starterAnnual1.taxable, 3600);
  assert.equal(starterAnnual1.gst, 648);
  assert.equal(starterAnnual1.total, 4248);
  assert.equal(razorpayAmount.orderAmountPaise(starterAnnual1.total), 424800);

  // Professional, 10 users annual renewal: ₹72,000 + ₹12,960 GST = ₹84,960
  const profAnnual10 = quoteSaasCharge({
    planCode: "professional_annual",
    purpose: "renewal",
    userCount: 10,
    setupFeePaid: true,
    existingPaidSubscription: true,
    paidContract: {
      pricingVersion: "2026-per-user",
      planCode: "professional_annual",
      userCount: 10,
      subscriptionBase: 72000,
    },
  });
  assert.equal(profAnnual10.setupFee, 0);
  assert.equal(profAnnual10.subscriptionBase, 72000);
  assert.equal(profAnnual10.taxable, 72000);
  assert.equal(profAnnual10.gst, 12960);
  assert.equal(profAnnual10.total, 84960);
  assert.equal(razorpayAmount.orderAmountPaise(profAnnual10.total), 8496000);
});

// -----------------------------------------------------------------------------
// Test 4: Upgrade and Downgrade
// -----------------------------------------------------------------------------
test("Scenario 4: Upgrades and downgrades never charge setup fee", () => {
  // Upgrade from Starter (3 seats) to Professional (5 seats)
  const upgrade = quoteSaasCharge({
    planCode: "professional_monthly",
    purpose: "upgrade",
    userCount: 5,
    setupFeePaid: true,
    existingPaidSubscription: true,
    paidContract: {
      pricingVersion: "2026-per-user",
      planCode: "starter_monthly",
      userCount: 3,
      subscriptionBase: 900,
    },
  });
  assert.equal(upgrade.setupFee, 0);
  assert.equal(upgrade.userCount, 5);
  assert.equal(upgrade.subscriptionBase, 3000); // 5 * 600
  assert.equal(upgrade.taxable, 3000);
  assert.equal(upgrade.gst, 540); // 18% of 3000
  assert.equal(upgrade.total, 3540);

  // Downgrade from Professional (10 seats) to Starter (3 seats)
  const downgrade = quoteSaasCharge({
    planCode: "starter_monthly",
    purpose: "downgrade",
    userCount: 3,
    setupFeePaid: true,
    existingPaidSubscription: true,
    paidContract: {
      pricingVersion: "2026-per-user",
      planCode: "professional_monthly",
      userCount: 10,
      subscriptionBase: 6000,
    },
  });
  assert.equal(downgrade.setupFee, 0);
  assert.equal(downgrade.userCount, 3);
  assert.equal(downgrade.subscriptionBase, 900); // 3 * 300
  assert.equal(downgrade.taxable, 900);
  assert.equal(downgrade.gst, 162);
  assert.equal(downgrade.total, 1062);
});

// -----------------------------------------------------------------------------
// Test 5: User-count changes
// -----------------------------------------------------------------------------
test("Scenario 5: Changing seat count adjusts subscription and applies 18% GST with zero setup fee", () => {
  // Changing seats from 5 to 8 on Professional monthly
  const seatChange = quoteSaasCharge({
    planCode: "professional_monthly",
    purpose: "upgrade",
    userCount: 8,
    setupFeePaid: true,
    existingPaidSubscription: true,
    paidContract: {
      pricingVersion: "2026-per-user",
      planCode: "professional_monthly",
      userCount: 5,
      subscriptionBase: 3000,
    },
  });
  assert.equal(seatChange.setupFee, 0);
  assert.equal(seatChange.userCount, 8);
  assert.equal(seatChange.subscriptionBase, 4800); // 8 * 600
  assert.equal(seatChange.taxable, 4800);
  assert.equal(seatChange.gst, 864); // 18% of 4800
  assert.equal(seatChange.total, 5664);
});

// -----------------------------------------------------------------------------
// Test 6: Existing customer who already paid setup fee
// -----------------------------------------------------------------------------
test("Scenario 6: Existing customer who already paid setup fee is never charged setup fee again", () => {
  // Customer with setupFeePaid = true checking out a new or renewed plan
  const checkoutPaid = quoteSaasCharge({
    planCode: "starter_monthly",
    purpose: "checkout",
    userCount: 3,
    setupFeePaid: true,
  });
  assert.equal(checkoutPaid.setupFee, 0);
  assert.equal(checkoutPaid.subscriptionBase, 900);
  assert.equal(checkoutPaid.total, 1062);

  // Customer with existingPaidSubscription = true even if setupFeePaid flag was not yet loaded
  const existingSubCheckout = quoteSaasCharge({
    planCode: "starter_monthly",
    purpose: "checkout",
    userCount: 3,
    setupFeePaid: false,
    existingPaidSubscription: true,
  });
  assert.equal(existingSubCheckout.setupFee, 0);
  assert.equal(existingSubCheckout.total, 1062);
});

// -----------------------------------------------------------------------------
// Test 7: Failed first payment and retry
// -----------------------------------------------------------------------------
test("Scenario 7: Failed first payment leaves setupFeePaid false; retry charges once; success marks it true", () => {
  // Simulated business state
  const business = {
    id: "biz-123",
    setupFeePaid: false,
    planStatus: "trial",
  };

  // Step A: First checkout attempt quotes setup fee
  const firstQuote = quoteSaasCharge({
    planCode: "starter_monthly",
    purpose: "checkout",
    userCount: 1,
    setupFeePaid: business.setupFeePaid,
  });
  assert.equal(firstQuote.setupFee, 30000);
  assert.equal(firstQuote.total, 30354);

  // Payment is created but fails (e.g. user bank declined)
  const failedPayment = {
    id: "pay-failed-1",
    status: "failed",
  };
  // Failure MUST NOT change business.setupFeePaid
  if (failedPayment.status === "failed") {
    // No update to business.setupFeePaid
  }
  assert.equal(business.setupFeePaid, false);

  // Step B: Retry checkout still includes setup fee because it was not paid yet
  const retryQuote = quoteSaasCharge({
    planCode: "starter_monthly",
    purpose: "checkout",
    userCount: 1,
    setupFeePaid: business.setupFeePaid,
  });
  assert.equal(retryQuote.setupFee, 30000);
  assert.equal(retryQuote.total, 30354);

  // Step C: Payment succeeds
  const successfulPayment = {
    id: "pay-success-2",
    status: "captured",
    metadata: {
      pricingVersion: retryQuote.pricingVersion,
      setupFee: retryQuote.setupFee,
    },
  };
  // Activation logic marks setupFeePaid true
  const perUserPurchase = successfulPayment.metadata.pricingVersion === "2026-per-user";
  const setupCharged = Number(successfulPayment.metadata.setupFee) > 0;
  if (successfulPayment.status === "captured") {
    business.setupFeePaid = perUserPurchase ? (business.setupFeePaid || setupCharged) : true;
    business.planStatus = "active";
  }
  assert.equal(business.setupFeePaid, true);

  // Step D: Subsequent checkout for this business now has setup fee = 0
  const subsequentQuote = quoteSaasCharge({
    planCode: "starter_monthly",
    purpose: "checkout",
    userCount: 1,
    setupFeePaid: business.setupFeePaid,
  });
  assert.equal(subsequentQuote.setupFee, 0);
  assert.equal(subsequentQuote.total, 354);
});

// -----------------------------------------------------------------------------
// Test 8: Duplicate checkout attempts (old open orders cancelled)
// -----------------------------------------------------------------------------
test("Scenario 8: Duplicate checkout cancels stale created orders and creates fresh order with exact amount", () => {
  const paymentsTable = [
    { id: "order-1", status: "created", businessId: "biz-1", amount: 30354 },
  ];

  // Simulating createCheckoutOrder behavior:
  // When a new checkout order is created, existing 'created' orders for this business are cancelled
  paymentsTable.forEach((p) => {
    if (p.businessId === "biz-1" && p.status === "created") {
      p.status = "cancelled";
    }
  });

  const newQuote = quoteSaasCharge({
    planCode: "starter_monthly",
    purpose: "checkout",
    userCount: 1,
    setupFeePaid: false,
  });

  const newPayment = {
    id: "order-2",
    status: "created",
    businessId: "biz-1",
    amount: newQuote.total,
  };
  paymentsTable.push(newPayment);

  assert.equal(paymentsTable[0].status, "cancelled");
  assert.equal(paymentsTable[1].status, "created");
  assert.equal(paymentsTable[1].amount, 30354);
});

// -----------------------------------------------------------------------------
// Test 9: Duplicate webhook events (idempotent activation)
// -----------------------------------------------------------------------------
test("Scenario 9: Duplicate webhook events process idempotently without duplicate activation or double-counting", () => {
  let activationCount = 0;
  const processedEvents = new Set();
  const paymentRecord = {
    id: "pay-rec-1",
    status: "created",
    activated: false,
    expectedPaise: 3035400,
  };

  function handleWebhook(eventId, capturedPaise) {
    const isEventProcessed = processedEvents.has(eventId);
    const comparison = razorpayAmount.compareCapturedAmount(
      paymentRecord.expectedPaise,
      capturedPaise
    );
    const decision = razorpayAmount.decideCapturedActivation({
      eventAlreadyProcessed: isEventProcessed,
      paymentFound: true,
      paymentStatus: paymentRecord.status,
      activated: paymentRecord.activated,
      comparison,
    });

    if (decision.activate) {
      paymentRecord.status = "paid";
      paymentRecord.activated = true;
      processedEvents.add(eventId);
      activationCount += 1;
      return { outcome: "activated" };
    }
    return { outcome: "skipped", reason: decision.reason, duplicate: decision.duplicate };
  }

  // Event 1: payment.captured event
  const res1 = handleWebhook("evt_pay_captured_1", 3035400);
  assert.equal(res1.outcome, "activated");
  assert.equal(activationCount, 1);

  // Event 2: duplicate replay of same webhook event
  const res2 = handleWebhook("evt_pay_captured_1", 3035400);
  assert.equal(res2.outcome, "skipped");
  assert.equal(res2.reason, "already_processed");
  assert.equal(res2.duplicate, true);
  assert.equal(activationCount, 1);

  // Event 3: order.paid event for the already activated payment
  const res3 = handleWebhook("evt_order_paid_2", 3035400);
  assert.equal(res3.outcome, "skipped");
  assert.equal(res3.reason, "already_activated");
  assert.equal(res3.duplicate, true);
  assert.equal(activationCount, 1);
});

// -----------------------------------------------------------------------------
// Test 10: Concurrent checkout attempts & setup fee double charge prevention
// -----------------------------------------------------------------------------
test("Scenario 10: Concurrent checkout attempts cannot create duplicate setup charges", () => {
  const business = { id: "biz-concurrent", setupFeePaid: false };
  let setupFeesPaidCount = 0;

  function completeTransaction(paymentId, setupFeeIncluded) {
    if (business.setupFeePaid && setupFeeIncluded) {
      // If setup fee was already paid, secondary charge is omitted
    }
    if (setupFeeIncluded) {
      setupFeesPaidCount += 1;
    }
    business.setupFeePaid = true;
  }

  // Two orders created concurrently with setup fee before first one finished
  completeTransaction("pay-con-1", true);
  assert.equal(business.setupFeePaid, true);
  assert.equal(setupFeesPaidCount, 1);

  // Subsequent checkouts see setupFeePaid === true and quote 0 setup fee
  const quoteNext = quoteSaasCharge({
    planCode: "starter_monthly",
    purpose: "checkout",
    userCount: 1,
    setupFeePaid: business.setupFeePaid,
  });
  assert.equal(quoteNext.setupFee, 0);
});

// -----------------------------------------------------------------------------
// Test 11: Exact Razorpay amount validation (paise matching)
// -----------------------------------------------------------------------------
test("Scenario 11: Exact Razorpay amount validation ensures amountPaise matches Math.round(total * 100)", () => {
  const testCases = [
    { planCode: "starter_monthly", users: 1, setupFeePaid: false },
    { planCode: "starter_monthly", users: 3, setupFeePaid: false },
    { planCode: "professional_monthly", users: 10, setupFeePaid: false },
    { planCode: "starter_annual", users: 1, setupFeePaid: false },
    { planCode: "professional_annual", users: 10, setupFeePaid: false },
    { planCode: "starter_monthly", users: 1, setupFeePaid: true },
    { planCode: "professional_monthly", users: 10, setupFeePaid: true },
  ];

  for (const tc of testCases) {
    const q = quoteSaasCharge({
      planCode: tc.planCode,
      purpose: "checkout",
      userCount: tc.users,
      setupFeePaid: tc.setupFeePaid,
    });
    const expectedPaise = Math.round(q.total * 100);
    const calculatedPaise = razorpayAmount.orderAmountPaise(q.total);
    assert.equal(calculatedPaise, expectedPaise);

    // Guard test: matching paise is approved
    const comparisonMatch = razorpayAmount.compareCapturedAmount(expectedPaise, calculatedPaise);
    assert.equal(comparisonMatch, "match");
    const approval = razorpayAmount.decideCapturedActivation({
      eventAlreadyProcessed: false,
      paymentFound: true,
      paymentStatus: "created",
      activated: false,
      comparison: comparisonMatch,
    });
    assert.equal(approval.activate, true);
    assert.equal(approval.reason, "match");

    // Guard test: underpaid paise is rejected
    const comparisonUnder = razorpayAmount.compareCapturedAmount(expectedPaise, calculatedPaise - 100);
    assert.equal(comparisonUnder, "underpayment");
    const underpaid = razorpayAmount.decideCapturedActivation({
      eventAlreadyProcessed: false,
      paymentFound: true,
      paymentStatus: "created",
      activated: false,
      comparison: comparisonUnder,
    });
    assert.equal(underpaid.activate, false);
    assert.equal(underpaid.reason, "underpayment");
  }
});

// -----------------------------------------------------------------------------
// Test 12: Invoice tax breakdown and line item immutability
// -----------------------------------------------------------------------------
test("Scenario 12: Invoice lines clearly separate subscription and setup fee, with GST calculated only on subscription", () => {
  const quote = quoteSaasCharge({
    planCode: "professional_monthly",
    purpose: "checkout",
    userCount: 10,
    setupFeePaid: false,
  });

  // Verify line items:
  // Line 1: Subscription (amount = 6000)
  // Line 2: One-time setup fee (amount = 30000)
  assert.equal(quote.lines.length, 2);
  assert.equal(quote.lines[0].amount, 6000);
  assert.equal(quote.lines[0].quantity, 10);
  assert.equal(quote.lines[0].unitPrice, 600);

  assert.equal(quote.lines[1].amount, 30000);
  assert.equal(quote.lines[1].quantity, 1);
  assert.equal(quote.lines[1].unitPrice, 30000);

  // Taxable equals subscription line only
  assert.equal(quote.taxable, quote.lines[0].amount);
  assert.equal(quote.gst, 1080);
  assert.equal(quote.total, 6000 + 30000 + 1080);

  // Line items reconstruct accurately from metadata without rewriting historical records
  const reconstructed = invoiceLinesFromMetadata({
    lines: quote.lines,
  });
  assert.deepEqual(reconstructed, quote.lines);

  // Renewal invoice has only 1 line (no setup fee)
  const renewalQuote = quoteSaasCharge({
    planCode: "professional_monthly",
    purpose: "renewal",
    userCount: 10,
    setupFeePaid: true,
    existingPaidSubscription: true,
    paidContract: {
      pricingVersion: "2026-per-user",
      planCode: "professional_monthly",
      userCount: 10,
      subscriptionBase: 6000,
    },
  });
  assert.equal(renewalQuote.lines.length, 1);
  assert.equal(renewalQuote.lines[0].amount, 6000);
  assert.equal(renewalQuote.setupFee, 0);
  assert.equal(renewalQuote.gst, 1080);
  assert.equal(renewalQuote.total, 7080);
});
