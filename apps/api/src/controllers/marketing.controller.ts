import { Response } from "express";
import {
  generateMarketingContent,
  getMarketingHistory as getMarketingHistoryService,
  MarketingInputs,
} from "../services/marketing.service.js";
import { AuthenticatedRequest } from "../middleware/auth.js";
import { getUserBusinessId } from "../services/field-engine.service.js";
import { sanitizeAiUserError } from "../utils/ai-error.js";

export async function generateMarketing(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: "Not authenticated" });
    }

    const { businessName, industry, location, targetAudience, goal } = req.body;

    if (!businessName || !industry || !targetAudience || !goal) {
      return res.status(400).json({
        success: false,
        error: "Missing required fields: businessName, industry, targetAudience, and goal are required.",
      });
    }

    const activeBusinessId =
      req.strictBusinessContext?.businessId || (await getUserBusinessId(req.user.id));

    const inputs: MarketingInputs = {
      businessName: String(businessName).trim(),
      industry: String(industry).trim(),
      location: location ? String(location).trim() : undefined,
      targetAudience: String(targetAudience).trim(),
      goal: String(goal).trim(),
    };

    const result = await generateMarketingContent(inputs, req.user.id, activeBusinessId);

    res.status(201).json({
      success: true,
      data: {
        inputs,
        result,
      },
    });
  } catch (error: unknown) {
    console.error("Generate marketing content error:", error);

    const raw = error instanceof Error ? error.message : String(error);
    if (/Business profile/i.test(raw)) {
      return res.status(400).json({
        success: false,
        error: raw || "Business profile is required",
      });
    }

    const { status, message } = sanitizeAiUserError(
      error,
      "Massive Mentor AI is temporarily unavailable. Please try again."
    );
    res.status(status).json({
      success: false,
      error: message,
    });
  }
}

export async function getMarketingHistory(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: "Not authenticated" });
    }

    const activeBusinessId =
      req.strictBusinessContext?.businessId || (await getUserBusinessId(req.user.id));

    if (!activeBusinessId) {
      return res.status(400).json({ success: false, error: "Active workspace required" });
    }

    const limit = req.query.limit
      ? Math.min(100, Math.max(1, parseInt(req.query.limit as string)))
      : 20;

    const history = await getMarketingHistoryService(activeBusinessId, limit);

    res.json({
      success: true,
      data: {
        history,
      },
    });
  } catch (error: unknown) {
    console.error("Get marketing history error:", error);
    res.status(500).json({
      success: false,
      error: "Failed to fetch marketing history",
    });
  }
}
