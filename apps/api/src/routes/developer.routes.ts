import { Router } from "express";
import { requireAuth, requireRole, type AuthenticatedRequest } from "../middleware/auth.js";
import { requireModule } from "../middleware/requireModule.js";
import { getUserBusinessId } from "../services/field-engine.service.js";
import {
  createApiKey,
  listApiKeys,
  revokeApiKey,
  rotateApiKey,
  API_SCOPES,
} from "../services/api-key.service.js";
import {
  createWebhookEndpoint,
  listWebhookEndpoints,
  deleteWebhookEndpoint,
  pingTestWebhookEndpoint,
  listWebhookDeliveries,
  rotateWebhookSecret,
  WEBHOOK_EVENTS,
} from "../services/webhook.service.js";
import { prisma } from "../lib/prisma.js";

const router: Router = Router();

router.use(requireAuth);
router.use(requireRole(["owner", "admin", "business_admin", "ceo", "super_admin"]));
router.use(requireModule("settings"));

/** Helper to extract and validate businessId */
async function resolveBizId(req: AuthenticatedRequest, res: any): Promise<string | null> {
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ success: false, error: "Not authenticated" });
    return null;
  }
  const businessId = await getUserBusinessId(userId);
  if (!businessId) {
    res.status(403).json({ success: false, error: "Business context required" });
    return null;
  }
  return businessId;
}

// ==========================================
// 1. API Keys Management
// ==========================================

router.get("/keys", async (req: AuthenticatedRequest, res) => {
  try {
    const businessId = await resolveBizId(req, res);
    if (!businessId) return;

    const keys = await listApiKeys(businessId);
    res.json({ success: true, keys, availableScopes: API_SCOPES });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/keys", async (req: AuthenticatedRequest, res) => {
  try {
    const businessId = await resolveBizId(req, res);
    if (!businessId) return;

    const { name, scopes, ipRestrictions, expiresAt } = req.body || {};
    const result = await createApiKey({
      businessId,
      name: name || "Production API Key",
      scopes,
      ipRestrictions,
      expiresAt: expiresAt ? new Date(expiresAt) : null,
      createdByUserId: req.user?.id || null,
    });

    res.status(201).json({
      success: true,
      apiKey: result.apiKey,
      rawKey: result.rawKey, // IMPORTANT: only exposed here once!
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete("/keys/:id", async (req: AuthenticatedRequest, res) => {
  try {
    const businessId = await resolveBizId(req, res);
    if (!businessId) return;

    const keyId = String(req.params.id);
    const result = await revokeApiKey(businessId, keyId);
    res.json({ success: true, apiKey: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/keys/:id/rotate", async (req: AuthenticatedRequest, res) => {
  try {
    const businessId = await resolveBizId(req, res);
    if (!businessId) return;

    const keyId = String(req.params.id);
    const result = await rotateApiKey(businessId, keyId);
    res.json({
      success: true,
      apiKey: result.apiKey,
      rawKey: result.rawKey,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// 2. Webhooks Management
// ==========================================

router.get("/webhooks", async (req: AuthenticatedRequest, res) => {
  try {
    const businessId = await resolveBizId(req, res);
    if (!businessId) return;

    const endpoints = await listWebhookEndpoints(businessId);
    res.json({
      success: true,
      endpoints,
      availableEvents: WEBHOOK_EVENTS,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/webhooks", async (req: AuthenticatedRequest, res) => {
  try {
    const businessId = await resolveBizId(req, res);
    if (!businessId) return;

    const { url, events, description } = req.body || {};
    if (!url) {
      res.status(400).json({ success: false, error: "URL is required" });
      return;
    }

    const endpoint = await createWebhookEndpoint({
      businessId,
      url,
      events,
      description,
    });

    res.status(201).json({ success: true, endpoint });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete("/webhooks/:id", async (req: AuthenticatedRequest, res) => {
  try {
    const businessId = await resolveBizId(req, res);
    if (!businessId) return;

    const epId = String(req.params.id);
    await deleteWebhookEndpoint(businessId, epId);
    res.json({ success: true, message: "Webhook deleted" });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/webhooks/:id/test", async (req: AuthenticatedRequest, res) => {
  try {
    const businessId = await resolveBizId(req, res);
    if (!businessId) return;

    const epId = String(req.params.id);
    const result = await pingTestWebhookEndpoint(businessId, epId);
    res.json({ success: true, result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/webhooks/:id/rotate-secret", async (req: AuthenticatedRequest, res) => {
  try {
    const businessId = await resolveBizId(req, res);
    if (!businessId) return;

    const epId = String(req.params.id);
    const result = await rotateWebhookSecret(businessId, epId);
    res.json({ success: true, endpoint: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/webhooks/deliveries", async (req: AuthenticatedRequest, res) => {
  try {
    const businessId = await resolveBizId(req, res);
    if (!businessId) return;

    const endpointId = typeof req.query.endpointId === "string" ? req.query.endpointId : undefined;
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));

    const deliveries = await listWebhookDeliveries(businessId, endpointId, limit);
    res.json({ success: true, deliveries });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// 3. API Usage & Metrics Dashboard
// ==========================================

router.get("/usage", async (req: AuthenticatedRequest, res) => {
  try {
    const businessId = await resolveBizId(req, res);
    if (!businessId) return;

    const biz = await prisma.business.findUnique({
      where: { id: businessId },
      select: { plan: true, name: true },
    });

    // 24 hour stats
    const since24h = new Date(Date.now() - 24 * 3600 * 1000);
    const logs24h = await prisma.apiUsageLog.findMany({
      where: {
        businessId,
        createdAt: { gte: since24h },
      },
      select: {
        statusCode: true,
        durationMs: true,
        tokensUsed: true,
        endpoint: true,
        createdAt: true,
      },
    });

    const totalRequests = logs24h.length;
    const successRequests = logs24h.filter((l) => l.statusCode < 400).length;
    const errorRequests = totalRequests - successRequests;
    const totalTokens = logs24h.reduce((acc, l) => acc + (l.tokensUsed || 0), 0);
    const avgDurationMs = totalRequests > 0 ? Math.round(logs24h.reduce((acc, l) => acc + l.durationMs, 0) / totalRequests) : 0;

    // Automation executions 24h
    const autoExecutionsCount = await prisma.automationExecution.count({
      where: {
        businessId,
        createdAt: { gte: since24h },
      },
    });

    res.json({
      success: true,
      plan: biz?.plan || "free",
      summary24h: {
        totalRequests,
        successRequests,
        errorRequests,
        successRate: totalRequests > 0 ? Math.round((successRequests / totalRequests) * 100) : 100,
        totalTokens,
        avgDurationMs,
        automationExecutions: autoExecutionsCount,
      },
      recentLogs: logs24h.slice(0, 15),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// 4. OpenAPI Specification
// ==========================================

router.get("/openapi", (_req, res) => {
  const spec = {
    openapi: "3.0.3",
    info: {
      title: "Massive Mentor CRM Public API & AI Automation Platform",
      version: "1.0.0",
      description: "High-performance public AI & automation API for external CRMs, platforms, and integrations.",
    },
    servers: [
      { url: "https://api.massivementor.in/v1", description: "Production Gateway" },
      { url: "http://localhost:4000/v1", description: "Local Staging Environment" },
    ],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "mm_live_*",
        },
        ApiKeyAuth: {
          type: "apiKey",
          in: "header",
          name: "X-API-Key",
        },
      },
    },
    security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
    paths: {
      "/health": {
        get: {
          summary: "Public Health Check",
          security: [],
          responses: { "200": { description: "API is healthy" } },
        },
      },
      "/ai/lead-score": {
        post: {
          summary: "AI Lead Scoring & Predictive Analysis",
          description: "Calculates lead quality score (0-100), purchase intent, and tactical next actions.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    company: { type: "string" },
                    email: { type: "string" },
                    phone: { type: "string" },
                    industry: { type: "string" },
                    value: { type: "number" },
                    notes: { type: "string" },
                    source: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Lead scored successfully" },
            "401": { description: "Missing or invalid API key" },
            "429": { description: "Rate limit exceeded" },
          },
        },
      },
      "/ai/generate": {
        post: {
          summary: "AI Sales Content Generator",
          description: "Generates personalized sales emails, WhatsApp messages, proposals, or call scripts.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["type"],
                  properties: {
                    type: { type: "string", enum: ["email", "whatsapp", "sales_copy", "script", "proposal"] },
                    tone: { type: "string" },
                    language: { type: "string" },
                    targetAudience: { type: "string" },
                    context: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Content generated successfully" } },
        },
      },
      "/ai/qualify": {
        post: {
          summary: "AI Lead Qualification",
          description: "Analyzes lead using BANT framework and evaluates buying signals and risks.",
          responses: { "200": { description: "Qualification completed" } },
        },
      },
      "/automations/trigger": {
        post: {
          summary: "Trigger Internal Automation",
          description: "Triggers workflows, CRM tasks, lead imports, and webhooks with optional idempotency.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["automationKey"],
                  properties: {
                    automationKey: { type: "string" },
                    idempotencyKey: { type: "string" },
                    payload: { type: "object" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Automation executed or queued" } },
        },
      },
      "/automations/executions/{executionId}": {
        get: {
          summary: "Get Automation Execution Details",
          parameters: [{ name: "executionId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Execution status and step outputs" } },
        },
      },
    },
  };

  res.json(spec);
});

export default router;
