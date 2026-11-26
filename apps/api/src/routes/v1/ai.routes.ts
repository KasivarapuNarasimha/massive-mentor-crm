import { Router } from "express";
import { requireApiKey, requireScope, type ApiKeyRequest } from "../../middleware/api-key-auth.js";
import { v1RateLimiter } from "../../middleware/v1-rate-limiter.js";
import {
  scoreLeadWithAi,
  generateContentWithAi,
  qualifyLeadWithAi,
} from "../../services/v1-ai.service.js";

const router: Router = Router();

// Apply API Key auth and Rate Limiter to all AI endpoints
router.use(requireApiKey as any);
router.use(v1RateLimiter as any);

/**
 * POST /v1/ai/lead-score
 * Computes predictive lead score, purchase intent, and tactical next steps.
 */
router.post("/lead-score", requireScope("ai.lead.score") as any, async (req: ApiKeyRequest, res) => {
  try {
    const businessId = req.businessId!;
    const input = req.body || {};

    const result = await scoreLeadWithAi(input, businessId);
    res.locals.tokensUsed = result.tokensUsed;

    res.status(200).json({
      success: true,
      data: result,
      meta: {
        timestamp: new Date().toISOString(),
        version: "v1",
      },
    });
  } catch (error: any) {
    const statusCode = error.statusCode || (error.code === "AI_QUOTA_EXCEEDED" ? 429 : 500);
    res.status(statusCode).json({
      error: {
        code: error.code || "AI_SCORING_ERROR",
        message: error.message || "Failed to score lead with AI",
        status: statusCode,
      },
    });
  }
});

/**
 * POST /v1/ai/generate
 * Generates custom sales copy, WhatsApp pitches, follow-up emails, or proposals.
 */
router.post("/generate", requireScope("ai.generate") as any, async (req: ApiKeyRequest, res) => {
  try {
    const businessId = req.businessId!;
    const input = req.body || {};

    if (!input.type) {
      res.status(400).json({
        error: {
          code: "INVALID_REQUEST",
          message: "Field 'type' is required (one of: 'email', 'whatsapp', 'sales_copy', 'script', 'proposal').",
          status: 400,
        },
      });
      return;
    }

    const result = await generateContentWithAi(input, businessId);
    res.locals.tokensUsed = result.tokensUsed;

    res.status(200).json({
      success: true,
      data: result,
      meta: {
        timestamp: new Date().toISOString(),
        version: "v1",
      },
    });
  } catch (error: any) {
    const statusCode = error.statusCode || (error.code === "AI_QUOTA_EXCEEDED" ? 429 : 500);
    res.status(statusCode).json({
      error: {
        code: error.code || "AI_GENERATION_ERROR",
        message: error.message || "Failed to generate AI content",
        status: statusCode,
      },
    });
  }
});

/**
 * POST /v1/ai/qualify
 * Conducts BANT/MEDDIC sales qualification analysis.
 */
router.post("/qualify", requireScope("ai.lead.qualify") as any, async (req: ApiKeyRequest, res) => {
  try {
    const businessId = req.businessId!;
    const input = req.body || {};

    const result = await qualifyLeadWithAi(
      {
        lead: input.lead || input,
        criteria: input.criteria,
      },
      businessId
    );
    res.locals.tokensUsed = result.tokensUsed;

    res.status(200).json({
      success: true,
      data: result,
      meta: {
        timestamp: new Date().toISOString(),
        version: "v1",
      },
    });
  } catch (error: any) {
    const statusCode = error.statusCode || (error.code === "AI_QUOTA_EXCEEDED" ? 429 : 500);
    res.status(statusCode).json({
      error: {
        code: error.code || "AI_QUALIFICATION_ERROR",
        message: error.message || "Failed to qualify lead with AI",
        status: statusCode,
      },
    });
  }
});

export default router;
