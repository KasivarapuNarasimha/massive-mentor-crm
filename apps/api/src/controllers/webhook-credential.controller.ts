import { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { getUserBusinessId } from "../services/field-engine.service.js";
import {
  createWebhookCredential,
  listWebhookCredentials,
  rotateWebhookCredential,
  revokeWebhookCredential,
} from "../services/webhook-credential.service.js";
import { log } from "../lib/logger.js";

/**
 * Helper to resolve the authenticated user's active tenant workspace
 */
async function resolveUserTenant(req: AuthenticatedRequest): Promise<string> {
  const userId = req.user?.id;
  if (!userId) {
    throw new Error("UNAUTHORIZED: Authentication required.");
  }

  const businessId =
    req.tenant?.businessId ||
    req.strictBusinessContext?.businessId ||
    (await getUserBusinessId(userId));

  if (!businessId) {
    throw new Error("TENANT_REQUIRED: An active tenant workspace is required.");
  }

  return businessId;
}

/**
 * POST /api/integrations/webhook/credentials
 * Provision a brand new Webhook API Key for the authenticated tenant.
 * Plaintext key returned ONCE and never stored.
 */
export async function createWebhookCredentialHandler(
  req: AuthenticatedRequest,
  res: Response
) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const businessId = await resolveUserTenant(req);
    const { name, environment } = req.body || {};

    const result = await createWebhookCredential({
      userId,
      businessId,
      name: typeof name === "string" ? name : undefined,
      environment: environment === "test" ? "test" : "live",
    });

    return res.status(201).json({
      success: true,
      message: "Webhook API key created successfully.",
      data: result,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const status = msg.includes("UNAUTHORIZED") ? 403 : 400;
    log.error("webhookCredentialController.createFailed", { error: msg });
    return res.status(status).json({ success: false, error: msg });
  }
}

/**
 * GET /api/integrations/webhook/credentials
 * List credential metadata for the authenticated tenant workspace.
 * Secrets, tokens, and hashes are strictly omitted.
 */
export async function listWebhookCredentialsHandler(
  req: AuthenticatedRequest,
  res: Response
) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const businessId = await resolveUserTenant(req);

    const result = await listWebhookCredentials({
      userId,
      businessId,
    });

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const status = msg.includes("UNAUTHORIZED") ? 403 : 400;
    log.error("webhookCredentialController.listFailed", { error: msg });
    return res.status(status).json({ success: false, error: msg });
  }
}

/**
 * POST /api/integrations/webhook/credentials/rotate
 * Rotate the tenant's Webhook API Key with a controlled overlap grace period.
 * Returns the plaintext of the NEW key only.
 */
export async function rotateWebhookCredentialHandler(
  req: AuthenticatedRequest,
  res: Response
) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const businessId = await resolveUserTenant(req);
    const { overlapHours, environment } = req.body || {};

    const result = await rotateWebhookCredential({
      userId,
      businessId,
      overlapHours: typeof overlapHours === "number" ? overlapHours : 24,
      environment: environment === "test" ? "test" : "live",
    });

    return res.status(200).json({
      success: true,
      message: "Webhook API key rotated successfully.",
      data: result,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const status = msg.includes("UNAUTHORIZED") ? 403 : 400;
    log.error("webhookCredentialController.rotateFailed", { error: msg });
    return res.status(status).json({ success: false, error: msg });
  }
}

/**
 * POST /api/integrations/webhook/credentials/revoke
 * Immediately revoke one or all webhook credentials for the tenant.
 */
export async function revokeWebhookCredentialHandler(
  req: AuthenticatedRequest,
  res: Response
) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const businessId = await resolveUserTenant(req);
    const { keyPrefix, reason } = req.body || {};

    const result = await revokeWebhookCredential({
      userId,
      businessId,
      keyPrefix: typeof keyPrefix === "string" ? keyPrefix : undefined,
      reason: typeof reason === "string" ? reason : undefined,
    });

    return res.status(200).json({
      success: true,
      message: "Webhook credentials revoked successfully.",
      data: result,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const status = msg.includes("UNAUTHORIZED") ? 403 : 400;
    log.error("webhookCredentialController.revokeFailed", { error: msg });
    return res.status(status).json({ success: false, error: msg });
  }
}
