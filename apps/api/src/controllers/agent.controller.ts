import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { AgentSupervisor } from "../services/agent-runtime/supervisor.js";
import { agentWorker } from "../services/agent-runtime/queue.js";
import {
  pauseAgentRun,
  resumeAgentRun,
  cancelAgentRun,
  retryAgentRun,
} from "../services/agent-runtime/execution-control.js";
import { respondToAgentApproval } from "../services/agent-runtime/approval.service.js";
import { checkWorkspaceBudgetAndEmergencyStop } from "../services/agent-runtime/budget.service.js";
import { recordAgentAuditLog } from "../services/agent-runtime/audit.service.js";
import { AGENT_MANIFESTS } from "../services/agent-runtime/registry.js";
import { getUserBusinessId } from "../services/field-engine.service.js";
import { isForbiddenAutonomousTool, isRevenueObjectiveIntent } from "../services/revenue-cro-orchestrator.service.js";

const supervisor = new AgentSupervisor();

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

const createRunSchema = z.object({
  agentType: z.enum([
    "MARKETING_AGENT",
    "SALES_AGENT",
    "OPERATIONS_AGENT",
    "SUPPORT_AGENT",
    "AI_CRO_AGENT",
    "DEMO_AGENT",
    "NEGOTIATION_AGENT",
    "CUSTOMER_ONBOARDING_AGENT",
    "CUSTOMER_SUCCESS_AGENT",
    "REVENUE_INTELLIGENCE_AGENT",
  ]),
  goal: z.string().min(5).max(1000),
  inputParams: z.record(z.unknown()).optional().default({}),
  maxBudgetInr: z.number().min(0).max(1_000_000).optional(),
  maxSteps: z.number().min(1).max(20).optional(),
  idempotencyKey: z.string().optional(),
});

/**
 * Launch an autonomous agent run.
 * Creates the run in QUEUED state and returns 201 immediately (async worker).
 */
export async function createRun(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing authenticated user or active workspace context" });
    return;
  }
  const { businessId, userId } = ctx;

  const parsed = createRunSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request payload", details: parsed.error.format() });
    return;
  }

  const manifestKey = parsed.data.agentType;
  const manifest = AGENT_MANIFESTS[manifestKey];
  const dbAgentType = manifest?.type ?? "OPERATIONS_AGENT";

  if (dbAgentType !== "AI_CRO_AGENT" && isRevenueObjectiveIntent(parsed.data.goal, parsed.data.inputParams)) {
    res.status(400).json({ error: "REVENUE_ROOT_REQUIRED: Revenue objectives must start as one AI_CRO_AGENT parent run." });
    return;
  }

  try {
    const { run, isExisting } = await supervisor.createOrGetRun({
      businessId,
      userId,
      agentType: dbAgentType,
      goal: parsed.data.goal,
      inputParams: {
        ...parsed.data.inputParams,
        manifestKey,
      },
      maxBudgetInr: parsed.data.maxBudgetInr,
      maxSteps: parsed.data.maxSteps,
      idempotencyKey: parsed.data.idempotencyKey,
    });

    // If new run was queued, trigger worker immediately in background
    if (!isExisting) {
      agentWorker.triggerNow();
    }

    res.status(isExisting ? 200 : 201).json({
      run: {
        id: run.id,
        goal: run.goal,
        agentType: run.agentType,
        status: run.status,
        maxSteps: run.maxSteps,
        currentStepNum: run.currentStepNum,
        spentBudgetInr: Number(run.spentBudgetInr),
        maxBudgetInr: Number(run.maxBudgetInr),
        isExisting,
        createdAt: run.createdAt,
      },
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || "Failed to initialize agent run" });
  }
}

/**
 * List agent runs for the active workspace.
 */
export async function listRuns(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }
  const { businessId } = ctx;

  const status = req.query.status as string | undefined;
  const agentType = req.query.agentType as string | undefined;
  const limit = Math.min(parseInt((req.query.limit as string) || "20", 10), 100);
  const page = Math.max(parseInt((req.query.page as string) || "1", 10), 1);
  const skip = (page - 1) * limit;

  const where: any = { businessId };
  if (status) where.status = status;
  if (agentType) where.agentType = agentType;

  const [runs, total] = await Promise.all([
    prisma.agentRun.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        _count: { select: { steps: true, approvals: true } },
      },
    }),
    prisma.agentRun.count({ where }),
  ]);

  res.json({
    runs: runs.map((r) => ({
      id: r.id,
      goal: r.goal,
      agentType: r.agentType,
      status: r.status,
      currentStepNum: r.currentStepNum,
      maxSteps: r.maxSteps,
      spentBudgetInr: Number(r.spentBudgetInr),
      maxBudgetInr: Number(r.maxBudgetInr),
      stepCount: r._count.steps,
      approvalCount: r._count.approvals,
      failureReason: r.failureReason,
      parentRunId: r.parentRunId,
      parentStepNumber: r.parentStepNumber,
      delegationDepth: r.delegationDepth ?? 0,
      createdAt: r.createdAt,
      completedAt: r.completedAt,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
}

/**
 * Get detailed run information with all executed steps.
 */
export async function getRunDetails(req: AuthenticatedRequest, res: Response) {
  const id = String(req.params.id);
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }
  const { businessId } = ctx;

  const run = await prisma.agentRun.findUnique({
    where: { id },
    include: {
      steps: { orderBy: { stepNumber: "asc" } },
      approvals: { orderBy: { createdAt: "desc" } },
      usageEvents: { orderBy: { createdAt: "desc" }, take: 20 },
    },
  });

  if (!run || run.businessId !== businessId) {
    res.status(404).json({ error: "Agent run not found" });
    return;
  }

  res.json({
    run: {
      id: run.id,
      goal: run.goal,
      agentType: run.agentType,
      status: run.status,
      currentStepNum: run.currentStepNum,
      maxSteps: run.maxSteps,
      spentBudgetInr: Number(run.spentBudgetInr),
      maxBudgetInr: Number(run.maxBudgetInr),
      inputParams: run.inputParams,
      outputResult: run.outputResult,
      failureReason: run.failureReason,
      killSwitchTriggered: run.killSwitchTriggered,
      parentRunId: run.parentRunId,
      parentStepNumber: run.parentStepNumber,
      delegationDepth: run.delegationDepth,
      createdAt: run.createdAt,
      completedAt: run.completedAt,
      steps: run.steps.map((s) => ({
        id: s.id,
        stepNumber: s.stepNumber,
        stepType: s.stepType,
        status: s.status,
        summary: s.summary,
        toolName: s.toolName,
        toolInput: s.toolInput,
        toolOutput: s.toolOutput,
        errorMessage: s.errorMessage,
        latencyMs: s.latencyMs,
        tokensUsed: s.tokensUsed,
        createdAt: s.createdAt,
      })),
      approvals: run.approvals.map((a) => ({
        id: a.id,
        stepNumber: a.stepNumber,
        actionName: a.actionName,
        actionSummary: a.actionSummary,
        proposedCostInr: Number(a.proposedCostInr),
        actualCostInr: a.actionName === "mock_ads_simulate" ? 0 : a.consumedAt ? Number(a.proposedCostInr) : 0,
        isMockSimulation: a.actionName === "mock_ads_simulate",
        status: a.status,
        challengeNonce: a.challengeNonce,
        expiresAt: a.expiresAt,
        respondedAt: a.respondedAt,
      })),
    },
  });
}

/**
 * Pause execution of a running or queued agent run.
 */
export async function pauseRun(req: AuthenticatedRequest, res: Response) {
  const id = String(req.params.id);
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }
  const { businessId, userId } = ctx;
  const result = await pauseAgentRun(id, businessId, userId);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({ message: "Run paused successfully", run: result.run });
}

/**
 * Resume execution of a paused run.
 */
export async function resumeRun(req: AuthenticatedRequest, res: Response) {
  const id = String(req.params.id);
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }
  const { businessId, userId } = ctx;
  const result = await resumeAgentRun(id, businessId, userId);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({ message: "Run resumed and re-queued", run: result.run });
}

/**
 * Cancel an active or waiting agent run.
 */
export async function cancelRun(req: AuthenticatedRequest, res: Response) {
  const id = String(req.params.id);
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }
  const { businessId, userId } = ctx;
  const reason = (req.body?.reason as string) || "Cancelled via dashboard";
  const result = await cancelAgentRun(id, businessId, userId, reason);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({ message: "Run cancelled successfully", run: result.run });
}

/**
 * Retry a failed run.
 */
export async function retryRun(req: AuthenticatedRequest, res: Response) {
  const id = String(req.params.id);
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }
  const { businessId, userId } = ctx;
  const result = await retryAgentRun(id, businessId, userId);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({ message: "Run re-queued for execution", run: result.run });
}

/**
 * List pending approvals for the active workspace (Approval Inbox).
 */
export async function listApprovals(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }
  const { businessId } = ctx;

  const status = (req.query.status as string) || "PENDING";

  const approvals = await prisma.agentApproval.findMany({
    where: {
      businessId,
      status: status as any,
    },
    orderBy: { createdAt: "desc" },
    include: {
      run: { select: { id: true, goal: true, agentType: true } },
    },
  });

  res.json({
    approvals: approvals.map((a) => ({
      id: a.id,
      runId: a.runId,
      runGoal: a.run.goal,
      agentType: a.run.agentType,
      stepNumber: a.stepNumber,
      actionName: a.actionName,
      actionSummary: a.actionSummary,
      proposedCostInr: Number(a.proposedCostInr),
      actualCostInr: a.actionName === "mock_ads_simulate" ? 0 : a.consumedAt ? Number(a.proposedCostInr) : 0,
      isMockSimulation: a.actionName === "mock_ads_simulate",
      payload: a.payload,
      status: a.status,
      challengeNonce: a.challengeNonce,
      expiresAt: a.expiresAt,
      createdAt: a.createdAt,
    })),
  });
}

/**
 * Get details and cryptographic metadata of a specific approval.
 */
export async function getApprovalDetails(req: AuthenticatedRequest, res: Response) {
  const id = String(req.params.id);
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }
  const { businessId } = ctx;

  const approval = await prisma.agentApproval.findUnique({
    where: { id },
    include: {
      run: { select: { id: true, goal: true, agentType: true, status: true } },
    },
  });

  if (!approval) {
    res.status(404).json({ error: "Approval request not found" });
    return;
  }

  if (approval.businessId !== businessId) {
    res.status(403).json({ error: "Access denied to approval outside active workspace" });
    return;
  }

  res.json({
    approval: {
      id: approval.id,
      runId: approval.runId,
      runGoal: approval.run.goal,
      agentType: approval.run.agentType,
      runStatus: approval.run.status,
      stepNumber: approval.stepNumber,
      actionName: approval.actionName,
      actionSummary: approval.actionSummary,
      proposedCostInr: Number(approval.proposedCostInr),
      payload: approval.payload,
      payloadHash: approval.payloadHash,
      status: approval.status,
      challengeNonce: approval.challengeNonce,
      expiresAt: approval.expiresAt,
      consumedAt: approval.consumedAt,
      createdAt: approval.createdAt,
      respondedAt: approval.respondedAt,
    },
  });
}

/**
 * Respond to an approval request (Approve or Reject).
 */
export async function respondApproval(req: AuthenticatedRequest, res: Response) {
  const id = String(req.params.id);
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }
  const { businessId, userId } = ctx;
  const { decision, rejectedReason, challengeNonce } = req.body;

  if (decision !== "APPROVED" && decision !== "REJECTED") {
    res.status(400).json({ error: "decision must be APPROVED or REJECTED" });
    return;
  }

  const result = await respondToAgentApproval({
    approvalId: id,
    businessId,
    userId,
    decision,
    rejectedReason,
    challengeNonce,
  });

  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  // If approved, automatically resume the agent run!
  if (decision === "APPROVED" && result.approval) {
    await resumeAgentRun(result.approval.runId, businessId, userId);
  }

  res.json({
    message: `Approval request ${decision.toLowerCase()} successfully`,
    approval: result.approval,
  });
}

/**
 * Get current budget status & spending limits for workspace.
 */
export async function getBudgetStatus(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }
  const { businessId } = ctx;

  const status = await checkWorkspaceBudgetAndEmergencyStop(businessId, 0);
  res.json({
    budget: {
      dailySpentInr: status.dailySpentInr,
      monthlySpentInr: status.monthlySpentInr,
      dailyLimitInr: status.dailyLimitInr,
      monthlyLimitInr: status.monthlyLimitInr,
      dailyPercentUsed: status.dailyLimitInr > 0 ? ((status.dailySpentInr / status.dailyLimitInr) * 100).toFixed(1) : 0,
      monthlyPercentUsed: status.monthlyLimitInr > 0 ? ((status.monthlySpentInr / status.monthlyLimitInr) * 100).toFixed(1) : 0,
      isEmergencyStopActive: status.isEmergencyStopActive,
    },
  });
}

/**
 * Update workspace spend limits (Admin/CEO only).
 */
export async function updateBudgetPolicy(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }
  const { businessId, userId } = ctx;

  const { dailyLimitInr, monthlyLimitInr, autoApproveCeiling, requireAllApproval, allowedAutoTools } = req.body;

  const data: any = {};
  if (typeof dailyLimitInr === "number" && dailyLimitInr >= 0) {
    data.agentDailySpendLimitInr = dailyLimitInr;
  }
  if (typeof monthlyLimitInr === "number" && monthlyLimitInr >= 0) {
    data.agentMonthlySpendLimitInr = monthlyLimitInr;
  }
  if (typeof autoApproveCeiling === "number" && autoApproveCeiling >= 0) {
    data.agentAutoApproveCeiling = autoApproveCeiling;
  }

  const updated = await prisma.business.update({
    where: { id: businessId },
    data,
    select: {
      agentDailySpendLimitInr: true,
      agentMonthlySpendLimitInr: true,
      agentAutoApproveCeiling: true,
      agentExecutionPaused: true,
    },
  });

  // Update AgentPolicyConfig overrides if specified
  if (
    typeof requireAllApproval === "boolean" ||
    Array.isArray(allowedAutoTools) ||
    typeof autoApproveCeiling === "number"
  ) {
    await prisma.agentPolicyConfig.upsert({
      where: { businessId },
      create: {
        businessId,
        requireAllApproval: typeof requireAllApproval === "boolean" ? requireAllApproval : false,
        autoApproveCeilingInr: typeof autoApproveCeiling === "number" ? autoApproveCeiling : 500.0,
        allowedAutoTools: Array.isArray(allowedAutoTools) ? (allowedAutoTools as any) : null,
      },
      update: {
        ...(typeof requireAllApproval === "boolean" ? { requireAllApproval } : {}),
        ...(typeof autoApproveCeiling === "number" ? { autoApproveCeilingInr: autoApproveCeiling } : {}),
        ...(Array.isArray(allowedAutoTools) ? { allowedAutoTools: allowedAutoTools as any } : {}),
      },
    });
  }

  await recordAgentAuditLog({
    businessId,
    userId,
    eventType: "RUN_STARTED", // Configuration event
    metadata: { configUpdate: true, updatedPolicy: data, requireAllApproval, allowedAutoTools },
  });

  res.json({ message: "Budget policy updated successfully", policy: updated });
}

/**
 * Emergency Stop: Halts all agent execution immediately for the workspace.
 */
export async function toggleEmergencyStop(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }
  const { businessId, userId } = ctx;

  const { paused, reason } = req.body;
  const isPaused = paused === undefined ? true : Boolean(paused);

  const updated = await prisma.business.update({
    where: { id: businessId },
    data: { agentExecutionPaused: isPaused },
  });

  // If engaging emergency stop, kill all currently RUNNING or QUEUED runs for this business
  if (isPaused) {
    const activeRuns = await prisma.agentRun.findMany({
      where: {
        businessId,
        status: { in: ["RUNNING", "QUEUED"] },
      },
    });

    for (const run of activeRuns) {
      await supervisor.killRun(run.id, reason || "Emergency Stop engaged by founder");
    }
  }

  await recordAgentAuditLog({
    businessId,
    userId,
    eventType: "KILL_SWITCH_ENGAGED",
    severity: isPaused ? "CRITICAL" : "WARN",
    metadata: { paused: isPaused, reason: reason || "User toggled Emergency Stop" },
  });

  res.json({
    message: isPaused
      ? "EMERGENCY STOP ACTIVATED: All autonomous agent runs halted"
      : "Emergency stop disengaged: Agent execution re-enabled",
    isEmergencyStopActive: updated.agentExecutionPaused,
  });
}

/**
 * List available agent manifests.
 */
export function listAgentManifests(_req: AuthenticatedRequest, res: Response) {
  res.json({
    agents: Object.values(AGENT_MANIFESTS).map((m) => ({
      type: m.type,
      name: m.name,
      description: m.description,
      allowedTools: m.allowedToolNames,
      maxSteps: m.maxSteps,
      autoApproveCeilingInr: m.autoApproveCeilingInr,
    })),
  });
}

const delegateSubtaskSchema = z.object({
  specialistAgentType: z.enum(["MARKETING_AGENT", "SALES_AGENT", "OPERATIONS_AGENT", "SUPPORT_AGENT"]),
  subtaskGoal: z.string().min(5).max(1000),
  stepNumber: z.number().int().min(1),
  allocatedBudgetInr: z.number().min(0).max(1_000_000),
  inputParams: z.record(z.unknown()).optional().default({}),
  idempotencyKey: z.string().optional(),
});

/**
 * Delegate a subtask from a parent agent run to a specialist agent run (Milestone D.1).
 */
export async function delegateSubtask(req: AuthenticatedRequest, res: Response) {
  const id = String(req.params.id);
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }
  const { businessId, userId } = ctx;

  const parsed = delegateSubtaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid delegation payload", details: parsed.error.format() });
    return;
  }

  // 1. Fetch parent run and verify workspace isolation
  const parent = await prisma.agentRun.findUnique({
    where: { id },
  });

  if (!parent) {
    res.status(404).json({ error: "Parent agent run not found" });
    return;
  }

  if (parent.businessId !== businessId) {
    res.status(403).json({ error: "Access denied to run outside active workspace" });
    return;
  }

  if (isRevenueObjectiveIntent(parsed.data.subtaskGoal, parsed.data.inputParams) && parent.agentType !== "AI_CRO_AGENT") {
    res.status(400).json({ error: "REVENUE_ROOT_REQUIRED: Specialist work for a revenue objective must hang from the AI_CRO_AGENT root." });
    return;
  }
  const requestedTool = String(parsed.data.inputParams?.requestedTool || "");
  if (requestedTool && isForbiddenAutonomousTool(requestedTool)) {
    res.status(400).json({ error: `AUTONOMOUS_COMMS_BLOCKED: ${requestedTool} is not executed from agent delegation.` });
    return;
  }
  if (parent.agentType === "AI_CRO_AGENT") {
    const manifest = AGENT_MANIFESTS[parsed.data.specialistAgentType];
    if (requestedTool && manifest && !manifest.allowedToolNames.includes(requestedTool)) {
      res.status(400).json({ error: `TOOL_NOT_PERMITTED: ${parsed.data.specialistAgentType} cannot use ${requestedTool}.` });
      return;
    }
    const budget = await checkWorkspaceBudgetAndEmergencyStop(businessId, parsed.data.allocatedBudgetInr);
    if (!budget.allowed) {
      res.status(400).json({ error: budget.reason || "Budget or emergency stop blocked this delegation." });
      return;
    }
  }

  // 2. Terminal status validation
  if (["COMPLETED", "FAILED", "CANCELLED", "KILLED"].includes(parent.status)) {
    res.status(400).json({ error: `Cannot delegate subtask from a terminal run (status: ${parent.status})` });
    return;
  }

  // 3. Emergency stop validation
  const biz = await prisma.business.findUnique({
    where: { id: businessId },
    select: { agentExecutionPaused: true },
  });
  if (biz?.agentExecutionPaused || parent.killSwitchTriggered) {
    res.status(400).json({ error: "Emergency Stop is active: cannot initiate delegated agent runs" });
    return;
  }

  // 4. Maximum delegation depth check (max depth: 2)
  if (parent.delegationDepth >= 2) {
    res.status(400).json({
      error: `MAX_DELEGATION_DEPTH_EXCEEDED: Cannot delegate beyond maximum depth limit of 2 (current parent depth: ${parent.delegationDepth})`,
    });
    return;
  }

  // 5. Ancestor cycle prevention
  let currAncestorId: string | null = parent.parentRunId;
  const visited = new Set<string>([parent.id]);
  while (currAncestorId) {
    if (visited.has(currAncestorId)) {
      res.status(400).json({
        error: "DELEGATION_CYCLE_PREVENTED: Circular delegation cycle detected in ancestor chain",
      });
      return;
    }
    visited.add(currAncestorId);
    const anc = await prisma.agentRun.findUnique({
      where: { id: currAncestorId },
      select: { id: true, parentRunId: true, agentType: true },
    });
    if (!anc) break;
    if (anc.agentType === parsed.data.specialistAgentType && anc.id === parent.id) {
      res.status(400).json({
        error: "DELEGATION_CYCLE_PREVENTED: Cannot delegate back to identical ancestor agent",
      });
      return;
    }
    currAncestorId = anc.parentRunId;
  }

  // 6. Parent budget headroom check
  const parentMaxBudget = Number(parent.maxBudgetInr);
  const parentSpent = Number(parent.spentBudgetInr);
  const parentRemaining = parentMaxBudget > 0 ? parentMaxBudget - parentSpent : Infinity;
  if (parentMaxBudget > 0 && parsed.data.allocatedBudgetInr > parentRemaining) {
    res.status(400).json({
      error: `DELEGATION_BUDGET_EXCEEDED: Allocated budget ₹${parsed.data.allocatedBudgetInr.toFixed(2)} exceeds remaining parent run headroom ₹${parentRemaining.toFixed(2)}`,
    });
    return;
  }

  try {
    // 7. Create child run linked to parent
    const { run: childRun, isExisting } = await supervisor.createOrGetRun({
      businessId,
      userId,
      agentType: parsed.data.specialistAgentType,
      goal: parsed.data.subtaskGoal,
      inputParams: parsed.data.inputParams,
      maxBudgetInr: parsed.data.allocatedBudgetInr,
      idempotencyKey: parsed.data.idempotencyKey,
      parentRunId: parent.id,
      parentStepNumber: parsed.data.stepNumber,
      delegationDepth: parent.delegationDepth + 1,
    });

    if (!isExisting) {
      agentWorker.triggerNow();
    }

    res.status(isExisting ? 200 : 201).json({
      message: "Subtask delegated successfully",
      childRun: {
        id: childRun.id,
        goal: childRun.goal,
        agentType: childRun.agentType,
        status: childRun.status,
        parentRunId: childRun.parentRunId,
        parentStepNumber: childRun.parentStepNumber,
        delegationDepth: childRun.delegationDepth,
        maxBudgetInr: Number(childRun.maxBudgetInr),
        spentBudgetInr: Number(childRun.spentBudgetInr),
        isExisting,
        createdAt: childRun.createdAt,
      },
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || "Failed to initialize delegated agent run" });
  }
}

/**
 * Get hierarchical delegation tree (DAG) for an agent run (Milestone D.1).
 */
export async function getRunTree(req: AuthenticatedRequest, res: Response) {
  const id = String(req.params.id);
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }
  const { businessId } = ctx;

  const target = await prisma.agentRun.findUnique({
    where: { id },
    select: { id: true, businessId: true, parentRunId: true },
  });

  if (!target) {
    res.status(404).json({ error: "Agent run not found" });
    return;
  }

  if (target.businessId !== businessId) {
    res.status(403).json({ error: "Access denied to run outside active workspace" });
    return;
  }

  // 1. Traverse up to find root ancestor
  let rootId = target.id;
  let currentParentId = target.parentRunId;
  const visitedAncestors = new Set<string>([rootId]);

  while (currentParentId) {
    if (visitedAncestors.has(currentParentId)) break;
    visitedAncestors.add(currentParentId);

    const ancestor = await prisma.agentRun.findUnique({
      where: { id: currentParentId },
      select: { id: true, businessId: true, parentRunId: true },
    });
    if (!ancestor || ancestor.businessId !== businessId) break;
    rootId = ancestor.id;
    currentParentId = ancestor.parentRunId;
  }

  // 2. Fetch full tree recursively from rootId
  async function buildNode(runId: string): Promise<any> {
    const r = await prisma.agentRun.findUnique({
      where: { id: runId },
      include: {
        steps: {
          select: {
            id: true,
            stepNumber: true,
            stepType: true,
            status: true,
            summary: true,
            toolName: true,
            latencyMs: true,
            tokensUsed: true,
          },
          orderBy: { stepNumber: "asc" },
        },
        childRuns: {
          select: { id: true },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!r) return null;

    const children = await Promise.all(r.childRuns.map((c) => buildNode(c.id)));

    return {
      id: r.id,
      agentType: r.agentType,
      goal: r.goal,
      status: r.status,
      currentStepNum: r.currentStepNum,
      maxSteps: r.maxSteps,
      spentBudgetInr: Number(r.spentBudgetInr),
      maxBudgetInr: Number(r.maxBudgetInr),
      delegationDepth: r.delegationDepth,
      parentRunId: r.parentRunId,
      parentStepNumber: r.parentStepNumber,
      createdAt: r.createdAt,
      completedAt: r.completedAt,
      steps: r.steps,
      childRuns: children.filter(Boolean),
    };
  }

  const rootRun = await buildNode(rootId);
  res.json({ rootRun });
}

/**
 * Get workspace agent spend analytics and timeseries breakdown (Milestone D.1).
 */
export async function getSpendAnalytics(req: AuthenticatedRequest, res: Response) {
  const ctx = await getReqContext(req);
  if (!ctx) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }
  const { businessId } = ctx;

  const daysParam = parseInt((req.query.days as string) || "30", 10);
  const days = Math.min(Math.max(isNaN(daysParam) ? 30 : daysParam, 1), 90);

  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  // Fetch usage events
  const usageEvents = await prisma.aiUsageEvent.findMany({
    where: {
      businessId,
      createdAt: { gte: startDate },
    },
    select: {
      costType: true,
      costInr: true,
      externalCostInr: true,
      tokens: true,
      dayKey: true,
      createdAt: true,
    },
  });

  let totalTokenCostInr = 0;
  let totalExternalCostInr = 0;
  let totalTokens = 0;

  const byCostType: Record<string, number> = {
    AI_TOKENS: 0,
    TOOL_EXTERNAL: 0,
    AD_SPEND: 0,
  };

  const dailyMap = new Map<string, { dayKey: string; tokenCostInr: number; externalCostInr: number; totalCostInr: number; tokens: number }>();

  for (const ev of usageEvents) {
    const tCost = Number(ev.costInr || 0);
    const extCost = Number(ev.externalCostInr || 0);
    const tok = ev.tokens || 0;
    const type = ev.costType || "AI_TOKENS";

    totalTokenCostInr += tCost;
    totalExternalCostInr += extCost;
    totalTokens += tok;

    byCostType[type] = (byCostType[type] || 0) + (type === "AI_TOKENS" ? tCost : extCost);

    const dKey = ev.dayKey || ev.createdAt.toISOString().slice(0, 10);
    const curr = dailyMap.get(dKey) || { dayKey: dKey, tokenCostInr: 0, externalCostInr: 0, totalCostInr: 0, tokens: 0 };
    curr.tokenCostInr += tCost;
    curr.externalCostInr += extCost;
    curr.totalCostInr += tCost + extCost;
    curr.tokens += tok;
    dailyMap.set(dKey, curr);
  }

  // Fetch agent runs grouped by agentType
  const runs = await prisma.agentRun.findMany({
    where: {
      businessId,
      createdAt: { gte: startDate },
    },
    select: {
      agentType: true,
      spentBudgetInr: true,
    },
  });

  const agentMap = new Map<string, { agentType: string; runCount: number; totalSpentInr: number }>();
  for (const r of runs) {
    const curr = agentMap.get(r.agentType) || { agentType: r.agentType, runCount: 0, totalSpentInr: 0 };
    curr.runCount += 1;
    curr.totalSpentInr += Number(r.spentBudgetInr || 0);
    agentMap.set(r.agentType, curr);
  }

  const dailyTimeseries = Array.from(dailyMap.values()).sort((a, b) => a.dayKey.localeCompare(b.dayKey));

  res.json({
    analytics: {
      days,
      totals: {
        totalTokenCostInr: Number(totalTokenCostInr.toFixed(2)),
        totalExternalCostInr: Number(totalExternalCostInr.toFixed(2)),
        totalCostInr: Number((totalTokenCostInr + totalExternalCostInr).toFixed(2)),
        totalTokens,
      },
      byCostType: {
        AI_TOKENS: Number((byCostType.AI_TOKENS || 0).toFixed(2)),
        TOOL_EXTERNAL: Number((byCostType.TOOL_EXTERNAL || 0).toFixed(2)),
        AD_SPEND: Number((byCostType.AD_SPEND || 0).toFixed(2)),
      },
      byAgentType: Array.from(agentMap.values()).map((a) => ({
        ...a,
        totalSpentInr: Number(a.totalSpentInr.toFixed(2)),
      })),
      dailyTimeseries,
    },
  });
}
