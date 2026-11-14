import { prisma } from "../../lib/prisma.js";

export type AuditEventType =
  | "RUN_STARTED"
  | "RUN_RESUMED"
  | "RUN_PAUSED"
  | "RUN_COMPLETED"
  | "RUN_FAILED"
  | "RUN_KILLED"
  | "STEP_EXECUTED"
  | "APPROVAL_REQUESTED"
  | "APPROVAL_GRANTED"
  | "APPROVAL_REJECTED"
  | "KILL_SWITCH_ENGAGED"
  | "BUDGET_EXCEEDED"
  | "SECURITY_VIOLATION"
  | "RECONCILIATION_REQUIRED";

export type AuditSeverity = "INFO" | "WARN" | "CRITICAL";

export interface LogAuditParams {
  businessId: string;
  userId: string;
  runId?: string | null;
  eventType: AuditEventType;
  severity?: AuditSeverity;
  metadata: Record<string, unknown>;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * Append-only security & execution audit log.
 * Once created, audit log entries cannot be modified or deleted.
 */
export async function recordAgentAuditLog(params: LogAuditParams) {
  try {
    return await prisma.agentAuditLog.create({
      data: {
        businessId: params.businessId,
        userId: params.userId,
        runId: params.runId || null,
        eventType: params.eventType,
        severity: params.severity || "INFO",
        metadata: params.metadata as any,
        ipAddress: params.ipAddress || null,
        userAgent: params.userAgent || null,
      },
    });
  } catch (error) {
    // Audit logging failure should be logged to console but never silently corrupt state
    console.error("[AgentAuditLog] Failed to persist append-only log:", error);
    return null;
  }
}
