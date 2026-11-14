import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { smartBulkAssignLeads } from "./lead-assignment.service.js";
import { createNotification } from "./notification.service.js";
import { log } from "../lib/logger.js";

export function normalizePhoneNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, "");
  if (!digits) return null;
  return digits.length > 10 ? digits.slice(-10) : digits;
}

// ============================================================================
// 1. DUPLICATE LEAD DETECTION
// ============================================================================

export interface DuplicateLeadCheckResult {
  isDuplicate: boolean;
  contactId?: string;
  matchedBy?: "phone" | "email";
  existingContact?: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    assignedTo: string | null;
    aiScore: number | null;
    customFields?: unknown;
  };
}

/**
 * Check if a lead with normalized phone or email already exists for this tenant.
 * Concurrency-safe, preserves tenant boundaries.
 */
export async function checkDuplicateLead(
  businessId: string,
  phone?: string | null,
  email?: string | null
): Promise<DuplicateLeadCheckResult> {
  const normPhone = phone ? normalizePhoneNumber(phone) : null;
  const normEmail = email ? email.trim().toLowerCase() : null;

  if (!normPhone && !normEmail) {
    return { isDuplicate: false };
  }

  const conditions: Array<Record<string, unknown>> = [];
  if (normPhone && normPhone.length >= 7) {
    conditions.push({ phone: normPhone });
  }
  if (normEmail && normEmail.length >= 5) {
    conditions.push({ email: normEmail });
  }

  if (conditions.length === 0) {
    return { isDuplicate: false };
  }

  const existing = await prisma.contact.findFirst({
    where: {
      businessId,
      deletedAt: null,
      OR: conditions,
    },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      assignedTo: true,
      aiScore: true,
      customFields: true,
    },
  });

  if (!existing) {
    return { isDuplicate: false };
  }

  const matchedBy =
    normPhone && existing.phone && normalizePhoneNumber(existing.phone) === normPhone
      ? "phone"
      : "email";

  return {
    isDuplicate: true,
    contactId: existing.id,
    matchedBy,
    existingContact: existing,
  };
}

// ============================================================================
// 2. LEAD SCORING LOGIC
// ============================================================================

export interface LeadScoreFactors {
  hasPhone: boolean;
  hasBusinessEmail: boolean;
  hasCompany: boolean;
  hasBudget: boolean;
  hasImmediateTimeline: boolean;
  intentSignalsCount: number;
}

export interface LeadScoreResult {
  score: number; // 0–100
  priority: "low" | "medium" | "high" | "urgent";
  isHighIntent: boolean; // score >= 85
  factors: LeadScoreFactors;
  reasons: string[];
}

/** Urgent follow-up is due in 14 minutes, which is under the 15-minute SLA. */
export const HIGH_INTENT_SLA_MS = 14 * 60 * 1000;
export const HIGH_INTENT_TASK_PREFIX = "[HIGH-INTENT SPEED-TO-LEAD]";
export const FOLLOW_UP_TASK_PREFIX = "[FOLLOW-UP]";
export const HIGH_INTENT_NOTIFICATION_PREFIX = "🚨 Urgent: High-Intent Lead Assigned";

export function isContactSuppressed(customFields?: Record<string, unknown> | null): boolean {
  if (!customFields) return false;
  return customFields.unsubscribed === true || customFields.emailSuppressed === true;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/**
 * Deterministic sales recommendation from the stored score.
 * It does not call a model and it does not send a message or place a call.
 */
export function recommendSalesNextStep(score: LeadScoreResult, suppressed: boolean): string {
  if (suppressed) {
    return "SALES_AGENT next step: This contact is suppressed for outbound email. Do not draft or send email, WhatsApp, or SMS. A person may review the CRM record. The agent does not place a call.";
  }
  if (score.isHighIntent) {
    return `SALES_AGENT next step: Score ${score.score}/100 is high intent. The assigned rep has one urgent task and should open the CRM lead. Call Now stays with that rep. The agent does not send a message or place a call.`;
  }
  if (score.priority === "low") {
    return `SALES_AGENT next step: Score ${score.score}/100 stays low. Queue a later human review. Do not mark this lead high priority. Do not send email, WhatsApp, or SMS.`;
  }
  return `SALES_AGENT next step: Score ${score.score}/100 stays ${score.priority}. Create one human follow-up. Do not mark this lead high priority. Do not send email, WhatsApp, or SMS.`;
}

function followUpDue(priority: LeadScoreResult["priority"]): Date {
  const hours = priority === "high" ? 4 : priority === "medium" ? 24 : 72;
  return new Date(Date.now() + hours * 60 * 60 * 1000);
}

/**
 * Deterministic, transparent Lead Scoring Engine (0–100)
 * Evaluates completeness, contact channel quality, company intent, and buyer readiness.
 */
export function calculateLeadScore(input: {
  phone?: string | null;
  email?: string | null;
  company?: string | null;
  budgetInr?: number | null;
  notes?: string | null;
  source?: string | null;
  customFields?: Record<string, unknown> | null;
}): LeadScoreResult {
  let score = 20; // Base score for any inbound lead with verified consent
  const reasons: string[] = ["Base inbound submission (+20)"];

  // 1. Phone validation (Critical for voice/telephony follow-up)
  const normPhone = input.phone ? normalizePhoneNumber(input.phone) : null;
  const hasPhone = !!normPhone && normPhone.length >= 10;
  if (hasPhone) {
    score += 25;
    reasons.push("Direct mobile/phone contact provided (+25)");
  }

  // 2. Business Email vs Generic
  const email = (input.email || "").trim().toLowerCase();
  const freeProviders = ["gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "icloud.com"];
  const emailDomain = email.split("@")[1] || "";
  const hasBusinessEmail = !!email && email.includes("@") && !freeProviders.includes(emailDomain);
  if (hasBusinessEmail) {
    score += 15;
    reasons.push(`Corporate business domain @${emailDomain} (+15)`);
  } else if (email) {
    score += 5;
    reasons.push("Standard email provided (+5)");
  }

  // 3. Company identity
  const hasCompany = !!input.company && input.company.trim().length > 2;
  if (hasCompany) {
    score += 10;
    reasons.push("Company/Organization specified (+10)");
  }

  // 4. Commercial budget
  const budget = Number(input.budgetInr ?? 0);
  const hasBudget = !isNaN(budget) && budget > 0;
  if (hasBudget) {
    if (budget >= 50000) {
      score += 15;
      reasons.push(`Significant budget indicated (₹${budget.toLocaleString("en-IN")}) (+15)`);
    } else {
      score += 10;
      reasons.push(`Budget indicated (₹${budget.toLocaleString("en-IN")}) (+10)`);
    }
  }

  // 5. Intent Signals in Notes / Message / Needs
  const combinedText = `${input.notes || ""} ${input.source || ""} ${JSON.stringify(input.customFields || {})}`.toLowerCase();
  const highIntentKeywords = [
    "urgent",
    "asap",
    "demo",
    "pricing",
    "quote",
    "buy",
    "purchase",
    "implement",
    "enterprise",
    "contract",
    "ready to start",
  ];

  let intentSignals = 0;
  for (const kw of highIntentKeywords) {
    if (combinedText.includes(kw)) {
      intentSignals++;
    }
  }

  let hasImmediateTimeline = false;
  if (combinedText.includes("urgent") || combinedText.includes("asap") || combinedText.includes("today")) {
    hasImmediateTimeline = true;
    score += 10;
    reasons.push("Urgent implementation timeline (+10)");
  }

  if (intentSignals > 0) {
    const bonus = Math.min(10, intentSignals * 5);
    score += bonus;
    reasons.push(`Explicit high-intent commercial keywords identified (${intentSignals} signal${intentSignals > 1 ? "s" : ""}) (+${bonus})`);
  }

  // Cap score between 0 and 100
  const finalScore = Math.min(100, Math.max(0, score));

  // Determine priority
  let priority: "low" | "medium" | "high" | "urgent";
  if (finalScore >= 85) {
    priority = "urgent";
  } else if (finalScore >= 70) {
    priority = "high";
  } else if (finalScore >= 45) {
    priority = "medium";
  } else {
    priority = "low";
  }

  return {
    score: finalScore,
    priority,
    isHighIntent: finalScore >= 85,
    factors: {
      hasPhone,
      hasBusinessEmail,
      hasCompany,
      hasBudget,
      hasImmediateTimeline,
      intentSignalsCount: intentSignals,
    },
    reasons,
  };
}

// ============================================================================
// 3. HIGH-INTENT LEAD WORKFLOW (Score >= 85)
// ============================================================================

export interface HighIntentWorkflowResult {
  executed: boolean;
  taskId?: string;
  notificationId?: string;
  salesRepId: string;
  salesRepName: string;
  taskTitle?: string;
  slaDueAt?: string;
  isDuplicateSuppressed?: boolean;
}

export interface FollowUpWorkflowResult {
  executed: boolean;
  taskId?: string;
  salesRepId: string;
  taskTitle?: string;
  slaDueAt?: string;
  priority: string;
  isDuplicateSuppressed?: boolean;
}

/**
 * CRITICAL FOUNDER REQUIREMENT (STEP 5):
 * When lead score >= 85:
 * 1. Immediately create a High Priority Task for the assigned Sales Rep.
 * 2. Send a persistent CRM notification to that Sales Rep.
 * 3. Idempotently prevent duplicate tasks or notifications on retry.
 * 4. Human-controlled: AI NEVER initiates calls. Rep must click "Call Now".
 */
export async function executeHighIntentLeadWorkflow(params: {
  businessId: string;
  contactId: string;
  contactName: string;
  contactPhone?: string | null;
  contactEmail?: string | null;
  score: number;
  reasons: string[];
  assignedUserId: string;
}): Promise<HighIntentWorkflowResult> {
  const {
    businessId,
    contactId,
    contactName,
    contactPhone,
    contactEmail,
    score,
    reasons,
    assignedUserId,
  } = params;

  // 1. Verify assigned sales rep belongs to same tenant and is active
  const member = await prisma.businessMember.findFirst({
    where: {
      businessId,
      userId: assignedUserId,
    },
    include: {
      user: {
        select: { id: true, name: true, email: true },
      },
    },
  });

  if (!member) {
    throw new Error(
      `Tenant Isolation Error: Assigned Sales Rep ${assignedUserId} is not a valid active member of business ${businessId}.`
    );
  }

  const repName = member.user.name || member.user.email.split("@")[0];
  const slaDue = new Date(Date.now() + HIGH_INTENT_SLA_MS);

  // 2. Idempotency: one urgent task and one notification per lead, including retries.
  const taskTitle = `${HIGH_INTENT_TASK_PREFIX} Call ${contactName} (Score ${score}/100)`;
  const existingTask = await prisma.task.findFirst({
    where: {
      businessId,
      contactId,
      title: { startsWith: HIGH_INTENT_TASK_PREFIX },
    },
    orderBy: { createdAt: "asc" },
  });
  const existingNotification = await prisma.notification.findFirst({
    where: {
      userId: assignedUserId,
      entityType: "contact",
      entityId: contactId,
      title: { startsWith: HIGH_INTENT_NOTIFICATION_PREFIX },
    },
    orderBy: { createdAt: "asc" },
  });

  if (existingTask && existingNotification) {
    log.info("executeHighIntentLeadWorkflow.duplicateSuppressed", {
      contactId,
      taskId: existingTask.id,
    });
    return {
      executed: false,
      isDuplicateSuppressed: true,
      taskId: existingTask.id,
      notificationId: existingNotification.id,
      salesRepId: assignedUserId,
      salesRepName: repName,
      taskTitle: existingTask.title,
      slaDueAt: (existingTask.dueDate || slaDue).toISOString(),
    };
  }

  const task = existingTask || await prisma.task.create({
    data: {
      businessId,
      userId: assignedUserId,
      contactId,
      title: taskTitle,
      description: [
        `HIGH-INTENT LEAD DETECTED (AI Score: ${score}/100)`,
        `Contact: ${contactName}`,
        `Phone: ${contactPhone || "Not provided"}`,
        `Email: ${contactEmail || "Not provided"}`,
        "",
        "Intent Reasons:",
        ...reasons.map((r) => `- ${r}`),
        "",
        "Action Required:",
        "Review the lead and use Call Now on the CRM lead. Only the assigned sales rep can start the call.",
        "Target SLA: follow up in under 15 minutes. The agent does not place the call.",
      ].join("\n"),
      priority: "urgent",
      status: "pending",
      dueDate: slaDue,
    },
  });

  const notification = existingNotification || await createNotification({
    userId: assignedUserId,
    type: "lead_assigned",
    title: `${HIGH_INTENT_NOTIFICATION_PREFIX} (${contactName})`,
    message: `New inbound lead ${contactName} scored ${score}/100. High-priority follow-up task created. Open the CRM lead to use Call Now.`,
    entityType: "contact",
    entityId: contactId,
  });

  if (!existingTask) {
    await prisma.contact.update({
      where: { id: contactId },
      data: { nextFollowUp: task.dueDate },
    });
  }

  return {
    executed: !existingTask || !existingNotification,
    isDuplicateSuppressed: Boolean(existingTask && existingNotification),
    taskId: task.id,
    notificationId: notification.id,
    salesRepId: assignedUserId,
    salesRepName: repName,
    taskTitle: task.title,
    slaDueAt: (task.dueDate || slaDue).toISOString(),
  };
}

/**
 * One non-urgent follow-up for a lead below the high-intent threshold.
 * Retries reuse the same task. This does not send a message or place a call.
 */
export async function executeFollowUpLeadWorkflow(params: {
  businessId: string;
  contactId: string;
  contactName: string;
  score: number;
  priority: "low" | "medium" | "high";
  reasons: string[];
  assignedUserId: string;
  recommendation: string;
}): Promise<FollowUpWorkflowResult> {
  const member = await prisma.businessMember.findFirst({
    where: { businessId: params.businessId, userId: params.assignedUserId },
    select: { userId: true },
  });
  if (!member) {
    throw new Error(
      `Tenant Isolation Error: Assigned Sales Rep ${params.assignedUserId} is not a valid active member of business ${params.businessId}.`
    );
  }

  const urgent = await prisma.task.findFirst({
    where: {
      businessId: params.businessId,
      contactId: params.contactId,
      title: { startsWith: HIGH_INTENT_TASK_PREFIX },
    },
    select: { id: true },
  });
  if (urgent) {
    return {
      executed: false,
      isDuplicateSuppressed: true,
      taskId: urgent.id,
      salesRepId: params.assignedUserId,
      priority: "urgent",
    };
  }

  const existing = await prisma.task.findFirst({
    where: {
      businessId: params.businessId,
      contactId: params.contactId,
      title: { startsWith: FOLLOW_UP_TASK_PREFIX },
    },
    orderBy: { createdAt: "asc" },
  });
  if (existing) {
    return {
      executed: false,
      isDuplicateSuppressed: true,
      taskId: existing.id,
      salesRepId: params.assignedUserId,
      taskTitle: existing.title,
      slaDueAt: existing.dueDate?.toISOString(),
      priority: existing.priority || params.priority,
    };
  }

  const due = followUpDue(params.priority);
  const task = await prisma.task.create({
    data: {
      businessId: params.businessId,
      userId: params.assignedUserId,
      contactId: params.contactId,
      title: `${FOLLOW_UP_TASK_PREFIX} Review ${params.contactName} (Score ${params.score}/100)`,
      description: [
        `Lead score ${params.score}/100 is ${params.priority}. This is not a high-priority task.`,
        ...params.reasons.map((reason) => `- ${reason}`),
        "",
        params.recommendation,
      ].join("\n"),
      priority: params.priority,
      status: "pending",
      dueDate: due,
    },
  });
  await prisma.contact.update({
    where: { id: params.contactId },
    data: { nextFollowUp: due },
  });
  return {
    executed: true,
    taskId: task.id,
    salesRepId: params.assignedUserId,
    taskTitle: task.title,
    slaDueAt: due.toISOString(),
    priority: params.priority,
  };
}

export async function publishSpeedToLeadOutcome(input: {
  businessId: string;
  userId: string;
  contactId: string;
  score: number;
  priority: string;
  isHighIntent: boolean;
  assigned: boolean;
  taskId?: string | null;
  notified: boolean;
  slaDueAt?: string | null;
  qualification: string;
  salesRecommendation: string;
  suppressed: boolean;
  failureReason?: string | null;
}) {
  const { recordSpeedToLeadOutcome } = await import("./revenue-cro-orchestrator.service.js");
  return recordSpeedToLeadOutcome(input);
}

// ============================================================================
// 4. SPEED-TO-LEAD COMPLETE PIPELINE INGESTION
// ============================================================================

export interface InboundLeadIngestionInput {
  businessId: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  company?: string | null;
  budgetInr?: number | null;
  notes?: string | null;
  source?: string | null;
  explicitConsent: boolean;
  customFields?: Record<string, unknown> | null;
  fallbackActorUserId: string;
}

export interface InboundLeadIngestionResult {
  action: "created" | "duplicate_updated";
  contactId: string;
  name: string;
  score: number;
  priority: string;
  assignedTo: string | null;
  assignedToName: string | null;
  isHighIntent: boolean;
  highIntentWorkflow?: HighIntentWorkflowResult;
  followUp?: FollowUpWorkflowResult;
  salesRecommendation?: string;
  suppressed?: boolean;
  cro?: {
    linked: boolean;
    runId?: string;
    parentRunId?: string;
    created?: boolean;
    reason?: string;
  };
}

/**
 * End-to-end Speed-to-Lead Ingestion Workflow
 * Validates, deduplicates, scores, round-robin assigns, and executes high-intent triggers.
 */
export async function processInboundLead(
  input: InboundLeadIngestionInput
): Promise<InboundLeadIngestionResult> {
  const {
    businessId,
    name,
    phone,
    email,
    company,
    budgetInr,
    notes,
    source,
    explicitConsent,
    customFields,
    fallbackActorUserId,
  } = input;

  if (explicitConsent !== true) {
    throw new Error("CONSENT_REQUIRED: Explicit consent is required before a lead is stored.");
  }

  const normPhone = phone ? normalizePhoneNumber(phone) : null;
  const normEmail = email ? email.trim().toLowerCase() : null;
  const suppressed = isContactSuppressed(customFields);

  // 1. Deduplication check
  const dupCheck = await checkDuplicateLead(businessId, normPhone, normEmail);

  // 2. Score calculation uses the existing deterministic scorer. Scores are not invented.
  const scoreResult = calculateLeadScore({
    phone: normPhone,
    email: normEmail,
    company,
    budgetInr,
    notes,
    source,
    customFields,
  });
  const recommendation = recommendSalesNextStep(scoreResult, suppressed);

  if (dupCheck.isDuplicate && dupCheck.existingContact) {
    const existing = dupCheck.existingContact;
    const priorFields = asRecord(existing.customFields);
    const storedScore = Math.max(existing.aiScore ?? 0, scoreResult.score);
    const storedHighIntent = storedScore >= 85;

    await prisma.contact.update({
      where: { id: existing.id },
      data: {
        aiScore: storedScore,
        priority: storedScore >= (existing.aiScore ?? 0) ? (storedHighIntent ? "urgent" : scoreResult.priority) : undefined,
        customFields: {
          ...priorFields,
          ...(customFields || {}),
          explicitConsent: true,
          lastInboundSubmissionAt: new Date().toISOString(),
          duplicateSubmissionCount: Number(priorFields.duplicateSubmissionCount ?? 0) + 1,
          scoreReasons: scoreResult.reasons,
        },
      },
    });

    await prisma.note.create({
      data: {
        userId: fallbackActorUserId,
        entityType: "contact",
        entityId: existing.id,
        content: `Inbound Webhook Re-engagement: Lead re-submitted form from source "${source || "webhook"}". Calculated Intent Score: ${scoreResult.score}/100.`,
      },
    });

    const workflow = await applyLeadWorkflow({
      businessId,
      contactId: existing.id,
      contactName: existing.name,
      contactPhone: phone,
      contactEmail: email,
      score: storedScore,
      priority: storedHighIntent ? "urgent" : scoreResult.priority,
      reasons: scoreResult.reasons,
      assignedUserId: existing.assignedTo,
      recommendation,
      isHighIntent: storedHighIntent,
    });
    const cro = await safePublish({
      businessId,
      userId: fallbackActorUserId,
      contactId: existing.id,
      score: storedScore,
      priority: storedHighIntent ? "urgent" : scoreResult.priority,
      isHighIntent: storedHighIntent,
      assigned: Boolean(existing.assignedTo),
      taskId: workflow.highIntentWorkflow?.taskId || workflow.followUp?.taskId || null,
      notified: Boolean(workflow.highIntentWorkflow?.notificationId),
      slaDueAt: workflow.highIntentWorkflow?.slaDueAt || workflow.followUp?.slaDueAt || null,
      qualification: storedHighIntent ? "high_intent" : scoreResult.priority,
      salesRecommendation: recommendation,
      suppressed,
    });

    return {
      action: "duplicate_updated",
      contactId: existing.id,
      name: existing.name,
      score: storedScore,
      priority: storedHighIntent ? "urgent" : scoreResult.priority,
      assignedTo: existing.assignedTo,
      assignedToName: null,
      isHighIntent: storedHighIntent,
      highIntentWorkflow: workflow.highIntentWorkflow,
      followUp: workflow.followUp,
      salesRecommendation: recommendation,
      suppressed,
      cro,
    };
  }

  // 3. New Contact Creation
  const newContact = await prisma.contact.create({
    data: {
      businessId,
      userId: fallbackActorUserId,
      name: name.trim(),
      phone: normPhone,
      email: normEmail,
      company: company?.trim() || null,
      type: "lead",
      status: "new",
      priority: scoreResult.priority,
      aiScore: scoreResult.score,
      source: source || "website_webhook",
      customFields: {
        ...(customFields || {}),
        explicitConsent,
        consentTimestamp: new Date().toISOString(),
        scoreReasons: scoreResult.reasons,
        budgetInr: budgetInr || null,
        initialNotes: notes || null,
      },
    },
  });

  // 4. Transactional Round-Robin Assignment
  let assignedUserId: string = fallbackActorUserId;
  let assignedUserName: string = "Admin";

  try {
    const assignResult = await smartBulkAssignLeads(fallbackActorUserId, {
      mode: "all_members",
      scope: "ids",
      ids: [newContact.id],
    });

    if (assignResult && assignResult.assigned > 0) {
      // Reload contact to obtain the assigned user id
      const reloaded = await prisma.contact.findUnique({
        where: { id: newContact.id },
        select: { assignedTo: true },
      });
      if (reloaded?.assignedTo) {
        assignedUserId = reloaded.assignedTo;
      }
    }
  } catch (err) {
    log.warn("processInboundLead.roundRobinFallback", { error: String(err) });
  }

  // Fetch assigned user details
  const assignedMember = await prisma.businessMember.findFirst({
    where: { businessId, userId: assignedUserId },
    include: { user: { select: { name: true, email: true } } },
  });
  if (assignedMember?.user) {
    assignedUserName = assignedMember.user.name || assignedMember.user.email.split("@")[0];
  }
  const assignedNow = await prisma.contact.findUnique({
    where: { id: newContact.id },
    select: { assignedTo: true },
  });
  if (!assignedNow?.assignedTo) {
    await prisma.contact.update({
      where: { id: newContact.id },
      data: { assignedTo: assignedUserId },
    });
  } else {
    assignedUserId = assignedNow.assignedTo;
  }

  const workflow = await applyLeadWorkflow({
    businessId,
    contactId: newContact.id,
    contactName: newContact.name,
    contactPhone: newContact.phone,
    contactEmail: newContact.email,
    score: scoreResult.score,
    priority: scoreResult.priority,
    reasons: scoreResult.reasons,
    assignedUserId,
    recommendation,
    isHighIntent: scoreResult.isHighIntent,
  });
  if (workflow.highIntentWorkflow || workflow.followUp) {
    await prisma.note.create({
      data: {
        userId: fallbackActorUserId,
        entityType: "contact",
        entityId: newContact.id,
        content: recommendation,
      },
    });
  }
  const cro = await safePublish({
    businessId,
    userId: fallbackActorUserId,
    contactId: newContact.id,
    score: scoreResult.score,
    priority: scoreResult.priority,
    isHighIntent: scoreResult.isHighIntent,
    assigned: Boolean(assignedUserId),
    taskId: workflow.highIntentWorkflow?.taskId || workflow.followUp?.taskId || null,
    notified: Boolean(workflow.highIntentWorkflow?.notificationId),
    slaDueAt: workflow.highIntentWorkflow?.slaDueAt || workflow.followUp?.slaDueAt || null,
    qualification: scoreResult.isHighIntent ? "high_intent" : scoreResult.priority,
    salesRecommendation: recommendation,
    suppressed,
  });

  return {
    action: "created",
    contactId: newContact.id,
    name: newContact.name,
    score: scoreResult.score,
    priority: scoreResult.priority,
    assignedTo: assignedUserId,
    assignedToName: assignedUserName,
    isHighIntent: scoreResult.isHighIntent,
    highIntentWorkflow: workflow.highIntentWorkflow,
    followUp: workflow.followUp,
    salesRecommendation: recommendation,
    suppressed,
    cro,
  };
}

async function applyLeadWorkflow(params: {
  businessId: string;
  contactId: string;
  contactName: string;
  contactPhone?: string | null;
  contactEmail?: string | null;
  score: number;
  priority: LeadScoreResult["priority"];
  reasons: string[];
  assignedUserId: string | null;
  recommendation: string;
  isHighIntent: boolean;
}): Promise<{ highIntentWorkflow?: HighIntentWorkflowResult; followUp?: FollowUpWorkflowResult }> {
  if (!params.assignedUserId) return {};
  if (params.isHighIntent) {
    const highIntentWorkflow = await executeHighIntentLeadWorkflow({
      businessId: params.businessId,
      contactId: params.contactId,
      contactName: params.contactName,
      contactPhone: params.contactPhone,
      contactEmail: params.contactEmail,
      score: params.score,
      reasons: params.reasons,
      assignedUserId: params.assignedUserId,
    });
    return { highIntentWorkflow };
  }
  if (params.priority === "urgent") return {};
  const followUp = await executeFollowUpLeadWorkflow({
    businessId: params.businessId,
    contactId: params.contactId,
    contactName: params.contactName,
    score: params.score,
    priority: params.priority,
    reasons: params.reasons,
    assignedUserId: params.assignedUserId,
    recommendation: params.recommendation,
  });
  return { followUp };
}

async function safePublish(input: Parameters<typeof publishSpeedToLeadOutcome>[0]) {
  try {
    return await publishSpeedToLeadOutcome(input);
  } catch (err) {
    log.warn("processInboundLead.croLinkSkipped", { error: String(err) });
    return { linked: false, reason: err instanceof Error ? err.message : String(err) };
  }
}
