"use client";

import { useEffect, useState, useRef, use } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { api, API_BASE_URL } from "@/lib/api";
import type {
  AgentRunDetail,
  AgentStepItem,
  AgentApprovalItem,
  AgentRunTreeNode,
  OrchestrationTrace,
} from "@/types/agent";
import { StepJsonInspector } from "@/components/agents/StepJsonInspector";
import { AiFinalOutputCard } from "@/components/agents/AiFinalOutputCard";
import { DelegatedRunsTree } from "@/components/agents/DelegatedRunsTree";
import { OrchestrationProgressCard } from "@/components/agents/OrchestrationProgressCard";
import {
  getExecutionProgress,
  getFriendlyAgentInfo,
  getFriendlyApprovalDetails,
  getFriendlyErrorMessage,
  getFriendlyStatusLabel,
  getFriendlyStepLabel,
} from "@/components/agents/agent-ux-helpers";

export default function AgentLiveRunViewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const runId = resolvedParams.id;

  const { token, isAuthenticated } = useAuth();

  const [run, setRun] = useState<AgentRunDetail | null>(null);
  const [tree, setTree] = useState<AgentRunTreeNode | null>(null);
  const [orchestrationTrace, setOrchestrationTrace] = useState<OrchestrationTrace | null>(null);
  const [loading, setLoading] = useState(true);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);
  const [approvalAction, setApprovalAction] = useState<string | null>(null);

  const lastEventIdRef = useRef<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const fetchRun = async () => {
    if (!token) return;
    try {
      setLoading(true);
      const res = await api.getAgentRun(runId, token);
      if (res.success && res.data?.run) {
        setRun(res.data.run);
      } else {
        setStreamError(res.error || "Could not find this task.");
      }
    } catch (err: unknown) {
      setStreamError((err instanceof Error ? err.message : undefined) || "Could not load this task.");
    } finally {
      setLoading(false);
    }
  };

  const fetchTree = async () => {
    if (!token) return;
    try {
      const res = await api.getAgentRunTree(runId, token);
      if (res.success && res.data?.rootRun) {
        setTree(res.data.rootRun);
      }
    } catch {
      // Non-blocking
    }
  };

  const fetchTrace = async () => {
    if (!token) return;
    try {
      const res = await api.getOrchestrationTrace(runId, token);
      if (res.data?.trace) {
        setOrchestrationTrace(res.data.trace);
      }
    } catch {
      // Non-blocking
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      fetchRun();
      fetchTree();
      fetchTrace();
    }
  }, [isAuthenticated, runId]);

  useEffect(() => {
    if (!isAuthenticated || !run) return;
    if (run.status !== "QUEUED" && run.status !== "RUNNING") return;
    const timer = setInterval(() => {
      fetchRun();
    }, 3000);
    return () => clearInterval(timer);
  }, [isAuthenticated, run?.status, runId]);

  useEffect(() => {
    if (!token || !runId) return;

    let cancelled = false;

    const connectSSE = async () => {
      if (cancelled) return;

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        setIsStreaming(true);
        setIsReconnecting(false);

        const url = `${API_BASE_URL}/agents/runs/${runId}/stream`;
        const headers: Record<string, string> = {
          Authorization: `Bearer ${token}`,
          Accept: "text/event-stream",
        };

        if (lastEventIdRef.current) {
          headers["Last-Event-ID"] = lastEventIdRef.current;
        }

        const response = await fetch(url, {
          headers,
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`SSE HTTP error ${response.status}`);
        }

        const reader = response.body?.getReader();
        if (!reader) return;

        const decoder = new TextDecoder();
        let buffer = "";

        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const chunks = buffer.split("\n\n");
          buffer = chunks.pop() || "";

          for (const chunk of chunks) {
            const lines = chunk.split("\n");
            let eventData = "";
            let eventId = "";

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed || trimmed.startsWith(":")) continue;
              if (trimmed.startsWith("id: ")) {
                eventId = trimmed.slice(4).trim();
              } else if (trimmed.startsWith("data: ")) {
                eventData = trimmed.slice(6).trim();
              }
            }

            if (eventId) {
              lastEventIdRef.current = eventId;
            }

            if (eventData) {
              try {
                const parsed = JSON.parse(eventData);
                handleStreamEvent(parsed);
              } catch {
                // ignore malformed SSE chunk
              }
            }
          }
        }
      } catch (err: unknown) {
        if (!cancelled && !(err instanceof Error && err.name === "AbortError")) {
          setIsStreaming(false);
          setIsReconnecting(true);
          reconnectTimeoutRef.current = setTimeout(() => {
            if (!cancelled) {
              connectSSE();
            }
          }, 3000);
        }
      } finally {
        if (!cancelled && !isReconnecting) {
          setIsStreaming(false);
        }
      }
    };

    connectSSE();

    return () => {
      cancelled = true;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
    };
  }, [token, runId]);

  const handleStreamEvent = (event: {
    type: string;
    data?: {
      run?: Partial<AgentRunDetail>;
      steps?: AgentStepItem[];
      approvals?: AgentApprovalItem[];
      runStatus?: AgentRunDetail["status"];
      currentStepNum?: number;
      stepId?: string;
      stepNumber?: number;
      stepType?: AgentStepItem["stepType"];
      summary?: string;
      toolName?: string;
      toolInput?: Record<string, unknown>;
      timestamp?: string;
      toolOutput?: Record<string, unknown>;
      errorMessage?: string;
      latencyMs?: number;
      tokensUsed?: number;
      externalCostInr?: number;
    };
  }) => {
    const data = event.data;
    if (event.type === "INITIAL_STATE" && data?.run) {
      setRun((prev) => ({
        ...(prev as AgentRunDetail),
        ...data.run,
        steps: data.steps || [],
        approvals: data.approvals || [],
      }));
    } else if (event.type === "REPLAY_SYNC" && data?.steps) {
      setRun((prev) => {
        if (!prev) return prev;
        const existingStepNums = new Set(prev.steps.map((s) => s.stepNumber));
        const merged = [...prev.steps];
        for (const s of data.steps!) {
          if (!existingStepNums.has(s.stepNumber)) {
            merged.push(s);
          }
        }
        merged.sort((a, b) => a.stepNumber - b.stepNumber);
        return {
          ...prev,
          status: data.runStatus || prev.status,
          currentStepNum: data.currentStepNum || prev.currentStepNum,
          steps: merged,
        };
      });
    } else if (event.type === "STEP_STARTED" && data) {
      const stepNum = data.stepNumber ?? 0;
      setRun((prev) => {
        if (!prev) return prev;
        const newStep: AgentStepItem = {
          id: data.stepId || `step-${Date.now()}`,
          stepNumber: stepNum,
          stepType: data.stepType || "TOOL_EXECUTION",
          status: "RUNNING",
          summary: data.summary || `Working on step ${stepNum}...`,
          toolName: data.toolName,
          toolInput: data.toolInput,
          createdAt: data.timestamp || new Date().toISOString(),
        };
        const filtered = prev.steps.filter((s) => s.stepNumber !== stepNum);
        return {
          ...prev,
          status: "RUNNING",
          currentStepNum: stepNum,
          steps: [...filtered, newStep].sort((a, b) => a.stepNumber - b.stepNumber),
        };
      });
    } else if ((event.type === "STEP_COMPLETED" || event.type === "STEP_FAILED") && data) {
      setRun((prev) => {
        if (!prev) return prev;
        const updatedSteps = prev.steps.map((s) => {
          if (s.stepNumber === data.stepNumber) {
            return {
              ...s,
              status: event.type === "STEP_COMPLETED" ? ("COMPLETED" as const) : ("FAILED" as const),
              summary: data.summary || s.summary,
              toolOutput: data.toolOutput,
              errorMessage: data.errorMessage,
              latencyMs: data.latencyMs,
              tokensUsed: data.tokensUsed,
            };
          }
          return s;
        });
        return {
          ...prev,
          steps: updatedSteps,
          spentBudgetInr: (prev.spentBudgetInr || 0) + (data.externalCostInr || 0),
        };
      });
    } else if (event.type === "APPROVAL_REQUESTED") {
      setRun((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          status: "WAITING_FOR_APPROVAL",
        };
      });
      fetchRun();
    } else if (
      event.type === "RUN_COMPLETED" ||
      event.type === "RUN_FAILED" ||
      event.type === "RUN_PAUSED" ||
      event.type === "RUN_CANCELLED"
    ) {
      fetchRun();
      fetchTree();
    }
  };

  const handlePause = async () => {
    if (!token) return;
    setActionLoading(true);
    setActionMessage(null);
    try {
      const res = await api.pauseAgentRun(runId, token);
      if (res.success) {
        setActionMessage("Task paused.");
      }
      fetchRun();
    } finally {
      setActionLoading(false);
    }
  };

  const handleResume = async () => {
    if (!token) return;
    setActionLoading(true);
    setActionMessage(null);
    try {
      const res = await api.resumeAgentRun(runId, token);
      if (res.success) {
        setActionMessage("Task resumed.");
      }
      fetchRun();
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancel = async () => {
    if (!token) return;
    setActionLoading(true);
    try {
      const res = await api.cancelAgentRun(runId, "Stopped by user", token);
      if (res.success) {
        setActionMessage("Task stopped.");
      }
      fetchRun();
      fetchTree();
    } finally {
      setActionLoading(false);
    }
  };

  const handleRetry = async () => {
    if (!token) return;
    setActionLoading(true);
    try {
      const res = await api.retryAgentRun(runId, token);
      if (res.success) {
        setActionMessage("Retrying your task now...");
      }
      fetchRun();
      fetchTree();
    } finally {
      setActionLoading(false);
    }
  };

  const handleRespondApproval = async (
    approvalId: string,
    nonce: string,
    decision: "APPROVED" | "REJECTED"
  ) => {
    if (!token) return;
    setApprovalAction(approvalId);
    try {
      const res = await api.respondAgentApproval(
        approvalId,
        {
          decision,
          challengeNonce: nonce,
          rejectedReason: decision === "REJECTED" ? "Rejected by founder" : undefined,
        },
        token
      );
      if (res.success) {
        setActionMessage(
          decision === "APPROVED"
            ? "Approved! Your assistant is continuing the task."
            : "Request rejected. No changes or spending were made."
        );
        fetchRun();
      }
    } finally {
      setApprovalAction(null);
    }
  };

  if (loading && !run) {
    return (
      <div className="min-h-screen bg-white text-slate-900 p-8 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-7 h-7 border-2 border-slate-900 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-500">Loading your task...</p>
        </div>
      </div>
    );
  }

  if (!run) {
    return (
      <div className="min-h-screen bg-white text-slate-900 p-8">
        <div className="max-w-lg mx-auto text-center space-y-4 pt-12">
          <h2 className="text-lg font-semibold text-slate-900">Task Not Found</h2>
          <p className="text-sm text-slate-500">
            {streamError || "We couldn't find this task in your workspace."}
          </p>
          <Link
            href="/dashboard/agents"
            className="inline-block px-4 py-2 bg-slate-900 rounded-lg text-xs font-semibold text-white"
          >
            ← Back to AI Assistants
          </Link>
        </div>
      </div>
    );
  }

  const friendlyAgent = getFriendlyAgentInfo(run.agentType);
  const progress = getExecutionProgress(run);
  const friendlyStatus = getFriendlyStatusLabel(run.status);
  const pendingApprovals = run.approvals.filter((a) => a.status === "PENDING");
  const isActive = run.status === "RUNNING" || run.status === "QUEUED";

  return (
    <div className="min-h-screen bg-white text-slate-900 p-4 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Top Navigation & Task Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Link href="/dashboard/agents" className="hover:text-slate-900">
                AI Assistants
              </Link>
              <span>/</span>
              <span>{friendlyAgent.displayName}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight leading-snug">
              {run.goal}
            </h1>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${friendlyStatus.tone === "emerald"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : friendlyStatus.tone === "amber"
                    ? "bg-amber-50 text-amber-800 border-amber-200"
                    : friendlyStatus.tone === "rose"
                      ? "bg-rose-50 text-rose-700 border-rose-200"
                      : friendlyStatus.tone === "blue"
                        ? "bg-blue-50 text-blue-700 border-blue-200"
                        : "bg-slate-100 text-slate-700 border-slate-200"
                  }`}
              >
                {isActive && <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />}
                {friendlyStatus.label}
              </span>
              {isStreaming && isActive && (
                <span className="text-xs text-slate-400">Updating live</span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isActive && (
              <button
                type="button"
                onClick={handlePause}
                disabled={actionLoading}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition"
              >
                Pause
              </button>
            )}
            {run.status === "PAUSED" && (
              <button
                type="button"
                onClick={handleResume}
                disabled={actionLoading}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white transition"
              >
                Resume
              </button>
            )}
            {run.status === "FAILED" && (
              <button
                type="button"
                onClick={handleRetry}
                disabled={actionLoading}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white transition"
              >
                {actionLoading ? "Retrying..." : "Try Again"}
              </button>
            )}
            {(isActive || run.status === "WAITING_FOR_APPROVAL" || run.status === "PAUSED") && (
              <button
                type="button"
                onClick={handleCancel}
                disabled={actionLoading}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-rose-50 text-rose-600 transition"
              >
                Stop
              </button>
            )}
          </div>
        </div>

        {actionMessage && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 flex items-center justify-between">
            <span>{actionMessage}</span>
            <button
              type="button"
              onClick={() => setActionMessage(null)}
              className="text-slate-400 hover:text-slate-700"
            >
              ✕
            </button>
          </div>
        )}

        {/* Simple Progress Card */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-6 space-y-4">
          <div>
            <div className="text-sm font-semibold text-slate-900">{progress.headline}</div>
            <p className="text-xs text-slate-600 mt-0.5">{progress.subtext}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
            {progress.stages.map((stage) => (
              <div
                key={stage.key}
                className={`rounded-xl border px-3.5 py-2.5 flex items-center gap-2.5 text-xs ${stage.state === "done"
                  ? "bg-white border-emerald-200 text-slate-900"
                  : stage.state === "active"
                    ? "bg-white border-slate-900 text-slate-900 font-semibold shadow-2xs"
                    : stage.state === "error"
                      ? "bg-rose-50 border-rose-200 text-rose-700 font-medium"
                      : "bg-slate-100/70 border-slate-200 text-slate-400"
                  }`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${stage.state === "done"
                    ? "bg-emerald-500"
                    : stage.state === "active"
                      ? "bg-slate-900 animate-pulse"
                      : stage.state === "error"
                        ? "bg-rose-500"
                        : "bg-slate-300"
                    }`}
                />
                <span>{stage.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Plain-Language Error Card */}
        {run.status === "FAILED" && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-rose-900">
                We couldn&apos;t finish this task automatically
              </h3>
              <p className="text-xs text-rose-800 leading-relaxed">
                {getFriendlyErrorMessage(run.failureReason)}
              </p>
            </div>
            <button
              type="button"
              onClick={handleRetry}
              disabled={actionLoading}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white shrink-0 transition"
            >
              {actionLoading ? "Retrying..." : "Try Again"}
            </button>
          </div>
        )}

        {/* Founder Approval Card */}
        {pendingApprovals.length > 0 && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-800">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                <span>Waiting for your approval</span>
              </div>
              <h3 className="text-base font-semibold text-slate-900">
                Confirm this action before your assistant continues
              </h3>
            </div>

            {pendingApprovals.map((appr) => {
              const friendly = getFriendlyApprovalDetails(appr);
              return (
                <div
                  key={appr.id}
                  className="rounded-xl border border-amber-200 bg-white p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-slate-900">
                      {friendly.actionTitle}
                    </div>
                    <span
                      className={`self-start px-2.5 py-1 rounded-full text-xs font-semibold border ${
                        friendly.isMockSimulation
                          ? "bg-blue-50 text-blue-700 border-blue-200"
                          : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {friendly.spendTypeLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                      <div className="text-[11px] font-semibold uppercase text-slate-500">
                        Proposed Cost
                      </div>
                      <div className="text-xs font-semibold text-slate-900 mt-0.5">
                        {friendly.proposedCostLabel}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                      <div className="text-[11px] font-semibold uppercase text-slate-500">
                        Actual Cost
                      </div>
                      <div className="text-xs font-semibold text-slate-900 mt-0.5">
                        {friendly.actualCostLabel}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                      <div className="text-[11px] font-semibold uppercase text-slate-500">
                        Approval Status
                      </div>
                      <div className="text-xs font-semibold text-slate-900 mt-0.5">
                        {friendly.statusLabel}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                      <div className="text-[11px] font-semibold uppercase text-slate-500">
                        Purpose
                      </div>
                      <p className="text-xs text-slate-800 mt-1 leading-relaxed">
                        {friendly.purpose}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                      <div className="text-[11px] font-semibold uppercase text-slate-500">
                        Business Impact
                      </div>
                      <p className="text-xs text-slate-800 mt-1 leading-relaxed">
                        {friendly.businessImpact}
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    <span className="font-medium text-slate-800">Why Founder Approval is required:</span>{" "}
                    {friendly.whyRequired}
                  </p>

                  <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => handleRespondApproval(appr.id, appr.challengeNonce, "REJECTED")}
                      disabled={approvalAction === appr.id}
                      className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRespondApproval(appr.id, appr.challengeNonce, "APPROVED")}
                      disabled={approvalAction === appr.id}
                      className="px-5 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white transition"
                    >
                      {approvalAction === appr.id ? "Approving..." : "Approve & Continue"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Mission Team & Consolidated Business Report (for Multi-Agent DAG Workflows) */}
        {Boolean((run.inputParams as Record<string, unknown> | null)?.isWorkflowOrchestration) && (() => {
          const inp = (run.inputParams as Record<string, unknown>) || {};
          const nodes = Array.isArray(inp.nodes) ? (inp.nodes as Array<{ id: string; agentType: string; label: string }>) : [];
          const dagState = (inp.dagState as { nodeStates?: Record<string, string>; nodeRunIds?: Record<string, string>; completedNodeIds?: string[]; failedNodeIds?: string[] }) || {};
          const outRes = (run.outputResult as Record<string, unknown>) || {};
          const consolidated = outRes.consolidatedReport as {
            missionTitle?: string;
            executiveSummary?: string;
            metrics?: { totalAgents?: number; completedAgents?: number; failedAgents?: number; toolsExecutedCount?: number; tasksCreatedCount?: number; draftsPreparedCount?: number };
            agentSummaries?: Array<{ nodeId: string; label: string; agentType: string; childRunId: string | null; status: string; summary: string; error?: string | null; toolsExecuted?: Array<{ toolName: string; status: string; executionMode?: string | null; summary: string }> }>;
            externalDependencies?: string[];
          } | undefined;
          const childMap = new Map((tree?.childRuns || []).map((c) => [c.id, c]));

          return (
            <div className="rounded-2xl border border-indigo-200 bg-white p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
                    Multi-Agent Mission Progress
                  </div>
                  <h3 className="text-base font-semibold text-slate-900">
                    {String(inp.workflowName || run.goal)}
                  </h3>
                </div>
                <div className="text-xs font-medium text-slate-600">
                  {dagState.completedNodeIds?.length || 0} / {nodes.length} specialists completed
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {nodes.map((node) => {
                  const nodeStatus = dagState.nodeStates?.[node.id] || "PENDING";
                  const childId = dagState.nodeRunIds?.[node.id];
                  const childRun = childId ? childMap.get(childId) : undefined;
                  const summaryObj = consolidated?.agentSummaries?.find((a) => a.nodeId === node.id);
                  const tools = summaryObj?.toolsExecuted || (childRun?.steps || []).filter((s) => Boolean(s.toolName)).map((s) => ({
                    toolName: s.toolName || "",
                    status: s.status,
                    executionMode: null as string | null,
                    summary: s.summary,
                  }));

                  return (
                    <div key={node.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">{node.label}</div>
                          <div className="text-[11px] font-mono text-slate-500">{node.agentType}</div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          nodeStatus === "COMPLETED"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : nodeStatus === "FAILED" || nodeStatus === "CANCELLED"
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : nodeStatus === "WAITING_FOR_APPROVAL"
                                ? "bg-amber-50 text-amber-800 border-amber-200"
                                : "bg-slate-100 text-slate-700 border-slate-200"
                        }`}>
                          {nodeStatus}
                        </span>
                      </div>

                      {tools.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {tools.map((t, idx) => (
                            <span key={idx} className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono text-slate-700">
                              {t.toolName}{t.executionMode ? ` [${t.executionMode}]` : ""} ({t.status})
                            </span>
                          ))}
                        </div>
                      )}

                      {summaryObj?.summary && (
                        <p className="text-xs text-slate-700 leading-relaxed line-clamp-3">{summaryObj.summary}</p>
                      )}
                      {summaryObj?.error && (
                        <p className="text-xs text-rose-700 font-medium">{summaryObj.error}</p>
                      )}
                      {childId && (
                        <Link href={`/dashboard/agents/runs/${childId}`} className="inline-block text-[11px] font-medium text-indigo-600 hover:underline">
                          Inspect specialist run →
                        </Link>
                      )}
                    </div>
                  );
                })}
              </div>

              {consolidated && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2.5">
                  <div className="text-xs font-semibold text-emerald-900 uppercase tracking-wider">
                    Consolidated Business Report
                  </div>
                  <p className="text-sm text-slate-900 font-medium">{consolidated.executiveSummary}</p>
                  {consolidated.metrics && (
                    <div className="flex flex-wrap gap-3 text-xs text-slate-700">
                      <span>Tools executed: <strong>{consolidated.metrics.toolsExecutedCount ?? 0}</strong></span>
                      <span>CRM tasks created: <strong>{consolidated.metrics.tasksCreatedCount ?? 0}</strong></span>
                      <span>Drafts prepared: <strong>{consolidated.metrics.draftsPreparedCount ?? 0}</strong></span>
                    </div>
                  )}
                  {Array.isArray(consolidated.externalDependencies) && consolidated.externalDependencies.length > 0 && (
                    <ul className="list-disc list-inside text-[11px] text-slate-600 space-y-0.5 pt-1 border-t border-emerald-200/70">
                      {consolidated.externalDependencies.map((dep, i) => (
                        <li key={i}>{dep}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Final Results Card */}
        {(run.status === "COMPLETED" || run.status === "FAILED") && Boolean(run.outputResult) && (
          <AiFinalOutputCard
            data={run.outputResult}
            goal={run.goal}
            agentType={run.agentType}
            status={run.status}
            failureReason={run.failureReason}
            canViewTechnicalDetails={true}
          />
        )}

        {/* Collapsed Technical Details (Optional for Power Users) */}
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <button
            type="button"
            onClick={() => setShowTechnicalDetails((v) => !v)}
            className="w-full px-5 py-3.5 flex items-center justify-between text-xs font-medium text-slate-600 hover:bg-slate-50 transition"
          >
            <span>Technical Details ({run.steps.length} execution steps)</span>
            <span>{showTechnicalDetails ? "Hide" : "Show"}</span>
          </button>

          {showTechnicalDetails && (
            <div className="p-5 border-t border-slate-200 bg-slate-50 space-y-4">
              {orchestrationTrace && (
                <OrchestrationProgressCard trace={orchestrationTrace} onRefresh={fetchTrace} />
              )}

              <DelegatedRunsTree
                currentRunId={run.id}
                tree={tree}
                parentRunId={run.parentRunId}
                delegationDepth={run.delegationDepth}
              />

              <div className="space-y-2.5">
                {run.steps.map((step) => (
                  <div
                    key={step.id || step.stepNumber}
                    className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800">
                        Step {step.stepNumber}: {getFriendlyStepLabel(step)}
                      </span>
                      <span className="text-slate-500">{step.status}</span>
                    </div>
                    {Boolean(step.toolInput) && (
                      <StepJsonInspector
                        label="Tool Input"
                        data={step.toolInput}
                        variant="input"
                        initialExpanded={false}
                      />
                    )}
                    {Boolean(step.toolOutput) && (
                      <StepJsonInspector
                        label="Tool Output"
                        data={step.toolOutput}
                        variant="output"
                        initialExpanded={false}
                      />
                    )}
                    {Boolean(step.errorMessage) && (
                      <StepJsonInspector
                        label="Error Message"
                        data={step.errorMessage}
                        variant="error"
                        initialExpanded={false}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
