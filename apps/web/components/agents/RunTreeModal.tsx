"use client";

import { useEffect, useState } from "react";
import { ResponsiveModal } from "@/components/ui/PageShell";
import { api } from "@/lib/api";
import type { AgentRunTreeNode } from "@/types/agent";

interface RunTreeModalProps {
  runId: string | null;
  open: boolean;
  token: string | null;
  onClose: () => void;
  onViewTrace: (id: string) => void;
}

export function RunTreeModal({
  runId,
  open,
  token,
  onClose,
  onViewTrace,
}: RunTreeModalProps) {
  const [tree, setTree] = useState<AgentRunTreeNode | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !runId || !token) return;

    let cancelled = false;
    const fetchTree = async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await api.getAgentRunTree(runId, token);
        if (cancelled) return;
        if (res.success && res.data?.rootRun) {
          setTree(res.data.rootRun);
        } else {
          setError(res.error || "Failed to load run delegation tree");
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError((err instanceof Error ? err.message : undefined) || "Failed to fetch run delegation tree");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchTree();

    return () => {
      cancelled = true;
    };
  }, [open, runId, token]);

  if (!open) return null;

  const renderTreeNode = (node: AgentRunTreeNode, depth = 0) => {
    const isRoot = depth === 0;
    return (
      <div key={node.id} className="relative">
        <div
          className={`p-4 rounded-xl border transition ${
            isRoot
              ? "border-blue-300 dark:border-blue-700 bg-blue-50/40 dark:bg-blue-950/20 shadow-xs"
              : depth === 1
              ? "border-indigo-200 dark:border-indigo-800 bg-indigo-50/30 dark:bg-indigo-950/20 ml-6 sm:ml-8 border-l-4 border-l-indigo-500"
              : "border-purple-200 dark:border-purple-800 bg-purple-50/20 dark:bg-purple-950/20 ml-12 sm:ml-16 border-l-4 border-l-purple-500"
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-semibold tracking-wide uppercase ${
                  isRoot
                    ? "bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-300"
                    : depth === 1
                    ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300"
                    : "bg-purple-100 text-purple-700 dark:bg-purple-900/60 dark:text-purple-300"
                }`}
              >
                {isRoot ? "Root Orchestrator (Depth 0)" : depth === 1 ? "Specialist Run (Depth 1)" : "Sub-Specialist (Depth 2)"}
              </span>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                {node.agentType}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                  node.status === "RUNNING"
                    ? "bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/50 dark:text-blue-300"
                    : node.status === "WAITING_FOR_APPROVAL"
                    ? "bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300"
                    : node.status === "COMPLETED"
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300"
                    : node.status === "FAILED" || node.status === "KILLED"
                    ? "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {node.status === "RUNNING" && (
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse mr-1" />
                )}
                {node.status}
              </span>

              <button
                type="button"
                onClick={() => onViewTrace(node.id)}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium"
              >
                Inspect Trace →
              </button>
            </div>
          </div>

          <p className="mt-2 text-sm font-medium text-slate-900 dark:text-white">
            {node.goal}
          </p>

          <div className="mt-3 pt-2.5 border-t border-slate-200/60 dark:border-slate-800/60 flex flex-wrap gap-4 text-xs text-slate-500 dark:text-slate-400">
            <div>
              Step Progress: <span className="font-semibold text-slate-700 dark:text-slate-200">{node.currentStepNum} / {node.maxSteps}</span>
            </div>
            <div>
              Budget Spend: <span className="font-semibold text-slate-700 dark:text-slate-200">₹{node.spentBudgetInr} / ₹{node.maxBudgetInr}</span>
            </div>
            <div>
              Executed Steps: <span className="font-semibold text-slate-700 dark:text-slate-200">{node.steps?.length || 0}</span>
            </div>
            {node.childRuns?.length > 0 && (
              <div className="text-indigo-600 dark:text-indigo-400 font-medium">
                Delegated Children: {node.childRuns.length}
              </div>
            )}
          </div>
        </div>

        {/* Children Render */}
        {node.childRuns && node.childRuns.length > 0 && (
          <div className="mt-3 space-y-3 relative before:absolute before:left-3 sm:before:left-4 before:top-0 before:bottom-0 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
            {node.childRuns.map((child) => renderTreeNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title="Multi-Agent Run Hierarchy & Delegation Tree"
      size="landscape"
      footer={
        <div className="flex w-full justify-between items-center">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Max Delegation Depth: 2 levels
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
          >
            Close
          </button>
        </div>
      }
    >
      <div className="py-2">
        {loading ? (
          <div className="p-12 text-center text-sm text-slate-500 flex flex-col items-center justify-center gap-2">
            <svg className="w-5 h-5 animate-spin text-blue-600" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
            </svg>
            <span>Loading delegation hierarchy...</span>
          </div>
        ) : error ? (
          <div className="p-4 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        ) : tree ? (
          <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
            {renderTreeNode(tree)}
          </div>
        ) : (
          <div className="p-8 text-center text-sm text-slate-500">
            No delegation tree data available.
          </div>
        )}
      </div>
    </ResponsiveModal>
  );
}
