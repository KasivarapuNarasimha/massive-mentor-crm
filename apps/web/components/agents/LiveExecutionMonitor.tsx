"use client";

import { useState } from "react";
import Link from "next/link";
import { ResponsiveModal } from "@/components/ui/PageShell";
import type { AgentRunListItem } from "@/types/agent";
import { getFriendlyAgentInfo, getFriendlyStatusLabel } from "./agent-ux-helpers";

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
  onPause,
  onResume,
  onCancel,
}: LiveExecutionMonitorProps) {
  const [filterTab, setFilterTab] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);
  const [cancellingRun, setCancellingRun] = useState<AgentRunListItem | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const filteredRuns = runs.filter((run) => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const friendlyAgent = getFriendlyAgentInfo(run.agentType).displayName.toLowerCase();
      const matchesGoal = run.goal.toLowerCase().includes(q);
      const matchesAgent = friendlyAgent.includes(q) || run.agentType.toLowerCase().includes(q);
      if (!matchesGoal && !matchesAgent) return false;
    }
    if (filterTab === "ALL") return true;
    if (filterTab === "ACTIVE") return run.status === "RUNNING" || run.status === "QUEUED";
    if (filterTab === "WAITING") return run.status === "WAITING_FOR_APPROVAL";
    if (filterTab === "PAUSED") return run.status === "PAUSED";
    if (filterTab === "COMPLETED") return run.status === "COMPLETED";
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
      await onCancel(cancellingRun.id, cancelReason.trim() || "Stopped by user");
      setCancellingRun(null);
      setCancelReason("");
    } finally {
      setActionInProgress(null);
    }
  };

  const renderStatusBadge = (status: string) => {
    const friendly = getFriendlyStatusLabel(status);
    const toneClasses: Record<typeof friendly.tone, string> = {
      blue: "bg-blue-50 text-blue-700 border-blue-200",
      amber: "bg-amber-50 text-amber-800 border-amber-200",
      emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
      rose: "bg-rose-50 text-rose-700 border-rose-200",
      slate: "bg-slate-100 text-slate-700 border-slate-200",
    };

    return (
      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${toneClasses[friendly.tone]}`}>
        {(status === "RUNNING" || status === "WAITING_FOR_APPROVAL") && (
          <span
            className={`w-1.5 h-1.5 rounded-full mr-1.5 ${
              status === "RUNNING" ? "bg-blue-500 animate-pulse" : "bg-amber-500 animate-pulse"
            }`}
          />
        )}
        {friendly.label}
      </span>
    );
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-semibold text-sm text-slate-900">
              Task Monitor
            </h3>
            <span className="text-xs text-slate-500">({filteredRuns.length} of {runs.length})</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Track assigned tasks, check progress, or pause/stop active runs.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search tasks or agents..."
            className="w-full sm:w-52 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
          />
          <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "ALL", label: "All" },
            { id: "ACTIVE", label: "In Progress" },
            { id: "WAITING", label: "Needs Approval" },
            { id: "COMPLETED", label: "Completed" },
            { id: "FAILED", label: "Needs Attention" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition ${
                filterTab === tab.id
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
          <button
            type="button"
            onClick={onRefresh}
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition"
            title="Refresh tasks"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </button>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        {loading && runs.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            Loading your AI tasks...
          </div>
        ) : filteredRuns.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No tasks match this filter yet.
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Task</th>
                <th className="px-5 py-3">Assistant</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Started</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredRuns.map((run) => {
                const friendlyAgent = getFriendlyAgentInfo(run.agentType);
                const isProcessing = actionInProgress === run.id;
                const isInterruptible =
                  run.status === "RUNNING" ||
                  run.status === "QUEUED" ||
                  run.status === "WAITING_FOR_APPROVAL" ||
                  run.status === "PAUSED";

                return (
                  <tr key={run.id} className="hover:bg-slate-50/70 transition">
                    <td className="px-5 py-3.5 max-w-md">
                      <Link
                        href={`/dashboard/agents/runs/${run.id}`}
                        className="font-medium text-slate-900 hover:underline line-clamp-1"
                        title={run.goal}
                      >
                        {run.goal}
                      </Link>
                    </td>

                    <td className="px-5 py-3.5 whitespace-nowrap text-slate-600">
                      {friendlyAgent.displayName}
                    </td>

                    <td className="px-5 py-3.5 whitespace-nowrap">
                      {renderStatusBadge(run.status)}
                    </td>

                    <td className="px-5 py-3.5 whitespace-nowrap text-slate-500">
                      {new Date(run.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </td>

                    <td className="px-5 py-3.5 whitespace-nowrap text-right">
                      <div className="flex items-center justify-end gap-2">
                        {run.status === "RUNNING" && (
                          <button
                            type="button"
                            onClick={() => handlePause(run.id)}
                            disabled={isProcessing}
                            className="px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition disabled:opacity-50"
                          >
                            Pause
                          </button>
                        )}
                        {run.status === "PAUSED" && (
                          <button
                            type="button"
                            onClick={() => handleResume(run.id)}
                            disabled={isProcessing}
                            className="px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition disabled:opacity-50"
                          >
                            Resume
                          </button>
                        )}
                        {isInterruptible && (
                          <button
                            type="button"
                            onClick={() => setCancellingRun(run)}
                            disabled={isProcessing}
                            className="px-2.5 py-1 rounded-md text-xs font-medium text-rose-600 hover:bg-rose-50 transition disabled:opacity-50"
                          >
                            Stop
                          </button>
                        )}
                        <Link
                          href={`/dashboard/agents/runs/${run.id}`}
                          className="px-3 py-1 rounded-md text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white transition"
                        >
                          Open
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

      {cancellingRun && (
        <ResponsiveModal
          open={!!cancellingRun}
          onClose={() => setCancellingRun(null)}
          title="Stop this task?"
          size="md"
          footer={
            <div className="flex w-full justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setCancellingRun(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              >
                Keep Running
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                disabled={actionInProgress === cancellingRun.id}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white"
              >
                {actionInProgress === cancellingRun.id ? "Stopping..." : "Stop Task"}
              </button>
            </div>
          }
        >
          <div className="space-y-3 py-2 text-sm bg-white text-slate-900">
            <p className="text-slate-600 text-xs leading-relaxed">
              Stopping this task will halt any work in progress. Completed steps are saved safely.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reason (Optional)
              </label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g., Changed priorities"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
          </div>
        </ResponsiveModal>
      )}
    </div>
  );
}
