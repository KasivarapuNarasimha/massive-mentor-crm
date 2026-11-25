"use client";

import { useState, useEffect } from "react";
import { ResponsiveModal } from "@/components/ui/PageShell";
import type { AgentManifest, AgentBudgetStatus } from "@/types/agent";

interface LaunchAgentModalProps {
  open: boolean;
  agents: AgentManifest[];
  selectedAgent: AgentManifest | null;
  budget: AgentBudgetStatus | null;
  loading: boolean;
  onClose: () => void;
  onLaunch: (params: {
    agentType: string;
    goal: string;
    maxBudgetInr: number;
    idempotencyKey: string;
    isAutonomousOrchestration?: boolean;
  }) => Promise<void>;
}

export function LaunchAgentModal({
  open,
  agents,
  selectedAgent: initialAgent,
  budget,
  loading: parentLoading,
  onClose,
  onLaunch,
}: LaunchAgentModalProps) {
  const [mode, setMode] = useState<"SINGLE" | "AUTONOMOUS">("SINGLE");
  const [selectedType, setSelectedType] = useState<string>("");
  const [goal, setGoal] = useState("");
  const [budgetLimit, setBudgetLimit] = useState<number>(500);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sync initial agent when opened
  useEffect(() => {
    if (initialAgent) {
      setSelectedType(initialAgent.type);
      setBudgetLimit(initialAgent.autoApproveCeilingInr || 500);
    } else if (agents.length > 0 && !selectedType) {
      setSelectedType(agents[0].type);
      setBudgetLimit(agents[0].autoApproveCeilingInr || 500);
    }
  }, [initialAgent, agents, selectedType]);

  const activeAgent = agents.find((a) => a.type === selectedType) || initialAgent || agents[0];

  const handleAgentChange = (type: string) => {
    setSelectedType(type);
    const target = agents.find((a) => a.type === type);
    if (target) {
      setBudgetLimit(target.autoApproveCeilingInr || 500);
    }
  };

  const remainingDailyBudget = budget
    ? Math.max(0, budget.dailyLimitInr - budget.dailySpentInr)
    : 5000;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || parentLoading) return;

    setErrorMsg(null);

    const trimmedGoal = goal.trim();
    if (!trimmedGoal) {
      setErrorMsg("Please specify a clear task goal for the autonomous agent.");
      return;
    }

    if (trimmedGoal.length < 10) {
      setErrorMsg("Goal description must be at least 10 characters long.");
      return;
    }

    if (budgetLimit <= 0) {
      setErrorMsg("Spend ceiling must be a positive number.");
      return;
    }

    if (budget && budgetLimit > remainingDailyBudget) {
      setErrorMsg(
        `Requested spend ceiling (₹${budgetLimit}) exceeds remaining daily workspace budget (₹${remainingDailyBudget.toFixed(2)}).`
      );
      return;
    }

    if (budget?.isEmergencyStopActive) {
      setErrorMsg("Emergency Stop is currently active. Cannot launch agent tasks.");
      return;
    }

    // Generate deterministic idempotency key for this attempt
    const idempotencyKey = `launch_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

    try {
      setSubmitting(true);
      await onLaunch({
        agentType: mode === "AUTONOMOUS" ? "OPERATIONS_AGENT" : selectedType || (activeAgent?.type ?? "MARKETING_AGENT"),
        goal: trimmedGoal,
        maxBudgetInr: Number(budgetLimit),
        idempotencyKey,
        isAutonomousOrchestration: mode === "AUTONOMOUS",
      });
      // Reset form on success
      setGoal("");
      onClose();
    } catch (err: unknown) {
      setErrorMsg((err instanceof Error ? err.message : undefined) || "Failed to launch autonomous agent task.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title={mode === "AUTONOMOUS" ? "Autonomous Multi-Agent Orchestration" : "Launch Autonomous Agent Task"}
      size="lg"
      footer={
        <div className="flex w-full justify-between items-center">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Headroom: <span className="font-semibold text-slate-700 dark:text-slate-300">₹{remainingDailyBudget.toLocaleString("en-IN")}</span> today
          </div>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting || !goal.trim() || goal.trim().length < 10 || (budget?.isEmergencyStopActive ?? false)}
              className="px-5 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white shadow-sm transition flex items-center gap-2"
            >
              {submitting ? (
                <>
                  <svg className="w-4 h-4 animate-spin text-white" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
                  <span>Dispatching...</span>
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                  <span>{mode === "AUTONOMOUS" ? "Launch Multi-Agent Swarm" : "Launch Task"}</span>
                </>
              )}
            </button>
          </div>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4 py-2">
        {/* Mode Selector */}
        <div className="flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setMode("SINGLE")}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition ${
              mode === "SINGLE"
                ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            Direct Specialist Agent
          </button>
          <button
            type="button"
            onClick={() => setMode("AUTONOMOUS")}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition flex items-center justify-center gap-1.5 ${
              mode === "AUTONOMOUS"
                ? "bg-white dark:bg-slate-700 text-purple-600 dark:text-purple-400 shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            <span className="inline-block w-2 h-2 rounded-full bg-purple-500 animate-pulse" />
            Autonomous Multi-Agent Orchestrator
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
            <svg className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <div>{errorMsg}</div>
          </div>
        )}

        {mode === "SINGLE" ? (
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Select Specialist Agent <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {agents.map((ag) => {
                const isSelected = (selectedType || activeAgent?.type) === ag.type;
                return (
                  <button
                    key={ag.type}
                    type="button"
                    onClick={() => handleAgentChange(ag.type)}
                    className={`p-3 rounded-lg border text-left transition ${
                      isSelected
                        ? "border-blue-600 bg-blue-50/50 dark:bg-blue-950/30 ring-1 ring-blue-600"
                        : "border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-slate-800"
                    }`}
                  >
                    <div className="font-semibold text-xs text-slate-900 dark:text-white truncate">
                      {ag.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      Max {ag.maxSteps} steps
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-purple-500/30 bg-purple-950/20 p-3 text-xs text-purple-200 space-y-1.5">
            <div className="font-semibold text-purple-300 flex items-center gap-1.5">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              Autonomous Multi-Agent Planning & Delegation
            </div>
            <p className="text-purple-300/80 leading-relaxed text-[11px]">
              The autonomous Parent Agent will automatically analyze your objective, build a dependency DAG, and coordinate Operations, Marketing, and Sales specialist agents with strict depth ≤ 2 enforcement and human approval gates.
            </p>
          </div>
        )}

        <div>
          <div className="flex justify-between items-center mb-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Task Goal & Instructions <span className="text-rose-500">*</span>
            </label>
            <span className="text-[11px] text-slate-400">
              {goal.length} / 500 chars
            </span>
          </div>
          <textarea
            rows={3}
            value={goal}
            maxLength={500}
            onChange={(e) => setGoal(e.target.value)}
            placeholder={
              activeAgent?.type === "MARKETING_AGENT"
                ? "e.g., Formulate a digital marketing campaign brief for high-intent B2B leads, simulate ad performance in MockAds, and draft creative copy."
                : activeAgent?.type === "SALES_AGENT"
                ? "e.g., Audit incoming hot leads from today, calculate intent scoring, draft personalized follow-up WhatsApp messages, and schedule review tasks."
                : activeAgent?.type === "SUPPORT_AGENT"
                ? "e.g., Audit client support tickets, analyze customer sentiment signals, identify churn risks, and schedule retention check-in tasks."
                : "e.g., Audit open CRM client notes, verify operational task priorities, check inventory items, and prepare a morning operational summary."
            }
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Run Budget Ceiling (₹ INR)
            </label>
            <input
              type="number"
              min={100}
              max={50000}
              step={50}
              value={budgetLimit}
              onChange={(e) => setBudgetLimit(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Auto-approved actions capped at ₹{activeAgent?.autoApproveCeilingInr || 500}. Higher spend prompts founder approval.
            </p>
          </div>

          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 p-3 text-xs space-y-1">
            <span className="font-semibold text-slate-700 dark:text-slate-300 block">
              Autonomous Guardrails
            </span>
            <div className="text-slate-600 dark:text-slate-400 flex items-center justify-between">
              <span>Auto-Approval Limit:</span>
              <span className="font-medium text-emerald-600 dark:text-emerald-400">₹{activeAgent?.autoApproveCeilingInr || 500}</span>
            </div>
            <div className="text-slate-600 dark:text-slate-400 flex items-center justify-between">
              <span>External Publishing:</span>
              <span className="font-medium text-amber-600 dark:text-amber-400">Requires Approval</span>
            </div>
            <div className="text-slate-600 dark:text-slate-400 flex items-center justify-between">
              <span>Multi-Agent Depth:</span>
              <span className="font-medium text-slate-900 dark:text-white">Max 2 levels</span>
            </div>
          </div>
        </div>
      </form>
    </ResponsiveModal>
  );
}
