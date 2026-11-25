"use client";

import React from "react";
import type { WorkflowNode, AgentType } from "@/types/agent";

interface WorkflowNodeCardProps {
  node: WorkflowNode;
  stageIndex?: number;
  isSelected?: boolean;
  onSelect: (nodeId: string) => void;
  onDelete: (nodeId: string) => void;
  onMouseDown: (e: React.MouseEvent, nodeId: string) => void;
  executionStatus?: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "PAUSED";
}

const AGENT_CONFIGS: Record<
  AgentType,
  {
    name: string;
    badgeBg: string;
    badgeText: string;
    headerBg: string;
    accentBorder: string;
    icon: string;
  }
> = {
  OPERATIONS_AGENT: {
    name: "Operations Orchestrator",
    badgeBg: "bg-indigo-50 dark:bg-indigo-950/60",
    badgeText: "text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800",
    headerBg: "bg-indigo-50/50 dark:bg-indigo-950/20",
    accentBorder: "border-indigo-500",
    icon: "⚙️",
  },
  MARKETING_AGENT: {
    name: "Marketing Specialist",
    badgeBg: "bg-rose-50 dark:bg-rose-950/60",
    badgeText: "text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800",
    headerBg: "bg-rose-50/50 dark:bg-rose-950/20",
    accentBorder: "border-rose-500",
    icon: "📣",
  },
  SALES_AGENT: {
    name: "Sales Specialist",
    badgeBg: "bg-emerald-50 dark:bg-emerald-950/60",
    badgeText: "text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
    headerBg: "bg-emerald-50/50 dark:bg-emerald-950/20",
    accentBorder: "border-emerald-500",
    icon: "💼",
  },
  SUPPORT_AGENT: {
    name: "Support Specialist",
    badgeBg: "bg-amber-50 dark:bg-amber-950/60",
    badgeText: "text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800",
    headerBg: "bg-amber-50/50 dark:bg-amber-950/20",
    accentBorder: "border-amber-500",
    icon: "🎧",
  },
};

export function WorkflowNodeCard({
  node,
  stageIndex,
  isSelected,
  onSelect,
  onDelete,
  onMouseDown,
  executionStatus,
}: WorkflowNodeCardProps) {
  const config = AGENT_CONFIGS[node.agentType] || AGENT_CONFIGS.OPERATIONS_AGENT;

  return (
    <div
      style={{
        position: "absolute",
        left: `${node.position?.x ?? 50}px`,
        top: `${node.position?.y ?? 50}px`,
        width: "280px",
        userSelect: "none",
      }}
      className={`group rounded-xl border-2 bg-white dark:bg-slate-900 shadow-md transition-shadow cursor-grab active:cursor-grabbing ${
        isSelected
          ? `${config.accentBorder} ring-2 ring-indigo-400/30 shadow-lg`
          : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
      }`}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(node.id);
      }}
      onMouseDown={(e) => onMouseDown(e, node.id)}
    >
      {/* Node Header */}
      <div
        className={`px-3.5 py-2.5 rounded-t-[10px] border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between ${config.headerBg}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-base select-none">{config.icon}</span>
          <div className="min-w-0">
            <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">
              {node.label || config.name}
            </h4>
            <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">
              {config.name}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {stageIndex !== undefined && (
            <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
              Stage {stageIndex}
            </span>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(node.id);
            }}
            title="Remove agent step"
            className="p-1 rounded text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {/* Node Body */}
      <div className="p-3 space-y-2.5">
        <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
          {node.instructions || "No custom instructions defined."}
        </p>

        {/* Badges / Guardrails */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800/80">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-md bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
            <span>₹{node.allocatedBudgetInr}</span>
          </span>

          {node.requiresApproval ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
              <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
              Approval Gate
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px] font-medium text-slate-400">
              Autonomous
            </span>
          )}

          {executionStatus && (
            <span
              className={`ml-auto px-2 py-0.5 text-[10px] font-bold rounded-full ${
                executionStatus === "COMPLETED"
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                  : executionStatus === "RUNNING"
                  ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 animate-pulse"
                  : executionStatus === "FAILED"
                  ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                  : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
              }`}
            >
              {executionStatus}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
