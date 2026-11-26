"use client";

import type { AgentApprovalItem, AgentRunDetail, AgentStepItem } from "@/types/agent";

export interface AgentFriendlyInfo {
  displayName: string;
  shortRole: string;
  examples: string[];
}

const AGENT_FRIENDLY_MAP: Record<string, AgentFriendlyInfo> = {
  MARKETING_AGENT: {
    displayName: "Marketing Assistant",
    shortRole: "Plans campaigns, drafts ad copy & reels, and tests campaign ideas safely.",
    examples: [
      "Create a 7-day Instagram lead campaign plan for our top services",
      "Draft 3 promotional post ideas and ad copy for small business owners",
      "Review our recent marketing content and suggest ways to get more leads",
    ],
  },
  SALES_AGENT: {
    displayName: "Sales Assistant",
    shortRole: "Reviews leads, drafts personalized follow-ups, and schedules sales tasks.",
    examples: [
      "Review today's new leads and schedule follow-up tasks for hot prospects",
      "Draft a polite WhatsApp follow-up message for pending leads",
      "Check open deals and highlight which customers need a call today",
    ],
  },
  OPERATIONS_AGENT: {
    displayName: "Operations Assistant",
    shortRole: "Organizes team tasks, checks daily priorities, and keeps workflows on track.",
    examples: [
      "Review open tasks and create a clear priority checklist for today",
      "Check recent customer notes and organize pending follow-ups",
      "Prepare a morning operations summary for the team",
    ],
  },
  SUPPORT_AGENT: {
    displayName: "Customer Support Assistant",
    shortRole: "Monitors customer feedback, flags urgent issues, and plans retention check-ins.",
    examples: [
      "Check recent client feedback and highlight any customers needing attention",
      "Create follow-up check-in tasks for customers waiting on a response",
      "Summarize open support priorities for this week",
    ],
  },
  AI_CRO_AGENT: {
    displayName: "Revenue & Growth Coordinator",
    shortRole: "Coordinates sales, marketing, and follow-ups to grow your revenue pipeline.",
    examples: [
      "Review our sales pipeline and suggest actions to close more deals this month",
      "Identify stalled leads and plan a reactivation campaign",
      "Prepare an executive summary of revenue opportunities",
    ],
  },
  DEMO_AGENT: {
    displayName: "Demo & Meeting Assistant",
    shortRole: "Schedules product demos, sends reminders, and records meeting outcomes.",
    examples: [
      "Schedule a product demo for an interested lead and set a reminder",
      "Prepare a demo checklist for today's scheduled prospect calls",
      "Summarize recent demo outcomes and suggest follow-up steps",
    ],
  },
  NEGOTIATION_AGENT: {
    displayName: "Deal & Negotiation Assistant",
    shortRole: "Helps handle customer objections, prepare revised quotes, and close deals.",
    examples: [
      "Review customer pricing objections and suggest a negotiation strategy",
      "Prepare a revised quotation draft for a pending deal",
      "Summarize active deals in negotiation and recommend next steps",
    ],
  },
  CUSTOMER_ONBOARDING_AGENT: {
    displayName: "Customer Onboarding Assistant",
    shortRole: "Creates onboarding plans, tracks milestones, and ensures smooth client setup.",
    examples: [
      "Create a 14-day onboarding checklist for a newly closed client",
      "Check onboarding progress for recent customers and flag delays",
      "Prepare a welcome kickoff plan for our newest customer",
    ],
  },
  CUSTOMER_SUCCESS_AGENT: {
    displayName: "Customer Retention Assistant",
    shortRole: "Tracks customer health, spots pending issues early, and recommends retention steps.",
    examples: [
      "Review customer health signals and highlight accounts that need attention",
      "Check open client issues and suggest retention actions",
      "Prepare a weekly customer success summary",
    ],
  },
  REVENUE_INTELLIGENCE_AGENT: {
    displayName: "Business Insights Assistant",
    shortRole: "Analyzes sales performance, conversion funnels, and marketing ROI.",
    examples: [
      "Analyze this month's sales performance and highlight bottlenecks",
      "Review marketing ROI and suggest where to focus next",
      "Prepare an executive summary of our conversion funnel",
    ],
  },
};

export function getFriendlyAgentInfo(agentType?: string | null, fallbackName?: string, fallbackDesc?: string): AgentFriendlyInfo {
  const key = (agentType || "").toUpperCase();
  if (AGENT_FRIENDLY_MAP[key]) {
    return AGENT_FRIENDLY_MAP[key];
  }
  const cleanName = fallbackName || (agentType ? agentType.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "AI Assistant");
  return {
    displayName: cleanName,
    shortRole: fallbackDesc || "Helps complete your business tasks and prepare actionable results.",
    examples: [
      "Review current priorities and prepare an action plan",
      "Summarize recent activity and suggest next steps",
      "Draft a follow-up plan for the team",
    ],
  };
}

export type ExecutionStageKey =
  | "understanding"
  | "working"
  | "approval"
  | "preparing"
  | "completed";

export interface ExecutionProgressState {
  currentStage: ExecutionStageKey;
  stages: Array<{
    key: ExecutionStageKey;
    label: string;
    state: "done" | "active" | "pending" | "error";
  }>;
  headline: string;
  subtext: string;
}

export function getExecutionProgress(run: AgentRunDetail): ExecutionProgressState {
  const status = (run.status || "").toUpperCase();
  const hasPendingApproval =
    status === "WAITING_FOR_APPROVAL" ||
    run.approvals?.some((a) => a.status === "PENDING");
  const steps = run.steps || [];
  const completedSteps = steps.filter((s) => s.status === "COMPLETED").length;

  if (status === "COMPLETED") {
    return {
      currentStage: "completed",
      headline: "Completed",
      subtext: "Your agent has finished working on this task and prepared the results below.",
      stages: [
        { key: "understanding", label: "Understanding your task", state: "done" },
        { key: "working", label: "Working on your request", state: "done" },
        { key: "preparing", label: "Preparing results", state: "done" },
        { key: "completed", label: "Completed", state: "done" },
      ],
    };
  }

  if (hasPendingApproval) {
    return {
      currentStage: "approval",
      headline: "Waiting for your approval",
      subtext: "Your agent paused before taking an important action and needs your confirmation.",
      stages: [
        { key: "understanding", label: "Understanding your task", state: "done" },
        { key: "working", label: "Working on your request", state: "done" },
        { key: "approval", label: "Waiting for your approval", state: "active" },
        { key: "preparing", label: "Preparing results", state: "pending" },
        { key: "completed", label: "Completed", state: "pending" },
      ],
    };
  }

  if (status === "FAILED" || status === "KILLED" || status === "CANCELLED") {
    const failedAtUnderstanding = completedSteps === 0;
    return {
      currentStage: failedAtUnderstanding ? "understanding" : "working",
      headline: status === "CANCELLED" || status === "KILLED" ? "Task stopped" : "Needs your attention",
      subtext:
        status === "CANCELLED" || status === "KILLED"
          ? "This task was stopped before completion."
          : "The agent ran into an issue while working on your request. You can safely retry.",
      stages: [
        {
          key: "understanding",
          label: "Understanding your task",
          state: failedAtUnderstanding ? "error" : "done",
        },
        {
          key: "working",
          label: "Working on your request",
          state: failedAtUnderstanding ? "pending" : "error",
        },
        { key: "preparing", label: "Preparing results", state: "pending" },
        { key: "completed", label: "Completed", state: "pending" },
      ],
    };
  }

  if (status === "QUEUED" || completedSteps === 0) {
    return {
      currentStage: "understanding",
      headline: "Understanding your task",
      subtext: "Reviewing your instructions and gathering workspace context.",
      stages: [
        { key: "understanding", label: "Understanding your task", state: "active" },
        { key: "working", label: "Working on your request", state: "pending" },
        { key: "preparing", label: "Preparing results", state: "pending" },
        { key: "completed", label: "Completed", state: "pending" },
      ],
    };
  }

  const nearEnd = run.maxSteps > 0 && run.currentStepNum >= Math.max(2, run.maxSteps - 1);
  if (nearEnd) {
    return {
      currentStage: "preparing",
      headline: "Preparing results",
      subtext: "Putting together your summary, deliverables, and recommendations.",
      stages: [
        { key: "understanding", label: "Understanding your task", state: "done" },
        { key: "working", label: "Working on your request", state: "done" },
        { key: "preparing", label: "Preparing results", state: "active" },
        { key: "completed", label: "Completed", state: "pending" },
      ],
    };
  }

  return {
    currentStage: "working",
    headline: status === "PAUSED" ? "Paused" : "Working on your request",
    subtext:
      status === "PAUSED"
        ? "Execution is paused. Resume whenever you are ready."
        : "Your agent is actively working through your request.",
    stages: [
      { key: "understanding", label: "Understanding your task", state: "done" },
      { key: "working", label: "Working on your request", state: "active" },
      { key: "preparing", label: "Preparing results", state: "pending" },
      { key: "completed", label: "Completed", state: "pending" },
    ],
  };
}

export function getFriendlyStatusLabel(status?: string | null): {
  label: string;
  tone: "blue" | "amber" | "emerald" | "rose" | "slate";
} {
  switch ((status || "").toUpperCase()) {
    case "QUEUED":
      return { label: "Understanding your task", tone: "slate" };
    case "RUNNING":
      return { label: "Working on your request", tone: "blue" };
    case "WAITING_FOR_APPROVAL":
      return { label: "Waiting for your approval", tone: "amber" };
    case "PAUSED":
      return { label: "Paused", tone: "slate" };
    case "COMPLETED":
      return { label: "Completed", tone: "emerald" };
    case "FAILED":
      return { label: "Needs attention", tone: "rose" };
    case "KILLED":
    case "CANCELLED":
      return { label: "Stopped", tone: "rose" };
    default:
      return { label: "In progress", tone: "slate" };
  }
}

export function getFriendlyErrorMessage(raw?: string | null): string {
  if (!raw) {
    return "Something went wrong while completing this task. Please try again.";
  }
  const lower = raw.toLowerCase();
  if (lower.includes("unknown tool") || lower.includes("tool not found")) {
    return "One of the agent's actions was unavailable for this task. Please try again or choose another instruction.";
  }
  if (lower.includes("budget") || lower.includes("ceiling")) {
    return "This task paused because it reached its budget limit. You can adjust the budget in Advanced Settings and try again.";
  }
  if (lower.includes("emergency stop") || lower.includes("kill")) {
    return "All AI agent tasks are currently paused by your workspace Emergency Stop setting.";
  }
  if (lower.includes("approval") || lower.includes("rejected")) {
    return "This task stopped because a required action was not approved.";
  }
  if (lower.includes("timeout") || lower.includes("network") || lower.includes("econn")) {
    return "The connection was interrupted while working on your request. Please try again.";
  }
  if (lower.includes("tenant") || lower.includes("forbidden") || lower.includes("unauthorized")) {
    return "You do not have permission to access one of the requested records.";
  }
  // Strip technical stack/code prefixes if present
  const cleaned = raw
    .replace(/^[A-Z_]+:\s*/g, "")
    .replace(/\s+at\s+[\s\S]*$/m, "")
    .trim();
  return cleaned.length > 0 && cleaned.length <= 180
    ? cleaned
    : "We couldn't complete this step automatically. Please click Try Again.";
}

export interface FriendlyApprovalDetails {
  actionTitle: string;
  purpose: string;
  amountLabel: string;
  proposedCostLabel: string;
  actualCostLabel: string;
  spendTypeLabel: string;
  isMockSimulation: boolean;
  statusLabel: string;
  businessImpact: string;
  whyRequired: string;
}

const ACTION_TITLE_MAP: Record<string, string> = {
  mock_ads_simulate: "Simulate Ad Campaign Performance",
  send_revenue_email_mock: "Send Customer Email",
  dispatch_quotation_link: "Send Quotation to Customer",
  quotation_approval: "Approve Customer Quotation",
  quotation_revision_approval: "Approve Revised Quotation",
  draft_quotation_revision: "Prepare Revised Quotation",
  create_deal: "Create New Sales Deal",
  update_deal: "Update Sales Deal",
  draft_whatsapp: "Prepare WhatsApp Message",
};

export function getFriendlyApprovalDetails(item: AgentApprovalItem): FriendlyApprovalDetails {
  const actionTitle =
    ACTION_TITLE_MAP[item.actionName] ||
    item.actionName
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());

  const isMockSimulation =
    Boolean(item.isMockSimulation) || item.actionName === "mock_ads_simulate";

  const cost = Number(item.proposedCostInr || 0);
  const actual = Number(item.actualCostInr ?? 0);

  const amountLabel =
    cost > 0 ? `₹${cost.toLocaleString("en-IN")} INR` : "No direct spend";

  const proposedCostLabel = isMockSimulation
    ? `₹${cost.toLocaleString("en-IN")} INR (Simulated Budget)`
    : cost > 0
    ? `₹${cost.toLocaleString("en-IN")} INR`
    : "₹0 INR";

  const actualCostLabel = isMockSimulation
    ? "₹0 INR (Mock Simulation)"
    : actual > 0
    ? `₹${actual.toLocaleString("en-IN")} INR`
    : "₹0 INR (Not spent yet)";

  const spendTypeLabel = isMockSimulation
    ? "Mock Simulation · ₹0 Real Spend"
    : cost > 0
    ? "Real Spend / Financial Action"
    : "External Action · No Direct Spend";

  const statusLabel =
    item.status === "APPROVED"
      ? "Approved"
      : item.status === "REJECTED"
      ? "Rejected"
      : item.status === "EXPIRED"
      ? "Expired"
      : "Pending Approval";

  const rawPurpose =
    item.actionSummary ||
    item.runGoal ||
    "The agent wants to perform this action to continue your task.";

  const purpose = rawPurpose
    .replace(/^Execute\s+[a-z0-9_]+\s+for\s+/i, "Run action for ")
    .replace(new RegExp(item.actionName, "g"), actionTitle);

  const businessImpact = isMockSimulation
    ? `This is a safe sandbox simulation using a hypothetical ₹${cost.toLocaleString("en-IN")} budget to estimate clicks and leads. Approving spends ₹0 of real money.`
    : cost > 0
    ? `Approving authorizes a real spend of ₹${cost.toLocaleString("en-IN")} within your workspace limits. Rejecting cancels this action safely with ₹0 spent.`
    : "Approving lets the agent complete this action and continue your task. Rejecting stops this action safely without making any changes.";

  const whyRequired = isMockSimulation
    ? "Founder approval is required because the simulated campaign budget exceeds ₹500, ensuring you review campaign plans before execution."
    : cost > 0
    ? "Founder approval is required because the proposed amount exceeds your automatic approval limit (₹500), ensuring you stay in full control of real spending."
    : "Founder approval is required before external communications or sensitive business changes are executed.";

  return {
    actionTitle,
    purpose,
    amountLabel,
    proposedCostLabel,
    actualCostLabel,
    spendTypeLabel,
    isMockSimulation,
    statusLabel,
    businessImpact,
    whyRequired,
  };
}

export function getFriendlyStepLabel(step: AgentStepItem): string {
  const stepType = String(step.stepType || "");
  if (stepType === "FINAL_OUTPUT") return "Prepared final summary";
  if (stepType === "APPROVAL_REQUEST") return "Requested your approval";
  if (step.toolName && ACTION_TITLE_MAP[step.toolName]) {
    return ACTION_TITLE_MAP[step.toolName];
  }
  return step.summary || "Completed step";
}
