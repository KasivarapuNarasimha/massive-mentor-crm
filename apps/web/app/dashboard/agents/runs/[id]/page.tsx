"use client";

import { useEffect, useState, useRef, use, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api, API_BASE_URL } from "@/lib/api";
import type { AgentRunDetail, AgentStepItem, AgentApprovalItem, AgentRunTreeNode, OrchestrationTrace } from "@/types/agent";
import { StepJsonInspector } from "@/components/agents/StepJsonInspector";
import { DelegatedRunsTree } from "@/components/agents/DelegatedRunsTree";
import { OrchestrationProgressCard } from "@/components/agents/OrchestrationProgressCard";

export default function AgentLiveRunViewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const runId = resolvedParams.id;

  const { token, isAuthenticated } = useAuth();
  const router = useRouter();

  const [run, setRun] = useState<AgentRunDetail | null>(null);
  const [tree, setTree] = useState<AgentRunTreeNode | null>(null);
  const [orchestrationTrace, setOrchestrationTrace] = useState<OrchestrationTrace | null>(null);
  const [loading, setLoading] = useState(true);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  // Modals & Confirmation states
  const [showRetryConfirm, setShowRetryConfirm] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [approvalAction, setApprovalAction] = useState<string | null>(null);

  // Step filter state
  const [stepFilter, setStepFilter] = useState<"ALL" | "TOOLS_ONLY" | "FAILED_ONLY">("ALL");

  // SSE tracking
  const lastEventIdRef = useRef<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Fetch initial run data
  const fetchRun = async () => {
    if (!token) return;
    try {
      setLoading(true);
      const res = await api.getAgentRun(runId, token);
      if (res.success && res.data?.run) {
        setRun(res.data.run);
      } else {
        setStreamError(res.error || "Failed to find agent run");
      }
    } catch (err: unknown) {
      setStreamError((err instanceof Error ? err.message : undefined) || "Failed to load agent run");
    } finally {
      setLoading(false);
    }
  };

  // Fetch delegation tree if run has subtasks or parent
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

  // Fetch autonomous orchestration trace if run was dispatched via D.5 engine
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

  // Connect SSE Stream with Last-Event-ID support and automatic reconnection
  useEffect(() => {
    if (!token || !runId) return;

    let cancelled = false;

    const connectSSE = async () => {
      if (cancelled) return;

      // Abort previous controller if any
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
              if (!trimmed || trimmed.startsWith(":")) continue; // ping/comment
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
              } catch (e) {
                console.error("Failed to parse SSE JSON:", e);
              }
            }
          }
        }
      } catch (err: unknown) {
        if (!cancelled && !(err instanceof Error && err.name === "AbortError")) {
          console.warn("Agent stream interrupted, scheduling reconnection:", err);
          setIsStreaming(false);
          setIsReconnecting(true);

          // Attempt reconnection after 3 seconds with Last-Event-ID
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
      // Replay missed steps upon reconnection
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
          summary: data.summary || `Executing step ${stepNum}...`,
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

  // Execution controls
  const handlePause = async () => {
    if (!token) return;
    setActionLoading(true);
    setActionMessage(null);
    try {
      const res = await api.pauseAgentRun(runId, token);
      if (res.success) {
        setActionMessage("Run execution successfully paused.");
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
        setActionMessage("Run execution resumed.");
      }
      fetchRun();
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!token) return;
    setActionLoading(true);
    setShowCancelConfirm(false);
    try {
      const res = await api.cancelAgentRun(runId, "Cancelled by user from execution trace viewer", token);
      if (res.success) {
        setActionMessage("Run successfully cancelled.");
      }
      fetchRun();
      fetchTree();
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmRetry = async () => {
    if (!token) return;
    setActionLoading(true);
    setShowRetryConfirm(false);
    try {
      const res = await api.retryAgentRun(runId, token);
      if (res.success) {
        setActionMessage("Run re-queued for execution. Resuming live trace...");
      }
      fetchRun();
      fetchTree();
    } finally {
      setActionLoading(false);
    }
  };

  const handleRespondApproval = async (approvalId: string, nonce: string, decision: "APPROVED" | "REJECTED") => {
    if (!token) return;
    setApprovalAction(approvalId);
    try {
      const res = await api.respondAgentApproval(
        approvalId,
        {
          decision,
          challengeNonce: nonce,
          rejectedReason: decision === "REJECTED" ? "Rejected by founder from trace viewer" : undefined,
        },
        token
      );
      if (res.success) {
        setActionMessage(`Action ${decision === "APPROVED" ? "approved" : "rejected"}.`);
        fetchRun();
      }
    } finally {
      setApprovalAction(null);
    }
  };

  // Metrics computation
  const totalTokens = useMemo(() => {
    if (!run?.steps) return 0;
    return run.steps.reduce((sum, s) => sum + (s.tokensUsed || 0), 0);
  }, [run?.steps]);

  const totalDurationMs = useMemo(() => {
    if (!run) return 0;
    const start = new Date(run.createdAt).getTime();
    const end = run.completedAt ? new Date(run.completedAt).getTime() : Date.now();
    return Math.max(0, end - start);
  }, [run]);

  const formatDuration = (ms: number) => {
    if (ms < 1000) return `${ms}ms`;
    const sec = (ms / 1000).toFixed(1);
    if (ms < 60_000) return `${sec}s`;
    const min = Math.floor(ms / 60_000);
    const remSec = Math.floor((ms % 60_000) / 1000);
    return `${min}m ${remSec}s`;
  };

  const filteredSteps = useMemo(() => {
    if (!run?.steps) return [];
    if (stepFilter === "TOOLS_ONLY") {
      return run.steps.filter((s) => Boolean(s.toolName));
    }
    if (stepFilter === "FAILED_ONLY") {
      return run.steps.filter((s) => s.status === "FAILED");
    }
    return run.steps;
  }, [run?.steps, stepFilter]);

  if (loading && !run) {
    return (
      <div className="min-h-screen bg-slate-900 text-slate-100 p-8 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-400">Connecting to agent runtime trace stream...</p>
        </div>
      </div>
    );
  }

  if (!run) {
    return (
      <div className="min-h-screen bg-slate-900 text-slate-100 p-8">
        <div className="max-w-lg mx-auto text-center space-y-4">
          <h2 className="text-xl font-bold text-white">Agent Run Not Found</h2>
          <p className="text-sm text-slate-400">
            {streamError || "The requested run could not be found or access is restricted by tenant boundaries."}
          </p>
          <Link
            href="/dashboard/agents"
            className="inline-block px-4 py-2 bg-indigo-600 rounded-lg text-xs font-semibold text-white"
          >
            ← Return to Workforce Command Center
          </Link>
        </div>
      </div>
    );
  }

  const pendingApprovals = run.approvals.filter((a) => a.status === "PENDING");
  const budgetPercent = Math.min(100, Math.round(((run.spentBudgetInr || 0) / (run.maxBudgetInr || 1)) * 100));

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 p-6 sm:p-8 space-y-6">
      {/* Top Breadcrumb & Controls Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
            <Link href="/dashboard/agents" className="hover:text-slate-200">
              Workforce Command Center
            </Link>
            <span>/</span>
            <span className="text-slate-200 font-mono">{run.id.slice(0, 16)}</span>
            {run.delegationDepth !== undefined && run.delegationDepth > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 text-[10px] font-bold">
                Delegation Depth {run.delegationDepth}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">{run.goal}</h1>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                run.status === "RUNNING"
                  ? "bg-indigo-500/10 text-indigo-400 border border-indigo-500/20"
                  : run.status === "WAITING_FOR_APPROVAL"
                  ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                  : run.status === "COMPLETED"
                  ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                  : run.status === "FAILED"
                  ? "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                  : run.status === "PAUSED"
                  ? "bg-sky-500/10 text-sky-400 border border-sky-500/20"
                  : "bg-slate-700/50 text-slate-300 border border-slate-700"
              }`}
            >
              {run.status === "RUNNING" && (
                <span className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse mr-1.5" />
              )}
              {run.status}
            </span>

            {/* SSE Stream Status Indicator */}
            {isStreaming ? (
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                Live Stream Active
              </span>
            ) : isReconnecting ? (
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                Reconnecting Stream...
              </span>
            ) : (
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700 flex items-center gap-1.5">
                Stream Disconnected
              </span>
            )}
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {(run.status === "RUNNING" || run.status === "QUEUED") && (
            <button
              onClick={handlePause}
              disabled={actionLoading}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 transition flex items-center gap-1.5"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 9v6m4-6v6" />
              </svg>
              <span>Pause Run</span>
            </button>
          )}

          {run.status === "PAUSED" && (
            <button
              onClick={handleResume}
              disabled={actionLoading}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 transition flex items-center gap-1.5"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
              </svg>
              <span>Resume Execution</span>
            </button>
          )}

          {run.status === "FAILED" && (
            <button
              onClick={() => setShowRetryConfirm(true)}
              disabled={actionLoading}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white shadow transition flex items-center gap-1.5"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              <span>Safe Retry</span>
            </button>
          )}

          {(run.status === "RUNNING" ||
            run.status === "QUEUED" ||
            run.status === "WAITING_FOR_APPROVAL" ||
            run.status === "PAUSED") && (
            <button
              onClick={() => setShowCancelConfirm(true)}
              disabled={actionLoading}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 transition flex items-center gap-1.5"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
              <span>Cancel Run</span>
            </button>
          )}

          <button
            onClick={() => {
              fetchRun();
              fetchTree();
              fetchTrace();
            }}
            disabled={actionLoading}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
            title="Refresh run snapshot"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </button>
        </div>
      </div>

      {/* Action Notification Toast */}
      {actionMessage && (
        <div className="p-3 rounded-xl bg-indigo-950/60 border border-indigo-500/30 text-xs text-indigo-200 flex items-center justify-between">
          <span>{actionMessage}</span>
          <button
            onClick={() => setActionMessage(null)}
            className="text-slate-400 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}

      {/* Metric Counters & Budget Bar */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-800/40 p-4">
          <div className="text-xs text-slate-400">Agent Specialist</div>
          <div className="text-base font-semibold text-white mt-1 font-mono">{run.agentType}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            Depth: {run.delegationDepth ?? 0}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-800/40 p-4">
          <div className="text-xs text-slate-400">Step Progress</div>
          <div className="text-base font-semibold text-white mt-1">
            {run.currentStepNum} / {run.maxSteps}
          </div>
          <div className="w-full bg-slate-700 h-1.5 rounded-full mt-2 overflow-hidden">
            <div
              className="bg-indigo-500 h-full rounded-full transition-all"
              style={{
                width: `${Math.min(100, Math.round((run.currentStepNum / (run.maxSteps || 1)) * 100))}%`,
              }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-800/40 p-4">
          <div className="text-xs text-slate-400">Tokens & Inference</div>
          <div className="text-base font-semibold text-purple-300 mt-1">
            {totalTokens.toLocaleString()} <span className="text-xs text-slate-400 font-normal">tokens</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            Duration: {formatDuration(totalDurationMs)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-800/40 p-4">
          <div className="text-xs text-slate-400">Budget Usage</div>
          <div className="text-base font-semibold text-emerald-400 mt-1">
            ₹{run.spentBudgetInr} <span className="text-slate-500 text-xs font-normal">/ max ₹{run.maxBudgetInr}</span>
          </div>
          <div className="w-full bg-slate-700 h-1.5 rounded-full mt-2 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                budgetPercent > 90 ? "bg-rose-500" : budgetPercent > 70 ? "bg-amber-500" : "bg-emerald-500"
              }`}
              style={{ width: `${budgetPercent}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-800/40 p-4">
          <div className="text-xs text-slate-400">Guardrails & Safety</div>
          <div className="text-base font-semibold text-slate-200 mt-1">
            {run.killSwitchTriggered ? (
              <span className="text-rose-400 font-bold">HALTED BY EMERGENCY STOP</span>
            ) : (
              <span className="text-emerald-400 flex items-center gap-1.5">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
                Active
              </span>
            )}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            Started: {new Date(run.createdAt).toLocaleTimeString()}
          </div>
        </div>
      </div>

      {/* Milestone D.5 Autonomous Orchestration Engine Progress Card */}
      {orchestrationTrace && (
        <OrchestrationProgressCard trace={orchestrationTrace} onRefresh={fetchTrace} />
      )}

      {/* Failure Banner Alert */}
      {run.status === "FAILED" && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-6 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <div>
                <h3 className="text-base font-bold text-rose-300">Agent Execution Encountered a Failure</h3>
                <p className="text-xs text-rose-200/80 mt-0.5">
                  Execution stopped safely at Step {run.currentStepNum}. Existing completed steps have been preserved in state.
                </p>
              </div>
            </div>

            <button
              onClick={() => setShowRetryConfirm(true)}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white shadow-lg transition"
            >
              Trigger Safe Retry
            </button>
          </div>

          {run.failureReason && (
            <div className="p-3 rounded-xl bg-slate-950 border border-rose-900/60 font-mono text-xs text-rose-300">
              <span className="text-rose-500 uppercase text-[10px] block font-bold mb-1">Failure Reason:</span>
              {run.failureReason}
            </div>
          )}
        </div>
      )}

      {/* Pending Approval Banner Card */}
      {pendingApprovals.length > 0 && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-950/30 p-6 space-y-4">
          <div className="flex items-center gap-3">
            <span className="w-3 h-3 rounded-full bg-amber-400 animate-ping" />
            <h3 className="text-lg font-bold text-amber-300">Founder Authorization Required</h3>
          </div>
          <p className="text-sm text-slate-300">
            The agent paused execution at Step {pendingApprovals[0].stepNumber}. High-risk actions require explicit human review.
          </p>

          {pendingApprovals.map((appr) => (
            <div
              key={appr.id}
              className="rounded-xl border border-amber-500/30 bg-slate-900/80 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">
                    {appr.actionName}
                  </span>
                  <span className="text-xs text-slate-400 font-semibold">
                    Proposed Cost: ₹{appr.proposedCostInr}
                  </span>
                </div>
                <div className="text-sm text-white font-medium mt-1.5">{appr.actionSummary}</div>
                <div className="text-xs text-slate-500 mt-1">
                  Expires: {new Date(appr.expiresAt).toLocaleTimeString()}
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <button
                  onClick={() => handleRespondApproval(appr.id, appr.challengeNonce, "REJECTED")}
                  disabled={approvalAction === appr.id}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 transition"
                >
                  Reject & Abort
                </button>
                <button
                  onClick={() => handleRespondApproval(appr.id, appr.challengeNonce, "APPROVED")}
                  disabled={approvalAction === appr.id}
                  className="px-5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg transition"
                >
                  {approvalAction === appr.id ? "Authorizing..." : "Approve & Resume"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Multi-Agent Delegation Tree (Parent-Child Hierarchy) */}
      <DelegatedRunsTree
        currentRunId={run.id}
        tree={tree}
        parentRunId={run.parentRunId}
        delegationDepth={run.delegationDepth}
      />

      {/* Final Output Card */}
      {run.status === "COMPLETED" && Boolean(run.outputResult) && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-6 space-y-3">
          <div className="flex items-center gap-2 text-emerald-400">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            <h3 className="font-bold text-lg text-emerald-300">Agent Task Completed Successfully</h3>
          </div>
          <StepJsonInspector
            label="Final Output"
            data={run.outputResult}
            variant="output"
            initialExpanded={true}
          />
        </div>
      )}

      {/* Execution Trace Timeline */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">Execution Trace Timeline</h2>
            <p className="text-xs text-slate-400">
              Live step-by-step trace stream ({filteredSteps.length} steps shown)
            </p>
          </div>

          <div className="flex items-center gap-1.5 p-1 rounded-lg bg-slate-800/60 border border-slate-700 text-xs">
            <button
              onClick={() => setStepFilter("ALL")}
              className={`px-2.5 py-1 rounded font-medium transition ${
                stepFilter === "ALL" ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              All Steps ({run.steps.length})
            </button>
            <button
              onClick={() => setStepFilter("TOOLS_ONLY")}
              className={`px-2.5 py-1 rounded font-medium transition ${
                stepFilter === "TOOLS_ONLY" ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              Tool Calls ({run.steps.filter((s) => Boolean(s.toolName)).length})
            </button>
            <button
              onClick={() => setStepFilter("FAILED_ONLY")}
              className={`px-2.5 py-1 rounded font-medium transition ${
                stepFilter === "FAILED_ONLY" ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              Failed ({run.steps.filter((s) => s.status === "FAILED").length})
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {filteredSteps.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-800/30 p-8 text-center text-sm text-slate-400">
              No matching steps found in this run trace.
            </div>
          ) : (
            filteredSteps.map((step) => {
              const isFailed = step.status === "FAILED";
              const isRunning = step.status === "RUNNING";
              const isCompleted = step.status === "COMPLETED";

              return (
                <div
                  key={step.id || step.stepNumber}
                  className={`rounded-xl border p-5 space-y-3 transition ${
                    isFailed
                      ? "border-rose-500/40 bg-rose-950/10"
                      : isRunning
                      ? "border-indigo-500/40 bg-indigo-950/10 ring-1 ring-indigo-500/20"
                      : "border-slate-800 bg-slate-800/30 hover:border-slate-700"
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center font-mono text-xs font-bold ${
                          isFailed
                            ? "bg-rose-500/20 text-rose-400 border border-rose-500/40"
                            : isRunning
                            ? "bg-indigo-500/20 text-indigo-400 border border-indigo-500/40"
                            : isCompleted
                            ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"
                            : "bg-slate-800 text-slate-400 border border-slate-700"
                        }`}
                      >
                        {step.stepNumber}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300">
                          {step.stepType}
                        </span>

                        {step.toolName && (
                          <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-200 font-semibold">
                            tool: {step.toolName}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-slate-400 self-end sm:self-center">
                      {step.createdAt && (
                        <span className="font-mono text-[11px] text-slate-500">
                          {new Date(step.createdAt).toLocaleTimeString()}
                        </span>
                      )}
                      {step.latencyMs !== null && step.latencyMs !== undefined && (
                        <span className="font-mono">{step.latencyMs}ms</span>
                      )}
                      {step.tokensUsed !== null && step.tokensUsed !== undefined && (
                        <span className="font-mono text-purple-400">{step.tokensUsed} tokens</span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                          isCompleted
                            ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                            : isRunning
                            ? "bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 animate-pulse"
                            : isFailed
                            ? "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                            : "bg-slate-700 text-slate-400"
                        }`}
                      >
                        {step.status}
                      </span>
                    </div>
                  </div>

                  {/* Step Summary */}
                  <div className="text-sm text-slate-200 leading-relaxed">{step.summary}</div>

                  {/* Expandable Tool Input & Output JSON Inspector */}
                  {(Boolean(step.toolInput) || Boolean(step.toolOutput) || Boolean(step.errorMessage)) && (
                    <div className="pt-2 space-y-2 border-t border-slate-800/80">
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
                          initialExpanded={true}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Retry Confirmation Modal */}
      {showRetryConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
              </div>
              <h3 className="text-base font-bold text-white">Confirm Safe Retry</h3>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Retrying will reset the run status to <span className="font-mono text-indigo-400 font-bold">QUEUED</span> and re-schedule it for worker polling. All <span className="font-semibold text-white">{run.steps.filter((s) => s.status === "COMPLETED").length} completed steps</span> will be preserved in state.
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowRetryConfirm(false)}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRetry}
                disabled={actionLoading}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg transition"
              >
                {actionLoading ? "Re-queuing..." : "Confirm & Resume"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Confirmation Modal */}
      {showCancelConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </div>
              <h3 className="text-base font-bold text-white">Cancel Agent Run</h3>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Are you sure you want to cancel this run? Active execution will halt, any pending child runs will cascade cancel, and budget reservations will be safely released.
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowCancelConfirm(false)}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
              >
                Dismiss
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                disabled={actionLoading}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white shadow-lg transition"
              >
                {actionLoading ? "Cancelling..." : "Confirm Cancellation"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
