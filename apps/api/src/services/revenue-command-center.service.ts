/**
 * Stage 9.5 read-only Revenue Command Center.
 * Aggregates existing tenant records. It does not write, send, or approve.
 */

import { prisma } from "../lib/prisma.js";
import { toMoneyNumber } from "../lib/money.js";
import { resolveBusinessCurrency } from "./template.service.js";
import { getMemberModuleKeys } from "./permissions.service.js";
import { checkWorkspaceBudgetAndEmergencyStop } from "./agent-runtime/budget.service.js";

const WON_STAGES = new Set(["closed_won", "won"]);
const LOST_STAGES = new Set(["closed_lost", "lost"]);
const TERMINAL_LEAD_STATUSES = new Set([
  "won",
  "lost",
  "closed_won",
  "closed_lost",
  "inactive",
  "unqualified",
  "churned",
  "dead",
]);
const OPEN_TASK_STATUSES = ["todo", "pending", "in_progress"];
const ACTIVE_RUN_STATUSES = ["QUEUED", "RUNNING", "WAITING_FOR_APPROVAL", "PAUSED"] as const;

export type RevenuePeriod = "month" | "quarter" | "year";

export function isRevenuePeriod(value: unknown): value is RevenuePeriod {
  return value === "month" || value === "quarter" || value === "year";
}

function zoneOffsetMinutes(timeZone: string, date: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value || 0);
  const asUtc = Date.UTC(pick("year"), pick("month") - 1, pick("day"), pick("hour"), pick("minute"), pick("second"));
  return Math.round((asUtc - date.getTime()) / 60000);
}

function zonedMidnightUtc(timeZone: string, year: number, month: number, day: number): Date {
  const guess = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
  const offset = zoneOffsetMinutes(timeZone, guess);
  const instant = new Date(guess.getTime() - offset * 60_000);
  const corrected = zoneOffsetMinutes(timeZone, instant);
  if (corrected !== offset) return new Date(guess.getTime() - corrected * 60_000);
  return instant;
}

function zonedParts(timeZone: string, date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value || "";
  return {
    year: Number(pick("year")),
    month: Number(pick("month")),
    day: Number(pick("day")),
    weekday: pick("weekday"),
  };
}

export function resolveCommandWindows(timeZone: string, period: RevenuePeriod, now = new Date()) {
  const zone = timeZone || "Asia/Kolkata";
  const today = zonedParts(zone, now);
  const startMonth = period === "year" ? 1 : period === "quarter" ? Math.floor((today.month - 1) / 3) * 3 + 1 : today.month;
  const shiftMonth = (year: number, month: number, delta: number) => {
    const shifted = new Date(Date.UTC(year, month - 1 + delta, 1));
    return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1 };
  };
  const shiftDay = (year: number, month: number, day: number) => {
    const shifted = new Date(Date.UTC(year, month - 1, day + 1));
    return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
  };
  const rangeStart = zonedMidnightUtc(zone, period === "month" ? today.year : today.year, startMonth, 1);
  const periodEndParts = period === "year"
    ? { year: today.year + 1, month: 1 }
    : shiftMonth(today.year, startMonth, period === "quarter" ? 3 : 1);
  const nextDay = shiftDay(today.year, today.month, today.day);
  const dayStart = zonedMidnightUtc(zone, today.year, today.month, today.day);
  const dayEnd = zonedMidnightUtc(zone, nextDay.year, nextDay.month, nextDay.day);
  const weekdayIndex: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
  const fromMonday = weekdayIndex[today.weekday] ?? 0;
  const weekStart = new Date(dayStart.getTime() - fromMonday * 24 * 60 * 60 * 1000);
  const weekEnd = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000);
  return {
    timeZone: zone,
    period,
    rangeStart,
    rangeEnd: zonedMidnightUtc(zone, periodEndParts.year, periodEndParts.month, 1),
    dayStart,
    dayEnd,
    weekStart,
    weekEnd,
    generatedAt: now.toISOString(),
  };
}

function stageKind(stage: string): "won" | "lost" | "open" {
  const key = stage.trim().toLowerCase();
  if (WON_STAGES.has(key)) return "won";
  if (LOST_STAGES.has(key)) return "lost";
  return "open";
}

function readRevenueTarget(settings: unknown): { available: boolean; amount: number | null; source: string | null; reason: string | null } {
  const record = settings && typeof settings === "object" ? (settings as Record<string, unknown>) : {};
  const raw = record.revenueTargetMonthly;
  const amount = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : NaN;
  if (!Number.isFinite(amount) || amount < 0) {
    return {
      available: false,
      amount: null,
      source: null,
      reason: "NO_REVENUE_TARGET",
    };
  }
  return { available: true, amount: toMoneyNumber(amount), source: "business.settings.revenueTargetMonthly", reason: null };
}

function readDiscount(payload: unknown): number | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  const raw = record.discountPercent ?? record.discount;
  const amount = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
  return Number.isFinite(amount) ? amount : null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function readStringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item) => typeof item === "string").slice(0, 8) : [];
}

function readCroObjective(input: unknown, output: unknown) {
  const record = asRecord(input);
  if (record.objectiveType !== "revenue") return null;
  const result = asRecord(output);
  return {
    period: typeof record.period === "string" ? record.period : null,
    targetAmount: typeof record.targetAmount === "number" ? record.targetAmount : null,
    targetSource: typeof record.targetSource === "string" ? record.targetSource : null,
    collectedAmount: typeof record.collectedAmount === "number" ? record.collectedAmount : null,
    gapAmount: typeof record.gapAmount === "number" ? record.gapAmount : null,
    averageDealValue: typeof record.averageDealValue === "number" ? record.averageDealValue : null,
    averageDealValueSource: typeof record.averageDealValueSource === "string" ? record.averageDealValueSource : null,
    requiredDeals: typeof record.requiredDeals === "number" ? record.requiredDeals : null,
    pipelineRequirement: typeof record.pipelineRequirement === "number" ? record.pipelineRequirement : null,
    requiredLeads: typeof record.requiredLeads === "number" ? record.requiredLeads : null,
    assumptions: readStringList(record.assumptions),
    nextActions: readStringList(result.nextActions),
    revenueAchieved: result.revenueAchieved === true,
  };
}

export async function resolveRevenueCommandAccess(userId: string, businessId: string) {
  const member = await prisma.businessMember.findUnique({
    where: { businessId_userId: { businessId, userId } },
    select: { role: true },
  });
  if (!member) throw new Error("TENANT_FORBIDDEN: Workspace membership required.");
  const keys = await getMemberModuleKeys(userId, businessId);
  if (!keys.includes("reports")) throw new Error("MODULE_FORBIDDEN: Reports permission required.");
  return {
    role: member.role,
    canViewCollectedRevenue: keys.includes("finance"),
  };
}

function readSla(task: { dueDate: Date | null; status: string } | null, now: Date) {
  if (!task?.dueDate) return { slaDueAt: null as string | null, overdue: false, slaStatus: "none" as const };
  const slaDueAt = task.dueDate.toISOString();
  if (task.status === "done" || task.status === "completed") {
    return { slaDueAt, overdue: false, slaStatus: "completed" as const };
  }
  const overdue = OPEN_TASK_STATUSES.includes(task.status) && task.dueDate.getTime() < now.getTime();
  return { slaDueAt, overdue, slaStatus: (overdue ? "overdue" : "within_sla") as "overdue" | "within_sla" };
}

function mapSpeedLead(
  lead: {
    id: string;
    name: string;
    aiScore: number | null;
    priority?: string | null;
    assignedTo: string | null;
    phone: string | null;
    status: string;
    createdAt?: Date;
  },
  tasks: Array<{ contactId: string | null; title: string; status: string; priority: string | null; dueDate: Date | null }>,
  notifications: Array<{ userId: string; entityId: string | null; isRead: boolean }>,
  assigneeName: Map<string, string>,
  viewerUserId: string,
  now: Date,
) {
  const task = tasks.find((row) => row.contactId === lead.id && (row.priority === "urgent" || row.title.includes("HIGH-INTENT")))
    || tasks.find((row) => row.contactId === lead.id)
    || null;
  const note = notifications.find((row) => row.entityId === lead.id && (!lead.assignedTo || row.userId === lead.assignedTo)) || null;
  const sla = readSla(task, now);
  const highIntent = (lead.aiScore || 0) >= 85;
  return {
    id: lead.id,
    name: lead.name,
    score: lead.aiScore,
    status: lead.status,
    qualification: highIntent ? "high_intent" : (lead.priority || "unscored"),
    salesRepName: lead.assignedTo ? assigneeName.get(lead.assignedTo) || "Unknown rep" : null,
    taskStatus: task ? task.status : null,
    taskTitle: task ? task.title : null,
    taskPriority: task?.priority || null,
    ...sla,
    notificationStatus: note ? (note.isRead ? "read" : "unread") : "not_sent",
    hasPhone: !!lead.phone,
    callNowAuthorized: Boolean(lead.phone && lead.assignedTo && lead.assignedTo === viewerUserId),
    callStartedFromDashboard: false as const,
    leadHref: `/dashboard/leads?search=${encodeURIComponent(lead.name)}`,
    createdAt: lead.createdAt ? lead.createdAt.toISOString() : null,
  };
}

export async function getRevenueCommandCenter(input: {
  userId: string;
  businessId: string;
  period?: RevenuePeriod;
  now?: Date;
}) {
  const businessId = String(input.businessId || "").trim();
  const userId = String(input.userId || "").trim();
  if (!businessId) throw new Error("TENANT_REQUIRED: businessId is required.");
  if (!userId) throw new Error("UNAUTHORIZED: userId is required.");
  const access = await resolveRevenueCommandAccess(userId, businessId);
  const period = input.period && isRevenuePeriod(input.period) ? input.period : "month";

  const business = await prisma.business.findFirst({
    where: { id: businessId },
    select: {
      id: true,
      name: true,
      settings: true,
      timezone: true,
      country: true,
      agentExecutionPaused: true,
      agentDailySpendLimitInr: true,
      agentMonthlySpendLimitInr: true,
    },
  });
  if (!business) throw new Error("TENANT_FORBIDDEN: Workspace not found.");

  const now = input.now || new Date();
  const windows = resolveCommandWindows(business.timezone || "Asia/Kolkata", period, now);
  const currency = resolveBusinessCurrency(business);
  const target = readRevenueTarget(business.settings);
  const staleBefore = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

  const [
    payments,
    deals,
    staleLeadCount,
    followUpsDue,
    demosThisWeek,
    meetingsThisWeek,
    highIntentLeads,
    approvals,
    emailRows,
    specialistRuns,
    croRun,
    activeRunCount,
    failedRunCount,
    budget,
    newLeadsToday,
    highIntentCount,
    overdueFollowUps,
    qualificationGroups,
    leadsToday,
  ] = await Promise.all([
    access.canViewCollectedRevenue
      ? prisma.payment.aggregate({
          where: { businessId, paidAt: { gte: windows.rangeStart, lt: windows.rangeEnd } },
          _sum: { amount: true },
          _count: { _all: true },
        })
      : Promise.resolve(null),
    prisma.deal.findMany({
      where: { businessId },
      select: { id: true, stage: true, value: true, updatedAt: true },
    }),
    prisma.contact.count({
      where: {
        businessId,
        deletedAt: null,
        type: "lead",
        createdAt: { lt: staleBefore },
        OR: [{ lastContactedAt: null }, { lastContactedAt: { lt: staleBefore } }],
        NOT: { status: { in: [...TERMINAL_LEAD_STATUSES] } },
      },
    }),
    prisma.task.count({
      where: {
        businessId,
        status: { in: OPEN_TASK_STATUSES },
        dueDate: { lt: windows.dayEnd },
      },
    }),
    prisma.meeting.count({
      where: {
        businessId,
        scheduledAt: { gte: windows.weekStart, lt: windows.weekEnd },
        title: { contains: "demo", mode: "insensitive" },
      },
    }),
    prisma.meeting.count({
      where: { businessId, scheduledAt: { gte: windows.weekStart, lt: windows.weekEnd } },
    }),
    prisma.contact.findMany({
      where: { businessId, deletedAt: null, type: "lead", aiScore: { gte: 85 } },
      orderBy: [{ aiScore: "desc" }, { updatedAt: "desc" }],
      take: 25,
      select: {
        id: true,
        name: true,
        aiScore: true,
        priority: true,
        assignedTo: true,
        phone: true,
        status: true,
      },
    }),
    prisma.agentApproval.findMany({
      where: { businessId, status: "PENDING" },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        actionName: true,
        actionSummary: true,
        proposedCostInr: true,
        payload: true,
        status: true,
        expiresAt: true,
        run: { select: { agentType: true, user: { select: { id: true, name: true } } } },
      },
    }),
    prisma.activity.findMany({
      where: {
        businessId,
        createdAt: { gte: windows.dayStart, lt: windows.dayEnd },
        action: { in: ["email_drafted", "email_sent", "email_failed"] },
      },
      select: { action: true, details: true },
      take: 2000,
    }),
    prisma.agentRun.findMany({
      where: { businessId },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true,
        agentType: true,
        status: true,
        goal: true,
        createdAt: true,
        parentRunId: true,
        user: { select: { name: true } },
        steps: {
          where: { stepType: "DECISION" },
          orderBy: { stepNumber: "desc" },
          take: 1,
          select: { summary: true },
        },
        _count: { select: { childRuns: true } },
      },
    }),
    prisma.agentRun.findFirst({
      where: {
        businessId,
        OR: [
          { agentType: "AI_CRO_AGENT" },
          { goal: { contains: "AI_CRO_AGENT", mode: "insensitive" } },
          { goal: { contains: "Chief Revenue Officer", mode: "insensitive" } },
        ],
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        agentType: true,
        status: true,
        goal: true,
        createdAt: true,
        completedAt: true,
        parentRunId: true,
        failureReason: true,
        inputParams: true,
        outputResult: true,
        user: { select: { name: true } },
        steps: {
          where: { stepType: "DECISION" },
          orderBy: { stepNumber: "desc" },
          take: 1,
          select: { summary: true },
        },
        _count: { select: { childRuns: true } },
      },
    }),
    prisma.agentRun.count({ where: { businessId, status: { in: [...ACTIVE_RUN_STATUSES] } } }),
    prisma.agentRun.count({
      where: {
        businessId,
        status: { in: ["FAILED", "KILLED"] },
        updatedAt: { gte: windows.rangeStart, lt: windows.rangeEnd },
      },
    }),
    checkWorkspaceBudgetAndEmergencyStop(businessId, 0).catch(() => null),
    prisma.contact.count({
      where: {
        businessId,
        deletedAt: null,
        type: "lead",
        createdAt: { gte: windows.dayStart, lt: windows.dayEnd },
      },
    }),
    prisma.contact.count({
      where: { businessId, deletedAt: null, type: "lead", aiScore: { gte: 85 } },
    }),
    prisma.task.count({
      where: {
        businessId,
        priority: "urgent",
        status: { in: OPEN_TASK_STATUSES },
        dueDate: { lt: now },
        title: { startsWith: "[HIGH-INTENT SPEED-TO-LEAD]" },
      },
    }),
    prisma.contact.groupBy({
      by: ["priority"],
      where: {
        businessId,
        deletedAt: null,
        type: "lead",
        createdAt: { gte: windows.dayStart, lt: windows.dayEnd },
      },
      _count: { _all: true },
    }),
    prisma.contact.findMany({
      where: {
        businessId,
        deletedAt: null,
        type: "lead",
        createdAt: { gte: windows.dayStart, lt: windows.dayEnd },
      },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true,
        name: true,
        aiScore: true,
        priority: true,
        assignedTo: true,
        phone: true,
        status: true,
        createdAt: true,
      },
    }),
  ]);

  const periodDeals = deals.filter((deal) => deal.updatedAt >= windows.rangeStart && deal.updatedAt < windows.rangeEnd);
  let openPipelineValue = 0;
  let openDealCount = 0;
  let wonValue = 0;
  let wonCount = 0;
  let lostCount = 0;
  const stageMap = new Map<string, { stage: string; count: number; value: number; kind: "won" | "lost" | "open" }>();
  for (const deal of deals) {
    const kind = stageKind(deal.stage || "");
    const value = toMoneyNumber(deal.value || 0);
    const stage = deal.stage || "unknown";
    const bucket = stageMap.get(stage) || { stage, count: 0, value: 0, kind };
    bucket.count += 1;
    bucket.value = toMoneyNumber(bucket.value + value);
    stageMap.set(stage, bucket);
    if (kind === "open") {
      openDealCount += 1;
      openPipelineValue = toMoneyNumber(openPipelineValue + value);
    }
  }
  for (const deal of periodDeals) {
    const kind = stageKind(deal.stage || "");
    const value = toMoneyNumber(deal.value || 0);
    if (kind === "won") {
      wonCount += 1;
      wonValue = toMoneyNumber(wonValue + value);
    } else if (kind === "lost") {
      lostCount += 1;
    }
  }
  const closedCount = wonCount + lostCount;
  const collectedAmount = payments ? toMoneyNumber(payments._sum.amount || 0) : null;
  const collected = access.canViewCollectedRevenue
    ? {
        available: true,
        amount: collectedAmount,
        paymentCount: payments?._count._all || 0,
        source: "payment.amount",
        label: "Collected payments",
      }
    : {
        available: false,
        amount: null,
        paymentCount: null,
        source: null,
        label: "Collected payments",
        reason: "FINANCE_MODULE_REQUIRED",
      };
  const gap = !target.available
    ? { available: false, amount: null, reason: "NO_REVENUE_TARGET" }
    : !collected.available
      ? { available: false, amount: null, reason: "FINANCE_MODULE_REQUIRED" }
      : period !== "month"
        ? { available: false, amount: null, reason: "MONTHLY_TARGET_ONLY" }
        : { available: true, amount: toMoneyNumber((target.amount || 0) - (collected.amount || 0)), reason: null };

  const leadIds = [...new Set([...highIntentLeads.map((lead) => lead.id), ...leadsToday.map((lead) => lead.id)])];
  const assigneeIds = [...new Set(
    [...highIntentLeads, ...leadsToday].map((lead) => lead.assignedTo).filter((id): id is string => !!id),
  )];
  const [tasks, notifications, assignees] = await Promise.all([
    leadIds.length
      ? prisma.task.findMany({
          where: { businessId, contactId: { in: leadIds } },
          orderBy: { createdAt: "desc" },
          select: { id: true, contactId: true, title: true, status: true, priority: true, dueDate: true },
        })
      : Promise.resolve([]),
    leadIds.length
      ? prisma.notification.findMany({
          where: { entityType: "contact", entityId: { in: leadIds } },
          orderBy: { createdAt: "desc" },
          select: { id: true, userId: true, entityId: true, isRead: true, title: true },
        })
      : Promise.resolve([]),
    assigneeIds.length
      ? prisma.user.findMany({ where: { id: { in: assigneeIds } }, select: { id: true, name: true } })
      : Promise.resolve([]),
  ]);
  const assigneeName = new Map(assignees.map((user) => [user.id, user.name || "Unnamed rep"]));

  let aiDrafts = 0;
  let fallbackDrafts = 0;
  let mockDispatches = 0;
  let failedSimulations = 0;
  let unmarkedSends = 0;
  for (const row of emailRows) {
    const details = asRecord(row.details);
    if (row.action === "email_drafted") {
      if (details.source === "ai") aiDrafts += 1;
      else fallbackDrafts += 1;
    } else if (row.action === "email_sent") {
      if (details.mode === "mock" || details.simulated === true) mockDispatches += 1;
      else unmarkedSends += 1;
    } else if (row.action === "email_failed") {
      failedSimulations += 1;
    }
  }

  const mapRun = (run: (typeof specialistRuns)[number] | NonNullable<typeof croRun>) => ({
    id: run.id,
    agentType: run.agentType,
    status: run.status,
    goal: run.goal.slice(0, 240),
    createdAt: run.createdAt.toISOString(),
    parentRunId: run.parentRunId,
    childRunCount: run._count.childRuns,
    requesterName: run.user?.name || "CRM user",
    decisionSummary: run.steps[0]?.summary || null,
  });

  const croChildren = croRun
    ? await prisma.agentRun.findMany({
        where: { businessId, parentRunId: croRun.id },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          agentType: true,
          status: true,
          goal: true,
          failureReason: true,
          parentRunId: true,
          outputResult: true,
          createdAt: true,
        },
      })
    : [];
  const croObjective = readCroObjective(croRun?.inputParams, croRun?.outputResult);
  const croChildViews = croChildren.map((child) => {
    const output = asRecord(child.outputResult);
    const blocked = Boolean(child.failureReason?.startsWith("BLOCKED") || output.blocked === true);
    return {
      id: child.id,
      agentType: child.agentType,
      status: child.status,
      goal: child.goal.slice(0, 240),
      parentRunId: child.parentRunId,
      failureReason: child.failureReason,
      blocked,
      summary: String(output.summary || child.failureReason || child.status),
    };
  });
  const croTaskCounts = {
    completed: croChildViews.filter((child) => child.status === "COMPLETED" && !child.blocked).length,
    failed: croChildViews.filter((child) => child.status === "FAILED" && !child.blocked).length,
    blocked: croChildViews.filter((child) => child.blocked).length,
    waiting: croChildViews.filter((child) => child.status === "WAITING_FOR_APPROVAL").length,
  };

  return {
    readOnly: true,
    businessId: business.id,
    businessName: business.name,
    currency,
    timeZone: windows.timeZone,
    period: {
      key: period,
      start: windows.rangeStart.toISOString(),
      end: windows.rangeEnd.toISOString(),
      generatedAt: windows.generatedAt,
    },
    access: {
      role: access.role,
      canViewCollectedRevenue: access.canViewCollectedRevenue,
    },
    revenue: {
      target: { ...target, label: "Monthly revenue target" },
      collected,
      wonDealValue: {
        amount: wonValue,
        count: wonCount,
        label: "Won deal value in the selected period. This is not collected revenue.",
      },
      openPipeline: {
        amount: openPipelineValue,
        count: openDealCount,
        label: "Current open pipeline estimate. This is not collected revenue.",
      },
      gap,
      winRate: closedCount > 0
        ? { available: true, percent: Math.round((wonCount / closedCount) * 100), wonCount, lostCount }
        : { available: false, percent: null, wonCount, lostCount, reason: "NO_CLOSED_DEALS_IN_PERIOD" },
    },
    cro: croRun
      ? {
          available: true,
          run: { ...mapRun(croRun), completedAt: croRun.completedAt?.toISOString() || null, failureReason: croRun.failureReason },
          objective: croObjective,
          children: croChildViews,
          taskCounts: croTaskCounts,
          nextActions: croObjective?.nextActions || [],
        }
      : {
          available: false,
          run: null,
          objective: null,
          children: [],
          taskCounts: { completed: 0, failed: 0, blocked: 0, waiting: 0 },
          nextActions: [],
          reason: "NO_CRO_RUN",
          detail: "No stored run is marked as the AI CRO. Specialist runs are listed separately and are not treated as CRO activity.",
        },
    specialists: specialistRuns.filter((run) => run.id !== croRun?.id && run.parentRunId !== croRun?.id).map(mapRun),
    approvals: approvals.map((row) => ({
      id: row.id,
      actionName: row.actionName,
      actionSummary: row.actionSummary,
      amount: toMoneyNumber(row.proposedCostInr),
      discountPercent: readDiscount(row.payload),
      agentType: row.run.agentType,
      requesterName: row.run.user?.name || "CRM user",
      status: row.status,
      expiresAt: row.expiresAt.toISOString(),
      executableHere: false,
    })),
    speedToLead: {
      newLeadsToday,
      highIntentCount,
      overdueFollowUps,
      qualifications: qualificationGroups.map((row) => ({
        outcome: row.priority || "unscored",
        count: row._count._all,
      })),
      leadsToday: leadsToday.map((lead) => mapSpeedLead(lead, tasks, notifications, assigneeName, userId, now)),
    },
    highIntentLeads: highIntentLeads.map((lead) => mapSpeedLead(lead, tasks, notifications, assigneeName, userId, now)),
    pipeline: {
      stages: [...stageMap.values()].sort((a, b) => b.value - a.value),
      staleLeadCount,
      staleRule: "Leads created more than 14 days ago, not in a terminal status, with no contact in the last 14 days.",
      followUpsDue,
      demosThisWeek,
      demoRule: "Meetings in the current week whose title contains Demo.",
      meetingsThisWeek,
    },
    email: {
      label: "MOCK",
      dayStart: windows.dayStart.toISOString(),
      dayEnd: windows.dayEnd.toISOString(),
      aiDraftsToday: aiDrafts,
      fallbackDraftsToday: fallbackDrafts,
      mockDispatchesToday: mockDispatches,
      failedSimulationsToday: failedSimulations,
      unmarkedSendRecords: unmarkedSends,
      truncated: emailRows.length >= 2000,
      realDelivery: false,
    },
    safety: {
      emergencyStopActive: business.agentExecutionPaused || budget?.isEmergencyStopActive === true,
      tenantAgentPaused: business.agentExecutionPaused,
      dailyLimitInr: budget ? budget.dailyLimitInr : toMoneyNumber(business.agentDailySpendLimitInr),
      monthlyLimitInr: budget ? budget.monthlyLimitInr : toMoneyNumber(business.agentMonthlySpendLimitInr),
      dailySpentInr: budget ? toMoneyNumber(budget.dailySpentInr) : null,
      monthlySpentInr: budget ? toMoneyNumber(budget.monthlySpentInr) : null,
      dailyRemainingInr: budget ? toMoneyNumber(Math.max(0, budget.dailyLimitInr - budget.dailySpentInr)) : null,
      monthlyRemainingInr: budget ? toMoneyNumber(Math.max(0, budget.monthlyLimitInr - budget.monthlySpentInr)) : null,
      budgetWindow: "Asia/Kolkata",
      activeRunCount,
      failedRunCount,
    },
  };
}
