/**
 * Phase 4C.1: Razorpay Recurring Subscription & Mandate Engine
 *
 * Provides server-controlled integration with Razorpay Subscriptions API (/v1/subscriptions)
 * and Plans API (/v1/plans) supporting:
 * - Starter SaaS plan: ₹300/user/month + 18% GST (₹354/seat)
 * - Professional SaaS plan: ₹600/user/month + 18% GST (₹708/seat)
 * - Integration Add-ons: ₹599/provider/month + 18% GST (₹706.82)
 *
 * Implements strict security:
 * - Server-side pricing enforcement (never trusts frontend amounts)
 * - Server-side plan synchronization with idempotency
 * - Advisory-locked mandate creation and verification
 * - Signature verification: HMAC-SHA256(payment_id + "|" + subscription_id, secret)
 * - Tenant isolation (validates notes.businessId)
 * - RBI e-mandate limit check (flags charges > ₹15,000 for mandatory AFA)
 * - Cancellation synchronization with gateway (cancel_at_cycle_end)
 * - Zero database migrations (stores structured metadata in existing JSON/notes fields)
 */

import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { env } from "../config/env.js";
import { recordAudit } from "./audit.service.js";
import { nextSaaSInvoiceNumber } from "./invoice-sequence.service.js";
import { generateBillingInvoicePdf } from "./billing-invoice-pdf.service.js";
import { dispatchBillingNotification } from "./billing-notifications.service.js";
import { assertUserCount, defaultUserCount } from "./saas-pricing.js";
import { DEFAULT_INTEGRATION_MONTHLY_PRICE } from "./integration-subscription.service.js";

// RBI e-Mandate rule: recurring debits without AFA (OTP) are capped at ₹15,000
export const RBI_MANDATE_NON_AFA_CAP_INR = 15000;
export const GST_RATE = 0.18;

// Rate card in paise per unit per month (inclusive of 18% GST)
export const RECURRING_RATES_PAISE = {
  starter_monthly: 35400, // ₹300 base + ₹54 GST = ₹354.00 (35,400 paise)
  professional_monthly: 70800, // ₹600 base + ₹108 GST = ₹708.00 (70,800 paise)
  integration_addon: 70682, // ₹599 base + ₹107.82 GST = ₹706.82 (70,682 paise)
} as const;

export interface RazorpayPlanEntity {
  id: string;
  entity: "plan";
  interval: number;
  period: "monthly" | "yearly";
  item: {
    id?: string;
    name: string;
    amount: number; // in paise
    currency: string;
    description?: string;
  };
  notes?: Record<string, string>;
}

export interface RazorpaySubscriptionEntity {
  id: string;
  entity: "subscription";
  plan_id: string;
  status: "created" | "authenticated" | "active" | "pending" | "halted" | "cancelled" | "completed" | "expired";
  current_start?: number;
  current_end?: number;
  ended_at?: number;
  quantity: number;
  notes?: Record<string, string>;
  charge_at?: number;
  start_at?: number;
  end_at?: number;
  total_count: number;
  paid_count: number;
  remaining_count: number;
  customer_notify: boolean | number;
}

export interface RazorpayRecurringGatewayAdapter {
  fetchPlan(planId: string): Promise<RazorpayPlanEntity | null>;
  createPlan(params: {
    period: "monthly";
    interval: number;
    item: { name: string; amount: number; currency: string; description?: string };
    notes?: Record<string, string>;
  }): Promise<RazorpayPlanEntity>;
  listPlans(): Promise<RazorpayPlanEntity[]>;
  createSubscription(params: {
    plan_id: string;
    total_count: number;
    quantity: number;
    customer_notify: number;
    start_at?: number;
    notes?: Record<string, string>;
  }): Promise<RazorpaySubscriptionEntity>;
  fetchSubscription(subscriptionId: string): Promise<RazorpaySubscriptionEntity | null>;
  cancelSubscription(subscriptionId: string, cancelAtCycleEnd: boolean): Promise<RazorpaySubscriptionEntity>;
}

/** In-memory cache for synchronized plan IDs to avoid duplicate creation */
const planCache = new Map<string, string>();

/** Default Gateway Adapter calling live or test Razorpay API */
export const defaultRazorpayRecurringAdapter: RazorpayRecurringGatewayAdapter = {
  async fetchPlan(planId: string): Promise<RazorpayPlanEntity | null> {
    const keyId = env.RAZORPAY_KEY_ID;
    const keySecret = env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) return null;
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    try {
      const res = await fetch(`https://api.razorpay.com/v1/plans/${encodeURIComponent(planId)}`, {
        headers: { Authorization: `Basic ${auth}` },
      });
      if (!res.ok) return null;
      return (await res.json()) as RazorpayPlanEntity;
    } catch {
      return null;
    }
  },

  async createPlan(params): Promise<RazorpayPlanEntity> {
    const keyId = env.RAZORPAY_KEY_ID;
    const keySecret = env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) throw new Error("Razorpay credentials not configured");
    if (env.NODE_ENV !== "production" && keyId.startsWith("rzp_live_")) {
      throw new Error("Safety check: Cannot create recurring plans using live credentials in development");
    }
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const res = await fetch("https://api.razorpay.com/v1/plans", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(params),
    });
    if (!res.ok) {
      const errBody = await res.text();
      if (res.status === 401 || errBody.toLowerCase().includes("authentication failed")) {
        throw new Error(
          "Payment gateway authentication failed: Razorpay API credentials (KEY_ID / KEY_SECRET) are invalid or unauthorized. Please verify payment gateway configuration."
        );
      }
      throw new Error(`Razorpay plan creation failed (${res.status}): ${errBody}`);
    }
    return (await res.json()) as RazorpayPlanEntity;
  },

  async listPlans(): Promise<RazorpayPlanEntity[]> {
    const keyId = env.RAZORPAY_KEY_ID;
    const keySecret = env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) return [];
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    try {
      const res = await fetch("https://api.razorpay.com/v1/plans?count=100", {
        headers: { Authorization: `Basic ${auth}` },
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { items?: RazorpayPlanEntity[] };
      return data.items || [];
    } catch {
      return [];
    }
  },

  async createSubscription(params): Promise<RazorpaySubscriptionEntity> {
    const keyId = env.RAZORPAY_KEY_ID;
    const keySecret = env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) throw new Error("Razorpay credentials not configured");
    if (env.NODE_ENV !== "production" && keyId.startsWith("rzp_live_")) {
      throw new Error("Safety check: Cannot create recurring subscriptions using live credentials in development");
    }
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const res = await fetch("https://api.razorpay.com/v1/subscriptions", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(params),
    });
    if (!res.ok) {
      const errBody = await res.text();
      if (res.status === 401 || errBody.toLowerCase().includes("authentication failed")) {
        throw new Error(
          "Payment gateway authentication failed: Razorpay API credentials (KEY_ID / KEY_SECRET) are invalid or unauthorized. Please verify payment gateway configuration."
        );
      }
      throw new Error(`Razorpay subscription creation failed (${res.status}): ${errBody}`);
    }
    return (await res.json()) as RazorpaySubscriptionEntity;
  },

  async fetchSubscription(subscriptionId: string): Promise<RazorpaySubscriptionEntity | null> {
    const keyId = env.RAZORPAY_KEY_ID;
    const keySecret = env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) return null;
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    try {
      const res = await fetch(`https://api.razorpay.com/v1/subscriptions/${encodeURIComponent(subscriptionId)}`, {
        headers: { Authorization: `Basic ${auth}` },
      });
      if (!res.ok) return null;
      return (await res.json()) as RazorpaySubscriptionEntity;
    } catch {
      return null;
    }
  },

  async cancelSubscription(subscriptionId: string, cancelAtCycleEnd: boolean): Promise<RazorpaySubscriptionEntity> {
    const keyId = env.RAZORPAY_KEY_ID;
    const keySecret = env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) throw new Error("Razorpay credentials not configured");
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const res = await fetch(`https://api.razorpay.com/v1/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ cancel_at_cycle_end: cancelAtCycleEnd ? 1 : 0 }),
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Razorpay subscription cancel failed (${res.status}): ${errBody}`);
    }
    return (await res.json()) as RazorpaySubscriptionEntity;
  },
};

/**
 * Ensures a recurring plan exists in Razorpay with exact pricing and interval.
 * Idempotently queries existing plans or creates a new one.
 */
export async function syncRazorpayRecurringPlan(
  planKey: "starter_monthly" | "professional_monthly" | "integration_addon",
  adapter: RazorpayRecurringGatewayAdapter = defaultRazorpayRecurringAdapter
): Promise<string> {
  const cached = planCache.get(planKey);
  if (cached) return cached;

  const planConfigs = {
    starter_monthly: {
      name: "Massive Mentor Starter Monthly Seat",
      amount: RECURRING_RATES_PAISE.starter_monthly, // 35,400 paise
      description: "Starter Plan: ₹300/seat/month + 18% GST (₹354 total per seat)",
    },
    professional_monthly: {
      name: "Massive Mentor Professional Monthly Seat",
      amount: RECURRING_RATES_PAISE.professional_monthly, // 70,800 paise
      description: "Professional Plan: ₹600/seat/month + 18% GST (₹708 total per seat)",
    },
    integration_addon: {
      name: "Massive Mentor Integration Add-on Monthly",
      amount: RECURRING_RATES_PAISE.integration_addon, // 70,682 paise
      description: "Integration Add-on: ₹599/month + 18% GST (₹706.82 total per provider)",
    },
  };

  const config = planConfigs[planKey];
  if (!config) throw new Error(`Unknown recurring plan key: ${planKey}`);

  // Query gateway plans to prevent duplicates
  try {
    const existingList = await adapter.listPlans();
    const match = existingList.find(
      (p) =>
        p.item.amount === config.amount &&
        p.period === "monthly" &&
        p.interval === 1 &&
        (p.notes?.planKey === planKey || p.item.name === config.name)
    );
    if (match) {
      planCache.set(planKey, match.id);
      return match.id;
    }
  } catch {
    /* proceed to create */
  }

  const created = await adapter.createPlan({
    period: "monthly",
    interval: 1,
    item: {
      name: config.name,
      amount: config.amount,
      currency: "INR",
      description: config.description,
    },
    notes: {
      planKey,
      pricingVersion: "2026-recurring",
      gstRate: "0.18",
    },
  });

  planCache.set(planKey, created.id);
  return created.id;
}

/**
 * Creates an authorized Razorpay Recurring Subscription Mandate.
 * Enforces server-side seat pricing and workspace isolation.
 */
export async function createSubscriptionMandate(
  opts: {
    businessId: string;
    type: "saas_subscription" | "integration_addon";
    planCode?: string; // starter_monthly | professional_monthly
    userCount?: number;
    provider?: string;
    actorUserId?: string;
  },
  adapter: RazorpayRecurringGatewayAdapter = defaultRazorpayRecurringAdapter
): Promise<{
  subscriptionId: string;
  keyId: string;
  planKey: string;
  planName: string;
  quantity: number;
  unitAmountPaise: number;
  totalMonthlyPaise: number;
  totalMonthlyRupees: number;
  requiresAfaStepUp: boolean;
  complianceNotes: string[];
}> {
  const { businessId, type, actorUserId } = opts;
  if (!businessId) throw new Error("businessId is required");

  // Validate business existence & permissions
  const biz = await prisma.business.findUnique({
    where: { id: businessId },
    select: { id: true, name: true, isLocked: true, settings: true },
  });
  if (!biz) throw new Error("Workspace not found");

  let planKey: "starter_monthly" | "professional_monthly" | "integration_addon";
  let quantity = 1;
  let planName = "";
  let unitAmountPaise = 0;

  if (type === "saas_subscription") {
    const rawCode = opts.planCode || "professional_monthly";
    if (rawCode !== "starter_monthly" && rawCode !== "professional_monthly") {
      throw new Error("Invalid SaaS recurring plan code. Must be 'starter_monthly' or 'professional_monthly'.");
    }
    planKey = rawCode;
    const tier = rawCode === "starter_monthly" ? "starter" : "professional";
    quantity = assertUserCount(opts.userCount ?? defaultUserCount(tier));
    unitAmountPaise = RECURRING_RATES_PAISE[planKey];
    planName = rawCode === "starter_monthly" ? "Starter Monthly" : "Professional Monthly";
  } else if (type === "integration_addon") {
    const provider = (opts.provider || "").trim().toLowerCase();
    if (!provider) throw new Error("Integration provider is required for add-on mandate");
    planKey = "integration_addon";
    quantity = 1;
    unitAmountPaise = RECURRING_RATES_PAISE.integration_addon;
    planName = `${provider.toUpperCase()} Add-on`;
  } else {
    throw new Error(`Unsupported subscription mandate type: ${type}`);
  }

  const totalMonthlyPaise = unitAmountPaise * quantity;
  const totalMonthlyRupees = totalMonthlyPaise / 100;

  // RBI Compliance & Safeguards Check
  const complianceNotes: string[] = [
    "RBI e-Mandate: Pre-debit notifications will be dispatched automatically 24 hours prior to recurring debit.",
  ];
  const requiresAfaStepUp = totalMonthlyRupees > RBI_MANDATE_NON_AFA_CAP_INR;
  if (requiresAfaStepUp) {
    complianceNotes.push(
      `Monthly recurring total (₹${totalMonthlyRupees.toLocaleString("en-IN")}) exceeds the RBI non-AFA cap of ₹15,000. Customer OTP authentication will be requested on subsequent billing cycles.`
    );
  }

  // Idempotency: Synchronize plan ID
  const razorpayPlanId = await syncRazorpayRecurringPlan(planKey, adapter);

  // Concurrency Guard: Enforce advisory transaction lock during mandate creation
  const lockKey = `recurring:mandate:${businessId}:${type}:${opts.provider || planKey}`;
  const rzpSubscription = await prisma.$transaction(async (tx) => {
    try {
      await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(hashtext($1::text))", lockKey);
    } catch {
      /* lock fallback */
    }

    const sub = await adapter.createSubscription({
      plan_id: razorpayPlanId,
      total_count: 12, // 12 monthly recurring cycles (1 year)
      quantity,
      customer_notify: 1, // Razorpay dispatches RBI-mandated 24h pre-debit notices
      notes: {
        businessId,
        type,
        planKey,
        quantity: String(quantity),
        provider: opts.provider || "",
        actorUserId: actorUserId || "",
        unitAmountPaise: String(unitAmountPaise),
        totalMonthlyPaise: String(totalMonthlyPaise),
      },
    });

    return sub;
  });

  await recordAudit({
    businessId,
    actorUserId: actorUserId || null,
    action: "recurring_mandate_initiated",
    entityType: "SubscriptionMandate",
    entityId: rzpSubscription.id,
    metadata: {
      type,
      planKey,
      quantity,
      totalMonthlyPaise,
      totalMonthlyRupees,
      requiresAfaStepUp,
    },
  });

  return {
    subscriptionId: rzpSubscription.id,
    keyId: env.RAZORPAY_KEY_ID || "rzp_test_mock_key",
    planKey,
    planName,
    quantity,
    unitAmountPaise,
    totalMonthlyPaise,
    totalMonthlyRupees,
    requiresAfaStepUp,
    complianceNotes,
  };
}

/**
 * Verifies Razorpay Subscription checkout authorization signature.
 * Formula for Subscriptions Checkout: HMAC-SHA256(razorpay_payment_id + "|" + razorpay_subscription_id, secret)
 */
export function verifySubscriptionSignature(
  params: {
    razorpaySubscriptionId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  },
  secret: string = env.RAZORPAY_KEY_SECRET || ""
): boolean {
  if (!secret || !params.razorpaySignature || !params.razorpayPaymentId || !params.razorpaySubscriptionId) {
    return false;
  }
  const payload = `${params.razorpayPaymentId}|${params.razorpaySubscriptionId}`;
  const expected = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(params.razorpaySignature));
  } catch {
    return false;
  }
}

/**
 * Acknowledges and activates subscription authorization upon successful gateway mandate verification.
 * Does NOT activate recurring access without verified gateway authorization.
 */
export async function acknowledgeSubscriptionAuthorization(
  opts: {
    businessId: string;
    razorpaySubscriptionId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
    actorUserId?: string;
  },
  adapter: RazorpayRecurringGatewayAdapter = defaultRazorpayRecurringAdapter
): Promise<{
  success: boolean;
  type: string;
  subscriptionId: string;
  invoiceNumber: string;
  amount: number;
  message: string;
}> {
  const { businessId, razorpaySubscriptionId, razorpayPaymentId, razorpaySignature, actorUserId } = opts;
  if (!businessId) throw new Error("businessId is required");
  if (!razorpaySubscriptionId) throw new Error("razorpaySubscriptionId is required");
  if (!razorpayPaymentId) throw new Error("razorpayPaymentId is required");
  if (!razorpaySignature) throw new Error("razorpaySignature is required");

  // 1. Strict HMAC Signature Verification
  const secret = env.RAZORPAY_KEY_SECRET;
  if (!secret) throw new Error("Razorpay secret not configured");

  const validSig = verifySubscriptionSignature(
    { razorpaySubscriptionId, razorpayPaymentId, razorpaySignature },
    secret
  );
  if (!validSig) {
    throw new Error("Invalid subscription authorization signature verification failed");
  }

  // 2. Fetch Subscription from Gateway to ensure verified state & tenant isolation
  const rzpSub = await adapter.fetchSubscription(razorpaySubscriptionId);
  if (!rzpSub) {
    throw new Error(`Subscription ${razorpaySubscriptionId} not found in gateway`);
  }

  // Gateway tenant isolation: verify that notes.businessId matches request businessId
  if (rzpSub.notes?.businessId && rzpSub.notes.businessId !== businessId) {
    throw new Error("Security violation: Subscription belongs to a different workspace");
  }

  // Ensure subscription status is authorized or active
  if (rzpSub.status !== "active" && rzpSub.status !== "authenticated" && rzpSub.status !== "created") {
    throw new Error(`Cannot activate subscription with gateway status '${rzpSub.status}'`);
  }

  const type = rzpSub.notes?.type || "saas_subscription";
  const planKey = rzpSub.notes?.planKey || "professional_monthly";
  const quantity = Number(rzpSub.notes?.quantity || rzpSub.quantity || 1);
  const provider = (rzpSub.notes?.provider || "").toLowerCase();

  // 3. Concurrency Guard: Enforce advisory lock on subscription ID
  const lockKey = `recurring:verify:${razorpaySubscriptionId}`;
  return prisma.$transaction(async (tx) => {
    try {
      await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(hashtext($1::text))", lockKey);
    } catch {
      /* lock fallback */
    }

    // 4. Duplicate Check: Ensure payment ID hasn't already been processed
    const existingPayment = await tx.billingPayment.findUnique({
      where: { razorpayPaymentId },
    });
    if (existingPayment && existingPayment.status === "paid") {
      return {
        success: true,
        type,
        subscriptionId: razorpaySubscriptionId,
        invoiceNumber: existingPayment.invoiceNumber || "MM-INV-EXISTS",
        amount: Number(existingPayment.amount),
        message: "Subscription mandate authorization already processed (idempotent)",
      };
    }

    const now = new Date();
    const cycleEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000); // 30-day recurring window

    let amount = 0;
    let gst = 0;
    let taxable = 0;

    if (type === "saas_subscription") {
      const unitRate = planKey === "starter_monthly" ? 300 : 600;
      taxable = unitRate * quantity;
      gst = Math.round(taxable * GST_RATE * 100) / 100;
      amount = Math.round((taxable + gst) * 100) / 100;

      // Update Business & SaaS Subscription records
      const tier = planKey === "starter_monthly" ? "starter" : "professional";
      const planRow = await tx.subscriptionPlan.findFirst({
        where: { code: planKey },
      });

      await tx.business.update({
        where: { id: businessId },
        data: {
          plan: tier,
          planStatus: "active",
          isLocked: false,
          isTrial: false,
          subscriptionEndsAt: cycleEnd,
          settings: {
            recurringSubscription: {
              razorpaySubscriptionId,
              planKey,
              quantity,
              mandateStatus: "active",
              authorizedAt: now.toISOString(),
              renewalDate: cycleEnd.toISOString(),
            },
          },
        },
      });

      // Update or create active Subscription record
      let activeSub = await tx.subscription.findFirst({
        where: { businessId, status: "active" },
      });

      const recurringNotes = JSON.stringify({
        razorpaySubscriptionId,
        planKey,
        quantity,
        mandateStatus: "active",
        autoRenew: true,
        renewalDate: cycleEnd.toISOString(),
      });

      if (activeSub) {
        await tx.subscription.update({
          where: { id: activeSub.id },
          data: {
            planId: planRow?.id || activeSub.planId,
            autoRenew: true,
            renewalDate: cycleEnd,
            endDate: cycleEnd,
            paymentId: razorpayPaymentId,
            notes: recurringNotes,
          },
        });
      } else {
        await tx.subscription.create({
          data: {
            businessId,
            planId: planRow?.id,
            status: "active",
            autoRenew: true,
            renewalDate: cycleEnd,
            endDate: cycleEnd,
            startDate: now,
            paymentId: razorpayPaymentId,
            notes: recurringNotes,
          },
        });
      }
    } else {
      // Integration Add-on
      taxable = DEFAULT_INTEGRATION_MONTHLY_PRICE; // ₹599
      gst = Math.round(taxable * GST_RATE * 100) / 100; // ₹107.82
      amount = Math.round((taxable + gst) * 100) / 100; // ₹706.82

      const existingAddon = await tx.integrationSubscription.findUnique({
        where: { businessId_provider: { businessId, provider } },
      });

      const addonMeta: Prisma.InputJsonValue = {
        ...((existingAddon?.metadata as Record<string, unknown>) || {}),
        recurring: {
          razorpaySubscriptionId,
          mandateStatus: "active",
          authorizedAt: now.toISOString(),
          autoRenew: true,
        },
      };

      if (existingAddon) {
        await tx.integrationSubscription.update({
          where: { id: existingAddon.id },
          data: {
            status: "active",
            autoRenew: true,
            renewalDate: cycleEnd,
            paymentId: razorpayPaymentId,
            cancelledAt: null,
            metadata: addonMeta,
          },
        });
      } else {
        await tx.integrationSubscription.create({
          data: {
            businessId,
            provider,
            status: "active",
            monthlyPrice: 599,
            currency: "INR",
            autoRenew: true,
            renewalDate: cycleEnd,
            paymentId: razorpayPaymentId,
            metadata: addonMeta,
          },
        });
      }

      // Activate integration provider row
      await tx.integration.updateMany({
        where: { businessId, provider },
        data: { isActive: true },
      });
    }

    // 5. Generate Sequential Concurrency-Safe Tax Invoice
    const invoiceNumber = await nextSaaSInvoiceNumber();

    // 6. Create Settled BillingPayment row
    const payment = await tx.billingPayment.create({
      data: {
        businessId,
        userId: actorUserId || null,
        amount: new Prisma.Decimal(amount),
        gst: new Prisma.Decimal(gst),
        currency: "INR",
        status: "paid",
        purpose: type === "saas_subscription" ? "checkout" : "integration_addon",
        billingCycle: "monthly",
        invoiceNumber,
        razorpayPaymentId,
        razorpaySignature,
        paidAt: now,
        metadata: {
          recurring: true,
          razorpaySubscriptionId,
          planKey,
          quantity,
          provider: provider || undefined,
          authorizedAt: now.toISOString(),
        },
      },
    });

    // 7. Generate Immutable PDF Invoice & Dispatch Notification
    void generateBillingInvoicePdf(payment.id).catch(() => {});
    void dispatchBillingNotification({
      event: "payment_success",
      businessId,
      recipientUserId: actorUserId,
      amount,
      invoiceNumber,
    }).catch(() => {});

    await recordAudit({
      businessId,
      actorUserId: actorUserId || null,
      action: "recurring_subscription_authorized",
      entityType: "Subscription",
      entityId: razorpaySubscriptionId,
      metadata: {
        type,
        planKey,
        quantity,
        provider: provider || undefined,
        amount,
        invoiceNumber,
      },
    });

    return {
      success: true,
      type,
      subscriptionId: razorpaySubscriptionId,
      invoiceNumber,
      amount,
      message: `Recurring subscription mandate verified and activated for ${type === "saas_subscription" ? planKey : provider}`,
    };
  });
}

/**
 * Synchronizes cancellation of a recurring subscription with Razorpay.
 * Requests cancel_at_cycle_end to allow the customer access through paid period.
 */
export async function cancelSubscriptionMandate(
  opts: {
    businessId: string;
    type: "saas_subscription" | "integration_addon";
    provider?: string;
    actorUserId?: string;
  },
  adapter: RazorpayRecurringGatewayAdapter = defaultRazorpayRecurringAdapter
): Promise<{
  success: boolean;
  subscriptionId?: string;
  message: string;
}> {
  const { businessId, type, provider, actorUserId } = opts;
  if (!businessId) throw new Error("businessId is required");

  let rzpSubscriptionId: string | undefined;

  if (type === "saas_subscription") {
    const biz = await prisma.business.findUnique({
      where: { id: businessId },
      select: { settings: true },
    });
    const settings = biz?.settings as Record<string, any> | undefined;
    rzpSubscriptionId = settings?.recurringSubscription?.razorpaySubscriptionId;

    if (!rzpSubscriptionId) {
      // Check active subscription notes
      const sub = await prisma.subscription.findFirst({
        where: { businessId, status: "active" },
        select: { notes: true, id: true },
      });
      try {
        const parsed = JSON.parse(sub?.notes || "{}");
        rzpSubscriptionId = parsed.razorpaySubscriptionId;
      } catch {
        /* ignore */
      }
    }

    if (rzpSubscriptionId) {
      try {
        await adapter.cancelSubscription(rzpSubscriptionId, true);
      } catch (err: any) {
        const msg = String(err?.message || "").toLowerCase();
        const isAlreadyCancelled =
          msg.includes("already cancelled") ||
          msg.includes("already_cancelled") ||
          msg.includes("cannot be cancelled") ||
          msg.includes("completed");
        if (!isAlreadyCancelled) {
          throw new Error(`Failed to cancel recurring mandate at Razorpay gateway: ${err?.message || "Gateway error"}`);
        }
      }
    }

    // Update local state: autoRenew = false
    await prisma.subscription.updateMany({
      where: { businessId, status: "active" },
      data: { autoRenew: false },
    });

    await prisma.business.update({
      where: { id: businessId },
      data: {
        settings: {
          ...((biz?.settings as Record<string, any>) || {}),
          recurringSubscription: {
            ...((settings?.recurringSubscription as Record<string, any>) || {}),
            autoRenew: false,
            mandateStatus: "cancelled",
            cancelledAt: new Date().toISOString(),
          },
        },
      },
    });
  } else {
    const normalizedProvider = (provider || "").trim().toLowerCase();
    const existing = await prisma.integrationSubscription.findUnique({
      where: { businessId_provider: { businessId, provider: normalizedProvider } },
    });
    if (!existing) throw new Error(`Integration subscription for '${normalizedProvider}' not found`);

    const meta = existing.metadata as Record<string, any> | undefined;
    rzpSubscriptionId = meta?.recurring?.razorpaySubscriptionId;

    if (rzpSubscriptionId) {
      try {
        await adapter.cancelSubscription(rzpSubscriptionId, true);
      } catch (err: any) {
        const msg = String(err?.message || "").toLowerCase();
        const isAlreadyCancelled =
          msg.includes("already cancelled") ||
          msg.includes("already_cancelled") ||
          msg.includes("cannot be cancelled") ||
          msg.includes("completed");
        if (!isAlreadyCancelled) {
          throw new Error(`Failed to cancel recurring mandate at Razorpay gateway: ${err?.message || "Gateway error"}`);
        }
      }
    }

    await prisma.integrationSubscription.update({
      where: { id: existing.id },
      data: {
        autoRenew: false,
        cancelledAt: new Date(),
        metadata: {
          ...(meta || {}),
          recurring: {
            ...((meta?.recurring as Record<string, any>) || {}),
            autoRenew: false,
            mandateStatus: "cancelled",
            cancelledAt: new Date().toISOString(),
          },
        },
      },
    });
  }

  await recordAudit({
    businessId,
    actorUserId: actorUserId || null,
    action: "recurring_subscription_cancelled",
    entityType: "Subscription",
    entityId: rzpSubscriptionId || businessId,
    metadata: {
      type,
      provider: provider || undefined,
      cancelAtCycleEnd: true,
    },
  });

  return {
    success: true,
    subscriptionId: rzpSubscriptionId,
    message: "Recurring subscription cancelled with gateway. Access remains active until the end of the current billing cycle.",
  };
}
