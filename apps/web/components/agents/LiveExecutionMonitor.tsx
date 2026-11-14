"use client";

import { useState } from "react";
import Link from "next/link";
import { ResponsiveModal } from "@/components/ui/PageShell";
import type { AgentRunListItem, AgentRunStatus } from "@/types/agent";

interface LiveExecutionMonitorProps {
  runs: AgentRunListItem[];
  loading: boolean;
  onRefresh: () => void;
  onOpenRunTree: (id: string) => void;
  onPause: (id: string) => Promise<void>;
  onResume: (id: string) => Promise<void>;
  onCancel: (id: string, reason?: string) => Promise<void>;
}

export function LiveExecutionMonitor({
  runs,
  loading,
  onRefresh,
  onOpenRunTree,
  onPause,
  onResume,
  onCancel,
}: LiveExecutionMonitorProps) {
  const [filterTab, setFilterTab] = useState<string>("ALL");
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);

  // Cancellation modal state
  const [cancellingRun, setCancellingRun] = useState<AgentRunListItem | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const filteredRuns = runs.filter((run) => {
    if (filterTab === "ALL") return true;
    if (filterTab === "ACTIVE") {
      return run.status === "RUNNING" || run.status === "QUEUED";
    }
    if (filterTab === "WAITING") {
      return run.status === "WAITING_FOR_APPROVAL";
    }
    if (filterTab === "PAUSED") {
      return run.status === "PAUSED";
    }
    if (filterTab === "COMPLETED") {
      return run.status === "COMPLETED";
    }
    if (filterTab === "FAILED") {
      return run.status === "FAILED" || run.status === "KILLED" || (run.status as string) === "CANCELLED";
    }
    return true;
  });

  const handlePause = async (id: string) => {
    setActionInProgress(id);
    try {
      await onPause(id);
    } finally {
      setActionInProgress(null);
    }
  };

  const handleResume = async (id: string) => {
    setActionInProgress(id);
    try {
      await onResume(id);
    } finally {
      setActionInProgress(null);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancellingRun) return;
    setActionInProgress(cancellingRun.id);
    try {
      await onCancel(cancellingRun.id, cancelReason.trim() || "Terminated by founder via Command Center");
      setCancellingRun(null);
      setCancelReason("");
    } finally {
      setActionInProgress(null);
    }
  };

  const renderStatusBadge = (status: AgentRunStatus | string) => {
    switch (status) {
      case "RUNNING":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse mr-1.5" />
            Running
          </span>
        );
      case "QUEUED":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
            Queued
          </span>
        );
      case "WAITING_FOR_APPROVAL":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping mr-1.5" />
            Needs Approval
          </span>
        );
      case "PAUSED":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border border-slate-300 dark:border-slate-700">
            Paused
          </span>
        );
      case "COMPLETED":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            Completed
          </span>
        );
      case "FAILED":
      case "KILLED":
      case "CANCELLED":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
            {status}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs overflow-hidden">
      {/* Top Bar with Filter Tabs */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-blue-600 animate-pulse" />
          <h3 className="font-bold text-sm text-slate-900 dark:text-white">
            Live Autonomous Execution Monitor
          </h3>
          <span className="text-xs text-slate-500 font-medium">({runs.length} total)</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "ALL", label: "All Runs" },
            { id: "ACTIVE", label: "Active" },
            { id: "WAITING", label: "Needs Approval" },
            { id: "PAUSED", label: "Paused" },
            { id: "COMPLETED", label: "Completed" },
            { id: "FAILED", label: "Failed / Stopped" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition ${
                filterTab === tab.id
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
              }`}
            >
              {tab.label}
            </button>
          ))}
          <button
            type="button"
            onClick={onRefresh}
            className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            title="Refresh runs"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </button>
        </div>
      </div>

      {/* Runs Table */}
      <div className="overflow-x-auto">
        {loading && runs.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500 flex flex-col items-center justify-center gap-2">
            <svg className="w-5 h-5 animate-spin text-blue-600" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
            </svg>
            <span>Synchronizing live execution states...</span>
          </div>
        ) : filteredRuns.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500 dark:text-slate-400">
            No execution runs found matching this filter.
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 uppercase tracking-wider font-semibold border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-5 py-3.5">Goal / Agent Type</th>
                <th className="px-5 py-3.5">Delegation Level</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Progress</th>
                <th className="px-5 py-3.5">Budget Spend</th>
                <th className="px-5 py-3.5">Initiated</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
              {filteredRuns.map((run) => {
                const depth = run.delegationDepth ?? 0;
                const isProcessing = actionInProgress === run.id;
                const isInterruptible =
                  run.status === "RUNNING" ||
                  run.status === "QUEUED" ||
                  run.status === "WAITING_FOR_APPROVAL" ||
                  run.status === "PAUSED";

                return (
                  <tr key={run.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition">
                    <td className="px-5 py-3.5 max-w-xs">
                      <div className="font-semibold text-slate-900 dark:text-white truncate" title={run.goal}>
                        {run.goal}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 font-mono">
                        {run.agentType}
                      </div>
                    </td>

                    <td className="px-5 py-3.5 whitespace-nowrap">
                      {depth === 0 ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          Root (Depth 0)
                        </span>
                      ) : depth === 1 ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300">
                          Specialist (Depth 1)
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-purple-100 text-purple-700 dark:bg-purple-900/60 dark:text-purple-300">
                          Sub-Specialist (Depth 2)
                        </span>
                      )}
                      {run.parentRunId && (
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Parent: #{run.parentRunId.substring(0, 6)}
                        </div>
                      )}
                    </td>

                    <td className="px-5 py-3.5 whitespace-nowrap">
                      {renderStatusBadge(run.status)}
                    </td>

                    <td className="px-5 py-3.5 whitespace-nowrap text-slate-600 dark:text-slate-400 font-medium">
                      Step {run.currentStepNum} / {run.maxSteps}
                      <span className="text-[10px] text-slate-400 block font-normal">
                        {run.stepCount} steps logged
                      </span>
                    </td>

                    <td className="px-5 py-3.5 whitespace-nowrap font-medium text-slate-800 dark:text-slate-200">
                      ₹{run.spentBudgetInr} / ₹{run.maxBudgetInr}
                    </td>

                    <td className="px-5 py-3.5 whitespace-nowrap text-slate-500 text-[11px]">
                      {new Date(run.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </td>

                    <td className="px-5 py-3.5 whitespace-nowrap text-right">
                      <div className="flex items-center justify-end gap-2">
                        {/* Tree Button */}
                        <button
                          type="button"
                          onClick={() => onOpenRunTree(run.id)}
                          className="px-2 py-1 rounded text-[11px] font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
                          title="View Run Tree"
                        >
                          Tree
                        </button>

                        {/* Pause / Resume Controls */}
                        {run.status === "RUNNING" && (
                          <button
                            type="button"
                            onClick={() => handlePause(run.id)}
                            disabled={isProcessing}
                            className="px-2 py-1 rounded text-[11px] font-medium bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/60 dark:text-amber-300 transition disabled:opacity-50"
                          >
                            Pause
                          </button>
                        )}
                        {run.status === "PAUSED" && (
                          <button
                            type="button"
                            onClick={() => handleResume(run.id)}
                            disabled={isProcessing}
                            className="px-2 py-1 rounded text-[11px] font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300 transition disabled:opacity-50"
                          >
                            Resume
                          </button>
                        )}

                        {/* Cancel Button */}
                        {isInterruptible && (
                          <button
                            type="button"
                            onClick={() => setCancellingRun(run)}
                            disabled={isProcessing}
                            className="px-2 py-1 rounded text-[11px] font-medium bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-300 transition disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        )}

                        {/* Live Stream Page Link */}
                        <Link
                          href={`/dashboard/agents/runs/${run.id}`}
                          className="px-2.5 py-1 rounded text-[11px] font-semibold bg-blue-600 hover:bg-blue-500 text-white shadow-2xs transition"
                        >
                          Live Trace →
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Cancel Confirmation Dialog */}
      {cancellingRun && (
        <ResponsiveModal
          open={!!cancellingRun}
          onClose={() => setCancellingRun(null)}
          title="Cancel Autonomous Run & Cascade to Children?"
          size="md"
          footer={
            <div className="flex w-full justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setCancellingRun(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                Keep Running
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                disabled={actionInProgress === cancellingRun.id}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white shadow-sm"
              >
                {actionInProgress === cancellingRun.id ? "Cancelling..." : "Confirm Cancellation"}
              </button>
            </div>
          }
        >
          <div className="space-y-3 py-2 text-sm">
            <p className="text-slate-600 dark:text-slate-300">
              Are you sure you want to cancel this agent run? If this run has active child specialist runs, all active descendants up to depth 2 will also be safely cancelled in cascade.
            </p>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800 text-xs">
              <span className="font-semibold block text-slate-900 dark:text-white">Run Goal:</span>
              <span className="text-slate-600 dark:text-slate-300">{cancellingRun.goal}</span>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-500 mb-1">
                Reason (Optional)
              </label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Changed priorities, incorrect prompt"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </ResponsiveModal>
      )}
    </div>
  );
}
