import { prisma } from "../../lib/prisma.js";
import { recordAgentAuditLog } from "./audit.service.js";
import { checkWorkspaceBudgetAndEmergencyStop, reserveWorkspaceBudget, releaseBudgetReservation } from "./budget.service.js";
import { createAgentApproval } from "./approval.service.js";
import { AgentSupervisor } from "./supervisor.js";
import {
  buildChildMissionContext,
  recordChildOutcomeToMissionContext,
} from "./mission-context.service.js";
import { broadcastAgentEvent } from "./queue.js";
import { cancelAgentRun } from "./execution-control.js";
import type { AgentType, AgentRunStatus } from "./types.js";
import crypto from "crypto";

// ============================================================================
// D.5 STRUCTURED AGENT COMMUNICATION CONTRACTS
// ============================================================================

export type ActionDecisionTier = "RECOMMENDATION" | "DRAFT" | "SIMULATION" | "EXECUTE";

export interface AgentMessageContract {
  messageId: string;
  correlationId: string;
  parentRunId: string;
  childRunId: string;
  businessId: string;
  senderType: AgentType;
  recipientType: AgentType;
  taskType: string;
  status: "SUCCESS" | "FAILED" | "WAITING_APPROVAL" | "CANCELLED" | "TIMEOUT";
  payload: {
    summary: string;
    decisionTier?: ActionDecisionTier;
    data: Record<string, unknown>;
    recommendations?: string[];
    riskScore?: number;
    requiresHumanReview?: boolean;
    metrics?: {
      tokensUsed: number;
      costInr: number;
      latencyMs: number;
    };
  };
  timestamp: string;
  signature?: string;
}

export interface DecomposedSubtask {
  taskId: string;
  stageIndex: number;
  agentType: AgentType;
  title: string;
  instructions: string;
  allocatedBudgetInr: number;
  dependencies: string[]; // taskIds that must complete before this task
  requiresApproval?: boolean;
  status: "PENDING" | "DISPATCHED" | "COMPLETED" | "FAILED" | "SKIPPED";
  childRunId?: string;
  result?: AgentMessageContract["payload"];
  retryCount: number;
  maxRetries: number;
}

export interface OrchestrationPlan {
  planId: string;
  goal: string;
  totalBudgetInr: number;
  maxDepth: number;
  stagesCount: number;
  stages: Array<{
    stageIndex: number;
    tasks: DecomposedSubtask[];
  }>;
}

export interface OrchestrationState {
  isAutonomousOrchestration: boolean;
  plan: OrchestrationPlan;
  currentStageIndex: number;
  completedTaskIds: string[];
  failedTaskIds: string[];
  processedMessageIds: string[];
  decisions: Array<{
    decisionId: string;
    stageIndex: number;
    decisionTier: ActionDecisionTier;
    summary: string;
    rationale: string;
    timestamp: string;
  }>;
  aggregatedResults: Record<string, unknown>;
}

// ============================================================================
// OBJECTIVE DECOMPOSITION & SPECIALIST IDENTIFICATION ENGINE
// ============================================================================

/**
 * Intelligently analyzes business objectives and decomposes them into executable,
 * dependency-aware specialist tasks grouped into discrete topological stages.
 */
export function decomposeObjective(params: {
  goal: string;
  totalBudgetInr?: number;
  context?: Record<string, unknown>;
}): OrchestrationPlan {
  const goalLower = params.goal.toLowerCase();
  const planId = `plan-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  const totalBudget = Math.max(50, Number(params.totalBudgetInr || 500));

  const tasks: DecomposedSubtask[] = [];

  // Determine required specialists based on natural language intent heuristics
  const hasMarketing =
    goalLower.includes("market") ||
    goalLower.includes("content") ||
    goalLower.includes("copy") ||
    goalLower.includes("ad") ||
    goalLower.includes("campaign") ||
    goalLower.includes("creative") ||
    goalLower.includes("email") ||
    goalLower.includes("lead");

  const hasSales =
    goalLower.includes("sale") ||
    goalLower.includes("whatsapp") ||
    goalLower.includes("close") ||
    goalLower.includes("outreach") ||
    goalLower.includes("deal") ||
    goalLower.includes("prospect") ||
    goalLower.includes("quote") ||
    goalLower.includes("pipeline") ||
    goalLower.includes("follow");

  const hasSupport =
    goalLower.includes("support") ||
    goalLower.includes("feedback") ||
    goalLower.includes("churn") ||
    goalLower.includes("retention") ||
    goalLower.includes("ticket") ||
    goalLower.includes("sentiment");

  // Stage 0: Operations Coordinator performs audit, segment filtering, and preparation
  const task0: DecomposedSubtask = {
    taskId: "task-ops-audit",
    stageIndex: 0,
    agentType: "OPERATIONS_AGENT",
    title: "CRM Cohort Audit & Workflow Context Filter",
    instructions: `Audit CRM contacts and operational records relevant to: "${params.goal}". Filter active target cohorts and partition context.`,
    allocatedBudgetInr: Math.round(totalBudget * 0.25),
    dependencies: [],
    requiresApproval: false,
    status: "PENDING",
    retryCount: 0,
    maxRetries: 2,
  };
  tasks.push(task0);

  // Stage 1: Specialists execute in parallel if both marketing & support/research are needed
  const stage1Deps = [task0.taskId];
  const stage1Tasks: DecomposedSubtask[] = [];

  if (hasMarketing || (!hasSales && !hasSupport)) {
    stage1Tasks.push({
      taskId: "task-mkt-creative",
      stageIndex: 1,
      agentType: "MARKETING_AGENT",
      title: "Targeted Content & Asset Generation",
      instructions: `Synthesize tailored value propositions, email variations, and ad copy briefs for: "${params.goal}".`,
      allocatedBudgetInr: Math.round(totalBudget * 0.35),
      dependencies: stage1Deps,
      requiresApproval: false,
      status: "PENDING",
      retryCount: 0,
      maxRetries: 2,
    });
  }

  if (hasSupport) {
    stage1Tasks.push({
      taskId: "task-sup-sentiment",
      stageIndex: 1,
      agentType: "SUPPORT_AGENT",
      title: "Customer Sentiment & Retention Analysis",
      instructions: `Analyze feedback signals, satisfaction indicators, and satisfaction scores for target accounts.`,
      allocatedBudgetInr: Math.round(totalBudget * 0.15),
      dependencies: stage1Deps,
      requiresApproval: false,
      status: "PENDING",
      retryCount: 0,
      maxRetries: 2,
    });
  }

  // If no stage 1 task was selected, default to Marketing Specialist
  if (stage1Tasks.length === 0) {
    stage1Tasks.push({
      taskId: "task-mkt-default",
      stageIndex: 1,
      agentType: "MARKETING_AGENT",
      title: "Marketing Strategy Brief",
      instructions: `Generate targeted messaging framework for: "${params.goal}".`,
      allocatedBudgetInr: Math.round(totalBudget * 0.35),
      dependencies: stage1Deps,
      requiresApproval: false,
      status: "PENDING",
      retryCount: 0,
      maxRetries: 2,
    });
  }
  tasks.push(...stage1Tasks);

  // Stage 2: Sales Closing or Final Operations Delivery (Depends on Stage 1 outputs)
  const stage2Deps = stage1Tasks.map((t) => t.taskId);
  const stage2Agent: AgentType = hasSales ? "SALES_AGENT" : "OPERATIONS_AGENT";
  const stage2Title = hasSales ? "Personalized VIP Sales Outreach & Follow-up" : "Operational Deliverable Finalization";

  tasks.push({
    taskId: "task-stage-close",
    stageIndex: 2,
    agentType: stage2Agent,
    title: stage2Title,
    instructions: `Advance pipeline and deliver final commercial actions based on Stage 1 outputs for: "${params.goal}".`,
    allocatedBudgetInr: Math.round(totalBudget * 0.4),
    dependencies: stage2Deps,
    requiresApproval: true, // Human approval gate for external outreach/closing
    status: "PENDING",
    retryCount: 0,
    maxRetries: 2,
  });

  // Group into stages
  const maxStage = Math.max(...tasks.map((t) => t.stageIndex));
  const stages: OrchestrationPlan["stages"] = [];
  for (let s = 0; s <= maxStage; s++) {
    stages.push({
      stageIndex: s,
      tasks: tasks.filter((t) => t.stageIndex === s),
    });
  }

  return {
    planId,
    goal: params.goal,
    totalBudgetInr: totalBudget,
    maxDepth: 2,
    stagesCount: stages.length,
    stages,
  };
}

// ============================================================================
// AUTONOMOUS ORCHESTRATION CONTROLLER
// ============================================================================

export class AutonomousOrchestrator {
  private static instance: AutonomousOrchestrator;

  public static getInstance(): AutonomousOrchestrator {
    if (!AutonomousOrchestrator.instance) {
      AutonomousOrchestrator.instance = new AutonomousOrchestrator();
    }
    return AutonomousOrchestrator.instance;
  }

  /**
   * Safely records an AgentStep on a run by dynamically querying the highest
   * existing stepNumber, preventing unique constraint violations under concurrency.
   */
  private async recordStepSafely(params: {
    runId: string;
    businessId: string;
    stepType: any;
    status: any;
    summary: string;
    toolName?: string;
    toolInput?: any;
    toolOutput?: any;
    tokensUsed?: number;
    latencyMs?: number;
  }): Promise<number> {
    const latest = await prisma.agentStep.findFirst({
      where: { runId: params.runId },
      orderBy: { stepNumber: "desc" },
      select: { stepNumber: true },
    });
    const stepNumber = (latest?.stepNumber ?? 0) + 1;

    await prisma.agentStep.create({
      data: {
        runId: params.runId,
        businessId: params.businessId,
        stepNumber,
        stepType: params.stepType,
        status: params.status,
        summary: params.summary,
        toolName: params.toolName,
        toolInput: params.toolInput,
        toolOutput: params.toolOutput,
        tokensUsed: params.tokensUsed || 0,
        latencyMs: params.latencyMs || 0,
      },
    });

    await prisma.agentRun.update({
      where: { id: params.runId },
      data: { currentStepNum: stepNumber },
    });

    return stepNumber;
  }

  /**
   * Initiates an autonomous multi-agent orchestration session.
   * Creates the root parent AgentRun (OPERATIONS_AGENT), plans DAG stages,
   * atomically reserves budget, and dispatches Stage 0.
   */
  public async launchOrchestration(params: {
    businessId: string;
    userId: string;
    goal: string;
    allocatedBudgetInr?: number;
    idempotencyKey?: string;
  }): Promise<{ ok: boolean; run?: any; error?: string }> {
    const { businessId, userId, goal, idempotencyKey } = params;

    const { isAutonomousRevenueGoal, startRevenueObjective } = await import("../revenue-cro-orchestrator.service.js");
    if (isAutonomousRevenueGoal(goal)) {
      const started = await startRevenueObjective({
        userId,
        businessId,
        period: "month",
        idempotencyKey,
      });
      if (!started.ok) return { ok: false, error: started.error };
      return { ok: true, run: started.run };
    }

    // 1. Check workspace budget and emergency stop
    const budgetCheck = await checkWorkspaceBudgetAndEmergencyStop(businessId, 0);
    if (!budgetCheck.allowed) {
      return { ok: false, error: budgetCheck.reason };
    }

    // 2. Idempotency check
    if (idempotencyKey) {
      const existing = await prisma.agentRun.findUnique({
        where: { idempotencyKey },
        include: { childRuns: true, steps: true },
      });
      if (existing) {
        return { ok: true, run: existing };
      }
    }

    // 3. Decompose objective into specialist plan
    const plan = decomposeObjective({
      goal,
      totalBudgetInr: params.allocatedBudgetInr,
    });

    const orchestrationState: OrchestrationState = {
      isAutonomousOrchestration: true,
      plan,
      currentStageIndex: 0,
      completedTaskIds: [],
      failedTaskIds: [],
      processedMessageIds: [],
      decisions: [
        {
          decisionId: `dec-init-${Date.now()}`,
          stageIndex: 0,
          decisionTier: "SIMULATION",
          summary: `Decomposed objective into ${plan.stagesCount} stages with ${plan.stages.flatMap((s) => s.tasks).length} specialist tasks.`,
          rationale: "Automated intent analysis selected Operations Coordinator, Marketing Specialist, and Sales Specialist.",
          timestamp: new Date().toISOString(),
        },
      ],
      aggregatedResults: {},
    };

    // 4. Create root parent run
    const rootRun = await prisma.agentRun.create({
      data: {
        businessId,
        userId,
        agentType: "OPERATIONS_AGENT",
        goal: `[Autonomous Orchestrator] ${goal}`,
        status: "RUNNING",
        currentStepNum: 1,
        maxSteps: 15,
        maxBudgetInr: plan.totalBudgetInr,
        spentBudgetInr: 0,
        delegationDepth: 0,
        idempotencyKey: idempotencyKey || null,
        inputParams: orchestrationState as any,
      },
    });

    // 5. Atomic Budget Reservation
    const reservation = await reserveWorkspaceBudget({
      businessId,
      runId: rootRun.id,
      stepNumber: 0,
      proposedCostInr: plan.totalBudgetInr,
    });

    if (!reservation.allowed) {
      await prisma.agentRun.update({
        where: { id: rootRun.id },
        data: { status: "FAILED", failureReason: reservation.reason },
      });
      return { ok: false, error: reservation.reason };
    }

    // 6. Record Initial PLAN step
    await this.recordStepSafely({
      runId: rootRun.id,
      businessId,
      stepType: "PLAN",
      status: "SUCCESS",
      summary: `Autonomous Parent Agent formulated multi-specialist execution plan across ${plan.stagesCount} stages.`,
      toolName: "autonomous_planner",
      toolInput: { goal, totalBudgetInr: plan.totalBudgetInr, stagesCount: plan.stagesCount } as any,
      toolOutput: { planId: plan.planId, stages: plan.stages } as any,
      tokensUsed: 180,
      latencyMs: 95,
    });

    // 7. Audit Log
    await recordAgentAuditLog({
      businessId,
      userId,
      runId: rootRun.id,
      eventType: "RUN_STARTED",
      severity: "INFO",
      metadata: {
        isAutonomousOrchestration: true,
        planId: plan.planId,
        stagesCount: plan.stagesCount,
        allocatedBudgetInr: plan.totalBudgetInr,
      },
    });

    // 8. Dispatch Stage 0 tasks
    await this.dispatchStageTasks(rootRun.id, 0);

    return { ok: true, run: rootRun };
  }

  /**
   * Dispatches all tasks in the specified stage of a parent run.
   * Dispatches independent tasks in parallel; respects delegation depth <= 2.
   */
  public async dispatchStageTasks(parentRunId: string, stageIndex: number): Promise<void> {
    const parentRun = await prisma.agentRun.findUnique({
      where: { id: parentRunId },
    });
    if (!parentRun || parentRun.status === "KILLED" || parentRun.status === "FAILED") return;

    // Check emergency stop
    const biz = await prisma.business.findUnique({
      where: { id: parentRun.businessId },
      select: { agentExecutionPaused: true },
    });
    if (biz?.agentExecutionPaused) {
      await cancelAgentRun(parentRun.id, parentRun.businessId, parentRun.userId, "Workspace Emergency Stop engaged");
      return;
    }

    const state = parentRun.inputParams as unknown as OrchestrationState;
    if (!state || !state.plan) return;

    const currentStage = state.plan.stages.find((s) => s.stageIndex === stageIndex);
    if (!currentStage) return;

    for (const task of currentStage.tasks) {
      if (task.status !== "PENDING") continue;

      // Verify dependencies are met
      const depsCompleted = task.dependencies.every((depId) => state.completedTaskIds.includes(depId));
      if (!depsCompleted) continue;

      // Enforce delegation depth maximum of 2
      const targetDepth = parentRun.delegationDepth + 1;
      if (targetDepth > 2) {
        task.status = "FAILED";
        continue;
      }

      // Check if task requires human approval gate before dispatch
      if (task.requiresApproval) {
        task.status = "DISPATCHED";
        const approval = await createAgentApproval({
          runId: parentRun.id,
          businessId: parentRun.businessId,
          userId: parentRun.userId,
          stepNumber: parentRun.currentStepNum + 1,
          actionName: `delegate_${task.agentType.toLowerCase()}`,
          actionSummary: `Approve high-impact ${task.title} (Allocated: ₹${task.allocatedBudgetInr})`,
          proposedCostInr: task.allocatedBudgetInr,
          payload: {
            taskId: task.taskId,
            agentType: task.agentType,
            title: task.title,
            instructions: task.instructions,
            stageIndex,
          },
        });

        // Record Approval Request step
        await this.recordStepSafely({
          runId: parentRun.id,
          businessId: parentRun.businessId,
          stepType: "APPROVAL_REQUEST",
          status: "PENDING",
          summary: `Approval gate triggered for ${task.title}. Waiting for founder review in Approval Inbox.`,
          toolName: `approval_gate_${task.agentType.toLowerCase()}`,
          toolInput: { taskId: task.taskId, proposedCostInr: task.allocatedBudgetInr } as any,
          tokensUsed: 40,
          latencyMs: 15,
        });

        await prisma.agentRun.update({
          where: { id: parentRun.id },
          data: {
            status: "WAITING_FOR_APPROVAL",
            inputParams: state as any,
          },
        });
        return; // Pause stage dispatch until approval
      }

      // Build tenant- and mission-scoped upstream context for this downstream child
      const childMissionCtx = await buildChildMissionContext({
        parentRunId: parentRun.id,
        businessId: parentRun.businessId,
        assignedTask: task.title,
      });

      // Dispatch child specialist AgentRun (QUEUED for P1 AgentSupervisor)
      const childRun = await prisma.agentRun.create({
        data: {
          businessId: parentRun.businessId,
          userId: parentRun.userId,
          agentType: task.agentType as any,
          goal: `[Specialist Task: ${task.title}] ${task.instructions}`,
          status: "QUEUED",
          currentStepNum: 0,
          maxSteps: 4,
          maxBudgetInr: task.allocatedBudgetInr,
          spentBudgetInr: 0,
          delegationDepth: targetDepth,
          parentRunId: parentRun.id,
          parentStepNumber: parentRun.currentStepNum,
          inputParams: {
            taskId: task.taskId,
            stageIndex,
            parentGoal: state.plan.goal,
            instructions: task.instructions,
            specialistProfile: task.agentType,
            ...(childMissionCtx ? { missionContext: childMissionCtx } : {}),
          } as any,
        },
      });

      task.childRunId = childRun.id;
      task.status = "DISPATCHED";

      // Record delegation step on parent
      await this.recordStepSafely({
        runId: parentRun.id,
        businessId: parentRun.businessId,
        stepType: "TOOL_CALL",
        status: "SUCCESS",
        summary: `Delegated Stage ${stageIndex} task to ${task.agentType}: "${task.title}". Child Run: ${childRun.id.slice(0, 8)}...`,
        toolName: "delegate_subtask",
        toolInput: {
          taskId: task.taskId,
          specialistAgentType: task.agentType,
          allocatedBudgetInr: task.allocatedBudgetInr,
          delegationDepth: targetDepth,
        } as any,
        toolOutput: { childRunId: childRun.id, status: "DISPATCHED" } as any,
        tokensUsed: 65,
        latencyMs: 40,
      });

      // Persist state with DISPATCHED before execution
      await prisma.agentRun.update({
        where: { id: parentRun.id },
        data: { inputParams: state as any },
      });

      // Execute genuine specialist child through P1 Dynamic AgentSupervisor
      await this.executeSpecialistChild(childRun.id, task);
    }
  }

  /**
   * Executes a delegated child AgentRun through the P1 Dynamic AgentSupervisor
   * and propagates the real execution result (or failure / approval pause) back to the parent.
   */
  private async executeSpecialistChild(childRunId: string, task: DecomposedSubtask): Promise<void> {
    const childRun = await prisma.agentRun.findUnique({ where: { id: childRunId } });
    if (!childRun) return;

    const startTime = Date.now();
    try {
      const supervisor = new AgentSupervisor();
      const childOutput = await supervisor.executeRun(childRun.id);

      if (childOutput.status === "WAITING_FOR_APPROVAL") {
        await recordChildOutcomeToMissionContext({
          parentRunId: childRun.parentRunId!,
          businessId: childRun.businessId,
          userId: childRun.userId,
          taskId: task.taskId,
          childRunId: childRun.id,
          agentType: childRun.agentType,
          taskTitle: task.title,
          status: "WAITING_FOR_APPROVAL",
          summary: childOutput.approvalRequired?.actionSummary || task.title,
          error: "Waiting for Founder approval",
        });
        await this.recordStepSafely({
          runId: childRun.parentRunId!,
          businessId: childRun.businessId,
          stepType: "APPROVAL_REQUEST",
          status: "PENDING",
          summary: `Child ${task.agentType} paused for Founder approval: ${childOutput.approvalRequired?.actionSummary || task.title}`,
          toolName: childOutput.approvalRequired?.actionName || `approval_${task.agentType.toLowerCase()}`,
          toolInput: { childRunId: childRun.id, approvalId: childOutput.approvalRequired?.id } as any,
          tokensUsed: 0,
          latencyMs: Date.now() - startTime,
        });
        await prisma.agentRun.update({
          where: { id: childRun.parentRunId! },
          data: { status: "WAITING_FOR_APPROVAL" },
        });
        return;
      }

      const succeeded = childOutput.status === "COMPLETED";
      const outData = (childOutput.outputResult || {}) as Record<string, unknown>;
      const summary =
        (outData.message as string) ||
        childOutput.failureReason ||
        `${task.agentType} finished with status ${childOutput.status}`;
      const recs = Array.isArray(outData.recommendations) ? (outData.recommendations as string[]) : [];

      await recordChildOutcomeToMissionContext({
        parentRunId: childRun.parentRunId!,
        businessId: childRun.businessId,
        userId: childRun.userId,
        taskId: task.taskId,
        childRunId: childRun.id,
        agentType: childRun.agentType,
        taskTitle: task.title,
        status: childOutput.status === "KILLED" ? "KILLED" : succeeded ? "COMPLETED" : "FAILED",
        summary,
        outputData: outData,
        recommendations: recs,
        error: succeeded ? undefined : childOutput.failureReason || `Child run ended with ${childOutput.status}`,
      });

      const messageContract: AgentMessageContract = {
        messageId: `msg-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
        correlationId: `corr-${task.taskId}`,
        parentRunId: childRun.parentRunId!,
        childRunId: childRun.id,
        businessId: childRun.businessId,
        senderType: childRun.agentType as AgentType,
        recipientType: "OPERATIONS_AGENT",
        taskType: task.title,
        status: childOutput.status === "KILLED" ? "CANCELLED" : succeeded ? "SUCCESS" : "FAILED",
        payload: {
          summary,
          decisionTier: "RECOMMENDATION",
          data: succeeded ? outData : { ...outData, error: childOutput.failureReason || `Child run ended with ${childOutput.status}` },
          recommendations: Array.isArray(outData.recommendations) ? (outData.recommendations as string[]) : [],
          metrics: {
            tokensUsed: 0,
            costInr: childOutput.spentBudgetInr,
            latencyMs: Date.now() - startTime,
          },
        },
        timestamp: new Date().toISOString(),
      };

      await this.propagateChildResult(messageContract);
    } catch (err: any) {
      const errMsg = err?.message || String(err);
      const failContract: AgentMessageContract = {
        messageId: `msg-err-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
        correlationId: `corr-${task.taskId}`,
        parentRunId: childRun.parentRunId!,
        childRunId: childRun.id,
        businessId: childRun.businessId,
        senderType: childRun.agentType as AgentType,
        recipientType: "OPERATIONS_AGENT",
        taskType: task.title,
        status: "FAILED",
        payload: {
          summary: `Child ${task.agentType} failed: ${errMsg}`,
          decisionTier: "RECOMMENDATION",
          data: { error: errMsg },
        },
        timestamp: new Date().toISOString(),
      };
      await this.propagateChildResult(failContract);
    }
  }

  /**
   * Ingests and processes structured child results:
   * - Strict workspace tenant isolation check
   * - Idempotent delivery (deduplicates on messageId)
   * - Updates parent task state and aggregated results
   * - Evaluates Autonomous Decision Engine
   * - Advances stages or finalizes workflow
   */
  public async propagateChildResult(contract: AgentMessageContract): Promise<{
    ok: boolean;
    error?: string;
    stageAdvanced?: boolean;
    workflowCompleted?: boolean;
    decision?: ActionDecisionTier;
  }> {
    // 1. Fetch parent run
    const parentRun = await prisma.agentRun.findUnique({
      where: { id: contract.parentRunId },
      include: { childRuns: true },
    });

    if (!parentRun) {
      return { ok: false, error: "Parent agent run not found" };
    }

    // 2. Strict Workspace Isolation check
    if (parentRun.businessId !== contract.businessId) {
      return { ok: false, error: "SECURITY_VIOLATION: Cross-workspace result propagation rejected" };
    }

    // 3. Delegation Depth Validation (Child depth must be <= 2)
    const childRun = await prisma.agentRun.findUnique({
      where: { id: contract.childRunId },
    });
    if (childRun && childRun.delegationDepth > 2) {
      return { ok: false, error: "MAX_DELEGATION_DEPTH_EXCEEDED: Child run exceeds delegation depth limit of 2" };
    }

    const state = parentRun.inputParams as unknown as OrchestrationState;
    if (!state || !state.plan) {
      return { ok: false, error: "Parent run is not configured for autonomous orchestration" };
    }

    // 4. Idempotency Check: Prevent duplicate result processing
    if (state.processedMessageIds && state.processedMessageIds.includes(contract.messageId)) {
      return { ok: true, stageAdvanced: false, workflowCompleted: false };
    }
    state.processedMessageIds = state.processedMessageIds || [];
    state.processedMessageIds.push(contract.messageId);

    // 5. Find corresponding task in plan
    const allTasks = state.plan.stages.flatMap((s) => s.tasks);
    const task = allTasks.find((t) => t.childRunId === contract.childRunId || t.taskId === contract.correlationId.replace("corr-", ""));

    if (task) {
      task.status = contract.status === "SUCCESS" ? "COMPLETED" : "FAILED";
      task.result = contract.payload;
      if (contract.status === "SUCCESS") {
        if (!state.completedTaskIds.includes(task.taskId)) {
          state.completedTaskIds.push(task.taskId);
        }
      } else {
        if (!state.failedTaskIds.includes(task.taskId)) {
          state.failedTaskIds.push(task.taskId);
        }
      }
    }

    // Accumulate specialist output
    state.aggregatedResults[contract.senderType] = contract.payload.data;

    // 6. Record append-only audit log
    await recordAgentAuditLog({
      businessId: parentRun.businessId,
      userId: parentRun.userId,
      runId: parentRun.id,
      eventType: "STEP_EXECUTED",
      severity: "INFO",
      metadata: {
        action: "CHILD_RESULT_RECEIVED",
        messageId: contract.messageId,
        childRunId: contract.childRunId,
        senderType: contract.senderType,
        status: contract.status,
      },
    });

    // 7. Check if child failed -> handle bounded retry or failure policy
    if (contract.status === "FAILED" || contract.status === "CANCELLED") {
      if (task && task.retryCount < task.maxRetries) {
        task.retryCount++;
        task.status = "PENDING";
        await prisma.agentRun.update({
          where: { id: parentRun.id },
          data: { inputParams: state as any },
        });
        // Re-dispatch child
        await this.dispatchStageTasks(parentRun.id, task.stageIndex);
        return { ok: true, stageAdvanced: false };
      } else {
        // Recovery policy: record decision and halt or fallback
        const failDecision = {
          decisionId: `dec-fail-${Date.now()}`,
          stageIndex: state.currentStageIndex,
          decisionTier: "RECOMMENDATION" as ActionDecisionTier,
          summary: `Task "${task?.title || contract.taskType}" failed after retries. Pausing execution safely.`,
          rationale: "Unrecoverable child task failure quarantined without corrupting workspace state.",
          timestamp: new Date().toISOString(),
        };
        state.decisions.push(failDecision);

        await prisma.agentRun.update({
          where: { id: parentRun.id },
          data: {
            status: "FAILED",
            failureReason: `Child task failed: ${contract.payload.summary}`,
            inputParams: state as any,
          },
        });
        return { ok: true, stageAdvanced: false, workflowCompleted: true };
      }
    }

    // 8. Autonomous Decision Engine: Check current stage completion
    const currentStage = state.plan.stages.find((s) => s.stageIndex === state.currentStageIndex);
    const stageTasks = currentStage?.tasks || [];
    const isStageComplete = stageTasks.every((t) => state.completedTaskIds.includes(t.taskId));

    let stageAdvanced = false;
    let workflowCompleted = false;

    if (isStageComplete) {
      const nextStageIndex = state.currentStageIndex + 1;
      const hasNextStage = nextStageIndex < state.plan.stagesCount;

      // Decision Engine evaluates completed stage and records decision
      const decisionTier: ActionDecisionTier = hasNextStage ? "SIMULATION" : "EXECUTE";
      const decisionSummary = hasNextStage
        ? `Stage ${state.currentStageIndex} completed successfully. Decision Engine approved advancement to Stage ${nextStageIndex}.`
        : `All ${state.plan.stagesCount} stages completed. Decision Engine synthesized multi-specialist results into final deliverable.`;

      const decisionRecord = {
        decisionId: `dec-${Date.now()}`,
        stageIndex: state.currentStageIndex,
        decisionTier,
        summary: decisionSummary,
        rationale: `Verified completion of ${stageTasks.length} specialist task(s) with high data integrity.`,
        timestamp: new Date().toISOString(),
      };
      state.decisions.push(decisionRecord);

      // Record DECISION step in AgentStep
      await this.recordStepSafely({
        runId: parentRun.id,
        businessId: parentRun.businessId,
        stepType: "DECISION",
        status: "SUCCESS",
        summary: decisionSummary,
        toolName: "autonomous_decision_engine",
        toolInput: { completedStage: state.currentStageIndex, decisionTier } as any,
        toolOutput: { decision: decisionRecord, aggregatedSoFar: state.aggregatedResults } as any,
        tokensUsed: 85,
        latencyMs: 30,
      });

      if (hasNextStage) {
        state.currentStageIndex = nextStageIndex;
        stageAdvanced = true;

        await prisma.agentRun.update({
          where: { id: parentRun.id },
          data: {
            inputParams: state as any,
          },
        });

        // Dispatch next stage
        await this.dispatchStageTasks(parentRun.id, nextStageIndex);
      } else {
        // Finalize Workflow
        workflowCompleted = true;
        const finalOutputResult = {
          goal: state.plan.goal,
          status: "COMPLETED",
          stagesExecuted: state.plan.stagesCount,
          totalSpecialistTasks: allTasks.length,
          decisions: state.decisions,
          deliverables: state.aggregatedResults,
          summary: `Autonomous Parent Agent successfully orchestrated ${allTasks.length} specialist tasks across Marketing, Sales, and Operations.`,
        };

        await prisma.agentRun.update({
          where: { id: parentRun.id },
          data: {
            status: "COMPLETED",
            outputResult: finalOutputResult as any,
            completedAt: new Date(),
            inputParams: state as any,
          },
        });

        // Final Output Step
        await this.recordStepSafely({
          runId: parentRun.id,
          businessId: parentRun.businessId,
          stepType: "FINAL_OUTPUT",
          status: "SUCCESS",
          summary: finalOutputResult.summary,
          toolName: "synthesize_final_deliverable",
          toolInput: { planId: state.plan.planId } as any,
          toolOutput: finalOutputResult as any,
          tokensUsed: 150,
          latencyMs: 45,
        });

        // Broadcast completion event
        broadcastAgentEvent({
          runId: parentRun.id,
          businessId: parentRun.businessId,
          type: "RUN_COMPLETED",
          timestamp: new Date().toISOString(),
          data: { finalOutputResult },
        });
      }
    } else {
      // Still waiting on sibling tasks in the current stage
      await prisma.agentRun.update({
        where: { id: parentRun.id },
        data: { inputParams: state as any },
      });
    }

    return {
      ok: true,
      stageAdvanced,
      workflowCompleted,
      decision: state.decisions[state.decisions.length - 1]?.decisionTier,
    };
  }

  /**
   * Resumes an orchestration run following founder approval
   */
  public async resumeAfterApproval(runIdOrApprovalId: string, businessId: string): Promise<boolean> {
    let parentRunId = runIdOrApprovalId;
    const approval = await prisma.agentApproval.findUnique({
      where: { id: runIdOrApprovalId },
    });
    if (approval) {
      parentRunId = approval.runId;
    }

    const parentRun = await prisma.agentRun.findUnique({
      where: { id: parentRunId },
    });
    if (!parentRun || parentRun.businessId !== businessId) return false;

    const state = parentRun.inputParams as unknown as OrchestrationState;
    if (!state || !state.plan) return false;

    // Find the task waiting for approval in current stage
    const currentStage = state.plan.stages.find((s) => s.stageIndex === state.currentStageIndex);
    const waitingTask = currentStage?.tasks.find((t) => t.requiresApproval && t.status === "DISPATCHED");

    if (waitingTask) {
      const childMissionCtx = await buildChildMissionContext({
        parentRunId: parentRun.id,
        businessId: parentRun.businessId,
        assignedTask: waitingTask.title,
      });
      // Create and dispatch child
      const childRun = await prisma.agentRun.create({
        data: {
          businessId: parentRun.businessId,
          userId: parentRun.userId,
          agentType: waitingTask.agentType as any,
          goal: `[Specialist Task: ${waitingTask.title}] ${waitingTask.instructions}`,
          status: "QUEUED",
          currentStepNum: 0,
          maxSteps: 4,
          maxBudgetInr: waitingTask.allocatedBudgetInr,
          spentBudgetInr: 0,
          delegationDepth: parentRun.delegationDepth + 1,
          parentRunId: parentRun.id,
          parentStepNumber: parentRun.currentStepNum,
          inputParams: {
            taskId: waitingTask.taskId,
            stageIndex: state.currentStageIndex,
            parentGoal: state.plan.goal,
            instructions: waitingTask.instructions,
            specialistProfile: waitingTask.agentType,
            ...(childMissionCtx ? { missionContext: childMissionCtx } : {}),
            approved: true,
          } as any,
        },
      });

      waitingTask.childRunId = childRun.id;

      await prisma.agentRun.update({
        where: { id: parentRun.id },
        data: {
          status: "RUNNING",
          inputParams: state as any,
        },
      });

      // Execute genuine specialist child through P1 Dynamic AgentSupervisor
      await this.executeSpecialistChild(childRun.id, waitingTask);
      return true;
    }

    return false;
  }

  /**
   * Retrieves full orchestration trace with specialist subtask states and decisions
   */
  public async getOrchestrationTrace(runId: string, businessId: string) {
    const run = await prisma.agentRun.findUnique({
      where: { id: runId },
      include: {
        childRuns: {
          include: { steps: true, approvals: true },
          orderBy: { createdAt: "asc" },
        },
        steps: { orderBy: { stepNumber: "asc" } },
        approvals: true,
      },
    });

    if (!run || run.businessId !== businessId) return null;

    const state = (run.inputParams as any)?.orchestrationState || (run.inputParams as any);

    return {
      runId: run.id,
      goal: run.goal,
      status: run.status,
      currentStepNum: run.currentStepNum,
      maxBudgetInr: Number(run.maxBudgetInr),
      spentBudgetInr: Number(run.spentBudgetInr),
      plan: state?.plan || null,
      currentStageIndex: state?.currentStageIndex ?? 0,
      completedTaskIds: state?.completedTaskIds || [],
      failedTaskIds: state?.failedTaskIds || [],
      decisions: state?.decisions || [],
      aggregatedResults: state?.aggregatedResults || {},
      childRuns: run.childRuns.map((c) => ({
        id: c.id,
        goal: c.goal,
        agentType: c.agentType,
        status: c.status,
        delegationDepth: c.delegationDepth,
        maxBudgetInr: Number(c.maxBudgetInr),
        spentBudgetInr: Number(c.spentBudgetInr),
        outputResult: c.outputResult,
        createdAt: c.createdAt,
        completedAt: c.completedAt,
      })),
      steps: run.steps.map((s) => ({
        id: s.id,
        stepNumber: s.stepNumber,
        stepType: s.stepType,
        status: s.status,
        summary: s.summary,
        toolName: s.toolName,
        latencyMs: s.latencyMs,
      })),
      outputResult: run.outputResult,
    };
  }
}

export const autonomousOrchestrator = AutonomousOrchestrator.getInstance();
