import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { resolveWorkspaceContext } from "../middleware/workspace-context.js";
import * as ctrl from "../controllers/billing.controller.js";

const router: Router = Router();

const requireBillingAdmin = requireRole([
  "owner",
  "admin",
  "business_admin",
  "ceo",
  "super_admin",
]);

router.get("/access", requireAuth, resolveWorkspaceContext, ctrl.getAccess);
/**
 * Live subscription sync (SSE) — Super Admin changes push here.
 * Full path: GET /api/billing/stream (mounted at app.use("/api/billing", ...)).
 * HEAD is registered explicitly so `curl -I` / health probes get 401 (auth) not 404.
 */
router.get("/stream", requireAuth, resolveWorkspaceContext, ctrl.subscriptionStream);
router.head("/stream", requireAuth, ctrl.subscriptionStreamHead);
router.get("/overview", requireAuth, resolveWorkspaceContext, ctrl.getOverview);
router.get("/plans", requireAuth, ctrl.listPlans);
router.post("/checkout/preview", requireAuth, resolveWorkspaceContext, requireBillingAdmin, ctrl.previewCheckout);
router.post("/checkout/order", requireAuth, resolveWorkspaceContext, requireBillingAdmin, ctrl.createOrder);
router.post("/checkout/verify", requireAuth, resolveWorkspaceContext, requireBillingAdmin, ctrl.verifyPayment);
router.get("/payments/:id/status", requireAuth, resolveWorkspaceContext, ctrl.paymentStatus);
router.post("/payments/retry", requireAuth, resolveWorkspaceContext, requireBillingAdmin, ctrl.retryPayment);
router.post("/coupons/validate", requireAuth, ctrl.validateCouponHandler);
router.get("/invoices/:id/pdf", requireAuth, resolveWorkspaceContext, ctrl.downloadInvoicePdf);

// Financial Reconciliation & Refunds
router.post("/reconcile", requireAuth, resolveWorkspaceContext, requireBillingAdmin, ctrl.reconcilePaymentsHandler);
router.post("/payments/:id/refund", requireAuth, resolveWorkspaceContext, requireBillingAdmin, ctrl.refundPaymentHandler);

// Super Admin Webhook Retry & DLQ Management
router.get("/webhooks/failed", requireAuth, requireRole(["super_admin"]), ctrl.listFailedWebhooksHandler);
router.post("/webhooks/:id/replay", requireAuth, requireRole(["super_admin"]), ctrl.replayWebhookHandler);

// Phase 4C.1: Recurring Subscription Mandate Routes
router.post("/subscriptions/mandate", requireAuth, resolveWorkspaceContext, requireBillingAdmin, ctrl.createRecurringMandateHandler);
router.post("/subscriptions/verify-mandate", requireAuth, resolveWorkspaceContext, requireBillingAdmin, ctrl.verifyRecurringMandateHandler);
router.post("/subscriptions/cancel-mandate", requireAuth, resolveWorkspaceContext, requireBillingAdmin, ctrl.cancelRecurringMandateHandler);
router.get("/subscriptions/mandate-status", requireAuth, resolveWorkspaceContext, ctrl.getRecurringMandateStatusHandler);

export default router;
