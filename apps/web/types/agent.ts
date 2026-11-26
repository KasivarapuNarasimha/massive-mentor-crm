export type AgentType = "MARKETING_AGENT" | "SALES_AGENT" | "OPERATIONS_AGENT" | "SUPPORT_AGENT";

export type AgentRunStatus =
  | "QUEUED"
  | "RUNNING"
  | "WAITING_FOR_APPROVAL"
  | "PAUSED"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED"
  | "KILLED";

export type AgentStepType = "PLAN" | "TOOL_EXECUTION" | "VERIFY" | "FINALIZE";
export type AgentStepStatus = "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "SKIPPED";
export type AgentApprovalStatus = "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";

export interface AgentManifest {
  type: AgentType;
  name: string;
  description: string;
  allowedTools: string[];
  maxSteps: number;
  autoApproveCeilingInr: number;
}

export interface AgentRunListItem {
  id: string;
  goal: string;
  agentType: AgentType;
  status: AgentRunStatus;
  currentStepNum: number;
  maxSteps: number;
  spentBudgetInr: number;
  maxBudgetInr: number;
  stepCount: number;
  approvalCount: number;
  failureReason?: string | null;
  parentRunId?: string | null;
  parentStepNumber?: number | null;
  delegationDepth?: number;
  createdAt: string;
  completedAt?: string | null;
}

export interface AgentStepItem {
  id: string;
  stepNumber: number;
  stepType: AgentStepType;
  status: AgentStepStatus;
  summary: string;
  toolName?: string | null;
  toolInput?: unknown;
  toolOutput?: unknown;
  errorMessage?: string | null;
  latencyMs?: number | null;
  tokensUsed?: number | null;
  createdAt: string;
}

export interface AgentApprovalItem {
  id: string;
  runId: string;
  runGoal?: string;
  agentType?: AgentType;
  stepNumber: number;
  actionName: string;
  actionSummary: string;
  proposedCostInr: number;
  actualCostInr?: number;
  isMockSimulation?: boolean;
  payload?: unknown;
  status: AgentApprovalStatus;
  challengeNonce: string;
  expiresAt: string;
  createdAt: string;
  respondedAt?: string | null;
}

export interface AgentRunDetail {
  id: string;
  goal: string;
  agentType: AgentType;
  status: AgentRunStatus;
  currentStepNum: number;
  maxSteps: number;
  spentBudgetInr: number;
  maxBudgetInr: number;
  inputParams: unknown;
  outputResult?: unknown;
  failureReason?: string | null;
  killSwitchTriggered: boolean;
  parentRunId?: string | null;
  parentStepNumber?: number | null;
  delegationDepth?: number;
  createdAt: string;
  completedAt?: string | null;
  steps: AgentStepItem[];
  approvals: AgentApprovalItem[];
}

export interface AgentBudgetStatus {
  dailySpentInr: number;
  monthlySpentInr: number;
  dailyLimitInr: number;
  monthlyLimitInr: number;
  dailyPercentUsed: string | number;
  monthlyPercentUsed: string | number;
  isEmergencyStopActive: boolean;
}

// —— Milestone D.1 Multi-Agent Delegation & Analytics Types ——

export interface AgentRunTreeNode {
  id: string;
  agentType: AgentType;
  goal: string;
  status: AgentRunStatus;
  currentStepNum: number;
  maxSteps: number;
  spentBudgetInr: number;
  maxBudgetInr: number;
  delegationDepth: number;
  parentRunId?: string | null;
  parentStepNumber?: number | null;
  createdAt: string;
  completedAt?: string | null;
  steps: Array<{
    id: string;
    stepNumber: number;
    stepType: string;
    status: string;
    summary: string;
    toolName?: string | null;
    latencyMs?: number | null;
    tokensUsed?: number | null;
  }>;
  childRuns: AgentRunTreeNode[];
}

export interface DelegateAgentRunParams {
  specialistAgentType: AgentType;
  subtaskGoal: string;
  stepNumber: number;
  allocatedBudgetInr: number;
  inputParams?: Record<string, unknown>;
  idempotencyKey?: string;
}

export interface AgentSpendAnalytics {
  days: number;
  totals: {
    totalTokenCostInr: number;
    totalExternalCostInr: number;
    totalCostInr: number;
    totalTokens: number;
  };
  byCostType: {
    AI_TOKENS: number;
    TOOL_EXTERNAL: number;
    AD_SPEND: number;
  };
  byAgentType: Array<{
    agentType: AgentType;
    runCount: number;
    totalSpentInr: number;
  }>;
  dailyTimeseries: Array<{
    dayKey: string;
    tokenCostInr: number;
    externalCostInr: number;
    totalCostInr: number;
    tokens: number;
  }>;
}

// —— Milestone D.4 Multi-Agent Collaboration Canvas & Orchestration Types ——

export interface WorkflowNode {
  id: string;
  agentType: AgentType;
  label: string;
  instructions: string;
  allocatedBudgetInr: number;
  requiresApproval?: boolean;
  position?: { x: number; y: number };
}

export interface WorkflowEdge {
  id: string;
  source: string; // source node id
  target: string; // target node id (target depends on source)
}

export interface AgentWorkflowDefinition {
  id: string;
  name: string;
  description: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  isTemplate?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkflowValidationResult {
  valid: boolean;
  errors: string[];
  maxDepth: number;
  estimatedBudgetInr: number;
  stages: string[][]; // topological levels of node IDs
}

export interface LaunchWorkflowResponse {
  message?: string;
  run?: {
    id: string;
    agentType: AgentType;
    status: AgentRunStatus;
    maxBudgetInr: number;
    goal: string;
  };
  runId?: string;
  workflowName?: string;
  totalBudgetInr?: number;
}

// —— Milestone D.5 Autonomous Multi-Agent Orchestration & Delegation Types ——

export type ActionDecisionTier = "RECOMMENDATION" | "DRAFT" | "SIMULATION" | "EXECUTE";

export interface AgentMessageContract {
  messageId: string;
  correlationId: string;
  parentRunId: string;
  childRunId: string;
  businessId: string;
  senderType: AgentType;
  recipientType: AgentType;
  taskType: string;
  status: "SUCCESS" | "FAILED" | "WAITING_APPROVAL" | "CANCELLED" | "TIMEOUT";
  payload: {
    summary: string;
    decisionTier?: ActionDecisionTier;
    data: Record<string, unknown>;
    recommendations?: string[];
    metrics?: {
      tokensUsed: number;
      costInr: number;
      latencyMs: number;
    };
  };
  timestamp: string;
}

export interface DecomposedSubtask {
  taskId: string;
  stageIndex: number;
  agentType: AgentType;
  title: string;
  instructions: string;
  allocatedBudgetInr: number;
  dependencies: string[];
  requiresApproval?: boolean;
  status: "PENDING" | "DISPATCHED" | "COMPLETED" | "FAILED" | "SKIPPED";
  childRunId?: string;
  result?: AgentMessageContract["payload"];
}

export interface OrchestrationDecision {
  decisionId: string;
  stageIndex: number;
  decisionTier: ActionDecisionTier;
  summary: string;
  rationale: string;
  timestamp: string;
}

export interface OrchestrationTrace {
  runId: string;
  goal: string;
  status: AgentRunStatus;
  currentStepNum: number;
  maxBudgetInr: number;
  spentBudgetInr: number;
  plan: {
    planId: string;
    goal: string;
    totalBudgetInr: number;
    stagesCount: number;
    stages: Array<{
      stageIndex: number;
      tasks: DecomposedSubtask[];
    }>;
  } | null;
  currentStageIndex: number;
  completedTaskIds: string[];
  failedTaskIds: string[];
  decisions: OrchestrationDecision[];
  aggregatedResults: Record<string, unknown>;
  childRuns: Array<{
    id: string;
    goal: string;
    agentType: AgentType;
    status: AgentRunStatus;
    delegationDepth: number;
    maxBudgetInr: number;
    spentBudgetInr: number;
    outputResult?: unknown;
    createdAt: string;
    completedAt?: string | null;
  }>;
  steps: Array<{
    id: string;
    stepNumber: number;
    stepType: string;
    status: string;
    summary: string;
    toolName?: string | null;
    latencyMs?: number | null;
  }>;
  outputResult?: unknown;
}


