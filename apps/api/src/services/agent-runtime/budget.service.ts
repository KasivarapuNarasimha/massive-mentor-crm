import { prisma } from "../../lib/prisma.js";
import { recordAgentAuditLog } from "./audit.service.js";

export interface BudgetCheckResult {
  allowed: boolean;
  reason?: string;
  dailySpentInr: number;
  monthlySpentInr: number;
  dailyLimitInr: number;
  monthlyLimitInr: number;
  isEmergencyStopActive: boolean;
  reservationId?: string;
}

export interface SpendDeductionParams {
  businessId: string;
  userId: string;
  runId?: string | null;
  costType: "AI_TOKENS" | "AD_SPEND" | "TOOL_EXTERNAL";
  costInr: number;
  externalCostInr?: number;
  promptTokens?: number;
  completionTokens?: number;
  model?: string;
  feature?: string;
  reservationId?: string;
}

/**
 * Returns the exact daily and monthly boundary timestamps in Asia/Kolkata (IST, UTC+5:30)
 */
export function getISTDateBounds(now: Date = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const istDateStr = formatter.format(now); // "YYYY-MM-DD"
  const [yearStr, monthStr, dayStr] = istDateStr.split("-");
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const day = parseInt(dayStr, 10);

  // Midnight IST in UTC: IST is UTC+5:30, so midnight IST is 18:30 UTC of previous day
  const dayStart = new Date(Date.UTC(year, month - 1, day, -5, -30, 0, 0));
  const monthStart = new Date(Date.UTC(year, month - 1, 1, -5, -30, 0, 0));

  return { dayStart, monthStart, dayKey: istDateStr, monthKey: `${yearStr}-${monthStr}` };
}

/**
 * Checks workspace emergency stop and budget policies atomically.
 * Incorporates IST date boundaries.
 */
export async function checkWorkspaceBudgetAndEmergencyStop(
  businessId: string,
  proposedCostInr: number = 0
): Promise<BudgetCheckResult> {
  const biz = await prisma.business.findUnique({
    where: { id: businessId },
    select: {
      agentDailySpendLimitInr: true,
      agentMonthlySpendLimitInr: true,
      agentAutoApproveCeiling: true,
      agentExecutionPaused: true,
    },
  });

  if (!biz) {
    return {
      allowed: false,
      reason: "Workspace not found",
      dailySpentInr: 0,
      monthlySpentInr: 0,
      dailyLimitInr: 0,
      monthlyLimitInr: 0,
      isEmergencyStopActive: false,
    };
  }

  // 1. Check workspace Emergency Stop
  if (biz.agentExecutionPaused) {
    return {
      allowed: false,
      reason: "EMERGENCY_STOP_ACTIVE: Autonomous agent execution is paused by workspace founder",
      dailySpentInr: 0,
      monthlySpentInr: 0,
      dailyLimitInr: Number(biz.agentDailySpendLimitInr),
      monthlyLimitInr: Number(biz.agentMonthlySpendLimitInr),
      isEmergencyStopActive: true,
    };
  }

  const { dayStart, monthStart } = getISTDateBounds();

  // 2. Aggregate current spend for today and this month in IST
  const [dailyAgg, monthlyAgg, activeReservations] = await Promise.all([
    prisma.aiUsageEvent.aggregate({
      where: {
        businessId,
        createdAt: { gte: dayStart },
      },
      _sum: {
        costInr: true,
        externalCostInr: true,
      },
    }),
    prisma.aiUsageEvent.aggregate({
      where: {
        businessId,
        createdAt: { gte: monthStart },
      },
      _sum: {
        costInr: true,
        externalCostInr: true,
      },
    }),
    prisma.agentBudgetReservation.aggregate({
      where: {
        businessId,
        status: "HELD",
        expiresAt: { gt: new Date() },
        createdAt: { gte: dayStart },
      },
      _sum: {
        amountInr: true,
      },
    }),
  ]);

  const settledDailyInr =
    Number(dailyAgg._sum.costInr || 0) + Number(dailyAgg._sum.externalCostInr || 0);
  const reservedDailyInr = Number(activeReservations._sum.amountInr || 0);
  const dailySpentInr = settledDailyInr + reservedDailyInr;

  const monthlySpentInr =
    Number(monthlyAgg._sum.costInr || 0) +
    Number(monthlyAgg._sum.externalCostInr || 0) +
    reservedDailyInr;

  const dailyLimitInr = Number(biz.agentDailySpendLimitInr);
  const monthlyLimitInr = Number(biz.agentMonthlySpendLimitInr);

  // 3. Evaluate limits including proposed cost
  if (dailySpentInr + proposedCostInr > dailyLimitInr) {
    return {
      allowed: false,
      reason: `DAILY_BUDGET_EXCEEDED: Daily workspace spend limit of ₹${dailyLimitInr.toLocaleString("en-IN")} reached (current: ₹${dailySpentInr.toFixed(2)}, requested: ₹${proposedCostInr.toFixed(2)})`,
      dailySpentInr,
      monthlySpentInr,
      dailyLimitInr,
      monthlyLimitInr,
      isEmergencyStopActive: false,
    };
  }

  if (monthlySpentInr + proposedCostInr > monthlyLimitInr) {
    return {
      allowed: false,
      reason: `MONTHLY_BUDGET_EXCEEDED: Monthly workspace spend limit of ₹${monthlyLimitInr.toLocaleString("en-IN")} reached (current: ₹${monthlySpentInr.toFixed(2)}, requested: ₹${proposedCostInr.toFixed(2)})`,
      dailySpentInr,
      monthlySpentInr,
      dailyLimitInr,
      monthlyLimitInr,
      isEmergencyStopActive: false,
    };
  }

  return {
    allowed: true,
    dailySpentInr,
    monthlySpentInr,
    dailyLimitInr,
    monthlyLimitInr,
    isEmergencyStopActive: false,
  };
}

/**
 * Atomically reserves a budget allocation before executing an external tool call.
 * Uses a serializing row-lock on Business to prevent concurrent multi-run overspending.
 */
export async function reserveWorkspaceBudget(params: {
  businessId: string;
  runId: string;
  stepNumber: number;
  proposedCostInr: number;
}): Promise<BudgetCheckResult> {
  const { proposedCostInr, businessId, runId, stepNumber } = params;

  return await prisma.$transaction(async (tx) => {
    // 1. Lock the Business row for atomic check
    const [bizRow] = await tx.$queryRaw<
      Array<{
        id: string;
        agentDailySpendLimitInr: any;
        agentMonthlySpendLimitInr: any;
        agentExecutionPaused: boolean;
      }>
    >`
      SELECT id, "agentDailySpendLimitInr", "agentMonthlySpendLimitInr", "agentExecutionPaused"
      FROM "Business"
      WHERE id = ${businessId}
      FOR UPDATE
    `;

    if (!bizRow) {
      return {
        allowed: false,
        reason: "Workspace not found",
        dailySpentInr: 0,
        monthlySpentInr: 0,
        dailyLimitInr: 0,
        monthlyLimitInr: 0,
        isEmergencyStopActive: false,
      };
    }

    if (bizRow.agentExecutionPaused) {
      return {
        allowed: false,
        reason: "EMERGENCY_STOP_ACTIVE: Autonomous agent execution is paused by workspace founder",
        dailySpentInr: 0,
        monthlySpentInr: 0,
        dailyLimitInr: Number(bizRow.agentDailySpendLimitInr),
        monthlyLimitInr: Number(bizRow.agentMonthlySpendLimitInr),
        isEmergencyStopActive: true,
      };
    }

    const { dayStart, monthStart } = getISTDateBounds();

    // 2. Aggregate settled spend today and this month
    const [dailyAgg, monthlyAgg, activeReservations] = await Promise.all([
      tx.aiUsageEvent.aggregate({
        where: { businessId, createdAt: { gte: dayStart } },
        _sum: { costInr: true, externalCostInr: true },
      }),
      tx.aiUsageEvent.aggregate({
        where: { businessId, createdAt: { gte: monthStart } },
        _sum: { costInr: true, externalCostInr: true },
      }),
      tx.agentBudgetReservation.aggregate({
        where: {
          businessId,
          status: "HELD",
          expiresAt: { gt: new Date() },
          createdAt: { gte: dayStart },
        },
        _sum: { amountInr: true },
      }),
    ]);

    const settledDailyInr =
      Number(dailyAgg._sum.costInr || 0) + Number(dailyAgg._sum.externalCostInr || 0);
    const reservedDailyInr = Number(activeReservations._sum.amountInr || 0);
    const dailySpentInr = settledDailyInr + reservedDailyInr;

    const monthlySpentInr =
      Number(monthlyAgg._sum.costInr || 0) +
      Number(monthlyAgg._sum.externalCostInr || 0) +
      reservedDailyInr;

    const dailyLimitInr = Number(bizRow.agentDailySpendLimitInr);
    const monthlyLimitInr = Number(bizRow.agentMonthlySpendLimitInr);

    if (dailySpentInr + proposedCostInr > dailyLimitInr) {
      return {
        allowed: false,
        reason: `DAILY_BUDGET_EXCEEDED: Daily workspace spend limit of ₹${dailyLimitInr.toLocaleString("en-IN")} reached (current: ₹${dailySpentInr.toFixed(2)}, requested: ₹${proposedCostInr.toFixed(2)})`,
        dailySpentInr,
        monthlySpentInr,
        dailyLimitInr,
        monthlyLimitInr,
        isEmergencyStopActive: false,
      };
    }

    if (monthlySpentInr + proposedCostInr > monthlyLimitInr) {
      return {
        allowed: false,
        reason: `MONTHLY_BUDGET_EXCEEDED: Monthly workspace spend limit of ₹${monthlyLimitInr.toLocaleString("en-IN")} reached (current: ₹${monthlySpentInr.toFixed(2)}, requested: ₹${proposedCostInr.toFixed(2)})`,
        dailySpentInr,
        monthlySpentInr,
        dailyLimitInr,
        monthlyLimitInr,
        isEmergencyStopActive: false,
      };
    }

    // Create the atomic reservation (TTL 5 minutes)
    const expiresAt = new Date(Date.now() + 5 * 60_000);
    const reservation = await tx.agentBudgetReservation.create({
      data: {
        businessId,
        runId,
        stepNumber,
        amountInr: proposedCostInr,
        status: "HELD",
        expiresAt,
      },
    });

    return {
      allowed: true,
      dailySpentInr: dailySpentInr + proposedCostInr,
      monthlySpentInr: monthlySpentInr + proposedCostInr,
      dailyLimitInr,
      monthlyLimitInr,
      isEmergencyStopActive: false,
      reservationId: reservation.id,
    };
  });
}

/**
 * Settles a held budget reservation after successful tool execution.
 */
export async function settleBudgetReservation(reservationId: string) {
  try {
    await prisma.agentBudgetReservation.update({
      where: { id: reservationId },
      data: { status: "SETTLED" },
    });
  } catch {
    // Ignore if reservation already resolved
  }
}

/**
 * Releases a held budget reservation if tool execution failed or was aborted.
 */
export async function releaseBudgetReservation(reservationId: string) {
  try {
    await prisma.agentBudgetReservation.update({
      where: { id: reservationId },
      data: { status: "RELEASED" },
    });
  } catch {
    // Ignore if reservation already resolved
  }
}

/**
 * Validates whether an action qualifies for auto-approval (<= ₹500).
 * Strict Rule 5: Auto-approval ceiling MUST NEVER authorize:
 * - Destructive actions (deletions)
 * - External communications (WhatsApp/Email/SMS)
 * - Advertising/external financial spend
 * - Financial commitments (Invoicing, payments)
 */
export function isAutoApprovalAllowed(
  actionName: string,
  risk: "low" | "high" | "destructive",
  category: string,
  proposedCostInr: number,
  isExternalAction: boolean,
  isFinancialCommitment: boolean
): boolean {
  // Destructive actions ALWAYS require approval
  if (risk === "destructive" || actionName.includes("delete")) {
    return false;
  }

  // External outbound communications ALWAYS require approval
  if (isExternalAction || category === "comms" || actionName.includes("whatsapp")) {
    return false;
  }

  // Financial commitments ALWAYS require approval
  if (
    isFinancialCommitment ||
    category === "finance" ||
    actionName.includes("invoice") ||
    actionName.includes("payment") ||
    actionName.includes("expense")
  ) {
    return false;
  }

  // Advertising spend or external tool spend ALWAYS requires approval
  if (proposedCostInr > 0) {
    return false;
  }

  // Only low-risk, non-destructive, non-external, non-financial actions can auto-approve
  return risk === "low";
}

/**
 * Atomically records AI usage and separates infrastructure tokens from external ad spend.
 */
export async function recordSpendAndUsage(params: SpendDeductionParams) {
  const { dayKey, monthKey } = getISTDateBounds();
  const totalTokens = (params.promptTokens || 0) + (params.completionTokens || 0);

  // In local development or conservative estimation, convert INR to rough USD for legacy quota service
  const costUsd = Number(params.costInr) / 85.0;

  const event = await prisma.aiUsageEvent.create({
    data: {
      businessId: params.businessId,
      userId: params.userId,
      runId: params.runId || null,
      feature: params.feature || "agent_runtime",
      costType: params.costType,
      model: params.model || "llama-3.3-70b-versatile",
      tokens: totalTokens,
      promptTokens: params.promptTokens || 0,
      completionTokens: params.completionTokens || 0,
      costInr: params.costInr,
      externalCostInr: params.externalCostInr || 0,
      costUsd,
      dayKey,
      monthKey,
      success: true,
      metadata: {
        costType: params.costType,
        costInr: params.costInr,
        externalCostInr: params.externalCostInr || 0,
      },
    },
  });

  // Settle reservation if provided
  if (params.reservationId) {
    await settleBudgetReservation(params.reservationId);
  }

  // If tied to an AgentRun, increment spentBudgetInr
  if (params.runId) {
    const totalAddedInr = params.costInr + (params.externalCostInr || 0);
    if (totalAddedInr > 0) {
      await prisma.agentRun.update({
        where: { id: params.runId },
        data: {
          spentBudgetInr: { increment: totalAddedInr },
        },
      });
    }
  }

  return event;
}
