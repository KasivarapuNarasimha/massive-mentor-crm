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

async function getReqContext(req: AuthenticatedRequest): Promise<{ businessId: string; userId: string } | null> {
  const userId = req.user?.id;
  if (!userId) return null;
  let businessId: string | null = null;
  if (req.strictBusinessContext?.businessId) businessId = req.strictBusinessContext.businessId;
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
  res.json({ validation: result });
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

  const { workflow, idempotencyKey } = req.body || {};
  if (!workflow || !Array.isArray(workflow.nodes)) {
    res.status(400).json({ error: "Invalid workflow payload: must include workflow definition with nodes" });
    return;
  }

  const result = await launchOrchestratedWorkflow({
    businessId: ctx.businessId,
    userId: ctx.userId,
    workflow: workflow as AgentWorkflowDefinition,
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
