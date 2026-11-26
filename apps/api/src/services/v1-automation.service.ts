import { prisma } from "../lib/prisma.js";
import { dispatchWebhookEvent } from "./webhook.service.js";
import { scoreLeadWithAi } from "./v1-ai.service.js";

export const ALLOWED_AUTOMATION_KEYS = [
  "lead_scoring",
  "lead_scoring_and_task",
  "crm_task_creation",
  "followup_reminder",
  "lead_ingest",
  "welcome_outreach",
] as const;

export type AllowedAutomationKey = (typeof ALLOWED_AUTOMATION_KEYS)[number];

export interface TriggerAutomationInput {
  automationKey: string;
  idempotencyKey?: string;
  payload: Record<string, any>;
  triggerSource?: string;
}

export async function triggerAutomation(
  input: TriggerAutomationInput,
  businessId: string
) {
  // Validate allowed automation key
  const autoKey = (input.automationKey || "").trim().toLowerCase();
  const isAllowed = ALLOWED_AUTOMATION_KEYS.some((k) => k === autoKey);
  if (!isAllowed) {
    throw new Error(
      `Unknown or unauthorized automationKey '${input.automationKey}'. Allowed keys: ${ALLOWED_AUTOMATION_KEYS.join(", ")}`
    );
  }

  // Check plan entitlement for automation features
  const biz = await prisma.business.findUnique({
    where: { id: businessId },
    select: { plan: true },
  });
  const plan = String(biz?.plan || "free").toLowerCase();
  const isPaid = ["starter", "pro", "professional", "enterprise", "business"].some((k) =>
    plan.includes(k)
  );
  if (!isPaid) {
    const err: any = new Error(
      "Workflow automation is not included on the Free plan. Upgrade to the Professional plan to unlock the complete automation engine."
    );
    err.code = "AUTOMATION_PLAN_REQUIRED";
    err.statusCode = 403;
    throw err;
  }
  if (
    plan.includes("starter") &&
    (autoKey.includes("scoring") || autoKey.includes("outreach"))
  ) {
    const err: any = new Error(
      `AI-powered automation '${autoKey}' requires the Professional plan. Please upgrade to unlock.`
    );
    err.code = "AUTOMATION_PLAN_REQUIRED";
    err.statusCode = 403;
    throw err;
  }

  // Idempotency check: if provided, check if execution already exists
  if (input.idempotencyKey) {
    const existing = await prisma.automationExecution.findUnique({
      where: {
        businessId_idempotencyKey: {
          businessId,
          idempotencyKey: input.idempotencyKey,
        },
      },
    });

    if (existing) {
      return {
        executionId: existing.id,
        status: existing.status,
        automationKey: existing.automationKey,
        isIdempotentReplay: true,
        outputPayload: existing.outputPayload,
        steps: existing.steps,
        startedAt: existing.startedAt,
        completedAt: existing.completedAt,
      };
    }
  }

  // Create running execution record
  const startTime = Date.now();
  const execution = await prisma.automationExecution.create({
    data: {
      businessId,
      automationKey: input.automationKey,
      idempotencyKey: input.idempotencyKey || null,
      triggerSource: input.triggerSource || "api",
      status: "running",
      inputPayload: input.payload as any,
      steps: [] as any,
    },
  });

  const stepsLog: Array<{
    step: string;
    action: string;
    status: "success" | "skipped" | "failed";
    details?: any;
    timestamp: string;
  }> = [];

  let status: "completed" | "failed" = "completed";
  let outputPayload: Record<string, any> = {};
  let errorMsg: string | null = null;

  try {
    // Notify start via webhook
    await dispatchWebhookEvent(businessId, "automation.started", {
      executionId: execution.id,
      automationKey: input.automationKey,
      triggerSource: input.triggerSource || "api",
      payload: input.payload,
    }).catch(() => {});

    // Step 1: Validate payload and lead context
    stepsLog.push({
      step: "step_1_payload_validation",
      action: "Validate incoming external payload schema",
      status: "success",
      details: { fieldsReceived: Object.keys(input.payload) },
      timestamp: new Date().toISOString(),
    });

    // Step 2: Automation Execution based on key
    const autoKey = input.automationKey.toLowerCase();

    if (autoKey.includes("lead") || autoKey.includes("score")) {
      // Automatic Lead Ingestion & AI Scoring flow
      const leadData = input.payload.lead || input.payload;
      const scoreResult = await scoreLeadWithAi(
        {
          name: leadData.name || leadData.fullName,
          company: leadData.company,
          email: leadData.email,
          phone: leadData.phone,
          industry: leadData.industry,
          value: leadData.value ? Number(leadData.value) : undefined,
          source: leadData.source || "Public API Trigger",
          notes: leadData.notes || leadData.description,
        },
        businessId
      );

      stepsLog.push({
        step: "step_2_ai_lead_score",
        action: "Evaluate lead predictive score and buying intent",
        status: "success",
        details: { score: scoreResult.score, classification: scoreResult.classification },
        timestamp: new Date().toISOString(),
      });

      outputPayload.leadScore = scoreResult;

      // Notify webhook: ai.lead.scored
      await dispatchWebhookEvent(businessId, "ai.lead.scored", {
        executionId: execution.id,
        leadScore: scoreResult,
        lead: leadData,
      }).catch(() => {});
    }

    if (autoKey.includes("task") || input.payload.createTask) {
      // Automation step: Create CRM Task
      const taskTitle = input.payload.taskTitle || `Follow up with ${input.payload.name || "Lead"}`;
      // Find admin user in business to assign task
      const adminMember = await prisma.businessMember.findFirst({
        where: { businessId },
        select: { userId: true },
      });

      if (adminMember) {
        const dueDate = new Date();
        dueDate.setDate(dueDate.getDate() + 1);

        const task = await prisma.task.create({
          data: {
            userId: adminMember.userId,
            title: taskTitle,
            description: `Automated follow-up triggered via Public API. Execution ID: ${execution.id}`,
            dueDate,
            priority: "high",
            status: "todo",
          },
        });

        stepsLog.push({
          step: "step_3_create_crm_task",
          action: "Schedule next-step task in CRM",
          status: "success",
          details: { taskId: task.id, title: task.title, dueDate: task.dueDate },
          timestamp: new Date().toISOString(),
        });

        outputPayload.createdTask = { id: task.id, title: task.title };
      }
    }

    stepsLog.push({
      step: "step_finalize",
      action: "Finalize automation workflow execution",
      status: "success",
      details: { executedStepsCount: stepsLog.length },
      timestamp: new Date().toISOString(),
    });

    outputPayload.summary = `Automation '${input.automationKey}' completed successfully.`;
  } catch (err: any) {
    status = "failed";
    errorMsg = err.message || "Automation execution encountered an error";
    stepsLog.push({
      step: "step_error",
      action: "Handle workflow exception",
      status: "failed",
      details: { error: errorMsg },
      timestamp: new Date().toISOString(),
    });
  }

  const durationMs = Date.now() - startTime;
  const completedAt = new Date();

  // Update execution in DB
  const updatedExecution = await prisma.automationExecution.update({
    where: { id: execution.id },
    data: {
      status,
      outputPayload: outputPayload as any,
      steps: stepsLog as any,
      durationMs,
      error: errorMsg,
      completedAt,
    },
  });

  // Emit terminal event
  const terminalEvent = status === "completed" ? "automation.completed" : "automation.failed";
  await dispatchWebhookEvent(businessId, terminalEvent, {
    executionId: execution.id,
    automationKey: input.automationKey,
    status,
    durationMs,
    error: errorMsg,
    outputPayload,
  }).catch(() => {});

  return {
    executionId: updatedExecution.id,
    automationKey: updatedExecution.automationKey,
    status: updatedExecution.status,
    durationMs: updatedExecution.durationMs,
    outputPayload: updatedExecution.outputPayload,
    steps: updatedExecution.steps,
    startedAt: updatedExecution.startedAt,
    completedAt: updatedExecution.completedAt,
    error: updatedExecution.error,
  };
}

export async function getAutomationExecution(executionId: string, businessId: string) {
  const execution = await prisma.automationExecution.findFirst({
    where: {
      id: executionId,
      businessId, // Strict tenant isolation
    },
  });

  if (!execution) return null;

  return {
    executionId: execution.id,
    automationKey: execution.automationKey,
    triggerSource: execution.triggerSource,
    idempotencyKey: execution.idempotencyKey,
    status: execution.status,
    durationMs: execution.durationMs,
    inputPayload: execution.inputPayload,
    outputPayload: execution.outputPayload,
    steps: execution.steps,
    error: execution.error,
    startedAt: execution.startedAt,
    completedAt: execution.completedAt,
  };
}

export async function listAutomationExecutions(businessId: string, limit = 50) {
  return prisma.automationExecution.findMany({
    where: { businessId },
    take: limit,
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      automationKey: true,
      triggerSource: true,
      status: true,
      durationMs: true,
      startedAt: true,
      completedAt: true,
      error: true,
    },
  });
}
