/**
 * Stage 9.4 revenue email drafts and mock dispatch.
 * Dispatch never opens SMTP. A real send is refused in this stage.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { getAIService } from "./ai.service.js";
import { sanitizePromptInput } from "../utils/sanitize.js";
import { logActivity } from "./activity.service.js";
import { log } from "../lib/logger.js";

export const EMAIL_WORKFLOW_TYPES = [
  "new_lead_welcome",
  "lead_followup",
  "demo_invitation",
  "post_demo_summary",
  "proposal_quotation",
  "inactive_reactivation",
] as const;

export type EmailWorkflowType = (typeof EMAIL_WORKFLOW_TYPES)[number];

export function isEmailWorkflowType(value: unknown): value is EmailWorkflowType {
  return typeof value === "string" && (EMAIL_WORKFLOW_TYPES as readonly string[]).includes(value);
}

export interface AiEmailPayload {
  subject: string;
  body: string;
  reasoning?: string;
  confidenceScore?: number;
}

/** Reads the model object from generateJSON().data. Wrapper fields are ignored. */
export function readAiEmailPayload(aiResponse: { data?: AiEmailPayload | null } | null | undefined): AiEmailPayload | null {
  const data = aiResponse?.data;
  if (!data || typeof data.subject !== "string" || typeof data.body !== "string") return null;
  const subject = data.subject.trim();
  const body = data.body.trim();
  if (!subject || !body) return null;
  return {
    subject,
    body,
    reasoning: typeof data.reasoning === "string" ? data.reasoning.trim() : undefined,
    confidenceScore: typeof data.confidenceScore === "number" ? data.confidenceScore : undefined,
  };
}

export interface GenerateEmailParams {
  userId: string;
  businessId: string;
  contactId: string;
  workflowType: EmailWorkflowType;
  customInstructions?: string;
  instructions?: string;
  tone?: string;
  bookingLink?: string;
  /** Test seam. Production callers omit this and use the AI service. */
  aiGenerate?: () => Promise<{ data?: AiEmailPayload | null }>;
}

export interface GeneratedEmailResult {
  workflowType: EmailWorkflowType;
  subject: string;
  body: string;
  html: string;
  reasoning: string;
  confidenceScore: number;
  recommendedNextAction: string;
  source: "ai" | "fallback";
  automaticallySendable: false;
  activityId: string;
  suggestedTask?: {
    title: string;
    dueInDays: number;
    priority: "low" | "medium" | "high" | "urgent";
  };
  leadContext: {
    contactId: string;
    contactName: string;
    contactEmail: string;
    company: string | null;
    hasConsent: boolean;
    isSuppressed: boolean;
    assignedRepName: string;
  };
}

export interface DispatchEmailParams {
  userId: string;
  businessId: string;
  contactId: string;
  subject: string;
  body?: string;
  bodyText?: string;
  bodyHtml?: string;
  workflowType?: EmailWorkflowType;
  /** Stage 9.4 accepts only true. false is refused and does not open SMTP. */
  mockMode?: boolean;
  source?: "ai" | "fallback" | "human";
  /** Human pressed Simulate. Fallback text is never sent without this. */
  humanConfirmed?: boolean;
  createFollowupTask?: boolean;
  approvalId?: string;
}

export interface DispatchEmailResult {
  ok: true;
  messageId: string;
  activityId: string;
  mode: "mock";
  to: string;
  recipientEmail: string;
  subject: string;
  simulated: true;
  taskId?: string;
  timestamp: string;
}

type CustomMap = Record<string, unknown>;

function requireTenant(businessId: string): string {
  const id = String(businessId || "").trim();
  if (!id) throw new Error("TENANT_REQUIRED: businessId is required.");
  return id;
}

function requireUser(userId: string): string {
  const id = String(userId || "").trim();
  if (!id) throw new Error("UNAUTHORIZED: userId is required.");
  return id;
}

export function hasExplicitEmailConsent(customFields: CustomMap): boolean {
  return customFields.explicitConsent === true;
}

export function isEmailSuppressed(customFields: CustomMap): boolean {
  return customFields.unsubscribed === true || customFields.emailSuppressed === true;
}

function workflowCopy(
  workflowType: EmailWorkflowType,
  businessName: string,
  companyName: string,
  leadName: string,
  assignedRepName: string,
  emailHistoryBrief: string,
  bookingLink: string
) {
  switch (workflowType) {
    case "new_lead_welcome":
      return {
        prompt: `Workflow: New Lead Welcome. Introduce ${businessName}, thank them for reaching out, acknowledge their company (${companyName}), and offer a 15-minute introductory demo. Assigned rep is ${assignedRepName}.`,
        subject: `Welcome to ${businessName} – Next steps for ${companyName}`,
        reasoning: "A welcome draft records the first touch. It is not sent automatically.",
        confidenceScore: 95,
        next: "Review the draft. Dispatch stays a mock until a person simulates it.",
        task: `Welcome check-in for ${leadName}`,
      };
    case "lead_followup":
      return {
        prompt: `Workflow: Lead Follow-up. Check in after previous communications. Recent email history:\n${emailHistoryBrief || "No previous emails recorded."}`,
        subject: `Follow-up regarding ${companyName}`,
        reasoning: "Follow-up draft uses the CRM timeline and waits for a person.",
        confidenceScore: 88,
        next: "Review the draft before any simulated dispatch.",
        task: `Follow up on ${leadName}`,
      };
    case "demo_invitation":
      return {
        prompt: `Workflow: Demo invitation. Invite ${leadName} to a live demonstration. Scheduling link: ${bookingLink}.`,
        subject: `Demo invitation for ${companyName}`,
        reasoning: "Demo invitation is a draft with the scheduling link.",
        confidenceScore: 92,
        next: "Review the invitation before a simulated dispatch.",
        task: `Confirm demo with ${leadName}`,
      };
    case "post_demo_summary":
      return {
        prompt: `Workflow: Post-demo summary for ${leadName} at ${companyName}. Summarize takeaways and next steps. Do not invent prices.`,
        subject: `Demo summary for ${companyName}`,
        reasoning: "Post-demo draft summarizes the meeting without new commercial terms.",
        confidenceScore: 94,
        next: "Review the summary before a simulated dispatch.",
        task: `Prepare the next step for ${companyName}`,
      };
    case "proposal_quotation":
      return {
        prompt: `Workflow: Proposal communication for ${companyName}. Refer only to already approved quotation terms. Never invent a price or a discount above 10%.`,
        subject: `Proposal for ${companyName}`,
        reasoning: "Proposal draft must follow an existing quotation and the approval policy.",
        confidenceScore: 89,
        next: "Confirm the quotation, then simulate dispatch.",
        task: `Review proposal with ${leadName}`,
      };
    case "inactive_reactivation":
      return {
        prompt: `Workflow: Inactive reactivation for ${leadName} at ${companyName}. Offer a short review. Do not invent an offer.`,
        subject: `Checking in with ${companyName}`,
        reasoning: "Reactivation draft is for a person to review.",
        confidenceScore: 82,
        next: "Review the draft before a simulated dispatch.",
        task: `Watch for a reply from ${leadName}`,
      };
  }
}

async function loadTenantContact(contactId: string, businessId: string) {
  const contact = await prisma.contact.findFirst({
    where: { id: contactId, businessId, deletedAt: null },
    include: {
      business: { select: { id: true, name: true, agentExecutionPaused: true } },
      deals: {
        take: 3,
        orderBy: { updatedAt: "desc" },
        select: { id: true, title: true, stage: true, value: true },
      },
      tasks: {
        take: 3,
        orderBy: { createdAt: "desc" },
        select: { id: true, title: true, status: true, priority: true },
      },
    },
  });
  if (!contact || contact.businessId !== businessId) {
    throw new Error("CONTACT_NOT_IN_TENANT: Contact not found.");
  }
  return contact;
}

async function logRejection(input: {
  userId: string;
  businessId: string;
  contactId: string;
  reasonCode: string;
  workflowType?: string;
}): Promise<never> {
  await logActivity({
    userId: input.userId,
    businessId: input.businessId,
    entityType: "contact",
    entityId: input.contactId,
    action: "email_failed",
    details: {
      reasonCode: input.reasonCode,
      workflowType: input.workflowType ?? null,
    },
  }).catch(() => undefined);
  log.warn("revenueEmail.rejected", { reasonCode: input.reasonCode, businessId: input.businessId });
  throw new Error(input.reasonCode);
}

export async function generateRevenueEmail(params: GenerateEmailParams): Promise<GeneratedEmailResult> {
  const userId = requireUser(params.userId);
  const businessId = requireTenant(params.businessId);
  const workflowType = params.workflowType;
  if (!isEmailWorkflowType(workflowType)) {
    throw new Error("WORKFLOW_INVALID: Unsupported email workflow.");
  }

  const contact = await loadTenantContact(params.contactId, businessId);
  const customFields = (contact.customFields as CustomMap) || {};
  const hasConsent = hasExplicitEmailConsent(customFields);
  const isSuppressed = isEmailSuppressed(customFields);

  let assignedRepName = "Your Sales Team";
  if (contact.assignedTo) {
    const rep = await prisma.user.findFirst({
      where: { id: contact.assignedTo },
      select: { name: true },
    });
    if (rep?.name) assignedRepName = rep.name;
  }

  const recentEmails = await prisma.activity.findMany({
    where: {
      businessId,
      entityType: "contact",
      entityId: contact.id,
      action: "email_sent",
    },
    take: 3,
    orderBy: { createdAt: "desc" },
    select: { details: true, createdAt: true },
  });
  const emailHistoryBrief = recentEmails
    .map((row) => {
      const details = (row.details as CustomMap) || {};
      const subject = typeof details.subject === "string" ? details.subject : "Follow-up";
      return `- ${row.createdAt.toISOString()}: ${subject}`;
    })
    .join("\n");

  const businessName = contact.business?.name || "Massive Mentor CRM";
  const leadName = contact.name || "there";
  const companyName = contact.company || "your business";
  const bookingLink = params.bookingLink || "https://crm.massivementor.in/book-demo";
  const copy = workflowCopy(
    workflowType,
    businessName,
    companyName,
    leadName,
    assignedRepName,
    emailHistoryBrief,
    bookingLink
  );
  const dealBrief = contact.deals
    .map((deal) => `${deal.title} (${deal.stage}, ${deal.value == null ? "no value" : String(deal.value)})`)
    .join("; ");
  const guidance = params.customInstructions || params.instructions;

  let subject = copy.subject;
  let body = "";
  let reasoning = copy.reasoning;
  let confidenceScore = copy.confidenceScore;
  let source: "ai" | "fallback" = "fallback";

  try {
    const aiResponse = params.aiGenerate
      ? await params.aiGenerate()
      : await (await getAIService()).generateJSON<AiEmailPayload>(
          [
            `You write a short revenue email for ${businessName}.`,
            copy.prompt,
            `Lead: ${sanitizePromptInput(leadName)} at ${sanitizePromptInput(companyName)}.`,
            `Deals: ${sanitizePromptInput(dealBrief || "none")}.`,
            `Assigned rep: ${sanitizePromptInput(assignedRepName)}.`,
            params.tone ? `Tone: ${sanitizePromptInput(params.tone)}.` : "",
            guidance ? `Guidance: ${sanitizePromptInput(guidance)}.` : "",
            "Never invent a price or a discount above 10%.",
            'Return JSON with subject, body, reasoning, and confidenceScore.',
          ]
            .filter(Boolean)
            .join("\n"),
          { temperature: 0.4 }
        );
    const parsed = readAiEmailPayload(aiResponse);
    if (parsed) {
      subject = parsed.subject;
      body = parsed.body;
      if (parsed.reasoning) reasoning = parsed.reasoning;
      if (typeof parsed.confidenceScore === "number") {
        confidenceScore = Math.min(100, Math.max(0, parsed.confidenceScore));
      }
      source = "ai";
    }
  } catch (err) {
    log.warn("revenueEmail.aiGenerationFallback", { workflowType, businessId });
    void err;
  }

  if (source === "fallback") {
    body = [
      `Hi ${leadName},`,
      "",
      `This is a fallback draft for ${businessName}. It was not sent.`,
      `A person needs to review it before any simulated dispatch.`,
      "",
      assignedRepName,
    ].join("\n");
  }

  const html = body
    .split("\n\n")
    .map((part) => `<p>${part.replace(/\n/g, "<br/>")}</p>`)
    .join("");

  const activity = await logActivity({
    userId,
    businessId,
    entityType: "contact",
    entityId: contact.id,
    action: "email_drafted",
    details: {
      workflowType,
      subject,
      confidenceScore,
      source,
      hasConsent,
      isSuppressed,
      automaticallySendable: false,
    },
  });

  return {
    workflowType,
    subject,
    body,
    html,
    reasoning,
    confidenceScore,
    recommendedNextAction: copy.next,
    source,
    automaticallySendable: false,
    activityId: activity.id,
    suggestedTask: {
      title: copy.task,
      dueInDays: 2,
      priority: contact.priority === "urgent" ? "urgent" : "high",
    },
    leadContext: {
      contactId: contact.id,
      contactName: leadName,
      contactEmail: contact.email || "",
      company: contact.company,
      hasConsent,
      isSuppressed,
      assignedRepName,
    },
  };
}

export async function dispatchRevenueEmail(params: DispatchEmailParams): Promise<DispatchEmailResult> {
  const userId = requireUser(params.userId);
  const businessId = requireTenant(params.businessId);
  const workflowType = params.workflowType && isEmailWorkflowType(params.workflowType)
    ? params.workflowType
    : "lead_followup";

  if (params.mockMode === false) {
    throw new Error(
      "REAL_SEND_BLOCKED: Stage 9.4 dispatch is mock only. A future real send requires a valid Founder approval record and is not enabled."
    );
  }
  if (params.approvalId) {
    throw new Error("REAL_SEND_BLOCKED: An approval id does not enable SMTP in Stage 9.4.");
  }

  const subject = String(params.subject || "").trim();
  const body = String(params.body ?? params.bodyText ?? "").trim();
  if (!subject) throw new Error("EMAIL_SUBJECT_REQUIRED");
  if (!body) throw new Error("EMAIL_BODY_REQUIRED");

  const contact = await loadTenantContact(params.contactId, businessId);
  if (params.source === "fallback" && params.humanConfirmed !== true) {
    await logRejection({
      userId,
      businessId,
      contactId: contact.id,
      reasonCode: "FALLBACK_NOT_AUTO_SENDABLE",
      workflowType,
    });
  }
  const customFields = (contact.customFields as CustomMap) || {};
  if (contact.business?.agentExecutionPaused) {
    await logRejection({
      userId,
      businessId,
      contactId: contact.id,
      reasonCode: "AGENT_EXECUTION_PAUSED",
      workflowType,
    });
  }
  if (!hasExplicitEmailConsent(customFields)) {
    await logRejection({
      userId,
      businessId,
      contactId: contact.id,
      reasonCode: "CONSENT_REQUIRED",
      workflowType,
    });
  }
  if (isEmailSuppressed(customFields)) {
    await logRejection({
      userId,
      businessId,
      contactId: contact.id,
      reasonCode: "CONTACT_SUPPRESSED",
      workflowType,
    });
  }

  const recipientEmail = (contact.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
    await logRejection({
      userId,
      businessId,
      contactId: contact.id,
      reasonCode: "EMAIL_ADDRESS_MISSING",
      workflowType,
    });
  }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const recent = await prisma.activity.findMany({
    where: {
      businessId,
      entityType: "contact",
      entityId: contact.id,
      action: "email_sent",
      createdAt: { gte: since },
    },
    select: { details: true },
  });
  const duplicate = recent.some((row) => {
    const details = (row.details as CustomMap) || {};
    return details.subject === subject;
  });
  if (duplicate) {
    await logRejection({
      userId,
      businessId,
      contactId: contact.id,
      reasonCode: "DUPLICATE_EMAIL_DETECTED",
      workflowType,
    });
  }

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const sentToday = await prisma.activity.count({
    where: {
      businessId,
      entityType: "contact",
      action: "email_sent",
      createdAt: { gte: todayStart },
    },
  });
  if (sentToday >= 200) {
    await logRejection({
      userId,
      businessId,
      contactId: contact.id,
      reasonCode: "TENANT_SEND_LIMIT_REACHED",
      workflowType,
    });
  }

  const now = new Date();
  const messageId = `mm_mock_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const nextFields: CustomMap = {
    ...customFields,
    lastEmailSentAt: now.toISOString(),
    lastEmailSubject: subject,
    lastEmailWorkflow: workflowType,
    totalEmailsSentCount: Number(customFields.totalEmailsSentCount ?? 0) + 1,
  };
  await prisma.contact.update({
    where: { id: contact.id },
    data: { lastContactedAt: now, customFields: nextFields as Prisma.InputJsonValue },
  });

  const activity = await logActivity({
    userId,
    businessId,
    entityType: "contact",
    entityId: contact.id,
    action: "email_sent",
    details: {
      subject,
      to: recipientEmail,
      workflowType,
      messageId,
      mode: "mock",
      simulated: true,
      source: params.source || "human",
    },
  });

  let taskId: string | undefined;
  if (params.createFollowupTask !== false) {
    const task = await prisma.task.create({
      data: {
        businessId,
        userId,
        contactId: contact.id,
        title: `[Follow-up] ${subject.slice(0, 80)}`,
        description: "Mock revenue email follow-up. No message was delivered.",
        status: "todo",
        priority: contact.priority === "urgent" ? "urgent" : "medium",
        dueDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
      },
    });
    taskId = task.id;
  }

  log.info("revenueEmail.mockDispatch", { businessId, messageId, workflowType, activityId: activity.id });

  return {
    ok: true,
    messageId,
    activityId: activity.id,
    mode: "mock",
    to: recipientEmail,
    recipientEmail,
    subject,
    simulated: true,
    taskId,
    timestamp: now.toISOString(),
  };
}

export async function getLeadEmailHistory(contactId: string, businessId: string) {
  const tenantId = requireTenant(businessId);
  const contact = await prisma.contact.findFirst({
    where: { id: contactId, businessId: tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!contact) return [];

  const activities = await prisma.activity.findMany({
    where: {
      businessId: tenantId,
      entityType: "contact",
      entityId: contact.id,
      action: { in: ["email_sent", "email_drafted", "email_failed"] },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { user: { select: { id: true, name: true } } },
  });

  return activities.map((row) => {
    const details = (row.details as CustomMap) || {};
    return {
      id: row.id,
      action: row.action,
      subject: typeof details.subject === "string" ? details.subject : "",
      workflowType: typeof details.workflowType === "string" ? details.workflowType : "",
      mode: typeof details.mode === "string" ? details.mode : "mock",
      simulated: details.simulated !== false,
      reasonCode: typeof details.reasonCode === "string" ? details.reasonCode : null,
      source: typeof details.source === "string" ? details.source : null,
      createdAt: row.createdAt.toISOString(),
      senderName: row.user?.name || "CRM user",
    };
  });
}

export async function setContactEmailSuppression(
  contactId: string,
  businessId: string,
  suppressed: boolean,
  reason = "User requested unsubscribe"
) {
  const tenantId = requireTenant(businessId);
  const contact = await prisma.contact.findFirst({
    where: { id: contactId, businessId: tenantId, deletedAt: null },
  });
  if (!contact) throw new Error("CONTACT_NOT_IN_TENANT: Contact not found.");
  const customFields = (contact.customFields as CustomMap) || {};
  await prisma.contact.update({
    where: { id: contact.id },
    data: {
      customFields: {
        ...customFields,
        emailSuppressed: suppressed,
        unsubscribed: suppressed,
        suppressionReason: suppressed ? reason : null,
        suppressionUpdatedAt: new Date().toISOString(),
      } as Prisma.InputJsonValue,
    },
  });
  return { contactId: contact.id, emailSuppressed: suppressed };
}

export async function getRevenueEmailAnalytics(businessId: string) {
  const tenantId = requireTenant(businessId);
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const whereBase = { businessId: tenantId, entityType: "contact" as const, createdAt: { gte: since } };
  const [emailsGenerated, mockSends, failedAttempts, followUpsDue] = await Promise.all([
    prisma.activity.count({ where: { ...whereBase, action: "email_drafted" } }),
    prisma.activity.count({ where: { ...whereBase, action: "email_sent" } }),
    prisma.activity.count({ where: { ...whereBase, action: "email_failed" } }),
    prisma.task.count({
      where: {
        businessId: tenantId,
        status: { in: ["todo", "pending"] },
        title: { startsWith: "[Follow-up]" },
      },
    }),
  ]);
  return {
    period: "Last 30 Days",
    simulated: true,
    metrics: { emailsGenerated, mockSends, failedAttempts, followUpsDue },
  };
}
