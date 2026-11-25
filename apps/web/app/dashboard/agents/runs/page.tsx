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

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 p-6 sm:p-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
            <Link href="/dashboard/agents" className="hover:text-slate-200">
              Agent Control Center
            </Link>
            <span>/</span>
            <span className="text-slate-200">Execution History</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Agent Execution History</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Full durable log of autonomous runs, status checkpoints, financial consumption, and tool audits.
          </p>
        </div>

        <Link
          href="/dashboard/agents"
          className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition shrink-0"
        >
          + Launch New Agent
        </Link>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center gap-4 bg-slate-800/40 border border-slate-800 p-4 rounded-xl">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span>Status:</span>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="bg-slate-900 border border-slate-700 text-slate-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-indigo-500"
          >
            <option value="">All Statuses</option>
            <option value="QUEUED">QUEUED</option>
            <option value="RUNNING">RUNNING</option>
            <option value="WAITING_FOR_APPROVAL">WAITING_FOR_APPROVAL</option>
            <option value="PAUSED">PAUSED</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="FAILED">FAILED</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span>Agent Fleet:</span>
          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setPage(1);
            }}
            className="bg-slate-900 border border-slate-700 text-slate-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-indigo-500"
          >
            <option value="">All Agents</option>
            <option value="MARKETING_AGENT">Marketing Agent</option>
            <option value="SALES_AGENT">Sales Agent</option>
            <option value="OPERATIONS_AGENT">Operations Agent</option>
            <option value="SUPPORT_AGENT">Support Agent</option>
          </select>
        </div>

        <div className="ml-auto text-xs text-slate-400">
          Total Runs: <span className="font-semibold text-slate-200">{total}</span>
        </div>
      </div>

      {/* Runs Table */}
      <div className="rounded-xl border border-slate-800 bg-slate-800/30 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-sm text-slate-400">Loading history...</div>
        ) : runs.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-400">
            No agent runs match the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-800/60 text-xs uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-5 py-3.5 font-medium">Goal & Agent</th>
                  <th className="px-5 py-3.5 font-medium">Status</th>
                  <th className="px-5 py-3.5 font-medium">Steps</th>
                  <th className="px-5 py-3.5 font-medium">Spend (₹)</th>
                  <th className="px-5 py-3.5 font-medium">Created</th>
                  <th className="px-5 py-3.5 font-medium text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-300">
                {runs.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-800/40 transition">
                    <td className="px-5 py-4 max-w-sm">
                      <Link
                        href={`/dashboard/agents/runs/${r.id}`}
                        className="font-medium text-white hover:text-indigo-400 transition block truncate"
                      >
                        {r.goal}
                      </Link>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-xs text-slate-400 font-mono">{r.agentType}</span>
                        <span className="text-slate-600">•</span>
                        <span className="text-xs text-slate-500 font-mono truncate max-w-[120px]">
                          {r.id}
                        </span>
                      </div>
                      {r.failureReason && (
                        <div className="mt-1 text-xs text-rose-400 truncate max-w-sm">
                          Reason: {r.failureReason}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          r.status === "RUNNING"
                            ? "bg-indigo-500/10 text-indigo-400 border border-indigo-500/20"
                            : r.status === "WAITING_FOR_APPROVAL"
                            ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                            : r.status === "COMPLETED"
                            ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                            : r.status === "FAILED"
                            ? "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                            : r.status === "PAUSED"
                            ? "bg-sky-500/10 text-sky-400 border border-sky-500/20"
                            : "bg-slate-700/50 text-slate-300"
                        }`}
                      >
                        {r.status === "RUNNING" && (
                          <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse mr-1.5" />
                        )}
                        {r.status}
                      </span>
                    </td>
                    <td className="px-5 py-4 whitespace-nowrap text-xs text-slate-300">
                      Step {r.currentStepNum} / {r.maxSteps}
                      <span className="text-slate-500 ml-1">({r.stepCount} records)</span>
                    </td>
                    <td className="px-5 py-4 whitespace-nowrap text-xs text-slate-200">
                      ₹{r.spentBudgetInr} <span className="text-slate-500">/ ₹{r.maxBudgetInr}</span>
                    </td>
                    <td className="px-5 py-4 whitespace-nowrap text-xs text-slate-400">
                      <div>{new Date(r.createdAt).toLocaleDateString()}</div>
                      <div className="text-slate-500 text-[10px]">
                        {new Date(r.createdAt).toLocaleTimeString()}
                      </div>
                    </td>
                    <td className="px-5 py-4 whitespace-nowrap text-right space-x-2">
                      <Link
                        href={`/dashboard/agents/runs/${r.id}`}
                        className="text-xs px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium inline-block border border-slate-700"
                      >
                        Inspect
                      </Link>

                      {(r.status === "RUNNING" || r.status === "QUEUED") && (
                        <button
                          onClick={() => handlePause(r.id)}
                          disabled={actionInProgress === r.id}
                          className="text-xs px-2.5 py-1 rounded bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 font-medium"
                        >
                          Pause
                        </button>
                      )}

                      {r.status === "PAUSED" && (
                        <button
                          onClick={() => handleResume(r.id)}
                          disabled={actionInProgress === r.id}
                          className="text-xs px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 font-medium"
                        >
                          Resume
                        </button>
                      )}

                      {r.status === "FAILED" && (
                        <button
                          onClick={() => handleRetry(r.id)}
                          disabled={actionInProgress === r.id}
                          className="text-xs px-2.5 py-1 rounded bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/30 font-medium"
                        >
                          Retry
                        </button>
                      )}

                      {(r.status === "RUNNING" || r.status === "QUEUED" || r.status === "WAITING_FOR_APPROVAL" || r.status === "PAUSED") && (
                        <button
                          onClick={() => handleCancel(r.id)}
                          disabled={actionInProgress === r.id}
                          className="text-xs px-2.5 py-1 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 font-medium"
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
  );
}
