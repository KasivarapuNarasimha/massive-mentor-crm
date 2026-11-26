import crypto from "crypto";
import { prisma } from "../../lib/prisma.js";
import { env } from "../../config/env.js";
import { recordAgentAuditLog } from "./audit.service.js";
import { computePayloadHash } from "./policy-engine.service.js";

const APPROVAL_TTL_HOURS = 24;

export interface CreateApprovalParams {
  runId: string;
  businessId: string;
  userId?: string;
  stepNumber: number;
  actionName: string;
  actionSummary: string;
  proposedCostInr: number;
  payload: Record<string, unknown>;
}

export interface RespondApprovalParams {
  approvalId: string;
  businessId: string;
  userId: string;
  decision: "APPROVED" | "REJECTED";
  rejectedReason?: string;
  challengeNonce: string;
}

/**
 * Computes a cryptographically signed HMAC challenge nonce bound to the exact
 * run, workspace, step number, action name, proposed cost, payload hash, and expiration timestamp.
 */
export function generateApprovalHMAC(params: {
  runId: string;
  businessId: string;
  stepNumber: number;
  actionName: string;
  proposedCostInr: number;
  payloadHash?: string;
  expiresAt: Date;
}): string {
  const secret = env.JWT_SECRET || "fallback-secret-massive-mentor-agent";
  const pHash = params.payloadHash || "none";
  const data = `${params.runId}:${params.businessId}:${params.stepNumber}:${params.actionName}:${Number(params.proposedCostInr).toFixed(2)}:${pHash}:${params.expiresAt.getTime()}`;
  const hmac = crypto.createHmac("sha256", secret).update(data).digest("hex");
  return `${crypto.randomBytes(8).toString("hex")}-${hmac}`;
}

/**
 * Creates a persistent AgentApproval challenge gate for a high-risk step.
 */
export async function createAgentApproval(params: CreateApprovalParams) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + APPROVAL_TTL_HOURS * 60 * 60 * 1000);
  const payloadHash = computePayloadHash(params.payload);

  // 1. Idempotency check: reuse existing unexpired PENDING approval for this exact run/step/action
  // so one action step creates at most one approval request.
  const existing = await prisma.agentApproval.findFirst({
    where: {
      runId: params.runId,
      businessId: params.businessId,
      stepNumber: params.stepNumber,
      actionName: params.actionName,
      status: "PENDING",
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: "desc" },
  });

  if (existing) {
    await prisma.agentRun.update({
      where: { id: params.runId },
      data: { status: "WAITING_FOR_APPROVAL" },
    });
    return existing;
  }

  const challengeNonce = generateApprovalHMAC({
    runId: params.runId,
    businessId: params.businessId,
    stepNumber: params.stepNumber,
    actionName: params.actionName,
    proposedCostInr: params.proposedCostInr,
    payloadHash,
    expiresAt,
  });

  const approval = await prisma.agentApproval.create({
    data: {
      runId: params.runId,
      businessId: params.businessId,
      stepNumber: params.stepNumber,
      actionName: params.actionName,
      actionSummary: params.actionSummary,
      proposedCostInr: params.proposedCostInr,
      payload: params.payload as any,
      payloadHash,
      status: "PENDING",
      challengeNonce,
      expiresAt,
    },
  });

  // Mark AgentRun as WAITING_FOR_APPROVAL
  await prisma.agentRun.update({
    where: { id: params.runId },
    data: { status: "WAITING_FOR_APPROVAL" },
  });

  let userId = params.userId;
  if (!userId) {
    const r = await prisma.agentRun.findUnique({
      where: { id: params.runId },
      select: { userId: true },
    });
    userId = r?.userId;
  }

  if (userId) {
    await recordAgentAuditLog({
      businessId: params.businessId,
      userId,
      runId: params.runId,
      eventType: "APPROVAL_REQUESTED",
      severity: "INFO",
      metadata: {
        approvalId: approval.id,
        actionName: params.actionName,
        proposedCostInr: params.proposedCostInr,
        stepNumber: params.stepNumber,
      },
    });
  }

  return approval;
}

/**
 * Validates and applies a founder's decision on an AgentApproval.
 * Rejects missing nonces, tampered nonces, expired challenges, and workspace mismatches.
 */
export async function respondToAgentApproval(params: RespondApprovalParams) {
  // 1. Mandatory Nonce Check
  if (!params.challengeNonce || typeof params.challengeNonce !== "string" || !params.challengeNonce.trim()) {
    return { ok: false, error: "Missing required challengeNonce parameter" };
  }

  const approval = await prisma.agentApproval.findUnique({
    where: { id: params.approvalId },
    include: { run: { select: { status: true } } },
  });

  if (!approval) {
    return { ok: false, error: "Approval request not found" };
  }

  // 2. Tenant Isolation Check
  if (approval.businessId !== params.businessId) {
    return { ok: false, error: "Workspace mismatch: cannot review approval outside active tenant" };
  }

  // 2b. Associated Run Status Check
  if (approval.run && (approval.run.status === "KILLED" || approval.run.status === "COMPLETED")) {
    return { ok: false, error: `Cannot review approval: Associated agent run is in final state (${approval.run.status})` };
  }

  // 3. Status Check
  if (approval.status !== "PENDING") {
    return { ok: false, error: `Approval already resolved with status: ${approval.status}` };
  }

  // 4. Expiry Check
  if (new Date() > approval.expiresAt) {
    await prisma.agentApproval.update({
      where: { id: approval.id },
      data: { status: "EXPIRED" },
    });
    return { ok: false, error: "Approval challenge has expired" };
  }

  // 5. Cryptographic Timing-Safe Nonce Verification
  const expectedNonce = approval.challengeNonce;
  const providedNonce = params.challengeNonce.trim();
  if (
    expectedNonce.length !== providedNonce.length ||
    !crypto.timingSafeEqual(Buffer.from(expectedNonce), Buffer.from(providedNonce))
  ) {
    return { ok: false, error: "Cryptographic challenge mismatch" };
  }

  const updatedStatus = params.decision === "APPROVED" ? "APPROVED" : "REJECTED";

  const updated = await prisma.agentApproval.update({
    where: { id: approval.id },
    data: {
      status: updatedStatus,
      approvedByUserId: params.userId,
      rejectedReason: params.rejectedReason || null,
      respondedAt: new Date(),
    },
  });

  await recordAgentAuditLog({
    businessId: params.businessId,
    userId: params.userId,
    runId: approval.runId,
    eventType: params.decision === "APPROVED" ? "APPROVAL_GRANTED" : "APPROVAL_REJECTED",
    severity: params.decision === "APPROVED" ? "INFO" : "WARN",
    metadata: {
      approvalId: approval.id,
      actionName: approval.actionName,
      decision: params.decision,
      rejectedReason: params.rejectedReason,
    },
  });

  return { ok: true, approval: updated };
}
