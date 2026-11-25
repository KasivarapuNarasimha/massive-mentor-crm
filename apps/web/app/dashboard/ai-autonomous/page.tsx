"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { PageShell } from "@/components/ui/PageShell";
import { toast } from "sonner";
import type {
  AgentApprovalItem,
  AgentBudgetStatus,
  AgentManifest,
  AgentRunListItem,
  AgentSpendAnalytics,
} from "@/types/agent";

export default function AiCommandCenterPage() {
  const { token, isAuthenticated } = useAuth();
  const router = useRouter();

  const [manifests, setManifests] = useState<AgentManifest[]>([]);
  const [budget, setBudget] = useState<AgentBudgetStatus | null>(null);
  const [runs, setRuns] = useState<AgentRunListItem[]>([]);
  const [approvals, setApprovals] = useState<AgentApprovalItem[]>([]);
  const [analytics, setAnalytics] = useState<AgentSpendAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Mission Creation Form
  const [goal, setGoal] = useState("");
  const [expectedOutcome, setExpectedOutcome] = useState("");
  const [budgetInr, setBudgetInr] = useState("500");
  const [deadline, setDeadline] = useState("");
  const [businessContext, setBusinessContext] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [mRes, bRes, rRes, aRes, sRes] = await Promise.all([
        api.listAgentManifests(token),
        api.getAgentBudget(token),
        api.listAgentRuns({ limit: 50 }, token),
        api.listAgentApprovals({ status: "PENDING" }, token),
        api.getAgentSpendAnalytics({ days: 30 }, token),
      ]);

      if (mRes.success && mRes.data?.agents) setManifests(mRes.data.agents);
      if (bRes.success && bRes.data?.budget) setBudget(bRes.data.budget);
      if (rRes.success && rRes.data?.runs) setRuns(rRes.data.runs);
      if (aRes.success && aRes.data?.approvals) setApprovals(aRes.data.approvals);
      if (sRes.success && sRes.data?.analytics) setAnalytics(sRes.data.analytics);

      if (!mRes.success && !bRes.success && !rRes.success) {
        setLoadError("Agent Runtime endpoints are currently unavailable.");
      }
    } catch {
      setLoadError("Unable to reach Agent Runtime services.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (isAuthenticated) void loadData();
  }, [isAuthenticated, loadData]);

  const metrics = useMemo(() => {
    const running = runs.filter((r) => r.status === "RUNNING" || r.status === "QUEUED").length;
    const completed = runs.filter((r) => r.status === "COMPLETED").length;
    const failed = runs.filter((r) => r.status === "FAILED" || r.status === "KILLED").length;
    const finished = completed + failed;
    const successRate = finished > 0 ? Math.round((completed / finished) * 100) : null;
    return {
      activeAgents: manifests.length,
      runningMissions: running,
      pendingApprovals: approvals.length,
      failedExecutions: failed,
      successRate,
    };
  }, [manifests, runs, approvals]);

  const handleLaunchMission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !goal.trim() || submitting) return;
    setSubmitting(true);
    try {
      const parts = [goal.trim()];
      if (expectedOutcome.trim()) parts.push(`Expected Outcome: ${expectedOutcome.trim()}`);
      if (deadline.trim()) parts.push(`Deadline: ${deadline.trim()}`);
      if (businessContext.trim()) parts.push(`Business Context: ${businessContext.trim()}`);

      const parsedBudget = Number(budgetInr);
      const res = await api.launchAutonomousOrchestration(
        {
          goal: parts.join("\n"),
          allocatedBudgetInr: Number.isFinite(parsedBudget) && parsedBudget > 0 ? parsedBudget : undefined,
        },
        token
      );
      if (!res.success || !res.data?.run) {
        toast.error(typeof res.error === "string" ? res.error : "Could not start mission.");
        return;
      }
      toast.success("Mission queued in AI Autonomous Runtime");
      setGoal("");
      setExpectedOutcome("");
      setDeadline("");
      setBusinessContext("");
      await loadData();
      router.push(`/dashboard/agents/runs/${res.data.run.id}`);
    } catch {
      toast.error("Failed to launch mission.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageShell wide>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-neutral-900">AI Command Center</h1>
            <p className="text-xs text-neutral-500 mt-0.5">
              Monitor autonomous agents, launch governed missions, and review live execution health.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/dashboard/ai-autonomous/approvals"
              className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
            >
              Approvals ({metrics.pendingApprovals})
            </Link>
            <button
              type="button"
              onClick={() => void loadData()}
              className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
            >
              Refresh
            </button>
          </div>
        </div>
        {loadError && (
          <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-4 text-xs text-neutral-700">
            {loadError}
          </div>
        )}

        {/* KPI Grid */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
          <div className="rounded-lg border border-neutral-200 bg-white p-4">
            <div className="text-[11px] font-medium text-neutral-500">Active Agents</div>
            <div className="mt-1 text-2xl font-semibold text-neutral-900">
              {loading ? "—" : metrics.activeAgents}
            </div>
          </div>
          <div className="rounded-lg border border-neutral-200 bg-white p-4">
            <div className="text-[11px] font-medium text-neutral-500">Running Missions</div>
            <div className="mt-1 text-2xl font-semibold text-neutral-900">
              {loading ? "—" : metrics.runningMissions}
            </div>
          </div>
          <div className="rounded-lg border border-neutral-200 bg-white p-4">
            <div className="text-[11px] font-medium text-neutral-500">Pending Approvals</div>
            <div className="mt-1 text-2xl font-semibold text-neutral-900">
              {loading ? "—" : metrics.pendingApprovals}
            </div>
          </div>
          <div className="rounded-lg border border-neutral-200 bg-white p-4">
            <div className="text-[11px] font-medium text-neutral-500">Failed Executions</div>
            <div className="mt-1 text-2xl font-semibold text-neutral-900">
              {loading ? "—" : metrics.failedExecutions}
            </div>
          </div>
          <div className="rounded-lg border border-neutral-200 bg-white p-4">
            <div className="text-[11px] font-medium text-neutral-500">Daily Budget Used</div>
            <div className="mt-1 text-2xl font-semibold text-neutral-900">
              {budget ? `₹${Number(budget.dailySpentInr).toFixed(0)} / ₹${Number(budget.dailyLimitInr).toFixed(0)}` : "—"}
            </div>
          </div>
          <div className="rounded-lg border border-neutral-200 bg-white p-4">
            <div className="text-[11px] font-medium text-neutral-500">Mission Success Rate</div>
            <div className="mt-1 text-2xl font-semibold text-neutral-900">
              {metrics.successRate !== null ? `${metrics.successRate}%` : "No runs yet"}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Mission Creation Interface */}
          <form
            onSubmit={(e) => void handleLaunchMission(e)}
            className="lg:col-span-5 rounded-lg border border-neutral-200 bg-white p-5 space-y-4"
          >
            <div>
              <h2 className="text-sm font-semibold text-neutral-900">Create Autonomous Mission</h2>
              <p className="text-xs text-neutral-500">
                Dispatches through AI Chief of Staff &amp; Supervisor. Actions &gt; ₹500 or &gt;10% discount require Founder Approval.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Mission Goal *</label>
                <textarea
                  required
                  rows={2}
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder="e.g., Audit stagnant qualified leads from this week and prepare follow-up tasks"
                  className="w-full rounded-md border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 focus:border-neutral-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Expected Outcome</label>
                <input
                  type="text"
                  value={expectedOutcome}
                  onChange={(e) => setExpectedOutcome(e.target.value)}
                  placeholder="e.g., Prioritized task list for assigned sales reps"
                  className="w-full rounded-md border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 focus:border-neutral-400 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">Budget Cap (₹)</label>
                  <input
                    type="number"
                    min={10}
                    step={10}
                    value={budgetInr}
                    onChange={(e) => setBudgetInr(e.target.value)}
                    className="w-full rounded-md border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 focus:border-neutral-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">Target Deadline</label>
                  <input
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full rounded-md border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 focus:border-neutral-400 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Business Context</label>
                <input
                  type="text"
                  value={businessContext}
                  onChange={(e) => setBusinessContext(e.target.value)}
                  placeholder="Optional segment, campaign, or product line context"
                  className="w-full rounded-md border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 focus:border-neutral-400 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || !goal.trim()}
              className="w-full rounded-md bg-neutral-900 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
            >
              {submitting ? "Launching Mission…" : "Launch Governed Mission"}
            </button>
          </form>

          {/* Recent Agent Activity & Agent Performance */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-lg border border-neutral-200 bg-white p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-neutral-900">Recent Agent Activity</h2>
                <Link href="/dashboard/ai-autonomous/runs" className="text-xs font-medium text-neutral-600 hover:text-neutral-900 underline">
                  View all runs
                </Link>
              </div>
              {runs.length === 0 ? (
                <p className="text-xs text-neutral-500 py-6 text-center">No agent executions recorded yet.</p>
              ) : (
                <div className="divide-y divide-neutral-100">
                  {runs.slice(0, 6).map((r) => (
                    <div key={r.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          href={`/dashboard/agents/runs/${r.id}`}
                          className="text-xs font-medium text-neutral-900 hover:underline truncate block"
                        >
                          {r.goal}
                        </Link>
                        <div className="text-[11px] text-neutral-500">
                          {r.agentType} · {new Date(r.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <span className="shrink-0 rounded border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[10px] font-medium text-neutral-700">
                        {r.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-neutral-200 bg-white p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-neutral-900">Agent Performance</h2>
                <Link href="/dashboard/ai-autonomous/analytics" className="text-xs font-medium text-neutral-600 hover:text-neutral-900 underline">
                  Full analytics
                </Link>
              </div>
              {manifests.length === 0 ? (
                <p className="text-xs text-neutral-500 py-4 text-center">No agent manifests loaded.</p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {manifests.slice(0, 6).map((m) => {
                    const agentRuns = runs.filter((r) => r.agentType === m.type);
                    const totalSpend = agentRuns.reduce((sum, r) => sum + Number(r.spentBudgetInr || 0), 0);
                    return (
                      <div key={m.type} className="rounded-md border border-neutral-200 bg-neutral-50/50 p-3">
                        <div className="text-xs font-semibold text-neutral-900">{m.name}</div>
                        <div className="mt-1 text-[11px] text-neutral-500">
                          {agentRuns.length} runs · ₹{totalSpend.toFixed(2)} spend · {m.allowedTools.length} tools
                          {analytics ? ` · 30d org ₹${Number(analytics.totals.totalCostInr).toFixed(0)}` : ""}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}
