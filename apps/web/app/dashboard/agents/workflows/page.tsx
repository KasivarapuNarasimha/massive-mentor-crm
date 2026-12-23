"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { PageShell } from "@/components/ui/PageShell";
import { toast } from "sonner";
import type {
  AgentWorkflowDefinition,
  WorkflowNode,
  WorkflowEdge,
  WorkflowValidationResult,
  AgentBudgetStatus,
  AgentType,
  LaunchWorkflowResponse,
} from "@/types/agent";

import { WorkflowToolbar } from "@/components/agents/canvas/WorkflowToolbar";
import { WorkflowCanvas } from "@/components/agents/canvas/WorkflowCanvas";
import { NodeInspectorDrawer } from "@/components/agents/canvas/NodeInspectorDrawer";
import { SimpleAutomationBuilder, type AutomationMode } from "@/components/agents/SimpleAutomationBuilder";

export default function MultiAgentWorkflowStudioPage() {
  const { token, isAuthenticated } = useAuth();
  const router = useRouter();

  // Primary Data
  const [workflows, setWorkflows] = useState<AgentWorkflowDefinition[]>([]);
  const [budget, setBudget] = useState<AgentBudgetStatus | null>(null);
  const [loading, setLoading] = useState(true);

  // Active Workflow State
  const [currentWorkflowId, setCurrentWorkflowId] = useState<string>("");
  const [workflowName, setWorkflowName] = useState<string>("Lead Reactivation Multi-Agent Pipeline");
  const [workflowDescription, setWorkflowDescription] = useState<string>(
    "Orchestrates Lead Auditor (Operations), Creative Copywriter (Marketing), and Outreach Closer (Sales) with approval gates."
  );
  const [nodes, setNodes] = useState<WorkflowNode[]>([]);
  const [edges, setEdges] = useState<WorkflowEdge[]>([]);

  // Selection & UI State
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [validationResult, setValidationResult] = useState<WorkflowValidationResult | null>(null);
  const [validating, setValidating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [launching, setLaunching] = useState(false);

  // Launch Modal State
  const [launchModalOpen, setLaunchModalOpen] = useState(false);
  const [launchedRun, setLaunchedRun] = useState<LaunchWorkflowResponse | null>(null);
  const [automationMode, setAutomationMode] = useState<AutomationMode>("templates");

  // Fetch initial workflows and budget
  const loadInitialData = useCallback(async () => {
    if (!token) return;
    try {
      setLoading(true);
      const [wfRes, budgetRes] = await Promise.all([
        api.listAgentWorkflows(token),
        api.getAgentBudget(token),
      ]);

      if (budgetRes.data?.budget) {
        setBudget(budgetRes.data.budget);
      }

      if (wfRes.data?.workflows && wfRes.data.workflows.length > 0) {
        setWorkflows(wfRes.data.workflows);
        // Default to first workflow (template-lead-reactivation)
        const defaultWf = wfRes.data.workflows[0];
        setCurrentWorkflowId(defaultWf.id);
        setWorkflowName(defaultWf.name);
        setWorkflowDescription(defaultWf.description || "");
        setNodes(defaultWf.nodes || []);
        setEdges(defaultWf.edges || []);
      }
    } catch (err: unknown) {
      toast.error((err instanceof Error ? err.message : undefined) || "Failed to load agent workflows");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (isAuthenticated) {
      loadInitialData();
    }
  }, [isAuthenticated, loadInitialData]);

  // Validate workflow graph in memory
  const validateGraph = useCallback(
    async (currentNodes: WorkflowNode[], currentEdges: WorkflowEdge[]) => {
      if (!token) return null;
      try {
        setValidating(true);
        const res = await api.validateAgentWorkflow(
          { nodes: currentNodes, edges: currentEdges },
          token
        );
        const validation =
          res.data?.result ??
          (res.data as { validation?: WorkflowValidationResult } | undefined)?.validation;
        if (validation) {
          setValidationResult(validation);
          return validation;
        }
      } catch (err: unknown) {
        toast.error("Validation error: " + ((err instanceof Error ? err.message : undefined) || "Unknown error"));
      } finally {
        setValidating(false);
      }
      return null;
    },
    [token]
  );

  // Auto-validate whenever nodes or edges structure changes
  useEffect(() => {
    if (nodes.length > 0) {
      validateGraph(nodes, edges);
    } else {
      setValidationResult(null);
    }
  }, [nodes, edges, validateGraph]);

  // Switch active workflow
  const handleSelectWorkflow = (id: string) => {
    const selected = workflows.find((w) => w.id === id);
    if (!selected) return;
    setCurrentWorkflowId(selected.id);
    setWorkflowName(selected.name);
    setWorkflowDescription(selected.description || "");
    setNodes(selected.nodes || []);
    setEdges(selected.edges || []);
    setSelectedNodeId(null);
  };

  // Start a fresh new workflow canvas
  const handleNewWorkflow = () => {
    const newId = `custom-wf-${Date.now()}`;
    setCurrentWorkflowId(newId);
    setWorkflowName("New Multi-Agent Collaboration");
    setWorkflowDescription("Custom orchestration pipeline for specialist AI agents.");
    setNodes([
      {
        id: "step-1",
        agentType: "OPERATIONS_AGENT",
        label: "Operations Coordinator",
        instructions: "Analyze requirements and prepare context.",
        allocatedBudgetInr: 25,
        position: { x: 80, y: 120 },
      },
    ]);
    setEdges([]);
    setSelectedNodeId("step-1");
  };

  // Add a new node to the canvas
  const handleAddNode = (agentType: AgentType) => {
    const nextIdx = nodes.length + 1;
    const newNodeId = `step-${Date.now().toString().slice(-4)}`;
    const xOffset = 80 + (nodes.length % 3) * 320;
    const yOffset = 100 + Math.floor(nodes.length / 3) * 180;

    const newNode: WorkflowNode = {
      id: newNodeId,
      agentType,
      label: `${agentType.replace("_AGENT", "").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())} Step ${nextIdx}`,
      instructions: "Perform specialist task according to orchestration requirements.",
      allocatedBudgetInr: 25,
      position: { x: xOffset, y: yOffset },
    };

    setNodes((prev) => [...prev, newNode]);
    setSelectedNodeId(newNodeId);
  };

  // Update node details (from inspector)
  const handleUpdateNode = (updated: WorkflowNode) => {
    setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
  };

  // Update node position (from drag)
  const handleUpdateNodePosition = (nodeId: string, position: { x: number; y: number }) => {
    setNodes((prev) => prev.map((n) => (n.id === nodeId ? { ...n, position } : n)));
  };

  // Delete node
  const handleDeleteNode = (nodeId: string) => {
    setNodes((prev) => prev.filter((n) => n.id !== nodeId));
    setEdges((prev) => prev.filter((e) => e.source !== nodeId && e.target !== nodeId));
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
  };

  // Update node dependencies (predecessor connections)
  const handleUpdateDependencies = (nodeId: string, predecessorIds: string[]) => {
    // Remove existing edges where target === nodeId
    const filteredEdges = edges.filter((e) => e.target !== nodeId);
    // Create new edges from each predecessor to this node
    const newEdges: WorkflowEdge[] = predecessorIds.map((sourceId) => ({
      id: `${sourceId}->${nodeId}`,
      source: sourceId,
      target: nodeId,
    }));
    setEdges([...filteredEdges, ...newEdges]);
  };

  // Save workflow
  const handleSaveWorkflow = async () => {
    if (!token) return;
    try {
      setSaving(true);
      const definition: AgentWorkflowDefinition = {
        id: currentWorkflowId || `custom-wf-${Date.now()}`,
        name: workflowName || "Untitled Workflow",
        description: workflowDescription,
        nodes,
        edges,
        isTemplate: false,
      };

      const res = await api.saveAgentWorkflow({ workflow: definition }, token);
      if (res.data?.workflow) {
        toast.success(res.data.message || "Workflow saved successfully!");
        setWorkflows((prev) => {
          const idx = prev.findIndex((w) => w.id === definition.id);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = res.data!.workflow;
            return copy;
          }
          return [...prev, res.data!.workflow];
        });
      }
    } catch (err: unknown) {
      toast.error((err instanceof Error ? err.message : undefined) || "Failed to save workflow");
    } finally {
      setSaving(false);
    }
  };

  // Launch workflow execution
  const handleLaunchWorkflow = async () => {
    if (!token) return;
    try {
      setLaunching(true);
      const selectedSaved = workflows.find((w) => w.id === currentWorkflowId);
      const definition: AgentWorkflowDefinition = {
        id: currentWorkflowId,
        name: workflowName,
        description: workflowDescription,
        nodes,
        edges,
        ...(selectedSaved && "readOnly" in selectedSaved && (selectedSaved as { readOnly?: boolean }).readOnly
          ? { readOnly: true }
          : {}),
      };

      const idempotencyKey = `wf-launch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const res = await api.launchAgentWorkflow(
        {
          workflowId: currentWorkflowId,
          workflow: definition,
          idempotencyKey,
        },
        token
      );

      const rootRun = res.data?.run;
      if (rootRun?.id) {
        setLaunchedRun({
          runId: rootRun.id,
          workflowName,
          totalBudgetInr: rootRun.maxBudgetInr,
        });
        toast.success(`Workflow dispatched! Root Run: ${rootRun.id.slice(0, 8)}...`);
      }
    } catch (err: unknown) {
      toast.error((err instanceof Error ? err.message : undefined) || "Failed to launch orchestrated workflow");
    } finally {
      setLaunching(false);
    }
  };

  const selectedNode = useMemo(() => {
    return nodes.find((n) => n.id === selectedNodeId) || null;
  }, [nodes, selectedNodeId]);

  const handleSimpleSave = async (payload: {
    name: string;
    description: string;
    nodes: WorkflowNode[];
    edges: WorkflowEdge[];
  }) => {
    if (!token) return;
    try {
      setSaving(true);
      const id = `auto-${Date.now()}`;
      const definition: AgentWorkflowDefinition = {
        id,
        name: payload.name,
        description: payload.description,
        nodes: payload.nodes,
        edges: payload.edges,
        isTemplate: false,
      };
      const res = await api.saveAgentWorkflow({ workflow: definition }, token);
      if (res.data?.workflow) {
        setWorkflows((prev) => [...prev, res.data!.workflow]);
        setCurrentWorkflowId(res.data.workflow.id);
        setWorkflowName(res.data.workflow.name);
        setWorkflowDescription(res.data.workflow.description || "");
        setNodes(res.data.workflow.nodes || payload.nodes);
        setEdges(res.data.workflow.edges || payload.edges);
        toast.success("Automation saved!");
      }
    } catch (err: unknown) {
      toast.error((err instanceof Error ? err.message : undefined) || "Failed to save automation");
    } finally {
      setSaving(false);
    }
  };

  const handleSimpleActivateAndRun = async (payload: {
    name: string;
    description: string;
    nodes: WorkflowNode[];
    edges: WorkflowEdge[];
  }) => {
    if (!token) return;
    try {
      setLaunching(true);
      const id = `auto-${Date.now()}`;
      const definition: AgentWorkflowDefinition = {
        id,
        name: payload.name,
        description: payload.description,
        nodes: payload.nodes,
        edges: payload.edges,
        isTemplate: false,
      };
      const saved = await api.saveAgentWorkflow({ workflow: definition }, token);
      const wfId = saved.data?.workflow?.id || id;
      if (saved.data?.workflow) {
        setWorkflows((prev) => [...prev, saved.data!.workflow]);
      }
      const idempotencyKey = `auto-launch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const res = await api.launchAgentWorkflow(
        { workflowId: wfId, workflow: { ...definition, id: wfId }, idempotencyKey },
        token
      );
      const rootRun = res.data?.run;
      if (rootRun?.id) {
        toast.success(`Automation activated & running! Run ID: ${rootRun.id.slice(0, 8)}...`);
        router.push(`/dashboard/agents/runs/${rootRun.id}`);
      }
    } catch (err: unknown) {
      toast.error((err instanceof Error ? err.message : undefined) || "Failed to activate automation");
    } finally {
      setLaunching(false);
    }
  };

  const handleOpenInAdvanced = (payload: {
    name: string;
    description: string;
    nodes: WorkflowNode[];
    edges: WorkflowEdge[];
  }) => {
    setWorkflowName(payload.name);
    setWorkflowDescription(payload.description);
    setNodes(payload.nodes);
    setEdges(payload.edges);
    setSelectedNodeId(payload.nodes[0]?.id || null);
    setAutomationMode("advanced");
  };

  return (
    <PageShell wide>
      <div className="flex flex-col min-h-[calc(100vh-140px)] -mx-4 sm:-mx-6 -my-6 bg-white dark:bg-slate-950">
        {/* Top Navigation Bar with Back Button */}
        <div className="px-5 py-2.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard/agents"
              className="text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1.5 transition"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              <span>Back to AI Assistant</span>
            </Link>

            <span className="text-slate-300 dark:text-slate-700">|</span>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                AI Automations
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {automationMode === "advanced"
                  ? "Advanced Visual Workflow Builder"
                  : "Set up business automations in 4 simple steps"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/dashboard/agents/approvals"
              className="text-xs font-semibold px-2.5 py-1 rounded-md text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 transition"
            >
              Approvals
            </Link>
            <Link
              href="/dashboard/agents/runs"
              className="text-xs font-semibold px-2.5 py-1 rounded-md text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
            >
              Execution History
            </Link>
          </div>
        </div>

        {automationMode !== "advanced" ? (
          <div className="p-5 sm:p-6 space-y-6 max-w-6xl w-full mx-auto">
            <SimpleAutomationBuilder
              mode={automationMode}
              onModeChange={setAutomationMode}
              onSaveAutomation={handleSimpleSave}
              onActivateAndRun={handleSimpleActivateAndRun}
              onOpenInAdvanced={handleOpenInAdvanced}
              saving={saving}
              launching={launching}
            />

            {/* Existing Saved Automations & Workflows */}
            <div className="rounded-xl border border-border bg-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-foreground">Existing Automations</h3>
                  <p className="text-xs text-muted-foreground">
                    Your saved workflows and templates remain preserved and ready to run.
                  </p>
                </div>
                <Link
                  href="/dashboard/agents/history"
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  View Run History →
                </Link>
              </div>
              {loading ? (
                <p className="text-xs text-muted-foreground">Loading automations...</p>
              ) : workflows.length === 0 ? (
                <p className="text-xs text-muted-foreground">No saved automations yet.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {workflows.map((wf) => (
                    <div
                      key={wf.id}
                      className="rounded-lg border border-border bg-background p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-foreground truncate">{wf.name}</div>
                        <div className="text-[11px] text-muted-foreground truncate">
                          {wf.description || `${wf.nodes?.length || 0} steps`}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectWorkflow(wf.id);
                          setAutomationMode("advanced");
                        }}
                        className="shrink-0 px-2.5 py-1.5 rounded-md border border-border text-[11px] font-semibold hover:bg-muted"
                      >
                        Open
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="px-5 py-2 bg-indigo-50/70 dark:bg-indigo-950/30 border-b border-indigo-200 dark:border-indigo-900 flex items-center justify-between text-xs">
              <span className="font-medium text-indigo-900 dark:text-indigo-200">
                Advanced Workflow Builder (Visual Canvas)
              </span>
              <button
                type="button"
                onClick={() => setAutomationMode("templates")}
                className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-semibold hover:bg-indigo-100"
              >
                ← Switch to Simple 4-Step Builder
              </button>
            </div>
            {/* Workflow Toolbar */}
        <WorkflowToolbar
          workflowName={workflowName}
          workflowDescription={workflowDescription}
          onChangeName={setWorkflowName}
          onChangeDescription={setWorkflowDescription}
          workflowsList={workflows}
          selectedWorkflowId={currentWorkflowId}
          onSelectWorkflow={handleSelectWorkflow}
          onNewWorkflow={handleNewWorkflow}
          onAddNode={handleAddNode}
          onValidate={() => validateGraph(nodes, edges)}
          onSave={handleSaveWorkflow}
          onLaunch={() => setLaunchModalOpen(true)}
          validating={validating}
          saving={saving}
          launching={launching}
          validationResult={validationResult}
          budget={budget}
        />

        {/* Validation Errors Banner */}
        {validationResult && !validationResult.valid && (
          <div className="bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-900/50 px-5 py-2.5 flex items-center justify-between text-xs text-rose-800 dark:text-rose-200">
            <div className="flex items-center gap-2">
              <svg className="w-4 h-4 text-rose-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <span className="font-bold">Workflow DAG Validation Failed:</span>
              <span>{validationResult.errors.join("; ")}</span>
            </div>
            <span className="font-semibold text-rose-700 dark:text-rose-300">
              Execution blocked until cycles/depth resolved
            </span>
          </div>
        )}

        {/* Canvas & Inspector Main Area */}
        <div className="flex-1 flex overflow-hidden relative">
          <WorkflowCanvas
            nodes={nodes}
            edges={edges}
            validationResult={validationResult}
            selectedNodeId={selectedNodeId}
            onSelectNode={setSelectedNodeId}
            onUpdateNodePosition={handleUpdateNodePosition}
            onDeleteNode={handleDeleteNode}
          />

          {/* Node Inspector Drawer */}
          {selectedNode && (
            <NodeInspectorDrawer
              selectedNode={selectedNode}
              allNodes={nodes}
              edges={edges}
              onUpdateNode={handleUpdateNode}
              onUpdateDependencies={handleUpdateDependencies}
              onClose={() => setSelectedNodeId(null)}
            />
          )}
        </div>
          </>
        )}
      </div>

      {/* Launch Confirmation Modal */}
      {launchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Launch Multi-Agent Workflow
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Verify orchestration parameters and budget reservation
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLaunchModalOpen(false);
                  setLaunchedRun(null);
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-4">
              {launchedRun ? (
                <div className="space-y-4 text-center py-4">
                  <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center">
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      Workflow Dispatched Successfully!
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Root Operations Orchestrator has initiated topological staging.
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 text-left text-xs space-y-1.5 font-mono">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Run ID:</span>
                      <span className="font-bold text-slate-900 dark:text-white truncate max-w-[200px]">
                        {launchedRun.runId}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Workflow:</span>
                      <span className="text-slate-700 dark:text-slate-300">
                        {launchedRun.workflowName}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Reserved Budget:</span>
                      <span className="text-emerald-600 font-bold">
                        ₹{launchedRun.totalBudgetInr}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2 flex items-center justify-center gap-3">
                    <Link
                      href={`/dashboard/agents/runs/${launchedRun.runId}`}
                      className="px-4 py-2 text-xs font-bold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs transition"
                    >
                      View Live Execution Trace →
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setLaunchModalOpen(false);
                        setLaunchedRun(null);
                      }}
                      className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                    >
                      Close
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Workflow:</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {workflowName}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Agent Nodes:</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {nodes.length} Specialists
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Execution Stages:</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {validationResult?.stages?.length ?? 1} Stages (Topological Order)
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Estimated Budget Reservation:</span>
                        <span className="font-bold text-indigo-600 dark:text-indigo-400 font-mono">
                          ₹{validationResult?.estimatedBudgetInr ?? 0}
                        </span>
                      </div>
                    </div>

                    {/* Daily Budget Headroom Check */}
                    {budget && (
                      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
                        <div className="flex justify-between text-slate-500">
                          <span>Workspace Daily Limit:</span>
                          <span className="font-mono font-semibold">₹{budget.dailyLimitInr}</span>
                        </div>
                        <div className="flex justify-between text-slate-500">
                          <span>Spent Today:</span>
                          <span className="font-mono font-semibold">₹{budget.dailySpentInr}</span>
                        </div>
                        <div className="flex justify-between font-bold border-t border-slate-100 dark:border-slate-800 pt-1 text-slate-900 dark:text-white">
                          <span>Remaining Headroom:</span>
                          <span className="font-mono text-emerald-600">
                            ₹{Math.max(0, budget.dailyLimitInr - budget.dailySpentInr)}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Emergency Stop Warning */}
                    {budget?.isEmergencyStopActive && (
                      <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-800 dark:text-rose-200">
                        ⚠️ Emergency Stop is currently ACTIVE for this workspace. Workflow launch will be rejected by backend policy.
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setLaunchModalOpen(false)}
                      className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleLaunchWorkflow}
                      disabled={launching || budget?.isEmergencyStopActive || !validationResult?.valid}
                      className="px-4 py-2 text-xs font-bold rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white shadow-xs transition flex items-center gap-1.5"
                    >
                      {launching ? (
                        <>
                          <svg className="w-3.5 h-3.5 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                          </svg>
                          <span>Reserving Budget & Launching...</span>
                        </>
                      ) : (
                        <span>Confirm & Launch Workflow</span>
                      )}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}
