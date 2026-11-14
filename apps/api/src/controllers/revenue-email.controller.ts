import { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { getUserBusinessId } from "../services/field-engine.service.js";
import {
  generateRevenueEmail,
  dispatchRevenueEmail,
  getLeadEmailHistory,
  getRevenueEmailAnalytics,
  setContactEmailSuppression,
  isEmailWorkflowType,
} from "../services/revenue-email-automation.service.js";
import { log } from "../lib/logger.js";

async function resolveEffectiveTenant(req: AuthenticatedRequest): Promise<string> {
  const userId = req.user?.id;
  if (!userId) throw new Error("UNAUTHORIZED: Authentication required.");

  const businessId =
    req.tenant?.businessId ||
    req.strictBusinessContext?.businessId ||
    (await getUserBusinessId(userId));

  if (!businessId) {
    throw new Error("TENANT_REQUIRED: Active workspace context required.");
  }
  return businessId;
}

/**
 * POST /api/crm/email/generate
 * Generate a personalized, context-aware revenue email draft using AI.
 */
export async function generateRevenueEmailHandler(
  req: AuthenticatedRequest,
  res: Response
) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

    const businessId = await resolveEffectiveTenant(req);
    const { contactId, workflowType, customInstructions, bookingLink, tone } = req.body || {};
    if (!contactId) {
      return res.status(400).json({ success: false, error: "contactId is required." });
    }
    if (!isEmailWorkflowType(workflowType)) {
      return res.status(400).json({ success: false, error: "workflowType is not one of the six revenue workflows." });
    }

    const result = await generateRevenueEmail({
      userId,
      businessId,
      contactId: String(contactId),
      workflowType,
      tone: typeof tone === "string" ? tone : undefined,
      customInstructions: typeof customInstructions === "string" ? customInstructions : undefined,
      bookingLink: typeof bookingLink === "string" ? bookingLink : undefined,
    });

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log.error("revenueEmailController.generateFailed", { error: msg });
    return res.status(400).json({ success: false, error: msg });
  }
}

/**
 * POST /api/crm/email/dispatch
 * Dispatch an approved revenue email (Executed in Mock Mode in Stage 9.4).
 */
export async function dispatchRevenueEmailHandler(
  req: AuthenticatedRequest,
  res: Response
) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

    const businessId = await resolveEffectiveTenant(req);
    const { contactId, subject, body, workflowType, source, humanConfirmed } = req.body || {};
    if (!contactId || !subject || !body) {
      return res.status(400).json({
        success: false,
        error: "contactId, subject, and body are required to dispatch an email.",
      });
    }
    if (workflowType != null && !isEmailWorkflowType(workflowType)) {
      return res.status(400).json({ success: false, error: "workflowType is not one of the six revenue workflows." });
    }

    const result = await dispatchRevenueEmail({
      userId,
      businessId,
      contactId: String(contactId),
      subject: String(subject),
      body: String(body),
      workflowType: isEmailWorkflowType(workflowType) ? workflowType : "lead_followup",
      source: source === "ai" || source === "fallback" || source === "human" ? source : "human",
      humanConfirmed: humanConfirmed === true,
      mockMode: true,
    });

    return res.status(200).json({
      success: true,
      message: "Revenue email dispatched successfully (Mock Simulation).",
      data: result,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log.error("revenueEmailController.dispatchFailed", { error: msg });
    return res.status(400).json({ success: false, error: msg });
  }
}

/**
 * GET /api/crm/email/history/:contactId
 * Retrieve email communication timeline for a lead.
 */
export async function getLeadEmailHistoryHandler(
  req: AuthenticatedRequest,
  res: Response
) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

    const businessId = await resolveEffectiveTenant(req);
    const contactId = Array.isArray(req.params.contactId) ? req.params.contactId[0] : req.params.contactId;

    if (!contactId) {
      return res.status(400).json({ success: false, error: "contactId is required." });
    }

    const history = await getLeadEmailHistory(contactId, businessId);

    return res.status(200).json({
      success: true,
      data: history,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log.error("revenueEmailController.getHistoryFailed", { error: msg });
    return res.status(400).json({ success: false, error: msg });
  }
}

/**
 * GET /api/crm/email/analytics
 * Retrieve revenue email engagement metrics.
 */
export async function getRevenueEmailAnalyticsHandler(
  req: AuthenticatedRequest,
  res: Response
) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

    const businessId = await resolveEffectiveTenant(req);
    const analytics = await getRevenueEmailAnalytics(businessId);

    return res.status(200).json({
      success: true,
      data: analytics,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log.error("revenueEmailController.getAnalyticsFailed", { error: msg });
    return res.status(400).json({ success: false, error: msg });
  }
}

/**
 * POST /api/crm/email/suppress
 * Toggle marketing email suppression / opt-out for a contact.
 */
export async function setLeadSuppressionHandler(
  req: AuthenticatedRequest,
  res: Response
) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

    const businessId = await resolveEffectiveTenant(req);
    const { contactId, suppressed, reason } = req.body || {};

    if (!contactId || typeof suppressed !== "boolean") {
      return res.status(400).json({
        success: false,
        error: "contactId and boolean suppressed flag are required.",
      });
    }

    const result = await setContactEmailSuppression(
      String(contactId),
      businessId,
      suppressed,
      typeof reason === "string" ? reason : undefined
    );

    return res.status(200).json({
      success: true,
      message: suppressed ? "Contact suppressed from email communication." : "Contact unsubscribed flag cleared.",
      data: result,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log.error("revenueEmailController.setSuppressionFailed", { error: msg });
    return res.status(400).json({ success: false, error: msg });
  }
}
