"use client";

import type { AgentBudgetStatus, AgentRunListItem } from "@/types/agent";

interface WorkforceOverviewKpiProps {
  totalAgents: number;
  runs: AgentRunListItem[];
  pendingApprovalsCount: number;
  budget: AgentBudgetStatus | null;
  onOpenBudgetModal: () => void;
}

export function WorkforceOverviewKpi({
  totalAgents,
  runs,
  pendingApprovalsCount,
  budget,
  onOpenBudgetModal,
}: WorkforceOverviewKpiProps) {
  const activeRunsCount = runs.filter(
    (r) => r.status === "RUNNING" || r.status === "QUEUED" || r.status === "WAITING_FOR_APPROVAL"
  ).length;

  const completedRunsCount = runs.filter((r) => r.status === "COMPLETED").length;
  const failedRunsCount = runs.filter((r) => r.status === "FAILED" || r.status === "KILLED" || (r.status as string) === "CANCELLED").length;

  const dailySpent = budget?.dailySpentInr || 0;
  const dailyLimit = budget?.dailyLimitInr || 5000;
  const dailyPct = Math.min(100, Math.round((dailySpent / (dailyLimit || 1)) * 100));

  const monthlySpent = budget?.monthlySpentInr || 0;
  const monthlyLimit = budget?.monthlyLimitInr || 50000;
  const monthlyPct = Math.min(100, Math.round((monthlySpent / (monthlyLimit || 1)) * 100));

  return (
    <div className="space-y-4">
      {/* 5 Compact KPI Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {/* Total Agents */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium">
            <span>Specialist Fleet</span>
            <span className="w-2 h-2 rounded-full bg-blue-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 dark:text-white">
              {totalAgents}
            </span>
            <span className="text-xs text-slate-500">Autonomous</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">Marketing, Sales, Ops</div>
        </div>

        {/* Active Runs */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium">
            <span>Active Runs</span>
            {activeRunsCount > 0 ? (
              <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
            ) : (
              <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-700" />
            )}
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 dark:text-white">
              {activeRunsCount}
            </span>
            <span className="text-xs text-blue-600 dark:text-blue-400 font-medium">In Queue / Flight</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">Real-time worker pool</div>
        </div>

        {/* Completed Runs */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium">
            <span>Completed Tasks</span>
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 dark:text-white">
              {completedRunsCount}
            </span>
            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">Delivered</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">Successful completions</div>
        </div>

        {/* Failed / Stopped Runs */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium">
            <span>Failed / Cancelled</span>
            <span className={`w-2 h-2 rounded-full ${failedRunsCount > 0 ? "bg-rose-500" : "bg-slate-300 dark:bg-slate-700"}`} />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 dark:text-white">
              {failedRunsCount}
            </span>
            <span className="text-xs text-slate-500">Terminated</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">Errors & aborted runs</div>
        </div>

        {/* Pending Approvals */}
        <div className={`p-4 rounded-xl border shadow-2xs transition ${
          pendingApprovalsCount > 0
            ? "border-amber-300 bg-amber-50/50 dark:border-amber-800/80 dark:bg-amber-950/20"
            : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        }`}>
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium">
            <span className={pendingApprovalsCount > 0 ? "text-amber-800 dark:text-amber-300 font-semibold" : ""}>
              Pending Sign-Offs
            </span>
            <span className={`w-2 h-2 rounded-full ${pendingApprovalsCount > 0 ? "bg-amber-500 animate-ping" : "bg-emerald-500"}`} />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className={`text-2xl font-bold ${pendingApprovalsCount > 0 ? "text-amber-700 dark:text-amber-300" : "text-slate-900 dark:text-white"}`}>
              {pendingApprovalsCount}
            </span>
            <span className="text-xs text-slate-500">
              {pendingApprovalsCount > 0 ? "Requires Action" : "Clear"}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">High-risk & external tools</div>
        </div>
      </div>

      {/* Financial Limits & Budget Gauges Strip */}
      <div className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-emerald-500" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Workspace Financial Safeguards & Spending Ceilings
            </h4>
          </div>
          <button
            type="button"
            onClick={onOpenBudgetModal}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 self-start sm:self-auto"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
            <span>Edit Workspace Limits</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Daily Gauge */}
          <div>
            <div className="flex justify-between items-center text-xs text-slate-600 dark:text-slate-400 mb-1.5">
              <span>Daily Spend Cap</span>
              <span className="font-semibold text-slate-900 dark:text-white">
                ₹{dailySpent.toLocaleString("en-IN")} / ₹{dailyLimit.toLocaleString("en-IN")} INR
              </span>
            </div>
            <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2.5 overflow-hidden">
              <div
                className={`h-2.5 rounded-full transition-all duration-500 ${
                  dailyPct > 85 ? "bg-rose-500" : "bg-blue-600"
                }`}
                style={{ width: `${dailyPct}%` }}
              />
            </div>
            <div className="mt-2 flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>Used: {dailyPct}%</span>
              <span>Remaining Headroom: ₹{Math.max(0, dailyLimit - dailySpent).toLocaleString("en-IN")}</span>
            </div>
          </div>

          {/* Monthly Gauge */}
          <div>
            <div className="flex justify-between items-center text-xs text-slate-600 dark:text-slate-400 mb-1.5">
              <span>Monthly Hard Cap</span>
              <span className="font-semibold text-slate-900 dark:text-white">
                ₹{monthlySpent.toLocaleString("en-IN")} / ₹{monthlyLimit.toLocaleString("en-IN")} INR
              </span>
            </div>
            <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2.5 overflow-hidden">
              <div
                className={`h-2.5 rounded-full transition-all duration-500 ${
                  monthlyPct > 85 ? "bg-rose-500" : "bg-emerald-600"
                }`}
                style={{ width: `${monthlyPct}%` }}
              />
            </div>
            <div className="mt-2 flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>Used: {monthlyPct}%</span>
              <span>Remaining Headroom: ₹{Math.max(0, monthlyLimit - monthlySpent).toLocaleString("en-IN")}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
