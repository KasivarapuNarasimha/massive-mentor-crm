import type { z } from "zod";
import type { ActionContext, ExecuteResult } from "../ai-command/types.js";

export type AgentType =
  | "MARKETING_AGENT"
  | "SALES_AGENT"
  | "OPERATIONS_AGENT"
  | "SUPPORT_AGENT"
  | "AI_CRO_AGENT";

export type AgentRunStatus =
  | "QUEUED"
  | "RUNNING"
  | "WAITING_FOR_APPROVAL"
  | "PAUSED"
  | "COMPLETED"
  | "FAILED"
  | "KILLED";

export type AgentStepType =
  | "PLAN"
  | "TOOL_CALL"
  | "OBSERVATION"
  | "DECISION"
  | "APPROVAL_REQUEST"
  | "FINAL_OUTPUT";

export type StepStatus = "PENDING" | "RUNNING" | "SUCCESS" | "FAILED" | "SKIPPED";

export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED" | "CANCELLED";

export type CostCategory = "AI_TOKENS" | "AD_SPEND" | "TOOL_EXTERNAL";

export interface AgentManifest {
  type: AgentType;
  name: string;
  description: string;
  systemPrompt: string;
  allowedToolNames: string[];
  maxSteps: number;
  autoApproveCeilingInr: number;
  requiresStrictConsent?: boolean;
}

export interface AgentExecutionContext {
  runId: string;
  businessId: string;
  userId: string;
  role: string;
  now: Date;
  stepNumber: number;
  spentBudgetInr: number;
  maxBudgetInr: number;
  currency: string;
  killSwitchTriggered: boolean;
  variables: Record<string, unknown>;
  commandContext: ActionContext;
}

export interface AgentToolDef<T = Record<string, unknown>> {
  name: string;
  description: string;
  category: "crm" | "finance" | "erp" | "comms" | "insights" | "marketing" | "sandbox";
  risk: "low" | "high" | "destructive";
  isExternalAction: boolean;
  isFinancialCommitment: boolean;
  schema: z.ZodType<T>;
  execute: (ctx: AgentExecutionContext, args: T) => Promise<ExecuteResult>;
}

export interface StepExecutionResult {
  stepNumber: number;
  stepType: AgentStepType;
  status: StepStatus;
  summary: string;
  toolName?: string;
  toolInput?: Record<string, unknown>;
  toolOutput?: Record<string, unknown>;
  errorMessage?: string;
  tokensUsed: number;
  latencyMs: number;
  needsApproval?: boolean;
  approvalData?: {
    actionName: string;
    actionSummary: string;
    proposedCostInr: number;
    payload: Record<string, unknown>;
  };
}

export interface SupervisorRunOptions {
  runId?: string;
  businessId: string;
  userId: string;
  agentType: AgentType;
  goal: string;
  inputParams?: Record<string, unknown>;
  maxBudgetInr?: number;
  maxSteps?: number;
  idempotencyKey?: string;
  parentRunId?: string;
  parentStepNumber?: number;
  delegationDepth?: number;
}

export interface AgentRunOutput {
  runId: string;
  status: AgentRunStatus;
  goal: string;
  currentStepNum: number;
  maxSteps: number;
  spentBudgetInr: number;
  outputResult?: Record<string, unknown> | null;
  failureReason?: string | null;
  approvalRequired?: {
    id: string;
    actionName: string;
    actionSummary: string;
    proposedCostInr: number;
    challengeNonce: string;
  } | null;
}
