"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import type { AgentRunListItem, AgentRunStatus, AgentType } from "@/types/agent";

export default function AgentRunsHistoryPage() {
  const { token, isAuthenticated } = useAuth();

  const [runs, setRuns] = useState<AgentRunListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [typeFilter, setTypeFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [page, setPage] = useState(1);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);

  const fetchRuns = useCallback(async () => {
    if (!token) return;
    try {
      setLoading(true);
      const res = await api.listAgentRuns(
        {
          status: statusFilter || undefined,
          agentType: typeFilter || undefined,
          page,
          limit: 15,
        },
        token
      );
      if (res.success && res.data) {
        setRuns(res.data.runs || []);
        setTotal(res.data.pagination?.total || 0);
      }
    } catch (err) {
      console.error("Failed to load runs:", err);
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter, typeFilter, page]);

  useEffect(() => {
    if (isAuthenticated) {
      fetchRuns();
    }
  }, [isAuthenticated, fetchRuns]);

  const handlePause = async (id: string) => {
    if (!token) return;
    setActionInProgress(id);
    try {
      const res = await api.pauseAgentRun(id, token);
      if (res.success) fetchRuns();
    } finally {
      setActionInProgress(null);
    }
  };

  const handleResume = async (id: string) => {
    if (!token) return;
    setActionInProgress(id);
    try {
      const res = await api.resumeAgentRun(id, token);
      if (res.success) fetchRuns();
    } finally {
      setActionInProgress(null);
    }
  };

  const handleCancel = async (id: string) => {
    if (!token) return;
    if (!confirm("Are you sure you want to cancel this agent run?")) return;
    setActionInProgress(id);
    try {
      const res = await api.cancelAgentRun(id, "Cancelled by user via dashboard", token);
      if (res.success) fetchRuns();
    } finally {
      setActionInProgress(null);
    }
  };

  const handleRetry = async (id: string) => {
    if (!token) return;
    setActionInProgress(id);
    try {
      const res = await api.retryAgentRun(id, token);
      if (res.success) fetchRuns();
    } finally {
      setActionInProgress(null);
    }
  };

  const visibleRuns = runs.filter((r) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return r.goal.toLowerCase().includes(q) || r.agentType.toLowerCase().includes(q);
  });

  return (
    <div className="min-h-screen bg-white text-slate-900 p-6 sm:p-8 space-y-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
              <Link href="/dashboard/agents" className="hover:text-slate-900">
                AI Assistants
              </Link>
              <span>/</span>
              <span className="text-slate-900 font-medium">Tasks &amp; Execution History</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Tasks &amp; Execution History</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Review all AI tasks, progress steps, spending, and outcomes. Click Inspect on any task to see full results or retry failed runs.
            </p>
          </div>

          <Link
            href="/dashboard/agents"
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white transition shrink-0 self-start sm:self-auto"
          >
            + Assign New Task
          </Link>
        </div>

        {/* Filters Bar */}
        <div className="flex flex-wrap items-center gap-3 bg-slate-50 border border-slate-200 p-4 rounded-xl">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by task goal or assistant..."
            className="w-full sm:w-64 bg-white border border-slate-200 text-slate-900 placeholder:text-slate-400 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:border-slate-400"
          />

          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span>Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="bg-white border border-slate-200 text-slate-800 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-slate-400"
            >
              <option value="">All Statuses</option>
              <option value="QUEUED">Queued</option>
              <option value="RUNNING">In Progress</option>
              <option value="WAITING_FOR_APPROVAL">Needs Approval</option>
              <option value="PAUSED">Paused</option>
              <option value="COMPLETED">Completed</option>
              <option value="FAILED">Needs Attention</option>
              <option value="CANCELLED">Stopped</option>
            </select>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span>Assistant:</span>
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="bg-white border border-slate-200 text-slate-800 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-slate-400"
            >
              <option value="">All Assistants</option>
              <option value="MARKETING_AGENT">Marketing Assistant</option>
              <option value="SALES_AGENT">Sales Assistant</option>
              <option value="OPERATIONS_AGENT">Operations Assistant</option>
              <option value="SUPPORT_AGENT">Support Assistant</option>
            </select>
          </div>

          <div className="ml-auto text-xs text-slate-500">
            Showing <span className="font-semibold text-slate-900">{visibleRuns.length}</span> of{" "}
            <span className="font-semibold text-slate-900">{total}</span> tasks
          </div>
        </div>

        {/* Runs Table */}
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
          {loading ? (
            <div className="p-12 text-center text-sm text-slate-500">Loading execution history...</div>
          ) : visibleRuns.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <div className="text-sm font-semibold text-slate-900">No AI tasks match these filters</div>
              <p className="text-xs text-slate-500">
                Try clearing your search or filters, or assign a new task from the AI Assistants directory.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3.5 font-semibold">Task &amp; Assistant</th>
                    <th className="px-5 py-3.5 font-semibold">Status</th>
                    <th className="px-5 py-3.5 font-semibold">Progress</th>
                    <th className="px-5 py-3.5 font-semibold">Spend (₹)</th>
                    <th className="px-5 py-3.5 font-semibold">Started</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {visibleRuns.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70 transition">
                      <td className="px-5 py-4 max-w-sm">
                        <Link
                          href={`/dashboard/agents/runs/${r.id}`}
                          className="font-semibold text-slate-900 hover:underline transition block truncate"
                        >
                          {r.goal}
                        </Link>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs text-slate-500">{r.agentType}</span>
                        </div>
                        {r.failureReason && (
                          <div className="mt-1 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded px-2 py-0.5 truncate max-w-sm">
                            Issue: {r.failureReason}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                            r.status === "RUNNING"
                              ? "bg-blue-50 text-blue-700 border-blue-200"
                              : r.status === "WAITING_FOR_APPROVAL"
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : r.status === "COMPLETED"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : r.status === "FAILED"
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : r.status === "PAUSED"
                              ? "bg-sky-50 text-sky-700 border-sky-200"
                              : "bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                        >
                          {r.status === "RUNNING" && (
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse mr-1.5" />
                          )}
                          {r.status}
                        </span>
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap text-xs text-slate-700">
                        Step {r.currentStepNum} / {r.maxSteps}
                        <span className="text-slate-400 ml-1">({r.stepCount} logs)</span>
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap text-xs text-slate-900 font-medium">
                        ₹{r.spentBudgetInr} <span className="text-slate-400 font-normal">/ ₹{r.maxBudgetInr}</span>
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap text-xs text-slate-500">
                        <div>{new Date(r.createdAt).toLocaleDateString()}</div>
                        <div className="text-slate-400 text-[10px]">
                          {new Date(r.createdAt).toLocaleTimeString()}
                        </div>
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap text-right space-x-1.5">
                        <Link
                          href={`/dashboard/agents/runs/${r.id}`}
                          className="text-xs px-2.5 py-1 rounded-md bg-white hover:bg-slate-50 text-slate-700 font-medium inline-block border border-slate-200"
                        >
                          Inspect
                        </Link>

                        {(r.status === "RUNNING" || r.status === "QUEUED") && (
                          <button
                            onClick={() => handlePause(r.id)}
                            disabled={actionInProgress === r.id}
                            className="text-xs px-2.5 py-1 rounded-md border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 font-medium"
                          >
                            Pause
                          </button>
                        )}

                        {r.status === "PAUSED" && (
                          <button
                            onClick={() => handleResume(r.id)}
                            disabled={actionInProgress === r.id}
                            className="text-xs px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-medium"
                          >
                            Resume
                          </button>
                        )}

                        {r.status === "FAILED" && (
                          <button
                            onClick={() => handleRetry(r.id)}
                            disabled={actionInProgress === r.id}
                            className="text-xs px-2.5 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 font-medium"
                          >
                            Retry
                          </button>
                        )}

                        {(r.status === "RUNNING" || r.status === "QUEUED" || r.status === "WAITING_FOR_APPROVAL" || r.status === "PAUSED") && (
                          <button
                            onClick={() => handleCancel(r.id)}
                            disabled={actionInProgress === r.id}
                            className="text-xs px-2.5 py-1 rounded-md border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 font-medium"
                          >
                            Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
