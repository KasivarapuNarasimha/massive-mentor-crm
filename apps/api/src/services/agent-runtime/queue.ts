import EventEmitter from "events";
import crypto from "crypto";
import { prisma } from "../../lib/prisma.js";
import { AgentSupervisor } from "./supervisor.js";
import { recordAgentAuditLog } from "./audit.service.js";
import { onWorkflowChildRunFinished } from "./workflow-dag-runner.service.js";

export const agentEventBus = new EventEmitter();
// Allow multiple SSE clients to listen without Node EventEmitter warning
agentEventBus.setMaxListeners(200);

export type AgentStreamEvent = {
  runId: string;
  businessId: string;
  type:
    | "RUN_QUEUED"
    | "RUN_STARTED"
    | "STEP_STARTED"
    | "STEP_COMPLETED"
    | "STEP_FAILED"
    | "APPROVAL_REQUESTED"
    | "APPROVAL_RESOLVED"
    | "RUN_PAUSED"
    | "RUN_RESUMED"
    | "RUN_CANCELLED"
    | "RUN_COMPLETED"
    | "RUN_FAILED"
    | "RUN_KILLED";
  timestamp: string;
  data: Record<string, unknown>;
};

export function broadcastAgentEvent(event: AgentStreamEvent) {
  agentEventBus.emit(`run:${event.runId}`, event);
  agentEventBus.emit(`biz:${event.businessId}`, event);
}

class AgentQueueWorker {
  private isRunning = false;
  private pollInterval: NodeJS.Timeout | null = null;
  private supervisor: AgentSupervisor | null = null;
  private workerId = `worker-${process.pid}-${crypto.randomBytes(4).toString("hex")}`;

  private getSupervisor(): AgentSupervisor {
    if (!this.supervisor) {
      this.supervisor = new AgentSupervisor();
    }
    return this.supervisor;
  }

  /**
   * Starts the background worker and schedules periodic polling for queued jobs.
   */
  public async start(intervalMs: number = 2000) {
    if (this.isRunning) return;
    this.isRunning = true;
    console.log(`[AgentQueueWorker] Started worker instance ${this.workerId}`);

    // Run startup recovery first
    await this.recoverInterruptedRuns();

    // Begin polling loop
    this.pollInterval = setInterval(async () => {
      try {
        await this.processNextJob();
      } catch (err) {
        console.error("[AgentQueueWorker] Polling error:", err);
      }
    }, intervalMs);
  }

  /**
   * Stops the background worker gracefully.
   */
  public stop() {
    this.isRunning = false;
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
    console.log(`[AgentQueueWorker] Stopped worker instance ${this.workerId}`);
  }

  /**
   * Startup Recovery: Identifies runs interrupted by API server restarts or crashes.
   * If a run was RUNNING but its lease lock expired, recover it.
   */
  public async recoverInterruptedRuns() {
    try {
      const now = new Date();
      // Interrupted runs: status is RUNNING, but lockedUntil is in the past or missing
      const staleRuns = await prisma.agentRun.findMany({
        where: {
          status: "RUNNING",
          OR: [
            { lockedUntil: { lt: now } },
            { lockedUntil: null },
          ],
        },
      });

      if (staleRuns.length === 0) return;

      console.log(`[AgentQueueWorker] Found ${staleRuns.length} interrupted run(s). Recovering...`);

      for (const run of staleRuns) {
        // Reset to QUEUED so worker can pick it up again safely
        await prisma.agentRun.update({
          where: { id: run.id },
          data: {
            status: "QUEUED",
            lockToken: null,
            lockedUntil: null,
          },
        });

        await recordAgentAuditLog({
          businessId: run.businessId,
          userId: run.userId,
          runId: run.id,
          eventType: "RUN_RESUMED",
          severity: "WARN",
          metadata: {
            recovery: true,
            reason: "RECOVERED_AFTER_SERVER_RESTART",
            previousStatus: "RUNNING",
          },
        });

        broadcastAgentEvent({
          runId: run.id,
          businessId: run.businessId,
          type: "RUN_QUEUED",
          timestamp: new Date().toISOString(),
          data: { recovered: true, message: "Run recovered after server restart" },
        });
      }
    } catch (error) {
      console.error("[AgentQueueWorker] Startup recovery failed:", error);
    }
  }

  /**
   * Claims and executes the next available QUEUED job using atomic lease locking.
   */
  public async processNextJob() {
    if (!this.isRunning) return;

    const now = new Date();
    const leaseExpiry = new Date(Date.now() + 60_000); // 60s lease
    const lockToken = `${this.workerId}-${Date.now()}`;

    // Atomically find and claim ONE queued run
    const candidate = await prisma.agentRun.findFirst({
      where: {
        status: "QUEUED",
        OR: [
          { lockedUntil: null },
          { lockedUntil: { lt: now } },
        ],
      },
      orderBy: { createdAt: "asc" },
    });

    if (!candidate) return;

    // Attempt atomic lock update
    const updateCount = await prisma.agentRun.updateMany({
      where: {
        id: candidate.id,
        status: "QUEUED",
        OR: [
          { lockedUntil: null },
          { lockedUntil: { lt: now } },
        ],
      },
      data: {
        lockToken,
        lockedUntil: leaseExpiry,
      },
    });

    if (updateCount.count === 0) {
      // Another worker claimed it first
      return;
    }

    // Acquired lease lock successfully! Execute run.
    broadcastAgentEvent({
      runId: candidate.id,
      businessId: candidate.businessId,
      type: "RUN_STARTED",
      timestamp: new Date().toISOString(),
      data: { workerId: this.workerId, goal: candidate.goal },
    });

    // Worker lease renewal heartbeat: renew lease every 20s while execution is active
    const heartbeatInterval = setInterval(async () => {
      try {
        const renewed = await prisma.agentRun.updateMany({
          where: {
            id: candidate.id,
            lockToken,
          },
          data: {
            lockedUntil: new Date(Date.now() + 60_000),
          },
        });
        if (renewed.count === 0) {
          // Worker lost ownership of lease
          clearInterval(heartbeatInterval);
        }
      } catch {
        clearInterval(heartbeatInterval);
      }
    }, 20_000);

    try {
      const result = await this.getSupervisor().executeRun(candidate.id, lockToken);

      // Release lock upon execution completion or pause for approval (using fencing lockToken)
      await prisma.agentRun.updateMany({
        where: { id: candidate.id, lockToken },
        data: {
          lockToken: null,
          lockedUntil: null,
        },
      });

      if (result.status !== "RUNNING") {
        broadcastAgentEvent({
          runId: candidate.id,
          businessId: candidate.businessId,
          type:
            result.status === "COMPLETED"
              ? "RUN_COMPLETED"
              : result.status === "WAITING_FOR_APPROVAL"
                ? "APPROVAL_REQUESTED"
                : "RUN_FAILED",
          timestamp: new Date().toISOString(),
          data: result as unknown as Record<string, unknown>,
        });
      }

      if (candidate.parentRunId) {
        await onWorkflowChildRunFinished(candidate.id);
      }

      // Immediately check if more queued jobs (e.g. DAG sibling/downstream nodes) are ready
      const hasMoreQueued = await prisma.agentRun.findFirst({
        where: { status: "QUEUED", OR: [{ lockedUntil: null }, { lockedUntil: { lt: new Date() } }] },
        select: { id: true },
      });
      if (hasMoreQueued) {
        this.triggerNow();
      }
    } catch (err: any) {
      console.error(`[AgentQueueWorker] Run ${candidate.id} execution failed:`, err);
      await prisma.agentRun.updateMany({
        where: { id: candidate.id, lockToken },
        data: {
          status: "FAILED",
          failureReason: err.message,
          lockToken: null,
          lockedUntil: null,
          completedAt: new Date(),
        },
      });

      broadcastAgentEvent({
        runId: candidate.id,
        businessId: candidate.businessId,
        type: "RUN_FAILED",
        timestamp: new Date().toISOString(),
        data: { error: err.message },
      });

      if (candidate.parentRunId) {
        await onWorkflowChildRunFinished(candidate.id);
      }
    } finally {
      clearInterval(heartbeatInterval);
    }
  }

  /**
   * Immediately triggers processing (e.g. upon API request) without waiting for poll interval.
   */
  public triggerNow() {
    setImmediate(async () => {
      try {
        await this.processNextJob();
      } catch (err) {
        console.error("[AgentQueueWorker] Immediate trigger error:", err);
      }
    });
  }
}

export const agentWorker = new AgentQueueWorker();
