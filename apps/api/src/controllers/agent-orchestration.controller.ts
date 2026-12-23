import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { getUserBusinessId } from "../services/field-engine.service.js";
import {
  autonomousOrchestrator,
  type AgentMessageContract,
} from "../services/agent-runtime/autonomous-orchestrator.js";
import { z } from "zod";

async function getReqContext(req: AuthenticatedRequest): Promise<{ businessId: string; userId: string } | null> {
  const userId = req.user?.id;
  if (!userId) return null;
  let businessId: string | null = null;
  if (req.businessId) businessId = req.businessId;
  else if (req.strictBusinessContext?.businessId) businessId = req.strictBusinessContext.businessId;
  else if (req.tenant?.businessId) businessId = req.tenant.businessId;
  else if (req.headers["x-business-id"]) businessId = req.headers["x-business-id"] as string;
  else if (req.headers["x-workspace-id"]) businessId = req.headers["x-workspace-id"] as string;
  else businessId = await getUserBusinessId(userId);
  if (!businessId) return null;
  return { businessId, userId };
}

const launchOrchestrationSchema = z.object({
  goal: z.string().min(5).max(1000),
  allocatedBudgetInr: z.number().min(50).max(1_000_000).optional(),
  idempotencyKey: z.string().optional(),
});

/**
 * Launch an autonomous multi-agent orchestration session
 */
export async function launchAutonomousOrchestration(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }

  const parsed = launchOrchestrationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid orchestration payload", details: parsed.error.format() });
    return;
  }

  const result = await autonomousOrchestrator.launchOrchestration({
    businessId: ctx.businessId,
    userId: ctx.userId,
    goal: parsed.data.goal,
    allocatedBudgetInr: parsed.data.allocatedBudgetInr,
    idempotencyKey: parsed.data.idempotencyKey,
  });

  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  res.status(201).json({
    message: "Autonomous multi-agent orchestration initiated",
    run: result.run,
  });
}

/**
 * Propagate structured specialist result to parent run
 */
export async function propagateChildResultEndpoint(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }

  const contract = req.body as AgentMessageContract;
  if (!contract || !contract.parentRunId || !contract.childRunId) {
    res.status(400).json({ error: "Invalid agent message contract payload" });
    return;
  }

  // Ensure businessId matches request context
  contract.businessId = ctx.businessId;

  const result = await autonomousOrchestrator.propagateChildResult(contract);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  res.json({
    message: "Specialist result processed successfully",
    stageAdvanced: result.stageAdvanced,
    workflowCompleted: result.workflowCompleted,
    decision: result.decision,
  });
}

/**
 * Retrieve full orchestration trace with stages, decisions, and specialist deliverables
 */
export async function getOrchestrationTraceEndpoint(req: AuthenticatedRequest, res: Response) {
  const runId = String(req.params.id);
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }

  const trace = await autonomousOrchestrator.getOrchestrationTrace(runId, ctx.businessId);
  if (!trace) {
    res.status(404).json({ error: "Orchestration run not found or access denied" });
    return;
  }

  res.json({ trace });
}
