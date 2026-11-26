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

const SECTION_META: Record<AiAutonomousSection, { title: string; subtitle: string }> = {
  activity: { title: "Live Activity", subtitle: "Real-time execution stream across queued, running, and paused agent runs." },
  missions: { title: "Missions & Goals", subtitle: "Autonomous multi-agent missions orchestrated by AI Chief of Staff." },
  teams: { title: "Agent Teams", subtitle: "Specialized autonomous agents and their multi-agent delegation capabilities." },
  communication: { title: "Agent Communication", subtitle: "Inter-agent delegation traces and structured handoff contracts." },
  schedules: { title: "Schedules & Triggers", subtitle: "Configured agent workflow triggers and automation definitions." },
  analytics: { title: "Performance & Analytics", subtitle: "Token consumption, INR spend breakdown, and execution metrics." },
  budget: { title: "AI Budget & Usage", subtitle: "Daily and monthly spend caps, active reservations, and kill-switch." },
  history: { title: "Execution History", subtitle: "Completed, failed, and terminated agent runs with audit trails." },
  models: { title: "AI Models & Providers", subtitle: "Server-configured LLM provider runtime and per-agent limits." },
  tools: { title: "Tools & Integrations", subtitle: "Registered Agent Runtime tools and permission boundaries." },
  policies: { title: "Autonomy & Policies", subtitle: "Founder approval ceilings (₹500), >10% discount locks, and emergency stop." },
};

export function AiAutonomousSectionView({ section }: { section: AiAutonomousSection }) {
  const { token, isAuthenticated } = useAuth();
  const router = useRouter();
  const meta = SECTION_META[section];

  const [manifests, setManifests] = useState<AgentManifest[]>([]);
  const [runs, setRuns] = useState<AgentRunListItem[]>([]);
  const [budget, setBudget] = useState<AgentBudgetStatus | null>(null);
  const [workflows, setWorkflows] = useState<AgentWorkflowDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [emergencyModalOpen, setEmergencyModalOpen] = useState(false);
  const [emergencyLoading, setEmergencyLoading] = useState(false);
  const [selectedRunTreeId, setSelectedRunTreeId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [mRes, rRes, bRes, wRes] = await Promise.all([
        api.listAgentManifests(token),
        api.listAgentRuns({ limit: 50 }, token),
        api.getAgentBudget(token),
        api.listAgentWorkflows(token),
      ]);
      if (mRes.success && mRes.data?.agents) setManifests(mRes.data.agents);
      if (rRes.success && rRes.data?.runs) setRuns(rRes.data.runs);
      if (bRes.success && bRes.data?.budget) setBudget(bRes.data.budget);
      if (wRes.success && wRes.data?.workflows) setWorkflows(wRes.data.workflows);
    } finally {
      setLoading(false);
    }
  }, [token]);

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
            <p className="text-xs text-neutral-500 mt-0.5">{meta.subtitle}</p>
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
                <div key={m.type} className="rounded-lg border border-neutral-200 bg-white p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-neutral-900">{m.name}</h3>
                    <span className="rounded border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[10px] font-medium text-neutral-600">
                      {m.type}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-600">{m.description}</p>
                  <div className="text-[11px] text-neutral-500">
                    Max Steps: {m.maxSteps} · Auto-Approve Ceiling: ₹{m.autoApproveCeilingInr}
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
          <div className="rounded-lg border border-neutral-200 bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-neutral-900">Saved Multi-Agent Workflows</h2>
              <Link href="/dashboard/ai-autonomous/workflows" className="text-xs font-medium text-neutral-800 underline">
                Open Workflow Canvas
              </Link>
            </div>
            {workflows.length === 0 ? (
              <p className="text-xs text-neutral-500">No saved workflows yet. Create one in Workflows or Agent Builder.</p>
            ) : (
              <div className="divide-y divide-neutral-100">
                {workflows.map((w) => (
                  <div key={w.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-neutral-900">{w.name}</div>
                      <div className="text-[11px] text-neutral-500">{w.description || `${w.nodes.length} nodes`}</div>
                    </div>
                    <Link href="/dashboard/ai-autonomous/workflows" className="text-xs font-medium text-neutral-700 underline">
                      Configure
                    </Link>
                  </div>
                ))}
              </div>
            )}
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
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 pt-2 border-t border-neutral-100">
                  <div>
                    <div className="text-[11px] text-neutral-500">Daily Limit / Used</div>
                    <div className="text-sm font-semibold text-neutral-900">
                      ₹{Number(budget.dailySpentInr).toFixed(2)} / ₹{Number(budget.dailyLimitInr).toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-neutral-500">Monthly Limit / Used</div>
                    <div className="text-sm font-semibold text-neutral-900">
                      ₹{Number(budget.monthlySpentInr).toFixed(2)} / ₹{Number(budget.monthlyLimitInr).toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-neutral-500">Daily Usage %</div>
                    <div className="text-sm font-semibold text-neutral-900">
                      {budget.dailyPercentUsed}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-neutral-500">Runtime State</div>
                    <div className="text-sm font-semibold text-neutral-900">
                      {budget.isEmergencyStopActive ? "PAUSED (Emergency Stop)" : "ACTIVE"}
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
