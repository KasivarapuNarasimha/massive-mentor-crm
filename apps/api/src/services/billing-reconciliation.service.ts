/**
 * Massive Mentor CRM — Billing & Financial Reconciliation Engine
 * 
 * Provides read-only dry-run auditing and explicit authorized correction workflows.
 * Reconciles SaaS subscriptions and integration add-ons separately against Razorpay records.
 * NEVER activates subscriptions from unverified records.
 * NEVER automatically modifies settled financial records or issues automatic refunds.
 */
import { prisma } from "../lib/prisma.js";
import { env } from "../config/env.js";
import { recordAudit } from "./audit.service.js";

export interface RazorpayPaymentEntity {
  id: string;
  order_id?: string | null;
  amount: number; // in integer paise
  currency: string;
  status: "created" | "authorized" | "captured" | "refunded" | "failed";
  notes?: Record<string, string>;
  created_at?: number;
}

export interface RazorpayOrderEntity {
  id: string;
  amount: number; // in integer paise
  status: "created" | "attempted" | "paid";
  currency: string;
  notes?: Record<string, string>;
}

export interface RazorpayReconciliationAdapter {
  fetchPayment(paymentId: string): Promise<RazorpayPaymentEntity | null>;
  fetchOrder(orderId: string): Promise<RazorpayOrderEntity | null>;
  listPayments?(from?: Date, to?: Date): Promise<RazorpayPaymentEntity[]>;
}

export interface DiscrepancyRecord {
  id: string;
  businessId: string;
  paymentId?: string | null;
  orderId?: string | null;
  razorpayPaymentId?: string | null;
  category: "saas_subscription" | "integration_addon";
  discrepancyType:
    | "missing_in_razorpay"
    | "missing_in_local"
    | "amount_mismatch"
    | "currency_mismatch"
    | "status_mismatch"
    | "duplicate_payment";
  expected: Record<string, unknown>;
  actual: Record<string, unknown>;
  timestamp: string;
  severity: "low" | "medium" | "high" | "critical";
  suggestedAction: string;
}

export interface ReconciliationReport {
  timestamp: string;
  dryRun: boolean;
  totalLocalChecked: number;
  totalRazorpayChecked: number;
  matchedCount: number;
  discrepancies: DiscrepancyRecord[];
  summary: {
    missingInRazorpay: number;
    missingInLocal: number;
    amountMismatches: number;
    currencyMismatches: number;
    statusMismatches: number;
    duplicates: number;
    saasDiscrepancies: number;
    integrationDiscrepancies: number;
  };
}

/** Default production Razorpay adapter */
export const defaultRazorpayAdapter: RazorpayReconciliationAdapter = {
  async fetchPayment(paymentId: string): Promise<RazorpayPaymentEntity | null> {
    const keyId = env.RAZORPAY_KEY_ID;
    const keySecret = env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) return null;

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    try {
      const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
        headers: { Authorization: `Basic ${auth}` },
      });
      if (!res.ok) return null;
      return (await res.json()) as RazorpayPaymentEntity;
    } catch {
      return null;
    }
  },

  async fetchOrder(orderId: string): Promise<RazorpayOrderEntity | null> {
    const keyId = env.RAZORPAY_KEY_ID;
    const keySecret = env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) return null;

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    try {
      const res = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}`, {
        headers: { Authorization: `Basic ${auth}` },
      });
      if (!res.ok) return null;
      return (await res.json()) as RazorpayOrderEntity;
    } catch {
      return null;
    }
  },

  async listPayments(from?: Date, to?: Date): Promise<RazorpayPaymentEntity[]> {
    const keyId = env.RAZORPAY_KEY_ID;
    const keySecret = env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) return [];

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const params = new URLSearchParams();
    params.set("count", "100");
    if (from) params.set("from", String(Math.floor(from.getTime() / 1000)));
    if (to) params.set("to", String(Math.floor(to.getTime() / 1000)));

    try {
      const res = await fetch(`https://api.razorpay.com/v1/payments?${params.toString()}`, {
        headers: { Authorization: `Basic ${auth}` },
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { items?: RazorpayPaymentEntity[] };
      return data.items || [];
    } catch {
      return [];
    }
  },
};

/**
 * Executes financial payment reconciliation.
 * Defaults to read-only dry-run mode.
 */
export async function reconcileBillingPayments(opts?: {
  businessId?: string;
  startDate?: Date;
  endDate?: Date;
  dryRun?: boolean;
  adapter?: RazorpayReconciliationAdapter;
}): Promise<ReconciliationReport> {
  const dryRun = opts?.dryRun ?? true;
  const adapter = opts?.adapter || defaultRazorpayAdapter;
  const now = new Date();

  const whereClause: Record<string, unknown> = {};
  if (opts?.businessId) {
    whereClause.businessId = opts.businessId;
  }
  if (opts?.startDate || opts?.endDate) {
    whereClause.createdAt = {};
    if (opts.startDate) (whereClause.createdAt as Record<string, Date>).gte = opts.startDate;
    if (opts.endDate) (whereClause.createdAt as Record<string, Date>).lte = opts.endDate;
  }

  // Fetch local BillingPayment records
  const localPayments = await prisma.billingPayment.findMany({
    where: whereClause,
    orderBy: { createdAt: "desc" },
  });

  const discrepancies: DiscrepancyRecord[] = [];
  let matchedCount = 0;

  // Track duplicates by razorpayPaymentId or razorpayOrderId
  const seenPaymentIds = new Map<string, string[]>();
  const seenOrderIds = new Map<string, string[]>();
  for (const lp of localPayments) {
    if (lp.razorpayPaymentId) {
      const existing = seenPaymentIds.get(lp.razorpayPaymentId) || [];
      existing.push(lp.id);
      seenPaymentIds.set(lp.razorpayPaymentId, existing);
    }
    if (lp.razorpayOrderId && (lp.status === "paid" || lp.status === "authorized")) {
      const existing = seenOrderIds.get(lp.razorpayOrderId) || [];
      existing.push(lp.id);
      seenOrderIds.set(lp.razorpayOrderId, existing);
    }
  }

  for (const [rPaymentId, ids] of seenPaymentIds.entries()) {
    if (ids.length > 1) {
      const p = localPayments.find((x) => x.id === ids[0])!;
      discrepancies.push({
        id: `dup_pay_${rPaymentId}_${Date.now()}`,
        businessId: p.businessId,
        paymentId: ids.join(", "),
        razorpayPaymentId: rPaymentId,
        category: p.purpose === "integration_addon" ? "integration_addon" : "saas_subscription",
        discrepancyType: "duplicate_payment",
        expected: { maxAllowedRecords: 1 },
        actual: { recordCount: ids.length, localPaymentIds: ids },
        timestamp: now.toISOString(),
        severity: "critical",
        suggestedAction: "Audit duplicate local rows; verify whether multiple charges occurred or deduplication failed.",
      });
    }
  }

  for (const [rOrderId, ids] of seenOrderIds.entries()) {
    if (ids.length > 1) {
      const p = localPayments.find((x) => x.id === ids[0])!;
      discrepancies.push({
        id: `dup_order_${rOrderId}_${Date.now()}`,
        businessId: p.businessId,
        paymentId: ids.join(", "),
        orderId: rOrderId,
        category: p.purpose === "integration_addon" ? "integration_addon" : "saas_subscription",
        discrepancyType: "duplicate_payment",
        expected: { maxAllowedRecords: 1 },
        actual: { recordCount: ids.length, localPaymentIds: ids },
        timestamp: now.toISOString(),
        severity: "critical",
        suggestedAction: "Multiple paid records for same order ID. Audit duplicate captured charges.",
      });
    }
  }

  // Check each local payment against Razorpay
  for (const payment of localPayments) {
    const isIntegration = payment.purpose === "integration_addon";
    const category = isIntegration ? "integration_addon" : "saas_subscription";

    // 1. If no razorpayPaymentId and status is 'paid', flag missing razorpay ID
    if (!payment.razorpayPaymentId && payment.status === "paid") {
      discrepancies.push({
        id: `miss_rzp_id_${payment.id}`,
        businessId: payment.businessId,
        paymentId: payment.id,
        orderId: payment.razorpayOrderId,
        category,
        discrepancyType: "missing_in_razorpay",
        expected: { status: "paid", requiresRazorpayPaymentId: true },
        actual: { status: payment.status, razorpayPaymentId: null },
        timestamp: now.toISOString(),
        severity: "critical",
        suggestedAction: "Payment marked paid without Razorpay transaction ID. Verify manual activation or audit trail.",
      });
      continue;
    }

    if (!payment.razorpayPaymentId) continue;

    // Fetch from Razorpay
    const rzpPayment = await adapter.fetchPayment(payment.razorpayPaymentId);

    if (!rzpPayment) {
      // Missing in Razorpay entirely
      if (payment.status === "paid" || payment.status === "authorized") {
        discrepancies.push({
          id: `not_in_rzp_${payment.id}`,
          businessId: payment.businessId,
          paymentId: payment.id,
          orderId: payment.razorpayOrderId,
          razorpayPaymentId: payment.razorpayPaymentId,
          category,
          discrepancyType: "missing_in_razorpay",
          expected: { existsInRazorpay: true, status: payment.status },
          actual: { existsInRazorpay: false },
          timestamp: now.toISOString(),
          severity: "critical",
          suggestedAction: "Payment ID not found in Razorpay. Verify environment credentials or synthetic record injection.",
        });
      }
      continue;
    }

    // 2. Currency check
    if (rzpPayment.currency.toUpperCase() !== payment.currency.toUpperCase()) {
      discrepancies.push({
        id: `curr_mismatch_${payment.id}`,
        businessId: payment.businessId,
        paymentId: payment.id,
        razorpayPaymentId: payment.razorpayPaymentId,
        category,
        discrepancyType: "currency_mismatch",
        expected: { currency: payment.currency },
        actual: { currency: rzpPayment.currency },
        timestamp: now.toISOString(),
        severity: "high",
        suggestedAction: "Currency mismatch between CRM and payment gateway. Check international billing setup.",
      });
    }

    // 3. Amount check (integer paise precision)
    const expectedPaise = Math.round(Number(payment.amount) * 100);
    const capturedPaise = rzpPayment.amount;

    if (capturedPaise !== expectedPaise) {
      discrepancies.push({
        id: `amt_mismatch_${payment.id}`,
        businessId: payment.businessId,
        paymentId: payment.id,
        orderId: payment.razorpayOrderId,
        razorpayPaymentId: payment.razorpayPaymentId,
        category,
        discrepancyType: "amount_mismatch",
        expected: { expectedPaise, expectedAmount: Number(payment.amount) },
        actual: { capturedPaise, capturedAmount: capturedPaise / 100 },
        timestamp: now.toISOString(),
        severity: "critical",
        suggestedAction: "Captured gateway amount differs from expected invoice amount. Requires financial review.",
      });
    }

    // 4. Status check
    const isRzpCaptured = rzpPayment.status === "captured";
    const isLocalPaid = payment.status === "paid";
    const isRzpRefunded = rzpPayment.status === "refunded";
    const isLocalRefunded = payment.status === "refunded";

    if (isRzpCaptured && !isLocalPaid) {
      discrepancies.push({
        id: `stat_mismatch_${payment.id}`,
        businessId: payment.businessId,
        paymentId: payment.id,
        orderId: payment.razorpayOrderId,
        razorpayPaymentId: payment.razorpayPaymentId,
        category,
        discrepancyType: "status_mismatch",
        expected: { status: "paid" },
        actual: { localStatus: payment.status, gatewayStatus: rzpPayment.status },
        timestamp: now.toISOString(),
        severity: "high",
        suggestedAction: "Payment is captured in Razorpay but local status is not 'paid'. Webhook might have dropped.",
      });
    } else if (isRzpRefunded && !isLocalRefunded) {
      discrepancies.push({
        id: `stat_ref_mismatch_${payment.id}`,
        businessId: payment.businessId,
        paymentId: payment.id,
        orderId: payment.razorpayOrderId,
        razorpayPaymentId: payment.razorpayPaymentId,
        category,
        discrepancyType: "status_mismatch",
        expected: { status: "refunded" },
        actual: { localStatus: payment.status, gatewayStatus: rzpPayment.status },
        timestamp: now.toISOString(),
        severity: "high",
        suggestedAction: "Payment was refunded in Razorpay but local status is still active.",
      });
    } else if (isRzpCaptured && isLocalPaid && capturedPaise === expectedPaise) {
      matchedCount++;
    }
  }

  // 5. If listPayments is supported, detect payments present in Razorpay but missing in CRM
  let totalRazorpayChecked = 0;
  if (adapter.listPayments) {
    const gatewayPayments = await adapter.listPayments(opts?.startDate, opts?.endDate);
    totalRazorpayChecked = gatewayPayments.length;

    const localPaymentSet = new Set(localPayments.map((p) => p.razorpayPaymentId).filter(Boolean));

    for (const gp of gatewayPayments) {
      if (gp.status === "captured" && !localPaymentSet.has(gp.id)) {
        const businessId = gp.notes?.businessId || "unknown_workspace";
        const isIntegration = gp.notes?.purpose === "integration_addon" || Boolean(gp.notes?.provider);

        discrepancies.push({
          id: `miss_local_${gp.id}`,
          businessId,
          orderId: gp.order_id,
          razorpayPaymentId: gp.id,
          category: isIntegration ? "integration_addon" : "saas_subscription",
          discrepancyType: "missing_in_local",
          expected: { existsInLocalDb: true },
          actual: { existsInLocalDb: false, gatewayAmount: gp.amount / 100 },
          timestamp: now.toISOString(),
          severity: "high",
          suggestedAction: "Payment captured in Razorpay has no matching BillingPayment row in CRM. Ingest manually if valid.",
        });
      }
    }
  }

  const summary = {
    missingInRazorpay: discrepancies.filter((d) => d.discrepancyType === "missing_in_razorpay").length,
    missingInLocal: discrepancies.filter((d) => d.discrepancyType === "missing_in_local").length,
    amountMismatches: discrepancies.filter((d) => d.discrepancyType === "amount_mismatch").length,
    currencyMismatches: discrepancies.filter((d) => d.discrepancyType === "currency_mismatch").length,
    statusMismatches: discrepancies.filter((d) => d.discrepancyType === "status_mismatch").length,
    duplicates: discrepancies.filter((d) => d.discrepancyType === "duplicate_payment").length,
    saasDiscrepancies: discrepancies.filter((d) => d.category === "saas_subscription").length,
    integrationDiscrepancies: discrepancies.filter((d) => d.category === "integration_addon").length,
  };

  return {
    timestamp: now.toISOString(),
    dryRun,
    totalLocalChecked: localPayments.length,
    totalRazorpayChecked,
    matchedCount,
    discrepancies,
    summary,
  };
}

/**
 * Applies explicit, authorized manual correction for a verified discrepancy.
 * NEVER called automatically. Requires actor user ID and administrator approval.
 */
export async function applyAuthorizedFinancialCorrection(opts: {
  discrepancyId: string;
  paymentId: string;
  correctionAction: "mark_paid" | "mark_failed" | "mark_refunded";
  actorUserId: string;
  reason: string;
  adapter?: RazorpayReconciliationAdapter;
}) {
  const { paymentId, correctionAction, actorUserId, reason } = opts;
  if (!actorUserId) throw new Error("Actor user ID required for authorized financial correction");
  if (!reason || reason.trim().length < 10) {
    throw new Error("Detailed reason (minimum 10 characters) is required for financial correction");
  }

  const payment = await prisma.billingPayment.findUnique({
    where: { id: paymentId },
  });
  if (!payment) throw new Error("Payment record not found");

  const adapter = opts.adapter || defaultRazorpayAdapter;

  // Verify against gateway before performing any change
  if (payment.razorpayPaymentId) {
    const rzp = await adapter.fetchPayment(payment.razorpayPaymentId);
    if (correctionAction === "mark_paid" && (!rzp || rzp.status !== "captured")) {
      throw new Error("Cannot mark payment as paid: Gateway verification failed or payment is not captured");
    }
    if (correctionAction === "mark_refunded" && (!rzp || rzp.status !== "refunded")) {
      throw new Error("Cannot mark payment as refunded: Gateway verification shows payment is not refunded");
    }
  }

  const prevStatus = payment.status;
  const updated = await prisma.billingPayment.update({
    where: { id: paymentId },
    data: {
      status: correctionAction === "mark_paid" ? "paid" : correctionAction === "mark_failed" ? "failed" : "refunded",
      metadata: {
        ...((payment.metadata as Record<string, unknown>) || {}),
        reconciliationCorrection: {
          previousStatus: prevStatus,
          correctedStatus: correctionAction,
          actorUserId,
          reason,
          correctedAt: new Date().toISOString(),
        },
      },
    },
  });

  await recordAudit({
    businessId: payment.businessId,
    actorUserId,
    action: "billing_reconciliation_correction",
    entityType: "BillingPayment",
    entityId: payment.id,
    metadata: {
      previousStatus: prevStatus,
      newStatus: updated.status,
      reason,
    },
  });

  return { success: true, payment: updated };
}
