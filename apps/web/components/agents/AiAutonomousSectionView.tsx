"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { PageShell } from "@/components/ui/PageShell";
import { LiveExecutionMonitor } from "@/components/agents/LiveExecutionMonitor";
import { SpendAnalyticsCard } from "@/components/agents/SpendAnalyticsCard";
import { BudgetSettingsModal } from "@/components/agents/BudgetSettingsModal";
import { EmergencyStopModal } from "@/components/agents/EmergencyStopModal";
import { RunTreeModal } from "@/components/agents/RunTreeModal";
import { toast } from "sonner";
import type {
  AgentBudgetStatus,
  AgentManifest,
  AgentRunListItem,
  AgentWorkflowDefinition,
} from "@/types/agent";

export type AiAutonomousSection =
  | "activity"
  | "missions"
  | "teams"
  | "communication"
  | "schedules"
  | "analytics"
  | "budget"
  | "history"
  | "models"
  | "tools"
  | "policies";

const SECTION_META: Record<AiAutonomousSection, { title: string; subtitle: string; guide: string }> = {
  activity: {
    title: "Live Activity",
    subtitle: "Watch AI tasks currently queued, running, or waiting for your approval in real time.",
    guide: "Use Pause, Resume, or Cancel on any active task, or click a task to inspect its progress.",
  },
  missions: {
    title: "Missions & Goals",
    subtitle: "High-level business goals coordinated by the AI Chief of Staff across your team.",
    guide: "Launch a new mission from the Command Center, then click Inspect on any mission to review its steps and results.",
  },
  teams: {
    title: "Agent Teams",
    subtitle: "See each specialized AI assistant, its role, step limits, and approval rules.",
    guide: "Each assistant handles a focused business area and automatically pauses for Founder Approval above ₹500.",
  },
  communication: {
    title: "Agent Communication",
    subtitle: "Review how parent missions delegate work and hand off results between AI specialists.",
    guide: "Select any run below to view the full delegation tree and handoff summary.",
  },
  schedules: {
    title: "Schedules & Triggers",
    subtitle: "View saved multi-step AI workflows ready to run on demand or via triggers.",
    guide: "Open the Workflow Canvas to build or adjust visual multi-agent workflows.",
  },
  analytics: {
    title: "Performance & Analytics",
    subtitle: "Track AI usage, INR spend breakdown, and execution performance across your workspace.",
    guide: "Monitor daily and monthly spend trends to keep AI automation within your team budget.",
  },
  budget: {
    title: "AI Budget & Usage",
    subtitle: "Control daily and monthly AI spend limits and pause all AI execution if needed.",
    guide: "Click Configure Limits to adjust your workspace caps, or Emergency Stop to pause all running tasks immediately.",
  },
  history: {
    title: "Execution History",
    subtitle: "Audit completed, failed, and stopped AI tasks with full spend and outcome records.",
    guide: "Click Inspect on any past task to review what the AI did and view its final output.",
  },
  models: {
    title: "AI Models & Providers",
    subtitle: "Overview of how AI models and credentials are securely managed for your workspace.",
    guide: "Model providers and API keys are managed securely on the server so workspace secrets stay protected.",
  },
  tools: {
    title: "Tools & Integrations",
    subtitle: "Inspect the exact CRM, ERP, marketing, and communication tools each AI assistant can use.",
    guide: "Each assistant is restricted to its listed tools—financial or high-risk actions still require your approval.",
  },
  policies: {
    title: "Autonomy & Policies",
    subtitle: "Review safety guardrails including the ₹500 Founder Approval rule and discount locks.",
    guide: "Actions above ₹500 or commercial discounts above 10% always pause until a Founder approves them.",
  },
};

export function AiAutonomousSectionView({ section }: { section: AiAutonomousSection }) {
  const { token, isAuthenticated } = useAuth();
  const router = useRouter();
  const meta = SECTION_META[section];

  const [manifests, setManifests] = useState<AgentManifest[]>([]);
  const [runs, setRuns] = useState<AgentRunListItem[]>([]);
  const [budget, setBudget] = useState<AgentBudgetStatus | null>(null);
  const [workflows, setWorkflows] = useState<AgentWorkflowDefinition[]>([]);
  const [schedules, setSchedules] = useState<
    Array<{
      id: string;
      name: string;
      workflowId: string;
      workflowName: string;
      scheduleType: string;
      timezone: string;
      status: string;
      nextRunAt: string | null;
      lastRunAt: string | null;
      lastRunId: string | null;
      lastRunStatus: string | null;
      lastError: string | null;
      retryCount: number;
      maxRetries: number;
    }>
  >([]);
  const [schedWorkflowId, setSchedWorkflowId] = useState("");
  const [schedType, setSchedType] = useState<"ONCE" | "DAILY" | "WEEKLY" | "MONTHLY" | "INTERVAL">("DAILY");
  const [schedTime, setSchedTime] = useState("09:00");
  const [schedIntervalMins, setSchedIntervalMins] = useState("60");
  const [schedSaving, setSchedSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [emergencyModalOpen, setEmergencyModalOpen] = useState(false);
  const [emergencyLoading, setEmergencyLoading] = useState(false);
  const [selectedRunTreeId, setSelectedRunTreeId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [mRes, rRes, bRes, wRes, sRes] = await Promise.all([
        api.listAgentManifests(token),
        api.listAgentRuns({ limit: 50 }, token),
        api.getAgentBudget(token),
        api.listAgentWorkflows(token),
        section === "schedules"
          ? api.get<{ schedules: typeof schedules }>("/agents/schedules", token)
          : Promise.resolve({ success: true, data: { schedules: [] } }),
      ]);
      if (mRes.success && mRes.data?.agents) setManifests(mRes.data.agents);
      if (rRes.success && rRes.data?.runs) setRuns(rRes.data.runs);
      if (bRes.success && bRes.data?.budget) setBudget(bRes.data.budget);
      if (wRes.success && wRes.data?.workflows) {
        const deduped = Array.from(
          new Map(wRes.data.workflows.map((w) => [w.id, w])).values()
        );
        setWorkflows(deduped);
        if (!schedWorkflowId && deduped[0]?.id) {
          setSchedWorkflowId(deduped[0].id);
        }
      }
      if (sRes.success && sRes.data?.schedules) setSchedules(sRes.data.schedules);
    } finally {
      setLoading(false);
    }
  }, [token, section]);

  useEffect(() => {
    if (isAuthenticated) void load();
  }, [isAuthenticated, load]);

  const handleEmergencyToggle = async () => {
    if (!token || !budget) return;
    setEmergencyLoading(true);
    try {
      const nextPaused = !budget.isEmergencyStopActive;
      const res = await api.toggleAgentEmergencyStop({ paused: nextPaused }, token);
      if (res.success) {
        toast.success(nextPaused ? "AI Emergency Stop activated" : "AI Execution resumed");
        setEmergencyModalOpen(false);
        await load();
      } else {
        toast.error(typeof res.error === "string" ? res.error : "Failed to toggle emergency stop");
      }
    } finally {
      setEmergencyLoading(false);
    }
  };

  return (
    <PageShell wide>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-neutral-900">{meta.title}</h1>
            <p className="text-xs text-neutral-600 mt-0.5">{meta.subtitle}</p>
            <p className="text-[11px] text-neutral-500 mt-1">{meta.guide}</p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/dashboard/ai-autonomous"
              className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
            >
              Command Center
            </Link>
            <button
              type="button"
              onClick={() => void load()}
              className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
            >
              Refresh
            </button>
          </div>
        </div>
        {section === "activity" && (
          <>
            <LiveExecutionMonitor
              runs={runs}
              loading={loading}
              onRefresh={() => void load()}
              onOpenRunTree={(id) => {
                if (id) setSelectedRunTreeId(id);
              }}
              onPause={async (id) => {
                if (!token) return;
                await api.pauseAgentRun(id, token);
                await load();
              }}
              onResume={async (id) => {
                if (!token) return;
                await api.resumeAgentRun(id, token);
                await load();
              }}
              onCancel={async (id) => {
                if (!token) return;
                await api.cancelAgentRun(id, "Cancelled from Live Activity", token);
                await load();
              }}
            />
            <RunTreeModal
              open={Boolean(selectedRunTreeId)}
              runId={selectedRunTreeId}
              token={token}
              onClose={() => setSelectedRunTreeId(null)}
              onViewTrace={(id) => {
                setSelectedRunTreeId(null);
                if (id) router.push(`/dashboard/agents/runs/${id}`);
              }}
            />
          </>
        )}

        {(section === "missions" || section === "history" || section === "communication") && (
          <div className="rounded-lg border border-neutral-200 bg-white overflow-hidden">
            <div className="border-b border-neutral-200 px-4 py-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-neutral-900">
                {section === "history" ? "Execution History" : section === "communication" ? "Delegation & Run Traces" : "Autonomous Missions"}
              </span>
              <span className="text-[11px] text-neutral-500">{runs.length} records</span>
            </div>
            {runs.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-500">
                No agent runs recorded yet. Launch a mission from the AI Command Center.
              </div>
            ) : (
              <div className="divide-y divide-neutral-100">
                {runs
                  .filter((r) =>
                    section === "history"
                      ? ["COMPLETED", "FAILED", "KILLED"].includes(r.status)
                      : true
                  )
                  .map((r) => (
                    <div key={r.id} className="p-4 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <Link
                          href={`/dashboard/agents/runs/${r.id}`}
                          className="text-xs font-semibold text-neutral-900 hover:underline block truncate"
                        >
                          {r.goal}
                        </Link>
                        <div className="text-[11px] text-neutral-500 mt-0.5">
                          {r.agentType} · Spend ₹{Number(r.spentBudgetInr || 0).toFixed(2)} · {new Date(r.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="rounded border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[10px] font-medium text-neutral-700">
                          {r.status}
                        </span>
                        <Link
                          href={`/dashboard/agents/runs/${r.id}`}
                          className="text-xs font-medium text-neutral-700 underline hover:text-neutral-900"
                        >
                          Inspect
                        </Link>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}

        {(section === "teams" || section === "tools") && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {manifests.length === 0 ? (
              <div className="col-span-full rounded-lg border border-neutral-200 bg-white p-8 text-center text-xs text-neutral-500">
                No agent manifests returned by backend.
              </div>
            ) : (
              manifests.map((m) => (
                <div key={`${m.type}:${m.name}`} className="rounded-lg border border-neutral-200 bg-white p-4 space-y-2 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-neutral-900">{m.name}</h3>
                    <span className="shrink-0 rounded border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[10px] font-medium text-neutral-600">
                      {m.type}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-600 leading-relaxed">{m.description}</p>
                  <div className="text-[11px] text-neutral-500">
                    Max Steps: {m.maxSteps} · Auto-Approve Limit: ₹{m.autoApproveCeilingInr} · {m.allowedTools.length} tools
                  </div>
                  {section === "tools" && (
                    <div className="flex flex-wrap gap-1 pt-2 border-t border-neutral-100">
                      {m.allowedTools.map((t) => (
                        <span key={t} className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-mono text-neutral-700">
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {section === "models" && (
          <div className="rounded-lg border border-neutral-200 bg-white p-6 space-y-2">
            <h2 className="text-sm font-semibold text-neutral-900">AI Models &amp; Providers</h2>
            <p className="text-xs text-neutral-600">
              Runtime LLM provider selection and API credentials are managed server-side via environment configuration.
              A live provider status and model-routing API endpoint is not yet available.
            </p>
            <div className="pt-2">
              <Link
                href="/dashboard/ai-autonomous/policies"
                className="text-xs font-medium text-neutral-800 underline hover:text-neutral-900"
              >
                View Autonomy &amp; Budget Policies →
              </Link>
            </div>
          </div>
        )}

        {section === "schedules" && (
          <div className="space-y-4">
            <div className="rounded-lg border border-neutral-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-neutral-900">Create Workflow Schedule</h2>
                  <p className="text-xs text-neutral-500">
                    Schedule any valid workflow to run automatically in your workspace timezone with budget and approval safeguards.
                  </p>
                </div>
                <Link href="/dashboard/ai-autonomous/workflows" className="text-xs font-medium text-neutral-800 underline">
                  Open Workflow Canvas
                </Link>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <select
                  value={schedWorkflowId}
                  onChange={(e) => setSchedWorkflowId(e.target.value)}
                  className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs text-neutral-900"
                >
                  {workflows.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
                <select
                  value={schedType}
                  onChange={(e) => setSchedType(e.target.value as typeof schedType)}
                  className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs text-neutral-900"
                >
                  <option value="DAILY">Daily</option>
                  <option value="WEEKLY">Weekly</option>
                  <option value="MONTHLY">Monthly</option>
                  <option value="INTERVAL">Interval (minutes)</option>
                  <option value="ONCE">One-time</option>
                </select>
                {schedType === "INTERVAL" ? (
                  <input
                    type="number"
                    min={1}
                    value={schedIntervalMins}
                    onChange={(e) => setSchedIntervalMins(e.target.value)}
                    placeholder="Interval (mins)"
                    className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs text-neutral-900"
                  />
                ) : (
                  <input
                    type="time"
                    value={schedTime}
                    onChange={(e) => setSchedTime(e.target.value)}
                    className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs text-neutral-900"
                  />
                )}
                <button
                  type="button"
                  disabled={schedSaving || !schedWorkflowId}
                  onClick={async () => {
                    if (!token || !schedWorkflowId) return;
                    setSchedSaving(true);
                    try {
                      const body: Record<string, unknown> = {
                        workflowId: schedWorkflowId,
                        scheduleType: schedType,
                      };
                      if (schedType === "INTERVAL") body.intervalMinutes = Number(schedIntervalMins) || 60;
                      else if (schedType === "ONCE") body.runAt = new Date(Date.now() + 5 * 60_000).toISOString();
                      else body.timeOfDay = schedTime;
                      const res = await api.post("/agents/schedules", body, token);
                      if (res.success) {
                        toast.success("Workflow schedule created");
                        await load();
                      } else {
                        toast.error(typeof res.error === "string" ? res.error : "Failed to create schedule");
                      }
                    } finally {
                      setSchedSaving(false);
                    }
                  }}
                  className="rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                >
                  {schedSaving ? "Saving..." : "Add Schedule"}
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-neutral-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-neutral-900">Configured Schedules ({schedules.length})</h2>
              </div>
              {schedules.length === 0 ? (
                <p className="text-xs text-neutral-500">No active schedules yet. Create one above to automate a workflow.</p>
              ) : (
                <div className="divide-y divide-neutral-100">
                  {schedules.map((s) => (
                    <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold text-neutral-900">{s.name}</div>
                        <div className="text-[11px] text-neutral-500">
                          {s.scheduleType} · {s.timezone} · Next: {s.nextRunAt ? new Date(s.nextRunAt).toLocaleString() : "—"}
                          {s.lastRunStatus ? ` · Last: ${s.lastRunStatus}` : ""}
                        </div>
                        {s.lastError && <div className="text-[11px] text-rose-600">Error: {s.lastError}</div>}
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="rounded border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[10px] font-medium text-neutral-700">
                          {s.status}
                        </span>
                        {s.lastRunId && (
                          <Link href={`/dashboard/agents/runs/${s.lastRunId}`} className="underline text-neutral-700">
                            Inspect Run
                          </Link>
                        )}
                        {s.status === "ACTIVE" ? (
                          <button
                            type="button"
                            onClick={async () => {
                              if (!token) return;
                              await api.post(`/agents/schedules/${s.id}/pause`, {}, token);
                              await load();
                            }}
                            className="underline text-neutral-700"
                          >
                            Pause
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              if (!token) return;
                              await api.post(`/agents/schedules/${s.id}/resume`, {}, token);
                              await load();
                            }}
                            className="underline text-neutral-700"
                          >
                            Resume
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            if (!token) return;
                            await api.delete(`/agents/schedules/${s.id}`, token);
                            await load();
                          }}
                          className="underline text-rose-700"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {section === "analytics" && <SpendAnalyticsCard token={token} />}

        {(section === "budget" || section === "policies") && (
          <div className="space-y-4">
            <div className="rounded-lg border border-neutral-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-neutral-900">
                    {section === "policies" ? "Founder Approval & Autonomy Policies" : "AI Spend & Budget Controls"}
                  </h2>
                  <p className="text-xs text-neutral-500">
                    Production ceiling is capped at ₹500 auto-approval; commercial discounts &gt;10% require Founder Approval.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setBudgetModalOpen(true)}
                    className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
                  >
                    Configure Limits
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmergencyModalOpen(true)}
                    className="rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800"
                  >
                    {budget?.isEmergencyStopActive ? "Resume AI Execution" : "Emergency Stop"}
                  </button>
                </div>
              </div>
              {budget ? (
                <div className="space-y-4 pt-3 border-t border-neutral-100">
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <div>
                      <div className="text-[11px] text-neutral-500">Daily Limit / Used</div>
                      <div className="text-sm font-semibold text-neutral-900 mt-0.5">
                        ₹{Number(budget.dailySpentInr).toFixed(2)} / ₹{Number(budget.dailyLimitInr).toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-neutral-500">Monthly Limit / Used</div>
                      <div className="text-sm font-semibold text-neutral-900 mt-0.5">
                        ₹{Number(budget.monthlySpentInr).toFixed(2)} / ₹{Number(budget.monthlyLimitInr).toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-neutral-500">Daily Usage %</div>
                      <div className="text-sm font-semibold text-neutral-900 mt-0.5">
                        {budget.dailyPercentUsed}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-neutral-500">Runtime State</div>
                      <div className="mt-0.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                            budget.isEmergencyStopActive
                              ? "border-rose-200 bg-rose-50 text-rose-800"
                              : "border-emerald-200 bg-emerald-50 text-emerald-800"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              budget.isEmergencyStopActive ? "bg-rose-500" : "bg-emerald-500"
                            }`}
                          />
                          {budget.isEmergencyStopActive ? "PAUSED (Emergency Stop)" : "ACTIVE"}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-neutral-500">
                      <span>Daily AI spend progress</span>
                      <span>{Math.min(100, Math.round(Number(budget.dailyPercentUsed || 0)))}% used</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100">
                      <div
                        className="h-full rounded-full bg-neutral-900 transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, Number(budget.dailyPercentUsed || 0)))}%` }}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-neutral-500">Budget data unavailable.</div>
              )}
            </div>

            {budgetModalOpen && budget && (
              <BudgetSettingsModal
                open={budgetModalOpen}
                onClose={() => setBudgetModalOpen(false)}
                budget={budget}
                token={token}
                onSaved={() => {
                  setBudgetModalOpen(false);
                  void load();
                }}
              />
            )}
            {emergencyModalOpen && budget && (
              <EmergencyStopModal
                open={emergencyModalOpen}
                onClose={() => setEmergencyModalOpen(false)}
                isStopActive={budget.isEmergencyStopActive}
                onConfirm={() => void handleEmergencyToggle()}
                loading={emergencyLoading}
              />
            )}
          </div>
        )}
      </div>
    </PageShell>
  );
}
