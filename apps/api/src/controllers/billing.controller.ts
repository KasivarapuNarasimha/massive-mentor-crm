import { Response, Request } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import * as billing from "../services/saas-billing.service.js";
import { evaluateBillingAccess } from "../services/billing-access.service.js";
import { listActivePlans } from "../services/subscription-plan.service.js";
import { processRazorpayWebhook } from "../services/billing-webhook.service.js";
import { validateCoupon } from "../services/billing-coupon.service.js";
import { defaultUserCount, parsePlanCode, quoteSaasCharge } from "../services/saas-pricing.js";
import { prisma } from "../lib/prisma.js";
import fs from "node:fs";

export async function getAccess(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const access = await evaluateBillingAccess(req.user.id, req.businessId);
    res.json({ success: true, data: { access } });
  } catch (e) {
    res.status(400).json({ success: false, error: e instanceof Error ? e.message : "Failed" });
  }
}

/**
 * HEAD /api/billing/stream — for curl -I / uptime probes.
 * requireAuth already returned 401 if no Bearer token.
 * With a valid token, return 200 with SSE content-type (no body).
 */
export async function subscriptionStreamHead(req: AuthenticatedRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ success: false, error: "Not authenticated" });
  }
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("X-Accel-Buffering", "no");
  return res.status(200).end();
}

/**
 * GET /api/billing/stream — Server-Sent Events for live subscription sync.
 * Super Admin plan changes push here so open CRM tabs refresh in seconds.
 * Mounted as: app.use("/api/billing", billingRoutes) + router.get("/stream")
 * → full path /api/billing/stream
 */
export async function subscriptionStream(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: "Not authenticated" });
    }

    const { getUserBusinessId } = await import("../services/field-engine.service.js");
    const businessId = req.businessId || (await getUserBusinessId(req.user.id));
    if (!businessId) {
      return res.status(400).json({ success: false, error: "No business context" });
    }

    // Disable proxy buffering for nginx (X-Accel-Buffering)
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    if (typeof (res as { flushHeaders?: () => void }).flushHeaders === "function") {
      (res as { flushHeaders: () => void }).flushHeaders();
    }

    const writeEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    // Connected ack — client may also force-refresh
    writeEvent("connected", {
      businessId,
      at: new Date().toISOString(),
    });

    // Push current snapshot so late-joiners are correct immediately
    try {
      const access = await evaluateBillingAccess(req.user.id, businessId);
      writeEvent("subscription", {
        type: "subscription_snapshot",
        businessId,
        at: new Date().toISOString(),
        plan: access.plan,
        planStatus: access.planStatus,
        isTrial: access.isTrial,
        isLocked: access.isLocked,
        subscriptionEndsAt: access.subscriptionEndsAt,
        trialEndsAt: access.trialEndsAt,
        trialDaysRemaining: access.trialDaysRemaining,
        source: "snapshot",
      });
    } catch {
      /* non-fatal */
    }

    const { subscribeSubscriptionChanges } = await import(
      "../services/subscription-realtime.service.js"
    );
    const unsub = subscribeSubscriptionChanges(businessId, (payload) => {
      writeEvent("subscription", payload);
    });

    // Keep-alive (proxies drop idle connections)
    const heartbeat = setInterval(() => {
      try {
        res.write(`: heartbeat ${Date.now()}\n\n`);
      } catch {
        /* closed */
      }
    }, 20_000);

    const cleanup = () => {
      clearInterval(heartbeat);
      unsub();
    };
    req.on("close", cleanup);
    req.on("error", cleanup);
  } catch (e) {
    console.error("[billing] subscriptionStream:", e);
    if (!res.headersSent) {
      res.status(500).json({ success: false, error: "Stream failed" });
    } else {
      try {
        res.end();
      } catch {
        /* ignore */
      }
    }
  }
}

export async function getOverview(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const data = await billing.getBillingOverview(req.user.id, req.businessId);
    res.json({ success: true, data });
  } catch (e) {
    res.status(400).json({ success: false, error: e instanceof Error ? e.message : "Failed" });
  }
}

export async function listPlans(_req: AuthenticatedRequest, res: Response) {
  try {
    const plans = await listActivePlans();
    res.json({
      success: true,
      data: {
        plans,
        razorpayKeyId: billing.getRazorpayPublicKey(),
        razorpayEnabled: billing.razorpayConfigured(),
      },
    });
  } catch (e) {
    res.status(400).json({ success: false, error: e instanceof Error ? e.message : "Failed" });
  }
}

export async function previewCheckout(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const planCode = String(req.body?.planCode || "");
    if (!planCode) return res.status(400).json({ success: false, error: "planCode is required" });
    const purpose = req.body?.purpose as billing.CheckoutPurpose | undefined;
    const rawUsers = req.body?.userCount;
    const userCount =
      rawUsers == null || rawUsers === ""
        ? undefined
        : Number(rawUsers);
    const data = await billing.previewCheckout(req.user.id, planCode, {
      couponCode: req.body?.couponCode ? String(req.body.couponCode) : undefined,
      purpose: purpose || "checkout",
      userCount,
      businessId: req.businessId,
    });
    res.json({ success: true, data });
  } catch (e) {
    res.status(400).json({ success: false, error: e instanceof Error ? e.message : "Failed" });
  }
}

export async function createOrder(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });

    const { resolveActorRole } = await import("../services/tenant-scope.service.js");
    const actorRole = req.workspaceRole || (await resolveActorRole(req.user.id, req.businessId).catch(() => req.user?.role));
    const ADMIN_ROLES = ["owner", "admin", "business_admin", "ceo", "super_admin"];
    if (!ADMIN_ROLES.includes(String(actorRole || "").toLowerCase())) {
      return res.status(403).json({
        success: false,
        error: "Only business administrators can initiate billing checkout",
      });
    }

    const planCode = String(req.body?.planCode || "");
    if (!planCode) return res.status(400).json({ success: false, error: "planCode is required" });
    const purpose = req.body?.purpose as billing.CheckoutPurpose | undefined;
    const rawUsers = req.body?.userCount;
    const userCount =
      rawUsers == null || rawUsers === ""
        ? undefined
        : Number(rawUsers);
    const data = await billing.createCheckoutOrder(req.user.id, planCode, {
      couponCode: req.body?.couponCode ? String(req.body.couponCode) : undefined,
      purpose: purpose || "checkout",
      previousPaymentId: req.body?.previousPaymentId
        ? String(req.body.previousPaymentId)
        : undefined,
      userCount,
      businessId: req.businessId,
    });
    res.status(201).json({ success: true, data });
  } catch (e) {
    res.status(400).json({ success: false, error: e instanceof Error ? e.message : "Failed" });
  }
}

/** Client callback — does not activate; webhook does */
export async function verifyPayment(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const data = await billing.acknowledgeCheckoutPayment(req.user.id, {
      razorpay_order_id: String(req.body?.razorpay_order_id || ""),
      razorpay_payment_id: String(req.body?.razorpay_payment_id || ""),
      razorpay_signature: String(req.body?.razorpay_signature || ""),
      paymentId: req.body?.paymentId ? String(req.body.paymentId) : undefined,
      businessId: req.businessId,
    });
    res.json({ success: true, data });
  } catch (e) {
    res.status(400).json({ success: false, error: e instanceof Error ? e.message : "Payment verification failed" });
  }
}

export async function paymentStatus(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const data = await billing.getPaymentStatus(req.user.id, String(req.params.id), req.businessId);
    res.json({ success: true, data });
  } catch (e) {
    res.status(400).json({ success: false, error: e instanceof Error ? e.message : "Failed" });
  }
}

export async function retryPayment(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const data = await billing.retryPayment(req.user.id, String(req.body?.paymentId || req.params.id), req.businessId);
    res.status(201).json({ success: true, data });
  } catch (e) {
    res.status(400).json({ success: false, error: e instanceof Error ? e.message : "Failed" });
  }
}

export async function validateCouponHandler(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const planCode = String(req.body?.planCode || "");
    const code = String(req.body?.code || "");
    const plans = await listActivePlans();
    const plan = plans.find((p) => p.code === planCode);
    if (!plan) return res.status(400).json({ success: false, error: "Invalid plan" });
    const parsed = parsePlanCode(plan.code);
    if (!parsed || parsed.tier === "enterprise" || parsed.tier === "free") {
      return res.status(400).json({ success: false, error: "Enterprise or free pricing is not payable through checkout." });
    }
    const tier = parsed.tier as "starter" | "professional";
    const rawUsers = req.body?.userCount;
    const userCount =
      rawUsers == null || rawUsers === ""
        ? defaultUserCount(tier)
        : Number(rawUsers);
    const quote = quoteSaasCharge({
      planCode: plan.code,
      purpose: "checkout",
      userCount,
      setupFeePaid: true,
    });
    const data = await validateCoupon({
      code,
      planCode,
      basePrice: quote.subscriptionBase,
    });
    res.json({ success: data.ok, data, error: data.error });
  } catch (e) {
    res.status(400).json({ success: false, error: e instanceof Error ? e.message : "Failed" });
  }
}

export async function downloadInvoicePdf(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const { getUserBusinessId } = await import("../services/field-engine.service.js");
    const businessId = req.businessId || (await getUserBusinessId(req.user.id));
    if (!businessId) {
      return res.status(403).json({ success: false, error: "Business context required" });
    }
    const payment = await prisma.billingPayment.findFirst({
      where: { id: String(req.params.id), businessId },
    });
    if (!payment) {
      return res.status(404).json({ success: false, error: "Invoice not found" });
    }
    if (!payment.invoicePdfPath || !fs.existsSync(payment.invoicePdfPath)) {
      const { generateBillingInvoicePdf } = await import("../services/billing-invoice-pdf.service.js");
      if (payment.status === "paid") {
        const pdf = await generateBillingInvoicePdf(payment.id);
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${pdf.invoiceNumber}.pdf"`
        );
        return fs.createReadStream(pdf.absolutePath).pipe(res);
      }
      return res.status(404).json({ success: false, error: "Invoice PDF not found" });
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${payment.invoiceNumber || payment.id}.pdf"`
    );
    fs.createReadStream(payment.invoicePdfPath).pipe(res);
  } catch (e) {
    res.status(400).json({ success: false, error: e instanceof Error ? e.message : "Failed" });
  }
}

/** Raw body webhook — mounted with express.raw */
export async function razorpayWebhook(req: Request, res: Response) {
  try {
    const signature = String(req.headers["x-razorpay-signature"] || "");
    const rawBody = (req as Request & { body: Buffer | string }).body;
    const result = await processRazorpayWebhook({
      rawBody: rawBody || "",
      signature,
      headers: req.headers as Record<string, string | string[] | undefined>,
    });
    if (!result.ok && result.message === "Invalid webhook signature") {
      return res.status(400).json({ success: false, error: result.message });
    }
    res.json({ success: result.ok, ...result });
  } catch (e) {
    console.error("[razorpay webhook]", e);
    res.status(500).json({ success: false, error: "Webhook error" });
  }
}

export async function reconcilePaymentsHandler(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const { reconcileBillingPayments } = await import("../services/billing-reconciliation.service.js");
    const dryRun = req.body?.dryRun !== false;
    const report = await reconcileBillingPayments({
      businessId: req.businessId,
      dryRun,
    });
    res.json({ success: true, data: report });
  } catch (e) {
    res.status(400).json({ success: false, error: e instanceof Error ? e.message : "Reconciliation failed" });
  }
}

export async function refundPaymentHandler(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const { initiatePaymentRefund } = await import("../services/billing-refund.service.js");
    const paymentId = String(req.params.id);
    const amount = typeof req.body?.amount === "number" ? req.body.amount : undefined;
    const reason = String(req.body?.reason || "");
    const result = await initiatePaymentRefund({
      paymentId,
      amount,
      reason,
      actorUserId: req.user.id,
    });
    res.json({ success: true, data: result });
  } catch (e) {
    res.status(400).json({ success: false, error: e instanceof Error ? e.message : "Refund failed" });
  }
}

export async function listFailedWebhooksHandler(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const { listFailedWebhookEvents } = await import("../services/billing-webhook.service.js");
    const status = req.query?.status as "failed" | "dead_letter" | undefined;
    const data = await listFailedWebhookEvents({ status });
    res.json({ success: true, data });
  } catch (e) {
    res.status(400).json({ success: false, error: e instanceof Error ? e.message : "Failed to list webhooks" });
  }
}

export async function replayWebhookHandler(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const { replayWebhookEvent } = await import("../services/billing-webhook.service.js");
    const eventId = String(req.params.id);
    const result = await replayWebhookEvent({
      eventId,
      actorUserId: req.user.id,
    });
    res.json({ success: true, data: result });
  } catch (e) {
    res.status(400).json({ success: false, error: e instanceof Error ? e.message : "Replay failed" });
  }
}

// ─────────────────────────────────────────────────────────────
// Phase 4C.1: Razorpay Recurring Subscription & Mandate Endpoints
// ─────────────────────────────────────────────────────────────

export async function createRecurringMandateHandler(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const { createSubscriptionMandate } = await import("../services/billing-recurring.service.js");
    const { type, planCode, userCount, provider } = req.body || {};
    const result = await createSubscriptionMandate({
      businessId: req.businessId!,
      type: type || "saas_subscription",
      planCode,
      userCount: typeof userCount === "number" ? userCount : undefined,
      provider,
      actorUserId: req.user.id,
    });
    res.status(201).json({ success: true, data: result });
  } catch (e) {
    res.status(400).json({ success: false, error: e instanceof Error ? e.message : "Failed to create mandate" });
  }
}

export async function verifyRecurringMandateHandler(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const { acknowledgeSubscriptionAuthorization } = await import("../services/billing-recurring.service.js");
    const { razorpaySubscriptionId, razorpayPaymentId, razorpaySignature } = req.body || {};
    const result = await acknowledgeSubscriptionAuthorization({
      businessId: req.businessId!,
      razorpaySubscriptionId: String(razorpaySubscriptionId || ""),
      razorpayPaymentId: String(razorpayPaymentId || ""),
      razorpaySignature: String(razorpaySignature || ""),
      actorUserId: req.user.id,
    });
    res.json({ success: true, data: result });
  } catch (e) {
    res.status(400).json({ success: false, error: e instanceof Error ? e.message : "Mandate authorization verification failed" });
  }
}

export async function cancelRecurringMandateHandler(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const { cancelSubscriptionMandate } = await import("../services/billing-recurring.service.js");
    const { type, provider } = req.body || {};
    const result = await cancelSubscriptionMandate({
      businessId: req.businessId!,
      type: type || "saas_subscription",
      provider,
      actorUserId: req.user.id,
    });
    res.json({ success: true, data: result });
  } catch (e) {
    res.status(400).json({ success: false, error: e instanceof Error ? e.message : "Mandate cancellation failed" });
  }
}

export async function getRecurringMandateStatusHandler(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const biz = await prisma.business.findUnique({
      where: { id: req.businessId! },
      select: { settings: true, plan: true, planStatus: true, subscriptionEndsAt: true },
    });
    const sub = await prisma.subscription.findFirst({
      where: { businessId: req.businessId!, status: "active" },
    });
    const addons = await prisma.integrationSubscription.findMany({
      where: { businessId: req.businessId! },
    });

    res.json({
      success: true,
      data: {
        saasRecurring: (biz?.settings as Record<string, any>)?.recurringSubscription || null,
        plan: biz?.plan,
        planStatus: biz?.planStatus,
        subscriptionEndsAt: biz?.subscriptionEndsAt,
        autoRenew: sub?.autoRenew ?? false,
        addons: addons.map((a) => ({
          provider: a.provider,
          status: a.status,
          autoRenew: a.autoRenew,
          renewalDate: a.renewalDate,
          recurring: (a.metadata as Record<string, any>)?.recurring || null,
        })),
      },
    });
  } catch (e) {
    res.status(400).json({ success: false, error: e instanceof Error ? e.message : "Failed to get mandate status" });
  }
}
