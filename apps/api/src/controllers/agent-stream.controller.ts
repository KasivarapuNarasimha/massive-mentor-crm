import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { getUserBusinessId } from "../services/field-engine.service.js";
import { prisma } from "../lib/prisma.js";
import { agentEventBus, type AgentStreamEvent } from "../services/agent-runtime/queue.js";

// Active SSE connection tracking for resource throttling
const userConnections = new Map<string, number>();
const workspaceConnections = new Map<string, number>();

const MAX_USER_CONCURRENT_SSE = 5;
const MAX_WORKSPACE_CONCURRENT_SSE = 20;

async function getReqBusinessId(req: AuthenticatedRequest): Promise<string | null> {
  if (req.businessId) return req.businessId;
  if (req.strictBusinessContext?.businessId) return req.strictBusinessContext.businessId;
  if (req.tenant?.businessId) return req.tenant.businessId;
  const headerBid = (req.headers["x-business-id"] as string) || (req.headers["x-workspace-id"] as string);
  if (headerBid) return headerBid;
  if (req.user?.id) {
    const bid = await getUserBusinessId(req.user.id);
    if (bid) return bid;
  }
  return null;
}

export async function streamAgentRun(req: AuthenticatedRequest, res: Response) {
  const runId = String(req.params.id);
  const businessId = await getReqBusinessId(req);

  if (!businessId) {
    res.status(400).json({ error: "Missing active workspace context" });
    return;
  }

  const userId = req.user?.id || "anonymous-user";

  // Multi-Instance Distributed Throttling via PostgreSQL AgentSseConnection
  const activeCutoff = new Date(Date.now() - 30_000);
  const [dbUserCount, dbWorkspaceCount] = await Promise.all([
    prisma.agentSseConnection.count({
      where: { userId, heartbeatAt: { gte: activeCutoff } },
    }),
    prisma.agentSseConnection.count({
      where: { businessId, heartbeatAt: { gte: activeCutoff } },
    }),
  ]);

  if (dbUserCount >= MAX_USER_CONCURRENT_SSE) {
    res.status(429).json({
      error: `User concurrent SSE connection limit exceeded (maximum ${MAX_USER_CONCURRENT_SSE} simultaneous streams allowed)`,
    });
    return;
  }

  if (dbWorkspaceCount >= MAX_WORKSPACE_CONCURRENT_SSE) {
    res.status(429).json({
      error: `Workspace concurrent SSE connection limit exceeded (maximum ${MAX_WORKSPACE_CONCURRENT_SSE} simultaneous streams allowed)`,
    });
    return;
  }

  // Register distributed connection record
  let connectionId: string | null = null;
  try {
    const connRecord = await prisma.agentSseConnection.create({
      data: { userId, businessId },
    });
    connectionId = connRecord.id;
  } catch {
    // Non-blocking fallback to local memory counter
  }

  const run = await prisma.agentRun.findUnique({
    where: { id: runId },
    include: {
      steps: { orderBy: { stepNumber: "asc" } },
      approvals: { orderBy: { createdAt: "desc" } },
    },
  });

  if (!run) {
    if (connectionId) {
      prisma.agentSseConnection.delete({ where: { id: connectionId } }).catch(() => {});
    }
    res.status(404).json({ error: "Agent run not found" });
    return;
  }

  // Tenant Isolation Check
  if (run.businessId !== businessId) {
    if (connectionId) {
      prisma.agentSseConnection.delete({ where: { id: connectionId } }).catch(() => {});
    }
    res.status(403).json({ error: "Access denied to run outside active workspace" });
    return;
  }

  // Register in-memory fallback counter
  userConnections.set(userId, (userConnections.get(userId) || 0) + 1);
  workspaceConnections.set(businessId, (workspaceConnections.get(businessId) || 0) + 1);

  // Configure SSE response headers
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no"); // Prevent NGINX buffering
  res.flushHeaders?.();

  // Advise SSE clients to reconnect after 3 seconds upon interruption
  res.write(`retry: 3000\n\n`);

  const lastEventId = (req.headers?.["last-event-id"] as string) || (req.query?.lastEventId as string) || null;

  // 1. Send initial state snapshot
  const initialPayload = {
    type: "INITIAL_STATE",
    timestamp: new Date().toISOString(),
    data: {
      run: {
        id: run.id,
        goal: run.goal,
        agentType: run.agentType,
        status: run.status,
        currentStepNum: run.currentStepNum,
        maxSteps: run.maxSteps,
        spentBudgetInr: Number(run.spentBudgetInr),
        maxBudgetInr: Number(run.maxBudgetInr),
        parentRunId: run.parentRunId,
        parentStepNumber: run.parentStepNumber,
        delegationDepth: run.delegationDepth,
        outputResult: run.outputResult,
        failureReason: run.failureReason,
        createdAt: run.createdAt,
      },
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
        status: a.status,
        challengeNonce: a.challengeNonce,
        expiresAt: a.expiresAt,
      })),
    },
  };

  const initialEventId = `${run.id}:init:${run.currentStepNum}`;
  res.write(`id: ${initialEventId}\nevent: INITIAL_STATE\ndata: ${JSON.stringify(initialPayload)}\n\n`);

  // Handle Last-Event-ID replay if client reconnects after losing connection
  if (lastEventId) {
    let lastStepNum = 0;
    const match = lastEventId.match(/(?:step:|init:)(\d+)/) || lastEventId.match(/:(\d+)$/);
    if (match) {
      lastStepNum = parseInt(match[1], 10);
    }
    const missedSteps = run.steps.filter((s) => s.stepNumber > lastStepNum);
    for (const step of missedSteps) {
      const replayEvt = {
        runId: run.id,
        businessId,
        type: step.status === "SUCCESS" ? "STEP_COMPLETED" : step.status === "FAILED" ? "STEP_FAILED" : "STEP_STARTED",
        timestamp: step.createdAt.toISOString(),
        data: {
          stepId: step.id,
          stepNumber: step.stepNumber,
          stepType: step.stepType,
          toolName: step.toolName,
          summary: step.summary,
          toolInput: step.toolInput,
          toolOutput: step.toolOutput,
          errorMessage: step.errorMessage,
          latencyMs: step.latencyMs,
          tokensUsed: step.tokensUsed,
          isReplay: true,
        },
      };
      const replayId = `${run.id}:step:${step.stepNumber}`;
      res.write(`id: ${replayId}\nevent: ${replayEvt.type}\ndata: ${JSON.stringify(replayEvt)}\n\n`);
    }
  }

  // 2. Subscribe to real-time events for this run
  const channel = `run:${runId}`;
  const handleEvent = (event: AgentStreamEvent) => {
    try {
      const eventId = `${event.runId}:${event.type}:${event.timestamp || Date.now()}`;
      res.write(`id: ${eventId}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    } catch {
      // Stream write error
    }
  };

  agentEventBus.on(channel, handleEvent);

  // 3. Heartbeat ping every 15s to keep connection alive and update DB heartbeat
  const heartbeat = setInterval(async () => {
    try {
      res.write(`: ping\n\n`);
      if (connectionId) {
        await prisma.agentSseConnection.update({
          where: { id: connectionId },
          data: { heartbeatAt: new Date() },
        });
      }
    } catch {
      clearInterval(heartbeat);
    }
  }, 15_000);

  // 4. Cleanup on disconnect
  req.on("close", () => {
    clearInterval(heartbeat);
    agentEventBus.off(channel, handleEvent);

    if (connectionId) {
      prisma.agentSseConnection.delete({ where: { id: connectionId } }).catch(() => {});
    }

    // Decrement connection counts safely
    const uCount = userConnections.get(userId) || 1;
    if (uCount <= 1) userConnections.delete(userId);
    else userConnections.set(userId, uCount - 1);

    const wCount = workspaceConnections.get(businessId) || 1;
    if (wCount <= 1) workspaceConnections.delete(businessId);
    else workspaceConnections.set(businessId, wCount - 1);
  });
}
