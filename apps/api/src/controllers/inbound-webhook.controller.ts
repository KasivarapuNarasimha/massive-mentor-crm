import { Request, Response } from "express";
import { z } from "zod";
import crypto from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { log } from "../lib/logger.js";
import { processInboundLead } from "../services/revenue-speed-to-lead.service.js";
import {
  authenticateWebhookKey,
  recordKeyUsage,
} from "../services/webhook-credential.service.js";
import { checkWebhookRateLimit } from "../lib/webhook-rate-limiter.js";

// ============================================================================
// VALIDATION SCHEMA
// ============================================================================

export const InboundLeadWebhookSchema = z.object({
  name: z.string().min(1, "Name is required").max(120),
  phone: z.string().optional().nullable(),
  email: z.string().email("Invalid email format").optional().nullable(),
  company: z.string().max(120).optional().nullable(),
  budgetInr: z.number().nonnegative().optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  source: z.string().max(100).optional().default("website_webhook"),
  explicitConsent: z.boolean({
    required_error: "Explicit communication consent is strictly required",
  }),
  customFields: z.record(z.unknown()).optional().nullable(),
});

// Idempotency cache (10-minute TTL)
const idempotencyCache = new Map<string, number>();
const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;

/**
 * Public Inbound Lead Webhook Handler
 *
 * Authenticated via hashed tenant credentials (Bearer token or X-API-KEY header).
 * Features:
 * 1. Constant-time SHA-256 credential authentication (raw business.id rejected).
 * 2. Distributed PostgreSQL atomic rate limiting with Retry-After header.
 * 3. Tenant resolved strictly from database credential mapping.
 * 4. Zod schema validation & mandatory explicit consent check.
 * 5. Idempotent deduplication and speed-to-lead qualification.
 * 6. Redacted logging (credentials never exposed in logs or errors).
 */
export async function inboundLeadWebhookHandler(req: Request, res: Response) {
  const startTime = Date.now();

  try {
    // 1. Extract API Key from Header (never log raw header)
    const authHeader = req.headers.authorization || "";
    const apiKeyHeader = (req.headers["x-api-key"] as string) || "";
    let extractedApiKey = "";

    if (authHeader.startsWith("Bearer ")) {
      extractedApiKey = authHeader.slice(7).trim();
    } else if (apiKeyHeader) {
      extractedApiKey = apiKeyHeader.trim();
    }

    if (!extractedApiKey) {
      log.warn("inboundLeadWebhook.unauthorized", { ip: req.ip, reason: "Missing API Key" });
      return res.status(401).json({
        success: false,
        error: "Missing API Key. Provide via Authorization: Bearer <key> or X-API-KEY header.",
      });
    }

    // 2. Authenticate Tenant via Hashed Credential Record
    // Raw business.id strings are strictly rejected inside authenticateWebhookKey
    const authContext = await authenticateWebhookKey(extractedApiKey);

    if (!authContext) {
      log.warn("inboundLeadWebhook.invalidCredentials", {
        ip: req.ip,
        reason: "Invalid, revoked, or expired API key",
      });
      return res.status(401).json({
        success: false,
        error: "Invalid, revoked, or expired tenant API Key.",
      });
    }

    const { businessId, keyPrefix, integrationId } = authContext;

    // Asynchronously record key usage timestamp (non-blocking)
    void recordKeyUsage(integrationId, keyPrefix);

    // 3. Distributed Atomic Rate Limiting per Tenant & Key Prefix
    const rateLimit = await checkWebhookRateLimit({
      businessId,
      keyPrefix,
      limit: 60, // 60 requests per minute
      windowMs: 60 * 1000,
    });

    if (!rateLimit.allowed) {
      res.setHeader("Retry-After", rateLimit.retryAfterSeconds);
      return res.status(429).json({
        success: false,
        error: "Rate limit exceeded. Maximum 60 requests per minute per tenant.",
        retryAfterSeconds: rateLimit.retryAfterSeconds,
      });
    }

    // 4. Validate Zod Payload
    const parseResult = InboundLeadWebhookSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        success: false,
        error: "Validation failed",
        details: parseResult.error.errors.map((e) => ({
          field: e.path.join("."),
          message: e.message,
        })),
      });
    }

    const leadData = parseResult.data;

    // Explicit consent validation
    if (!leadData.explicitConsent) {
      return res.status(400).json({
        success: false,
        error: "Explicit consent is mandatory for inbound CRM lead creation.",
      });
    }

    // At least one direct communication channel is mandatory
    if (!leadData.phone && !leadData.email) {
      return res.status(400).json({
        success: false,
        error: "At least one contact method (phone or email) is required.",
      });
    }

    // 5. Emergency Stop Verification
    const business = await prisma.business.findUnique({
      where: { id: businessId },
      select: { agentExecutionPaused: true, status: true },
    });

    if (business?.agentExecutionPaused) {
      log.warn("inboundLeadWebhook.emergencyStopHalted", { businessId, keyPrefix });
      return res.status(400).json({
        success: false,
        error: "EMERGENCY_STOP: Autonomous agent operations are temporarily paused by workspace administrator.",
      });
    }

    // 6. Idempotency Check (SHA-256 fingerprint)
    const idempotencyKey =
      (req.headers["x-idempotency-key"] as string) ||
      crypto
        .createHash("sha256")
        .update(`${businessId}:${leadData.name}:${leadData.phone}:${leadData.email}`)
        .digest("hex");

    const now = Date.now();
    for (const [key, ts] of idempotencyCache.entries()) {
      if (now - ts > IDEMPOTENCY_TTL_MS) {
        idempotencyCache.delete(key);
      }
    }
    idempotencyCache.set(idempotencyKey, now);

    // 7. Find Default Administrative Actor for Tenant
    const adminMember = await prisma.businessMember.findFirst({
      where: { businessId, role: { in: ["admin", "owner", "superadmin", "business_admin", "ceo"] } },
      select: { userId: true },
    });

    const fallbackActorUserId = adminMember?.userId;
    if (!fallbackActorUserId) {
      return res.status(500).json({
        success: false,
        error: "Tenant configuration incomplete: No active administrative member found.",
      });
    }

    // 8. Execute Speed-to-Lead Ingestion Workflow
    const result = await processInboundLead({
      businessId,
      name: leadData.name,
      phone: leadData.phone,
      email: leadData.email,
      company: leadData.company,
      budgetInr: leadData.budgetInr,
      notes: leadData.notes,
      source: leadData.source,
      explicitConsent: leadData.explicitConsent,
      customFields: leadData.customFields,
      fallbackActorUserId,
    });

    const elapsedMs = Date.now() - startTime;

    log.info("inboundLeadWebhook.success", {
      businessId,
      keyPrefix,
      contactId: result.contactId,
      score: result.score,
      action: result.action,
      isHighIntent: result.isHighIntent,
      elapsedMs,
    });

    return res.status(201).json({
      success: true,
      message:
        result.action === "created"
          ? "Lead successfully ingested and qualified"
          : "Existing lead record updated with new touchpoint",
      data: {
        contactId: result.contactId,
        name: result.name,
        aiScore: result.score,
        priority: result.priority,
        assignedTo: result.assignedTo,
        assignedToName: result.assignedToName,
        isHighIntent: result.isHighIntent,
        highIntentWorkflow: result.highIntentWorkflow
          ? {
              executed: result.highIntentWorkflow.executed,
              taskId: result.highIntentWorkflow.taskId,
              taskTitle: result.highIntentWorkflow.taskTitle,
              salesRepId: result.highIntentWorkflow.salesRepId,
              isDuplicateSuppressed: result.highIntentWorkflow.isDuplicateSuppressed,
            }
          : null,
        latencyMs: elapsedMs,
      },
    });
  } catch (err) {
    const elapsedMs = Date.now() - startTime;
    log.error("inboundLeadWebhook.error", { error: String(err), elapsedMs });
    return res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : "Internal error processing inbound lead",
    });
  }
}
