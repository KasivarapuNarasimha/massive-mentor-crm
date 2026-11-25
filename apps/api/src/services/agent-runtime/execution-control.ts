import { prisma } from "../../lib/prisma.js";
import { recordAgentAuditLog } from "./audit.service.js";
import { broadcastAgentEvent, agentWorker } from "./queue.js";

export async function pauseAgentRun(runId: string, businessId: string, userId: string) {
  const run = await prisma.agentRun.findUnique({
    where: { id: runId },
  });

  if (!run) {
    return { ok: false, error: "Run not found" };
  }

  if (run.businessId !== businessId) {
    return { ok: false, error: "Workspace mismatch" };
  }

  if (run.status !== "RUNNING" && run.status !== "QUEUED") {
    return { ok: false, error: `Cannot pause run with status: ${run.status}` };
  }

  const updated = await prisma.agentRun.update({
    where: { id: runId },
    data: {
      status: "PAUSED",
      lockToken: null,
      lockedUntil: null,
    },
  });

  await recordAgentAuditLog({
    businessId,
    userId,
    runId,
    eventType: "RUN_PAUSED",
    metadata: { previousStatus: run.status },
  });

  broadcastAgentEvent({
    runId,
    businessId,
    type: "RUN_PAUSED",
    timestamp: new Date().toISOString(),
    data: { pausedByUserId: userId },
  });

  return { ok: true, run: updated };
}

export async function resumeAgentRun(runId: string, businessId: string, userId: string) {
  const run = await prisma.agentRun.findUnique({
    where: { id: runId },
  });

  if (!run) {
    return { ok: false, error: "Run not found" };
  }

  if (run.businessId !== businessId) {
    return { ok: false, error: "Workspace mismatch" };
  }

  // Fast Emergency-Stop Rejection: Check if workspace founder engaged the emergency kill switch
  const biz = await prisma.business.findUnique({
    where: { id: businessId },
    select: { agentExecutionPaused: true },
  });
  if (biz?.agentExecutionPaused) {
    return {
      ok: false,
      error: "EMERGENCY_STOP_ACTIVE: Workspace founder has engaged the emergency kill switch. Cannot resume runs.",
    };
  }

  if (run.status !== "PAUSED" && run.status !== "WAITING_FOR_APPROVAL") {
    return { ok: false, error: `Cannot resume run with status: ${run.status}` };
  }

  // If waiting for approval, ensure approval has been granted and not rejected, expired, or pending
  if (run.status === "WAITING_FOR_APPROVAL") {
    const lastApproval = await prisma.agentApproval.findFirst({
      where: { runId },
      orderBy: { createdAt: "desc" },
    });

    if (!lastApproval) {
      return { ok: false, error: "Cannot resume run: No approval challenge found for waiting run" };
    }
    if (lastApproval.status === "PENDING") {
      return { ok: false, error: "Cannot resume run with unresolved pending approval" };
    }
    if (lastApproval.status === "REJECTED") {
      return { ok: false, error: "Cannot resume run with rejected approval" };
    }
    if (lastApproval.status === "EXPIRED" || (lastApproval.expiresAt && lastApproval.expiresAt < new Date())) {
      return { ok: false, error: "Cannot resume run with expired approval challenge" };
    }
    if (lastApproval.status !== "APPROVED") {
      return { ok: false, error: `Cannot resume run with unapproved status: ${lastApproval.status}` };
    }
  }

  const updated = await prisma.agentRun.update({
    where: { id: runId },
    data: {
      status: "QUEUED",
      lockToken: null,
      lockedUntil: null,
    },
  });

  await recordAgentAuditLog({
    businessId,
    userId,
    runId,
    eventType: "RUN_RESUMED",
    metadata: { previousStatus: run.status },
  });

  broadcastAgentEvent({
    runId,
    businessId,
    type: "RUN_RESUMED",
    timestamp: new Date().toISOString(),
    data: { resumedByUserId: userId },
  });

  // Trigger worker to pick up the resumed job
  agentWorker.triggerNow();

  return { ok: true, run: updated };
}

export async function cancelAgentRun(runId: string, businessId: string, userId: string, reason?: string) {
  const run = await prisma.agentRun.findUnique({
    where: { id: runId },
  });

  if (!run) {
    return { ok: false, error: "Run not found" };
  }

  if (run.businessId !== businessId) {
    return { ok: false, error: "Workspace mismatch" };
  }

  if (run.status === "COMPLETED" || run.status === "KILLED") {
    return { ok: false, error: `Run is already in final state: ${run.status}` };
  }

  const cancellableStatuses = ["QUEUED", "RUNNING", "WAITING_FOR_APPROVAL", "PAUSED"];

  // 1. Recursively identify all active descendant runs (BFS traversal)
  const descendantRunIds: string[] = [];
  let currentLevelIds = [runId];
  const visited = new Set<string>([runId]);

  while (currentLevelIds.length > 0) {
    const children = await prisma.agentRun.findMany({
      where: {
        parentRunId: { in: currentLevelIds },
        businessId,
      },
      select: { id: true, status: true },
    });

    const nextLevelIds: string[] = [];
    for (const child of children) {
      if (!visited.has(child.id)) {
        visited.add(child.id);
        nextLevelIds.push(child.id);
        if (cancellableStatuses.includes(child.status)) {
          descendantRunIds.push(child.id);
        }
      }
    }
    currentLevelIds = nextLevelIds;
  }

  const effectiveReason = reason || "Cancelled by user";
  const cascadeReason = `Cascade cancellation from parent run ${runId}: ${effectiveReason}`;

  // 2. Concurrency-safe atomic transaction for parent and all active descendants
  let updated;
  try {
    updated = await prisma.$transaction(async (tx) => {
      // Re-verify parent status within transaction for concurrency safety
      const currentParent = await tx.agentRun.findUnique({
        where: { id: runId },
        select: { status: true },
      });
      if (currentParent?.status === "KILLED" || currentParent?.status === "COMPLETED") {
        throw new Error(`Run is already in final state: ${currentParent.status}`);
      }

      // A. Update parent run
      const parentUpdated = await tx.agentRun.update({
        where: { id: runId },
        data: {
          status: "KILLED",
          failureReason: effectiveReason,
          killSwitchTriggered: true,
          lockToken: null,
          lockedUntil: null,
          completedAt: new Date(),
        },
      });

      // B. Cancel any pending approvals on parent
      await tx.agentApproval.updateMany({
        where: { runId, status: "PENDING", businessId },
        data: {
          status: "CANCELLED",
          rejectedReason: effectiveReason,
        },
      });

      // C. Cascade cancellation to all active descendant runs
      if (descendantRunIds.length > 0) {
        await tx.agentRun.updateMany({
          where: {
            id: { in: descendantRunIds },
            status: { in: cancellableStatuses as any },
            businessId,
          },
          data: {
            status: "KILLED",
            failureReason: cascadeReason,
            killSwitchTriggered: true,
            lockToken: null,
            lockedUntil: null,
            completedAt: new Date(),
          },
        });

        // D. Cancel any pending approvals on descendant runs
        await tx.agentApproval.updateMany({
          where: {
            runId: { in: descendantRunIds },
            status: "PENDING",
            businessId,
          },
          data: {
            status: "CANCELLED",
            rejectedReason: cascadeReason,
          },
        });
      }

      return parentUpdated;
    });
  } catch (err: any) {
    return { ok: false, error: err.message || "Failed to cancel agent run" };
  }

  // 3. Emit Audit Logs & SSE events outside the transaction
  await recordAgentAuditLog({
    businessId,
    userId,
    runId,
    eventType: "RUN_KILLED",
    severity: "WARN",
    metadata: {
      reason: effectiveReason,
      descendantRunsCancelledCount: descendantRunIds.length,
      descendantRunIds,
    },
  });

  broadcastAgentEvent({
    runId,
    businessId,
    type: "RUN_CANCELLED",
    timestamp: new Date().toISOString(),
    data: { cancelledByUserId: userId, reason: effectiveReason, descendantRunIds },
  });

  for (const childId of descendantRunIds) {
    await recordAgentAuditLog({
      businessId,
      userId,
      runId: childId,
      eventType: "RUN_KILLED",
      severity: "WARN",
      metadata: {
        cascadeFromParentRunId: runId,
        reason: cascadeReason,
      },
    });

    broadcastAgentEvent({
      runId: childId,
      businessId,
      type: "RUN_CANCELLED",
      timestamp: new Date().toISOString(),
      data: { cancelledByUserId: userId, parentRunId: runId, cascade: true },
    });
  }

  return { ok: true, run: updated, cancelledDescendantCount: descendantRunIds.length };
}

export async function retryAgentRun(runId: string, businessId: string, userId: string) {
  const run = await prisma.agentRun.findUnique({
    where: { id: runId },
    include: { steps: { orderBy: { stepNumber: "desc" } } },
  });

  if (!run) {
    return { ok: false, error: "Run not found" };
  }

  if (run.businessId !== businessId) {
    return { ok: false, error: "Workspace mismatch" };
  }

  if (run.status !== "FAILED") {
    return { ok: false, error: `Can only retry a FAILED run (current: ${run.status})` };
  }

  // Reset run to QUEUED, preserving already completed steps
  const updated = await prisma.agentRun.update({
    where: { id: runId },
    data: {
      status: "QUEUED",
      failureReason: null,
      lockToken: null,
      lockedUntil: null,
      completedAt: null,
    },
  });

  await recordAgentAuditLog({
    businessId,
    userId,
    runId,
    eventType: "RUN_RESUMED",
    metadata: { retry: true, resumingFromStep: run.currentStepNum },
  });

  broadcastAgentEvent({
    runId,
    businessId,
    type: "RUN_QUEUED",
    timestamp: new Date().toISOString(),
    data: { retriedByUserId: userId, resumingFromStep: run.currentStepNum },
  });

  agentWorker.triggerNow();

  return { ok: true, run: updated };
}
