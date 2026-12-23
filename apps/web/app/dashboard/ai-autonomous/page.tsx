"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { PageShell } from "@/components/ui/PageShell";
import { toast } from "sonner";
import { getFriendlyAgentInfo, getFriendlyStatusLabel } from "@/components/agents/agent-ux-helpers";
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
  const [revenueSummary, setRevenueSummary] = useState<{
    targetAvailable: boolean;
    targetAmount: number | null;
    collectedAmount: number | null;
    gapAmount: number | null;
    reason: string | null;
  } | null>(null);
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
      const [mRes, bRes, rRes, aRes, sRes, revRes] = await Promise.all([
        api.listAgentManifests(token),
        api.getAgentBudget(token),
        api.listAgentRuns({ limit: 50 }, token),
        api.listAgentApprovals({ status: "PENDING" }, token),
        api.getAgentSpendAnalytics({ days: 30 }, token),
        api.get<{
          revenue?: {
            target?: { available: boolean; amount: number | null; reason: string | null };
            collected?: { available: boolean; amount: number | null };
            gap?: { available: boolean; amount: number | null };
          };
        }>("/reports/revenue-command?period=month", token),
      ]);

      if (mRes.success && mRes.data?.agents) setManifests(mRes.data.agents);
      if (bRes.success && bRes.data?.budget) setBudget(bRes.data.budget);
      if (rRes.success && rRes.data?.runs) setRuns(rRes.data.runs);
      if (aRes.success && aRes.data?.approvals) setApprovals(aRes.data.approvals);
      if (sRes.success && sRes.data?.analytics) setAnalytics(sRes.data.analytics);
      if (revRes.success && revRes.data?.revenue?.target) {
        setRevenueSummary({
          targetAvailable: Boolean(revRes.data.revenue.target.available),
          targetAmount: revRes.data.revenue.target.amount ?? null,
          collectedAmount: revRes.data.revenue.collected?.amount ?? null,
          gapAmount: revRes.data.revenue.gap?.amount ?? null,
          reason: revRes.data.revenue.target.reason ?? null,
        });
      }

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

  const statusBadge = (status: string) => {
    const info = getFriendlyStatusLabel(status);
    const toneMap: Record<typeof info.tone, string> = {
      blue: "bg-blue-50 text-blue-700 border-blue-200",
      amber: "bg-amber-50 text-amber-800 border-amber-200",
      emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
      rose: "bg-rose-50 text-rose-700 border-rose-200",
      slate: "bg-slate-100 text-slate-700 border-slate-200",
    };
    return (
      <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${toneMap[info.tone]}`}>
        {(status === "RUNNING" || status === "WAITING_FOR_APPROVAL") && (
          <span className={`h-1.5 w-1.5 rounded-full animate-pulse ${status === "RUNNING" ? "bg-blue-500" : "bg-amber-500"}`} />
        )}
        {info.label}
      </span>
    );
  };

  return (
    <PageShell wide>
      <div className="space-y-6">
        {/* Top Command Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">AI Command Center</h1>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                  budget?.isEmergencyStopActive
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : "border-emerald-200 bg-emerald-50 text-emerald-700"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${budget?.isEmergencyStopActive ? "bg-rose-500" : "bg-emerald-500"}`} />
                {budget?.isEmergencyStopActive ? "Paused" : "Runtime Active"}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Launch business goals for your AI Workforce, track live mission progress, and review approvals in one place.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard/agents"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
            >
              All Agents
            </Link>
            <Link
              href="/dashboard/ai-autonomous/activity"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
            >
              Live Activity
            </Link>
            <Link
              href="/dashboard/ai-autonomous/approvals"
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                metrics.pendingApprovals > 0
                  ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              Approvals ({metrics.pendingApprovals})
            </Link>
            <button
              type="button"
              onClick={() => void loadData()}
              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
            >
              Refresh
            </button>
          </div>
        </div>
        {loadError && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
            <div>
              <span className="font-semibold">Unable to refresh AI Runtime data:</span> {loadError}
            </div>
            <button
              type="button"
              onClick={() => void loadData()}
              className="rounded-md border border-amber-300 bg-white px-3 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
            >
              Retry
            </button>
          </div>
        )}

        {/* Workspace Revenue Target Banner */}
        {revenueSummary && (
          revenueSummary.targetAvailable && revenueSummary.targetAmount ? (
            <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-5 text-xs">
                <div>
                  <span className="text-neutral-500">Monthly Target: </span>
                  <span className="font-semibold text-neutral-900">₹{revenueSummary.targetAmount.toLocaleString("en-IN")}</span>
                </div>
                <div>
                  <span className="text-neutral-500">Achieved: </span>
                  <span className="font-semibold text-neutral-900">
                    ₹{(revenueSummary.collectedAmount ?? 0).toLocaleString("en-IN")}
                  </span>
                </div>
                <div>
                  <span className="text-neutral-500">Remaining: </span>
                  <span className="font-semibold text-neutral-900">
                    ₹{(revenueSummary.gapAmount ?? revenueSummary.targetAmount).toLocaleString("en-IN")}
                  </span>
                </div>
                <div>
                  <span className="text-neutral-500">Progress: </span>
                  <span className="font-semibold text-neutral-900">
                    {Math.min(100, Math.round(((revenueSummary.collectedAmount ?? 0) / revenueSummary.targetAmount) * 100))}%
                  </span>
                </div>
              </div>
              <Link href="/dashboard/profile#revenue-target" className="text-xs font-medium text-neutral-700 underline hover:text-neutral-900">
                Edit Target
              </Link>
            </div>
          ) : (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
              <span>
                <span className="font-semibold">No monthly revenue target set:</span> Configure a workspace target so AI CRO and Revenue Analytics can track your goal.
              </span>
              <Link href="/dashboard/profile#revenue-target" className="font-semibold underline hover:text-amber-950">
                Configure Revenue Target →
              </Link>
            </div>
          )
        )}

        {/* KPI Grid */}
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>Active Agents</span>
              <span className="h-2 w-2 rounded-full bg-blue-500" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {loading ? "—" : metrics.activeAgents}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">Ready specialists</div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>Running Missions</span>
              <span className={`h-2 w-2 rounded-full ${metrics.runningMissions > 0 ? "bg-blue-500 animate-pulse" : "bg-slate-300"}`} />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {loading ? "—" : metrics.runningMissions}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">In queue / active</div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>Pending Approvals</span>
              <span className={`h-2 w-2 rounded-full ${metrics.pendingApprovals > 0 ? "bg-amber-500 animate-pulse" : "bg-slate-300"}`} />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {loading ? "—" : metrics.pendingApprovals}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">Awaiting review</div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>Failed Tasks</span>
              <span className={`h-2 w-2 rounded-full ${metrics.failedExecutions > 0 ? "bg-rose-500" : "bg-slate-300"}`} />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {loading ? "—" : metrics.failedExecutions}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">Needs attention</div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>AI Budget Used</span>
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
            </div>
            <div className="mt-2 text-lg font-bold tabular-nums text-slate-900">
              {budget ? `₹${Number(budget.dailySpentInr).toFixed(0)} / ₹${Number(budget.dailyLimitInr).toFixed(0)}` : "—"}
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-slate-900 transition-all"
                style={{ width: `${Math.min(100, Math.max(0, Number(budget?.dailyPercentUsed || 0)))}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>Success Rate</span>
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {metrics.successRate !== null ? `${metrics.successRate}%` : "—"}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              {metrics.successRate !== null ? "Completed missions" : "No finished runs yet"}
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
                <p className="mt-1 text-[11px] text-neutral-500">Describe the business outcome you want in plain language.</p>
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
                  <p className="mt-1 text-[11px] text-neutral-500">Maximum spend for this mission.</p>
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
                <p className="mt-1 text-[11px] text-neutral-500">Optional: mention the product line, region, or customer segment.</p>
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
          <div className="lg:col-span-7 space-y-5">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="flex items-center justify-between mb-3.5 pb-3 border-b border-slate-100">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Recent Agent Activity</h2>
                  <p className="text-[11px] text-slate-500">Latest missions and tasks across your AI Workforce.</p>
                </div>
                <Link href="/dashboard/ai-autonomous/runs" className="text-xs font-medium text-slate-700 hover:text-slate-900 underline">
                  View all runs →
                </Link>
              </div>
              {runs.length === 0 ? (
                <div className="py-8 text-center space-y-1.5">
                  <div className="text-xs font-medium text-slate-700">No missions launched yet</div>
                  <p className="text-[11px] text-slate-500">
                    Enter a business goal on the left and click Launch Governed Mission to get started.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {runs.slice(0, 6).map((r) => {
                    const friendly = getFriendlyAgentInfo(r.agentType);
                    return (
                      <div key={r.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <Link
                            href={`/dashboard/agents/runs/${r.id}`}
                            className="text-xs font-semibold text-slate-900 hover:underline truncate block"
                          >
                            {r.goal}
                          </Link>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {friendly.displayName} · ₹{Number(r.spentBudgetInr || 0).toFixed(2)} · {new Date(r.createdAt).toLocaleString()}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {statusBadge(r.status)}
                          <Link
                            href={`/dashboard/agents/runs/${r.id}`}
                            className="text-[11px] font-medium text-slate-600 hover:text-slate-900 underline"
                          >
                            Inspect
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="flex items-center justify-between mb-3.5 pb-3 border-b border-slate-100">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Agent Performance</h2>
                  <p className="text-[11px] text-slate-500">Role summaries, completed runs, and capabilities per specialist.</p>
                </div>
                <Link href="/dashboard/ai-autonomous/analytics" className="text-xs font-medium text-slate-700 hover:text-slate-900 underline">
                  Full analytics →
                </Link>
              </div>
              {manifests.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">No agent manifests loaded.</p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {manifests.slice(0, 6).map((m) => {
                    const agentRuns = runs.filter((r) => r.agentType === m.type);
                    const totalSpend = agentRuns.reduce((sum, r) => sum + Number(r.spentBudgetInr || 0), 0);
                    const friendly = getFriendlyAgentInfo(m.type, m.name, m.description);
                    return (
                      <div key={`${m.type}:${m.name}`} className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 hover:border-slate-300 transition">
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-xs font-semibold text-slate-900">{friendly.displayName}</div>
                          <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            Ready
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-600 line-clamp-2">{friendly.shortRole}</p>
                        <div className="mt-2.5 pt-2 border-t border-slate-200/60 text-[11px] text-slate-500 flex flex-wrap gap-x-2">
                          <span>{agentRuns.length} runs</span>
                          <span>·</span>
                          <span>₹{totalSpend.toFixed(2)} spend</span>
                          <span>·</span>
                          <span>{m.allowedTools.length} capabilities</span>
                          {analytics ? <span>· 30d org ₹{Number(analytics.totals.totalCostInr).toFixed(0)}</span> : null}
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
