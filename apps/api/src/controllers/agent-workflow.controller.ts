import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { getUserBusinessId } from "../services/field-engine.service.js";
import {
  getWorkspaceWorkflows,
  saveWorkspaceWorkflow,
  deleteWorkspaceWorkflow,
  validateWorkflowGraph,
  launchOrchestratedWorkflow,
  type AgentWorkflowDefinition,
} from "../services/agent-runtime/workflow-orchestrator.js";
import {
  listWorkflowSchedules,
  createWorkflowSchedule,
  updateWorkflowSchedule,
  pauseWorkflowSchedule,
  resumeWorkflowSchedule,
  deleteWorkflowSchedule,
} from "../services/agent-runtime/workflow-scheduler.service.js";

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

/**
 * List all workflow definitions for the workspace (built-in templates + custom workflows)
 */
export async function listWorkflows(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }
  const workflows = await getWorkspaceWorkflows(ctx.businessId);
  res.json({ workflows });
}

/**
 * Validate a workflow DAG in memory without persisting
 */
export async function validateWorkflow(req: AuthenticatedRequest, res: Response) {
  const { nodes, edges } = req.body || {};
  if (!Array.isArray(nodes)) {
    res.status(400).json({ error: "Workflow nodes must be an array" });
    return;
  }
  const result = validateWorkflowGraph({
    nodes: nodes || [],
    edges: edges || [],
  });
  res.json({ result, validation: result });
}

/**
 * Save or update a workflow definition in workspace settings
 */
export async function saveWorkflow(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }

  const { id, name, description, nodes, edges } = req.body || {};
  if (!nodes || !Array.isArray(nodes)) {
    res.status(400).json({ error: "Missing required workflow nodes array" });
    return;
  }

  const result = await saveWorkspaceWorkflow(ctx.businessId, {
    id,
    name,
    description,
    nodes,
    edges: edges || [],
    estimatedBudgetInr: 0,
    maxDepth: 0,
  });

  if (!result.ok) {
    res.status(400).json({ error: "Workflow validation failed", details: result.errors });
    return;
  }

  res.status(201).json({ message: "Workflow saved successfully", workflow: result.workflow });
}

/**
 * Delete a custom workflow definition
 */
export async function deleteWorkflow(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }
  const workflowId = String(req.params.id);
  const result = await deleteWorkspaceWorkflow(ctx.businessId, workflowId);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({ message: "Workflow deleted successfully" });
}

/**
 * Launch an orchestrated multi-agent workflow
 */
export async function launchWorkflow(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }

  const { workflowId, workflow, idempotencyKey } = req.body || {};
  if (!workflow || !Array.isArray(workflow.nodes)) {
    res.status(400).json({ error: "Invalid workflow payload: must include workflow definition with nodes" });
    return;
  }

  let effectiveWorkflow = workflow as AgentWorkflowDefinition;
  const lookupId = workflowId || effectiveWorkflow.id;
  if (lookupId) {
    const savedList = await getWorkspaceWorkflows(ctx.businessId);
    const saved = savedList.find((w) => w.id === lookupId);
    if (saved?.readOnly) {
      effectiveWorkflow = { ...effectiveWorkflow, readOnly: true };
    }
  }

  const result = await launchOrchestratedWorkflow({
    businessId: ctx.businessId,
    userId: ctx.userId,
    workflow: effectiveWorkflow,
    idempotencyKey,
  });

  if (!result.ok) {
    res.status(400).json({
      error: result.error,
      validationErrors: result.validationErrors,
    });
    return;
  }

  res.status(201).json({
    message: "Multi-agent workflow launched successfully",
    run: result.run,
  });
}

export async function listSchedulesHandler(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) return res.status(400).json({ error: "Missing active workspace context" });
  const schedules = await listWorkflowSchedules(ctx.businessId);
  return res.json({ schedules });
}

export async function createScheduleHandler(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) return res.status(400).json({ error: "Missing active workspace context" });
  const body = req.body || {};
  if (!body.workflowId || !body.scheduleType) {
    return res.status(400).json({ error: "workflowId and scheduleType are required" });
  }
  try {
    const result = await createWorkflowSchedule({
      businessId: ctx.businessId,
      userId: ctx.userId,
      workflowId: String(body.workflowId),
      name: body.name ? String(body.name) : undefined,
      scheduleType: String(body.scheduleType),
      timezone: body.timezone ? String(body.timezone) : undefined,
      runAt: body.runAt ?? null,
      timeOfDay: body.timeOfDay ? String(body.timeOfDay) : undefined,
      dayOfWeek: body.dayOfWeek !== undefined && body.dayOfWeek !== null ? Number(body.dayOfWeek) : null,
      dayOfMonth: body.dayOfMonth !== undefined && body.dayOfMonth !== null ? Number(body.dayOfMonth) : null,
      intervalMinutes: body.intervalMinutes !== undefined && body.intervalMinutes !== null ? Number(body.intervalMinutes) : null,
      maxRetries: body.maxRetries !== undefined ? Number(body.maxRetries) : undefined,
    });
    if (!result.ok) return res.status(400).json({ error: result.error });
    return res.status(201).json({ schedule: result.schedule });
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : "Failed to create schedule" });
  }
}

export async function updateScheduleHandler(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) return res.status(400).json({ error: "Missing active workspace context" });
  const id = String(req.params.id);
  try {
    const result = await updateWorkflowSchedule(ctx.businessId, id, req.body || {});
    if (!result.ok) return res.status(404).json({ error: result.error });
    return res.json({ schedule: result.schedule });
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : "Failed to update schedule" });
  }
}

export async function pauseScheduleHandler(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) return res.status(400).json({ error: "Missing active workspace context" });
  const result = await pauseWorkflowSchedule(ctx.businessId, String(req.params.id));
  if (!result.ok) return res.status(404).json({ error: result.error });
  return res.json({ schedule: result.schedule });
}

export async function resumeScheduleHandler(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) return res.status(400).json({ error: "Missing active workspace context" });
  const result = await resumeWorkflowSchedule(ctx.businessId, String(req.params.id));
  if (!result.ok) return res.status(404).json({ error: result.error });
  return res.json({ schedule: result.schedule });
}

export async function deleteScheduleHandler(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) return res.status(400).json({ error: "Missing active workspace context" });
  const result = await deleteWorkflowSchedule(ctx.businessId, String(req.params.id));
  if (!result.ok) return res.status(404).json({ error: result.error });
  return res.json({ success: true });
}
