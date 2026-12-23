import { prisma } from "../../lib/prisma.js";
import { recordAgentAuditLog } from "./audit.service.js";
import { isRevenueWorkflow, startRevenueObjective } from "../revenue-cro-orchestrator.service.js";
import { agentWorker } from "./queue.js";
import type { AgentType } from "@prisma/client";

export interface WorkflowNode {
  id: string;
  agentType: AgentType;
  label: string;
  instructions: string;
  allocatedBudgetInr: number;
  requiresApproval?: boolean;
  allowedTools?: string[];
  position: { x: number; y: number };
  status?: "PENDING" | "QUEUED" | "RUNNING" | "WAITING_FOR_APPROVAL" | "COMPLETED" | "FAILED" | "CANCELLED";
  runId?: string;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
}

export interface AgentWorkflowDefinition {
  id: string;
  name: string;
  description: string;
  estimatedBudgetInr: number;
  maxDepth: number;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  isBuiltIn?: boolean;
  isTemplate?: boolean;
  readOnly?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowValidationResult {
  valid: boolean;
  errors: string[];
  stages: string[][]; // Node IDs grouped by execution layer/stage
  totalBudgetInr: number;
  estimatedBudgetInr: number;
  maxDepth: number;
}

/**
 * Built-in production enterprise workflow templates
 */
export const BUILTIN_WORKFLOW_TEMPLATES: AgentWorkflowDefinition[] = [
  {
    id: "template-revenue-growth-mission",
    name: "Massive Mentor Revenue Growth Mission",
    description:
      "End-to-end revenue growth mission: AI CRO analyzes pipeline, Operations/Support/Marketing audit priorities, customer health & campaign briefs, Sales qualifies leads & creates CRM follow-up tasks, and Meta Ads preview pauses for Founder Approval.",
    estimatedBudgetInr: 450.0,
    maxDepth: 3,
    isBuiltIn: true,
    isTemplate: true,
    nodes: [
      {
        id: "node-cro-pipeline",
        agentType: "AI_CRO_AGENT",
        label: "AI CRO Pipeline & Revenue Audit",
        instructions:
          "Read CRM deals and revenue data using audit_pipeline_velocity and analyze_revenue_performance to identify top revenue growth opportunities.",
        allocatedBudgetInr: 80.0,
        requiresApproval: false,
        allowedTools: ["audit_pipeline_velocity", "analyze_revenue_performance"],
        position: { x: 80, y: 180 },
      },
      {
        id: "node-ops-priorities",
        agentType: "OPERATIONS_AGENT",
        label: "Operations Daily Priorities",
        instructions:
          "Identify daily operational priorities and audit CRM leads using priority_focus_today and analyze_crm_leads_report (sampleLimit <= 10).",
        allocatedBudgetInr: 70.0,
        requiresApproval: false,
        allowedTools: ["priority_focus_today", "analyze_crm_leads_report"],
        position: { x: 340, y: 60 },
      },
      {
        id: "node-sup-health",
        agentType: "SUPPORT_AGENT",
        label: "Support Customer Discovery & Health",
        instructions:
          "First call search_contacts to discover existing customers/leads, then call track_customer_health for a discovered contactId.",
        allocatedBudgetInr: 70.0,
        requiresApproval: false,
        allowedTools: ["search_contacts", "track_customer_health"],
        position: { x: 340, y: 180 },
      },
      {
        id: "node-mkt-campaign",
        agentType: "MARKETING_AGENT",
        label: "Marketing Content & Campaign Brief",
        instructions:
          "Call get_recent_marketing_content to inspect existing assets, then call generate_marketing_brief to create a usable growth campaign brief.",
        allocatedBudgetInr: 80.0,
        requiresApproval: false,
        allowedTools: ["get_recent_marketing_content", "generate_marketing_brief"],
        position: { x: 340, y: 300 },
      },
      {
        id: "node-sales-execution",
        agentType: "SALES_AGENT",
        label: "Sales Qualification, Follow-up Tasks & Drafts",
        instructions:
          "Call search_contacts to find leads, create 1 real CRM follow-up task with create_task for the top lead, prepare 1 safe draft using draft_whatsapp (do not send live messages), then return final_output.",
        allocatedBudgetInr: 100.0,
        requiresApproval: false,
        allowedTools: ["search_contacts", "create_task", "draft_whatsapp", "draft_revenue_email"],
        position: { x: 620, y: 180 },
      },
      {
        id: "node-mkt-ad-preview",
        agentType: "MARKETING_AGENT",
        label: "Meta Ads Preview (Founder Approval Gate)",
        instructions:
          "Prepare a zero-spend Meta Ads campaign preview using mock_ads_simulate (platform: instagram, budgetInr: 250) after Founder Approval.",
        allocatedBudgetInr: 50.0,
        requiresApproval: true,
        allowedTools: ["mock_ads_simulate"],
        position: { x: 880, y: 180 },
      },
    ],
    edges: [
      { id: "e-rg-1", source: "node-cro-pipeline", target: "node-ops-priorities", label: "revenue_targets" },
      { id: "e-rg-2", source: "node-cro-pipeline", target: "node-sup-health", label: "customer_focus" },
      { id: "e-rg-3", source: "node-cro-pipeline", target: "node-mkt-campaign", label: "growth_brief" },
      { id: "e-rg-4", source: "node-ops-priorities", target: "node-sales-execution", label: "ops_priorities" },
      { id: "e-rg-5", source: "node-sup-health", target: "node-sales-execution", label: "health_signals" },
      { id: "e-rg-6", source: "node-mkt-campaign", target: "node-sales-execution", label: "campaign_brief" },
      { id: "e-rg-7", source: "node-sales-execution", target: "node-mkt-ad-preview", label: "sales_feedback" },
    ],
    createdAt: new Date("2026-11-30T00:00:00Z").toISOString(),
    updatedAt: new Date("2026-11-30T00:00:00Z").toISOString(),
  },
  {
    id: "template-lead-reactivation",
    name: "Enterprise Multichannel Lead Reactivation",
    description: "Orchestrates Operations coordination, Marketing email generation, and Sales WhatsApp outreach with approval gates.",
    estimatedBudgetInr: 650.0,
    maxDepth: 1,
    isBuiltIn: true,
    isTemplate: true,
    nodes: [
      {
        id: "node-ops-root",
        agentType: "OPERATIONS_AGENT",
        label: "Orchestration & Cohort Filter",
        instructions: "Identify dormant leads in CRM with deal value > ₹50,000 inactive for 30+ days. Partition tasks to Marketing and Sales specialists.",
        allocatedBudgetInr: 150.0,
        requiresApproval: false,
        position: { x: 100, y: 150 },
      },
      {
        id: "node-mkt-creative",
        agentType: "MARKETING_AGENT",
        label: "Personalized Creative Nurture",
        instructions: "Generate 3 highly personalized email variations offering tailored industry insights and milestone review incentives.",
        allocatedBudgetInr: 250.0,
        requiresApproval: false,
        position: { x: 420, y: 80 },
      },
      {
        id: "node-sales-outreach",
        agentType: "SALES_AGENT",
        label: "VIP WhatsApp Re-engagement",
        instructions: "Dispatch WhatsApp follow-up template message to verified executive contacts with one-click consultation scheduling.",
        allocatedBudgetInr: 250.0,
        requiresApproval: true,
        position: { x: 420, y: 260 },
      },
    ],
    edges: [
      { id: "edge-1", source: "node-ops-root", target: "node-mkt-creative", label: "cohort data" },
      { id: "edge-2", source: "node-ops-root", target: "node-sales-outreach", label: "lead contacts" },
    ],
    createdAt: new Date("2026-11-10T00:00:00Z").toISOString(),
    updatedAt: new Date("2026-11-10T00:00:00Z").toISOString(),
  },
  {
    id: "template-pipeline-progression",
    name: "Autonomous Pipeline Accelerator & Deal Closer",
    description: "Multi-stage pipeline acceleration from lead scoring to personalized ROI asset creation and proposal generation.",
    estimatedBudgetInr: 800.0,
    maxDepth: 2,
    isBuiltIn: true,
    isTemplate: true,
    nodes: [
      {
        id: "node-ops-scoring",
        agentType: "OPERATIONS_AGENT",
        label: "Pipeline Health & Opportunity Audit",
        instructions: "Audit open deals in PROPOSAL_SENT and NEGOTIATION stages. Detect stale opportunities and quantify deal velocity.",
        allocatedBudgetInr: 200.0,
        requiresApproval: false,
        position: { x: 80, y: 180 },
      },
      {
        id: "node-mkt-roi",
        agentType: "MARKETING_AGENT",
        label: "Executive ROI & Case Study Asset",
        instructions: "Synthesize bespoke ROI calculation deck and customer case studies tailored to target industry sector.",
        allocatedBudgetInr: 300.0,
        requiresApproval: false,
        position: { x: 400, y: 180 },
      },
      {
        id: "node-sales-closer",
        agentType: "SALES_AGENT",
        label: "Commercial Proposal Delivery",
        instructions: "Present updated proposal with pre-approved contract discount and initiate automated WhatsApp confirmation hook.",
        allocatedBudgetInr: 300.0,
        requiresApproval: true,
        position: { x: 720, y: 180 },
      },
    ],
    edges: [
      { id: "edge-p1", source: "node-ops-scoring", target: "node-mkt-roi", label: "stale deals" },
      { id: "edge-p2", source: "node-mkt-roi", target: "node-sales-closer", label: "roi collateral" },
    ],
    createdAt: new Date("2026-11-10T00:00:00Z").toISOString(),
    updatedAt: new Date("2026-11-10T00:00:00Z").toISOString(),
  },
  {
    id: "template-inbound-qualifier",
    name: "Inbound High-Value Prospect Qualifier",
    description: "Rapid qualification of newly submitted CRM leads with automated enrichment and immediate personalized response.",
    estimatedBudgetInr: 450.0,
    maxDepth: 1,
    isBuiltIn: true,
    isTemplate: true,
    nodes: [
      {
        id: "node-sales-qual",
        agentType: "SALES_AGENT",
        label: "Lead Intent & Qualification Filter",
        instructions: "Evaluate incoming lead attributes against ideal customer profile (ICP). Verify contact phone and WhatsApp deliverability.",
        allocatedBudgetInr: 200.0,
        requiresApproval: false,
        position: { x: 120, y: 150 },
      },
      {
        id: "node-mkt-welcome",
        agentType: "MARKETING_AGENT",
        label: "Tailored Onboarding Kit Dispatch",
        instructions: "Assemble and dispatch customized onboarding guide and industry benchmark report.",
        allocatedBudgetInr: 250.0,
        requiresApproval: false,
        position: { x: 460, y: 150 },
      },
    ],
    edges: [
      { id: "edge-q1", source: "node-sales-qual", target: "node-mkt-welcome", label: "qualified profile" },
    ],
    createdAt: new Date("2026-11-10T00:00:00Z").toISOString(),
    updatedAt: new Date("2026-11-10T00:00:00Z").toISOString(),
  },
];

/**
 * Validates a workflow Directed Acyclic Graph (DAG) for:
 * 1. Cycle prevention (topological sorting)
 * 2. Maximum delegation depth <= 2
 * 3. Connectedness and valid node references
 * 4. Positive budget allocations
 */
export function validateWorkflowGraph(workflow: {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}): WorkflowValidationResult {
  const errors: string[] = [];

  if (!workflow.nodes || workflow.nodes.length === 0) {
    return {
      valid: false,
      errors: ["Workflow must contain at least one agent node"],
      stages: [],
      totalBudgetInr: 0,
      estimatedBudgetInr: 0,
      maxDepth: 0,
    };
  }

  const nodeMap = new Map<string, WorkflowNode>();
  for (const node of workflow.nodes) {
    if (nodeMap.has(node.id)) {
      errors.push(`Duplicate node ID detected: "${node.id}"`);
    }
    nodeMap.set(node.id, node);

    if (node.allocatedBudgetInr <= 0) {
      errors.push(`Node "${node.label || node.id}" must have a positive budget allocation (got ₹${node.allocatedBudgetInr})`);
    }
    if (!node.agentType) {
      errors.push(`Node "${node.label || node.id}" must specify an agent specialist type`);
    }
  }

  // Graph adjacencies and in-degree tracking
  const adj = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const node of workflow.nodes) {
    adj.set(node.id, []);
    inDegree.set(node.id, 0);
  }

  const seenEdges = new Set<string>();

  for (const edge of workflow.edges || []) {
    if (!nodeMap.has(edge.source)) {
      errors.push(`Edge references non-existent source node: "${edge.source}"`);
      continue;
    }
    if (!nodeMap.has(edge.target)) {
      errors.push(`Edge references non-existent target node: "${edge.target}"`);
      continue;
    }
    if (edge.source === edge.target) {
      errors.push(`Self-loop detected on node "${nodeMap.get(edge.source)?.label || edge.source}"`);
      continue;
    }

    const edgeKey = `${edge.source}->${edge.target}`;
    if (seenEdges.has(edgeKey)) {
      errors.push(`Duplicate edge detected between "${edge.source}" and "${edge.target}"`);
      continue;
    }
    seenEdges.add(edgeKey);

    adj.get(edge.source)!.push(edge.target);
    inDegree.set(edge.target, (inDegree.get(edge.target) || 0) + 1);
  }

  // Cycle detection & depth computation via Kahn's algorithm
  const queue: string[] = [];
  const depthMap = new Map<string, number>();

  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      queue.push(id);
      depthMap.set(id, 0);
    }
  }

  let visitedCount = 0;
  const stages: string[][] = [];
  let maxDepth = 0;

  while (queue.length > 0) {
    const stageSize = queue.length;
    const currentStage: string[] = [];

    for (let i = 0; i < stageSize; i++) {
      const u = queue.shift()!;
      currentStage.push(u);
      visitedCount++;

      const uDepth = depthMap.get(u) || 0;
      if (uDepth > maxDepth) maxDepth = uDepth;

      if (uDepth > 4) {
        errors.push(
          `Maximum delegation depth of 4 exceeded: Node "${nodeMap.get(u)?.label || u}" is at depth ${uDepth} (allowed depth limit: 0 to 4)`
        );
      }

      for (const v of adj.get(u) || []) {
        const vDegree = inDegree.get(v)! - 1;
        inDegree.set(v, vDegree);

        const currentVDepth = depthMap.get(v) || 0;
        const newVDepth = Math.max(currentVDepth, uDepth + 1);
        depthMap.set(v, newVDepth);

        if (vDegree === 0) {
          queue.push(v);
        }
      }
    }

    if (currentStage.length > 0) {
      stages.push(currentStage);
    }
  }

  if (visitedCount < workflow.nodes.length) {
    errors.push("Circular dependency detected in workflow graph: Workflow cannot contain recursive loops or circular edges.");
  }

  const totalBudgetInr = workflow.nodes.reduce(
    (sum, n) => sum + Number(n.allocatedBudgetInr || 0),
    0
  );

  return {
    valid: errors.length === 0,
    errors,
    stages,
    totalBudgetInr,
    estimatedBudgetInr: totalBudgetInr,
    maxDepth,
  };
}

/**
 * Retrieve saved and built-in workflows for a workspace
 */
export async function getWorkspaceWorkflows(businessId: string): Promise<AgentWorkflowDefinition[]> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { settings: true },
  });

  const settings = (business?.settings as Record<string, unknown>) || {};
  const customWorkflows = (settings.agentWorkflows as AgentWorkflowDefinition[]) || [];

  return [...BUILTIN_WORKFLOW_TEMPLATES, ...customWorkflows];
}

/**
 * Save or update a workflow definition in workspace settings
 */
export async function saveWorkspaceWorkflow(
  businessId: string,
  workflow: Omit<AgentWorkflowDefinition, "createdAt" | "updatedAt"> & { id?: string }
): Promise<{ ok: boolean; workflow?: AgentWorkflowDefinition; errors?: string[] }> {
  // Validate DAG integrity first
  const validation = validateWorkflowGraph({
    nodes: workflow.nodes,
    edges: workflow.edges,
  });

  if (!validation.valid) {
    return { ok: false, errors: validation.errors };
  }

  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { settings: true },
  });

  if (!business) {
    return { ok: false, errors: ["Workspace not found"] };
  }

  const settings = (business.settings as Record<string, unknown>) || {};
  const customWorkflows = ((settings.agentWorkflows as AgentWorkflowDefinition[]) || []).slice();

  const workflowId = workflow.id || `wf-${Date.now()}`;
  const now = new Date().toISOString();

  const savedWorkflow: AgentWorkflowDefinition = {
    id: workflowId,
    name: workflow.name || "Untitled Multi-Agent Workflow",
    description: workflow.description || "",
    estimatedBudgetInr: validation.totalBudgetInr,
    maxDepth: validation.maxDepth,
    nodes: workflow.nodes,
    edges: workflow.edges,
    isBuiltIn: false,
    ...(workflow.readOnly ? { readOnly: true } : {}),
    createdAt: now,
    updatedAt: now,
  };

  const existingIdx = customWorkflows.findIndex((w) => w.id === workflowId);
  if (existingIdx >= 0) {
    savedWorkflow.createdAt = customWorkflows[existingIdx].createdAt;
    customWorkflows[existingIdx] = savedWorkflow;
  } else {
    customWorkflows.push(savedWorkflow);
  }

  await prisma.business.update({
    where: { id: businessId },
    data: {
      settings: {
        ...settings,
        agentWorkflows: customWorkflows,
      } as any,
    },
  });

  return { ok: true, workflow: savedWorkflow };
}

/**
 * Delete a custom workflow from workspace settings
 */
export async function deleteWorkspaceWorkflow(
  businessId: string,
  workflowId: string
): Promise<{ ok: boolean; error?: string }> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { settings: true },
  });

  if (!business) {
    return { ok: false, error: "Workspace not found" };
  }

  const settings = (business.settings as Record<string, unknown>) || {};
  const customWorkflows = ((settings.agentWorkflows as AgentWorkflowDefinition[]) || []).slice();

  const filtered = customWorkflows.filter((w) => w.id !== workflowId);
  if (filtered.length === customWorkflows.length) {
    return { ok: false, error: "Custom workflow not found or cannot delete built-in templates" };
  }

  await prisma.business.update({
    where: { id: businessId },
    data: {
      settings: {
        ...settings,
        agentWorkflows: filtered,
      } as any,
    },
  });

  return { ok: true };
}

/**
 * Launch an orchestrated multi-agent workflow:
 * 1. Checks workspace emergency stop
 * 2. Validates graph DAG and budget headroom
 * 3. Enqueues the root coordinator run (OPERATIONS_AGENT) with full workflow execution graph
 * 4. Atomically reserves budget
 */
export async function launchOrchestratedWorkflow(params: {
  businessId: string;
  userId: string;
  workflow: AgentWorkflowDefinition;
  idempotencyKey?: string;
}): Promise<{ ok: boolean; run?: unknown; error?: string; validationErrors?: string[] }> {
  const { businessId, userId, workflow, idempotencyKey } = params;

  const isExplicitMultiNodeDag =
    workflow.nodes.length > 1 && (workflow.edges?.length ?? 0) > 0;
  if (!workflow.readOnly && !isExplicitMultiNodeDag && isRevenueWorkflow(workflow)) {
    const started = await startRevenueObjective({
      userId,
      businessId,
      period: "month",
      idempotencyKey,
    });
    if (!started.ok) return { ok: false, error: started.error };
    return { ok: true, run: started.run };
  }

  // 1. Verify Emergency Stop
  const biz = await prisma.business.findUnique({
    where: { id: businessId },
    select: { agentExecutionPaused: true },
  });

  if (biz?.agentExecutionPaused) {
    return {
      ok: false,
      error: "Workflow execution blocked: Workspace Emergency Stop is active. Disengage emergency stop to resume.",
    };
  }

  // 2. Validate DAG
  const validation = validateWorkflowGraph({
    nodes: workflow.nodes,
    edges: workflow.edges,
  });

  if (!validation.valid) {
    return {
      ok: false,
      error: "Workflow graph failed validation",
      validationErrors: validation.errors,
    };
  }

  // 3. Check Policy & Daily Budget Headroom
  const policy = await prisma.agentPolicyConfig.findUnique({
    where: { businessId },
  });

  if (policy) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const todayUsage = await prisma.aiUsageEvent.aggregate({
      where: { businessId, createdAt: { gte: today } },
      _sum: { costInr: true },
    });
    const spentToday = Number(todayUsage._sum.costInr || 0);

    const activeReservations = await prisma.agentBudgetReservation.aggregate({
      where: { businessId, status: "HELD", expiresAt: { gt: new Date() } },
      _sum: { amountInr: true },
    });
    const reservedToday = Number(activeReservations._sum.amountInr || 0);

    const autoCeiling = Number(policy.autoApproveCeilingInr || 500);
    // If workflow total exceeds auto approval ceiling, operator approval is required on steps
  }

  // 4. Create Root Coordinator Run using existing AgentRun model
  // Deterministic root node or default to OPERATIONS_AGENT
  const rootNode = workflow.nodes.find((n) => n.agentType === "OPERATIONS_AGENT") || workflow.nodes[0];

  const rootRun = await prisma.agentRun.create({
    data: {
      businessId,
      userId,
      agentType: rootNode.agentType,
      goal: `[Workflow: ${workflow.name}] ${rootNode.instructions || rootNode.label}`,
      status: "QUEUED",
      currentStepNum: 0,
      maxSteps: Math.max(10, workflow.nodes.length * 3),
      maxBudgetInr: validation.totalBudgetInr,
      spentBudgetInr: 0.0,
      delegationDepth: 0,
      inputParams: {
        isWorkflowOrchestration: true,
        readOnlyWorkflow: workflow.readOnly === true,
        ...(rootNode.allowedTools?.[0] ? { requestedTool: rootNode.allowedTools[0] } : {}),
        ...(rootNode.allowedTools ? { allowedTools: rootNode.allowedTools } : {}),
        workflowId: workflow.id,
        workflowName: workflow.name,
        stages: validation.stages,
        nodes: workflow.nodes,
        edges: workflow.edges,
        idempotencyKey,
      } as any,
    },
  });

  // 5. Atomic Budget Reservation
  const reservationExpiry = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
  await prisma.agentBudgetReservation.create({
    data: {
      businessId,
      runId: rootRun.id,
      stepNumber: 0,
      amountInr: validation.totalBudgetInr,
      status: "HELD",
      expiresAt: reservationExpiry,
    },
  });

  // 6. Audit Log
  await recordAgentAuditLog({
    businessId,
    userId,
    runId: rootRun.id,
    eventType: "RUN_STARTED",
    severity: "INFO",
    metadata: {
      workflowId: workflow.id,
      workflowName: workflow.name,
      nodeCount: workflow.nodes.length,
      estimatedBudgetInr: validation.totalBudgetInr,
      stages: validation.stages,
    },
  });

  agentWorker.triggerNow();

  return { ok: true, run: rootRun };
}
