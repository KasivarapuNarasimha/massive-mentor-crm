import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import {
  getWorkspaceIntegrationSummary,
  createSubscriptionOrder,
  verifyAndActivateSubscription,
  cancelSubscription,
  handleIntegrationWebhook,
} from "../services/integration-subscription.service.js";

/** Helper to check admin/billing permissions */
function assertCanManageSubscriptions(req: AuthenticatedRequest, res: Response): boolean {
  if (!req.user) {
    res.status(401).json({ success: false, error: "Not authenticated" });
    return false;
  }
  if (!req.businessId) {
    res.status(400).json({ success: false, error: "Workspace context (X-Workspace-Id) is required" });
    return false;
  }

  const role = (req.workspaceRole || req.user.role || "").toLowerCase();
  const platformRole = (req.user.platformRole || "").toLowerCase();
  const isSuperAdmin = platformRole === "super_admin" || role === "super_admin";

  const allowedRoles = ["owner", "business_admin", "admin", "sales_manager", "manager"];
  if (!isSuperAdmin && !allowedRoles.includes(role)) {
    res.status(403).json({
      success: false,
      error: "Only Workspace Administrators can manage paid integration subscriptions",
    });
    return false;
  }
  return true;
}

/**
 * GET /api/integrations/subscriptions
 * Lists all active and inactive integration subscriptions and monthly charges for the current workspace.
 */
export async function getSubscriptions(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    if (!req.businessId) {
      return res.status(400).json({ success: false, error: "Workspace context (X-Workspace-Id) is required" });
    }

    const summary = await getWorkspaceIntegrationSummary(req.businessId);
    return res.json({ success: true, data: summary });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to fetch subscriptions";
    return res.status(500).json({ success: false, error: message });
  }
}

/**
 * POST /api/integrations/subscriptions/order
 * Prepares an order and subscription record before payment.
 */
export async function createOrder(req: AuthenticatedRequest, res: Response) {
  try {
    if (!assertCanManageSubscriptions(req, res)) return;

    const { provider, monthlyPrice } = req.body || {};
    if (!provider || typeof provider !== "string") {
      return res.status(400).json({ success: false, error: "Provider string is required" });
    }

    const result = await createSubscriptionOrder({
      businessId: req.businessId!,
      provider: provider.trim().toLowerCase(),
      userId: req.user?.id,
      monthlyPrice: typeof monthlyPrice === "number" ? monthlyPrice : undefined,
    });

    return res.json({ success: true, data: result });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create subscription order";
    // Check if error was duplicate
    if (message.includes("already active")) {
      return res.status(409).json({ success: false, error: message });
    }
    return res.status(400).json({ success: false, error: message });
  }
}

/**
 * POST /api/integrations/subscriptions/verify
 * Verifies Razorpay payment and activates the integration subscription.
 */
export async function verifyPayment(req: AuthenticatedRequest, res: Response) {
  try {
    if (!assertCanManageSubscriptions(req, res)) return;

    const { provider, razorpayPaymentId, razorpayOrderId, razorpaySignature } = req.body || {};
    if (!provider || !razorpayPaymentId || !razorpayOrderId || !razorpaySignature) {
      return res.status(400).json({
        success: false,
        error: "Missing required fields: provider, razorpayPaymentId, razorpayOrderId, and razorpaySignature are required",
      });
    }

    const result = await verifyAndActivateSubscription({
      businessId: req.businessId!,
      provider: String(provider).trim().toLowerCase(),
      razorpayPaymentId: String(razorpayPaymentId).trim(),
      razorpayOrderId: String(razorpayOrderId).trim(),
      razorpaySignature: String(razorpaySignature).trim(),
      userId: req.user?.id,
    });

    return res.json({ success: true, data: result });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Payment verification failed";
    return res.status(400).json({ success: false, error: message });
  }
}

/**
 * POST /api/integrations/subscriptions/cancel
 * Cancels recurring renewal for an integration subscription.
 */
export async function cancelSub(req: AuthenticatedRequest, res: Response) {
  try {
    if (!assertCanManageSubscriptions(req, res)) return;

    const { provider } = req.body || {};
    if (!provider) {
      return res.status(400).json({ success: false, error: "Provider string is required" });
    }

    const result = await cancelSubscription({
      businessId: req.businessId!,
      provider: String(provider).trim().toLowerCase(),
      userId: req.user?.id,
    });

    return res.json({ success: true, data: result });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Cancellation failed";
    return res.status(400).json({ success: false, error: message });
  }
}

/**
 * POST /api/integrations/subscriptions/webhook
 * Idempotent webhook handler for Razorpay subscription events.
 */
export async function handleWebhook(req: AuthenticatedRequest, res: Response) {
  try {
    const signature = req.headers["x-razorpay-signature"] as string | undefined;
    const result = await handleIntegrationWebhook(req.body, signature);
    return res.json({ success: true, ...result });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Webhook handling failed";
    return res.status(500).json({ success: false, error: message });
  }
}
