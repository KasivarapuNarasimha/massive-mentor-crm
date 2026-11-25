"use client";

import React, { useState } from "react";
import Link from "next/link";
import type { OrchestrationTrace, ActionDecisionTier } from "@/types/agent";

interface OrchestrationProgressCardProps {
  trace: OrchestrationTrace | null;
  loading?: boolean;
  onRefresh?: () => void;
}

const DECISION_TIER_STYLES: Record<
  ActionDecisionTier,
  { bg: string; text: string; border: string; label: string; icon: string }
> = {
  RECOMMENDATION: {
    bg: "bg-blue-50 dark:bg-blue-950/60",
    text: "text-blue-700 dark:text-blue-300",
    border: "border-blue-200 dark:border-blue-800",
    label: "Recommendation Only",
    icon: "💡",
  },
  DRAFT: {
    bg: "bg-amber-50 dark:bg-amber-950/60",
    text: "text-amber-700 dark:text-amber-300",
    border: "border-amber-200 dark:border-amber-800",
    label: "Draft Prepared",
    icon: "📝",
  },
  SIMULATION: {
    bg: "bg-indigo-50 dark:bg-indigo-950/60",
    text: "text-indigo-700 dark:text-indigo-300",
    border: "border-indigo-200 dark:border-indigo-800",
    label: "Sandbox Simulation",
    icon: "🧪",
  },
  EXECUTE: {
    bg: "bg-emerald-50 dark:bg-emerald-950/60",
    text: "text-emerald-700 dark:text-emerald-300",
    border: "border-emerald-200 dark:border-emerald-800",
    label: "Live Execution",
    icon: "⚡",
  },
};

export function OrchestrationProgressCard({
  trace,
  loading,
  onRefresh,
}: OrchestrationProgressCardProps) {
  const [activeTab, setActiveTab] = useState<"stages" | "decisions" | "deliverables">("stages");
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm animate-pulse space-y-4">
        <div className="h-5 w-48 bg-slate-200 dark:bg-slate-800 rounded" />
        <div className="h-20 bg-slate-100 dark:bg-slate-800/50 rounded-xl" />
        <div className="h-32 bg-slate-100 dark:bg-slate-800/50 rounded-xl" />
      </div>
    );
  }

  if (!trace || !trace.plan) {
    return null; // Not an autonomous orchestration run
  }

  const plan = trace.plan;
  const latestDecision = trace.decisions.length > 0 ? trace.decisions[trace.decisions.length - 1] : null;
  const decisionStyle = latestDecision
    ? DECISION_TIER_STYLES[latestDecision.decisionTier] || DECISION_TIER_STYLES.RECOMMENDATION
    : DECISION_TIER_STYLES.RECOMMENDATION;

  const totalTasks = plan.stages.flatMap((s) => s.tasks).length;
  const completedCount = trace.completedTaskIds.length;
  const percentComplete = totalTasks > 0 ? Math.round((completedCount / totalTasks) * 100) : 0;

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
      {/* Header Banner */}
      <div className="p-5 border-b border-slate-100 dark:border-slate-800 bg-gradient-to-r from-indigo-50/40 via-white to-slate-50 dark:from-indigo-950/20 dark:via-slate-900 dark:to-slate-900">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-sm shadow-xs">
              🤖
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Autonomous Multi-Agent Orchestration
                </h3>
                <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                  Milestone D.5
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                Parent Goal: {trace.goal}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {latestDecision && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-lg border ${decisionStyle.bg} ${decisionStyle.text} ${decisionStyle.border}`}
              >
                <span>{decisionStyle.icon}</span>
                <span>{decisionStyle.label}</span>
              </span>
            )}
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                className="p-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition"
                title="Refresh trace"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
              </button>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1.5">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Orchestration Progress ({completedCount} of {totalTasks} Specialist Tasks Complete)
            </span>
            <span className="font-bold text-slate-900 dark:text-white font-mono">
              {percentComplete}%
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 rounded-full transition-all duration-500"
              style={{ width: `${percentComplete}%` }}
            />
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="px-5 border-b border-slate-200 dark:border-slate-800 flex gap-4 text-xs font-semibold">
        <button
          type="button"
          onClick={() => setActiveTab("stages")}
          className={`py-3 border-b-2 transition ${
            activeTab === "stages"
              ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
              : "border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
          }`}
        >
          Specialist Execution Stages ({plan.stagesCount})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("decisions")}
          className={`py-3 border-b-2 transition ${
            activeTab === "decisions"
              ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
              : "border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
          }`}
        >
          Decision Engine Log ({trace.decisions.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("deliverables")}
          className={`py-3 border-b-2 transition ${
            activeTab === "deliverables"
              ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
              : "border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
          }`}
        >
          Aggregated Deliverables ({Object.keys(trace.aggregatedResults).length})
        </button>
      </div>

      {/* Tab 1: Stages View */}
      {activeTab === "stages" && (
        <div className="p-5 space-y-5">
          {plan.stages.map((stage) => {
            const isCurrentStage = trace.currentStageIndex === stage.stageIndex && trace.status === "RUNNING";
            const isStageCompleted = stage.tasks.every((t) => trace.completedTaskIds.includes(t.taskId));

            return (
              <div
                key={stage.stageIndex}
                className={`p-4 rounded-xl border transition ${
                  isCurrentStage
                    ? "border-indigo-300 dark:border-indigo-800 bg-indigo-50/20 dark:bg-indigo-950/10"
                    : isStageCompleted
                    ? "border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50"
                    : "border-slate-200 dark:border-slate-800 opacity-60"
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-800 text-[10px] font-bold flex items-center justify-center text-slate-700 dark:text-slate-300 font-mono">
                      {stage.stageIndex}
                    </span>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      Stage {stage.stageIndex}: {stage.stageIndex === 0 ? "Context & Cohort Audit" : stage.stageIndex === 1 ? "Specialist Generation" : "Outreach & Final Closing"}
                    </h4>
                  </div>

                  <span
                    className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                      isStageCompleted
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : isCurrentStage
                        ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 animate-pulse"
                        : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                    }`}
                  >
                    {isStageCompleted ? "COMPLETED" : isCurrentStage ? "RUNNING" : "PENDING"}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {stage.tasks.map((task) => {
                    const isCompleted = trace.completedTaskIds.includes(task.taskId);
                    const isFailed = trace.failedTaskIds.includes(task.taskId);
                    const isExpanded = expandedTaskId === task.taskId;

                    return (
                      <div
                        key={task.taskId}
                        className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/80 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs">
                                {task.agentType === "MARKETING_AGENT" ? "📣" : task.agentType === "SALES_AGENT" ? "💼" : "⚙️"}
                              </span>
                              <span className="text-xs font-bold text-slate-900 dark:text-white">
                                {task.title}
                              </span>
                            </div>
                            <span className="text-[10px] text-slate-500 font-mono">
                              {task.agentType}
                            </span>
                          </div>

                          <span
                            className={`px-1.5 py-0.5 text-[9px] font-bold rounded ${
                              isCompleted
                                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                                : isFailed
                                ? "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
                                : "bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700"
                            }`}
                          >
                            {isCompleted ? "COMPLETED" : isFailed ? "FAILED" : "PENDING"}
                          </span>
                        </div>

                        <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                          {task.instructions}
                        </p>

                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[10px]">
                          <span className="font-semibold text-slate-500 font-mono">
                            ₹{task.allocatedBudgetInr} Budget
                          </span>

                          <div className="flex items-center gap-2">
                            {task.childRunId && (
                              <Link
                                href={`/dashboard/agents/runs/${task.childRunId}`}
                                className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline"
                              >
                                Child Trace →
                              </Link>
                            )}
                            <button
                              type="button"
                              onClick={() => setExpandedTaskId(isExpanded ? null : task.taskId)}
                              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                            >
                              {isExpanded ? "Hide" : "Details"}
                            </button>
                          </div>
                        </div>

                        {/* Expanded details */}
                        {isExpanded && task.result && (
                          <div className="mt-2 p-2 rounded bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 text-[10px] font-mono overflow-x-auto space-y-1">
                            <div className="text-slate-700 dark:text-slate-300 font-sans font-semibold">
                              {task.result.summary}
                            </div>
                            <pre className="text-slate-500">
                              {JSON.stringify(task.result.data, null, 2)}
                            </pre>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Tab 2: Decision Engine Log */}
      {activeTab === "decisions" && (
        <div className="p-5 space-y-3">
          {trace.decisions.length === 0 ? (
            <p className="text-xs text-slate-400 italic">No decisions recorded yet.</p>
          ) : (
            trace.decisions.map((dec, i) => {
              const style = DECISION_TIER_STYLES[dec.decisionTier] || DECISION_TIER_STYLES.RECOMMENDATION;
              return (
                <div
                  key={dec.decisionId || i}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/80 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded border ${style.bg} ${style.text} ${style.border}`}
                    >
                      <span>{style.icon}</span>
                      <span>{dec.decisionTier}</span>
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {new Date(dec.timestamp).toLocaleTimeString()}
                    </span>
                  </div>

                  <h5 className="text-xs font-bold text-slate-900 dark:text-white">
                    {dec.summary}
                  </h5>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    <strong className="text-slate-700 dark:text-slate-300">Rationale: </strong>
                    {dec.rationale}
                  </p>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Tab 3: Aggregated Deliverables */}
      {activeTab === "deliverables" && (
        <div className="p-5 space-y-4">
          {Object.keys(trace.aggregatedResults).length === 0 ? (
            <p className="text-xs text-slate-400 italic">Deliverables will populate as specialist agents complete tasks.</p>
          ) : (
            Object.entries(trace.aggregatedResults).map(([specialist, data]) => (
              <div
                key={specialist}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 space-y-2"
              >
                <div className="flex items-center gap-2">
                  <span className="text-sm">
                    {specialist === "MARKETING_AGENT" ? "📣" : specialist === "SALES_AGENT" ? "💼" : "⚙️"}
                  </span>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white font-mono">
                    {specialist} Output Artifact
                  </h4>
                </div>
                <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-[11px] overflow-x-auto max-h-56">
                  <pre className="text-slate-700 dark:text-slate-300">
                    {JSON.stringify(data, null, 2)}
                  </pre>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
