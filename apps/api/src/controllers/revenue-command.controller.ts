import { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { getUserBusinessId } from "../services/field-engine.service.js";
import {
  getRevenueCommandCenter,
  isRevenuePeriod,
} from "../services/revenue-command-center.service.js";
import { startRevenueObjective } from "../services/revenue-cro-orchestrator.service.js";
import { log } from "../lib/logger.js";

async function resolveEffectiveTenant(req: AuthenticatedRequest): Promise<string> {
  const userId = req.user?.id;
  if (!userId) throw new Error("UNAUTHORIZED: Authentication required.");
  const businessId =
    req.tenant?.businessId ||
    req.strictBusinessContext?.businessId ||
    (await getUserBusinessId(userId));
  if (!businessId) throw new Error("TENANT_REQUIRED: Active workspace context required.");
  return businessId;
}

/**
 * GET /api/reports/revenue-command
 * Read-only founder revenue view. Query businessId is ignored.
 */
export async function getRevenueCommandCenterHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });
    const businessId = await resolveEffectiveTenant(req);
    const period = isRevenuePeriod(req.query.period) ? req.query.period : "month";
    if (req.query.period != null && !isRevenuePeriod(req.query.period)) {
      return res.status(400).json({ success: false, error: "period must be month, quarter, or year." });
    }
    const data = await getRevenueCommandCenter({ userId, businessId, period });
    return res.status(200).json({ success: true, data });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const status = /FORBIDDEN|UNAUTHORIZED|TENANT_REQUIRED|MODULE_FORBIDDEN/.test(msg) ? 403 : 400;
    log.error("revenueCommandCenter.failed", { error: msg });
    return res.status(status).json({ success: false, error: msg });
  }
}

/**
 * POST /api/reports/revenue-objective
 * Starts one AI_CRO_AGENT root. Body businessId is ignored.
 */
export async function startRevenueObjectiveHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });
    const businessId = await resolveEffectiveTenant(req);
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const period = body.period == null ? "month" : body.period;
    if (!isRevenuePeriod(period)) {
      return res.status(400).json({ success: false, error: "period must be month, quarter, or year." });
    }
    const result = await startRevenueObjective({
      userId,
      businessId,
      period,
      revenueTarget: body.revenueTarget == null || body.revenueTarget === "" ? null : Number(body.revenueTarget),
      averageDealValue: body.averageDealValue == null || body.averageDealValue === "" ? null : Number(body.averageDealValue),
      idempotencyKey: typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined,
    });
    if (!result.ok) {
      const status = /FORBIDDEN|UNAUTHORIZED|TENANT_REQUIRED/.test(result.error) ? 403 : 400;
      return res.status(status).json({ success: false, error: result.error });
    }
    return res.status(result.created ? 201 : 200).json({
      success: true,
      data: {
        created: result.created,
        runId: result.run.id,
        agentType: result.run.agentType,
        status: result.run.status,
        parentRunId: result.run.parentRunId,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log.error("revenueObjective.failed", { error: msg });
    return res.status(400).json({ success: false, error: msg });
  }
}
