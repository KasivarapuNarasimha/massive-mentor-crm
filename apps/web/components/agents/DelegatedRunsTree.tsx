"use client";

import Link from "next/link";
import type { AgentRunTreeNode } from "@/types/agent";

interface DelegatedRunsTreeProps {
  currentRunId: string;
  tree: AgentRunTreeNode | null;
  parentRunId?: string | null;
  delegationDepth?: number;
}

export function DelegatedRunsTree({
  currentRunId,
  tree,
  parentRunId,
  delegationDepth = 0,
}: DelegatedRunsTreeProps) {
  if (!tree && !parentRunId) {
    return null;
  }

  // Count total child runs
  const countDescendants = (node: AgentRunTreeNode): number => {
    let count = node.childRuns?.length || 0;
    if (node.childRuns) {
      for (const child of node.childRuns) {
        count += countDescendants(child);
      }
    }
    return count;
  };

  const totalDescendants = tree ? countDescendants(tree) : 0;
  if (!parentRunId && totalDescendants === 0) {
    return null;
  }

  const renderNode = (node: AgentRunTreeNode, depth = 0) => {
    const isCurrent = node.id === currentRunId;
    const hasChildren = Boolean(node.childRuns && node.childRuns.length > 0);

    const statusBadge: Record<string, string> = {
      QUEUED: "bg-slate-700/60 text-slate-300 border-slate-600",
      RUNNING: "bg-indigo-500/10 text-indigo-400 border-indigo-500/20",
      WAITING_FOR_APPROVAL: "bg-amber-500/10 text-amber-400 border-amber-500/20",
      PAUSED: "bg-sky-500/10 text-sky-400 border-sky-500/20",
      COMPLETED: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
      FAILED: "bg-rose-500/10 text-rose-400 border-rose-500/20",
      CANCELLED: "bg-zinc-700/60 text-zinc-400 border-zinc-600",
      KILLED: "bg-rose-900/40 text-rose-300 border-rose-800",
    };

    const currentBadgeClass = statusBadge[node.status] || "bg-slate-700 text-slate-300";

    return (
      <div key={node.id} className="relative">
        <div
          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border transition ${
            isCurrent
              ? "bg-indigo-950/40 border-indigo-500/50 ring-1 ring-indigo-500/30"
              : "bg-slate-800/40 border-slate-800 hover:border-slate-700"
          }`}
          style={{ marginLeft: `${depth * 24}px` }}
        >
          <div className="flex items-center gap-3 min-w-0">
            {depth > 0 && (
              <span className="text-slate-500 font-mono text-xs select-none">
                ↳
              </span>
            )}
            <div className="w-7 h-7 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
              <span className="text-xs font-mono font-bold text-slate-300">
                D{node.delegationDepth ?? depth}
              </span>
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-semibold text-white">
                  {node.agentType}
                </span>
                <span className={`px-2 py-0.2 rounded-full text-[10px] font-semibold border ${currentBadgeClass}`}>
                  {node.status}
                </span>
                {isCurrent && (
                  <span className="px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-300 text-[9px] uppercase font-bold tracking-wider">
                    Current Run
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-300 truncate max-w-md mt-0.5">
                {node.goal}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
            <span className="text-xs font-mono text-emerald-400">
              ₹{Number(node.spentBudgetInr || 0).toFixed(0)} <span className="text-slate-500 text-[10px]">/ ₹{Number(node.maxBudgetInr || 0).toFixed(0)}</span>
            </span>

            {!isCurrent ? (
              <Link
                href={`/dashboard/agents/runs/${node.id}`}
                className="px-2.5 py-1 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition flex items-center gap-1"
              >
                <span>Drill down</span>
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </Link>
            ) : (
              <span className="text-xs text-slate-500 italic">Inspecting</span>
            )}
          </div>
        </div>

        {hasChildren && (
          <div className="space-y-2 mt-2">
            {node.childRuns.map((child: AgentRunTreeNode) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
            </svg>
          </div>
          <div>
            <h3 className="text-sm font-bold text-white tracking-tight">
              Multi-Agent Delegation Hierarchy
            </h3>
            <p className="text-xs text-slate-400">
              Parent-child execution tree (Depth limit: 2, strict tenant & budget isolation)
            </p>
          </div>
        </div>

        {parentRunId && (
          <Link
            href={`/dashboard/agents/runs/${parentRunId}`}
            className="px-3 py-1 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-slate-700 transition flex items-center gap-1"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            <span>Return to Parent Run</span>
          </Link>
        )}
      </div>

      <div className="space-y-2 pt-1">
        {tree && renderNode(tree)}
      </div>
    </div>
  );
}
