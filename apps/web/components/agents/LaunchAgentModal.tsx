"use client";

import { useState, useEffect } from "react";
import { ResponsiveModal } from "@/components/ui/PageShell";
import type { AgentManifest, AgentBudgetStatus } from "@/types/agent";
import { getFriendlyAgentInfo } from "./agent-ux-helpers";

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
  const [selectedType, setSelectedType] = useState<string>("");
  const [goal, setGoal] = useState("");
  const [budgetLimit, setBudgetLimit] = useState<number>(500);
  const [teamMode, setTeamMode] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
  const friendly = getFriendlyAgentInfo(activeAgent?.type, activeAgent?.name, activeAgent?.description);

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
      setErrorMsg("Please tell the assistant what you would like it to do.");
      return;
    }

    if (trimmedGoal.length < 10) {
      setErrorMsg("Please add a bit more detail (at least 10 characters).");
      return;
    }

    if (budgetLimit <= 0) {
      setErrorMsg("Budget limit must be greater than zero.");
      return;
    }

    if (budget && budgetLimit > remainingDailyBudget) {
      setErrorMsg(
        `The budget limit (₹${budgetLimit.toLocaleString("en-IN")}) is higher than today's remaining workspace budget (₹${remainingDailyBudget.toLocaleString("en-IN")}).`
      );
      return;
    }

    if (budget?.isEmergencyStopActive) {
      setErrorMsg("AI assistants are currently paused by Emergency Stop. Resume operations before starting a new task.");
      return;
    }

    const idempotencyKey = `launch_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

    try {
      setSubmitting(true);
      await onLaunch({
        agentType: teamMode ? "OPERATIONS_AGENT" : selectedType || (activeAgent?.type ?? "MARKETING_AGENT"),
        goal: trimmedGoal,
        maxBudgetInr: Number(budgetLimit),
        idempotencyKey,
        isAutonomousOrchestration: teamMode,
      });
      setGoal("");
      setShowAdvanced(false);
      onClose();
    } catch (err: unknown) {
      setErrorMsg((err instanceof Error ? err.message : undefined) || "Could not start this task. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title="Start an AI Task"
      size="lg"
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 transition"
          >
            {showAdvanced ? "Hide Advanced Settings" : "Advanced Settings"}
          </button>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting || !goal.trim() || goal.trim().length < 10 || (budget?.isEmergencyStopActive ?? false)}
              className="px-5 py-2 text-sm font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white transition flex items-center gap-2"
            >
              {submitting ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Starting...</span>
                </>
              ) : (
                <span>Start Task</span>
              )}
            </button>
          </div>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5 py-1 bg-white text-slate-900">
        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700"
          >
            {errorMsg}
          </div>
        )}

        {/* 1. Selected Agent Card + Simple Switcher */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-slate-900">{friendly.displayName}</div>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{friendly.shortRole}</p>
            </div>
          </div>

          {agents.length > 1 && (
            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-200/80">
              {agents.map((ag) => {
                const info = getFriendlyAgentInfo(ag.type, ag.name, ag.description);
                const isSelected = (selectedType || activeAgent?.type) === ag.type;
                return (
                  <button
                    key={ag.type}
                    type="button"
                    onClick={() => handleAgentChange(ag.type)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                      isSelected
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-white text-slate-700 border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    {info.displayName}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 2. Main Prompt Question */}
        <div className="space-y-2">
          <label
            htmlFor="agent-task-goal"
            className="block text-sm font-semibold text-slate-900"
          >
            What would you like this agent to do?
          </label>
          <textarea
            id="agent-task-goal"
            rows={4}
            value={goal}
            maxLength={500}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="Describe your task in plain English..."
            className="w-full rounded-xl border border-slate-200 bg-white p-3.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition"
          />
          <div className="flex justify-between items-center text-[11px] text-slate-500">
            <span>Write naturally — no technical setup needed.</span>
            <span>{goal.length} / 500</span>
          </div>
        </div>

        {/* 3. Simple Example Prompts */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-500">Try an example</div>
          <div className="flex flex-col gap-1.5">
            {friendly.examples.map((example, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setGoal(example)}
                className="text-left px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs text-slate-700 transition"
              >
                “{example}”
              </button>
            ))}
          </div>
        </div>

        {/* 4. Optional Advanced Settings (Collapsed by Default) */}
        {showAdvanced && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
            <div className="text-xs font-semibold text-slate-700">Advanced Settings (Optional)</div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Maximum Spend Limit (₹ INR)
                </label>
                <input
                  type="number"
                  min={100}
                  max={50000}
                  step={50}
                  value={budgetLimit}
                  onChange={(e) => setBudgetLimit(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-slate-400"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Available today: ₹{remainingDailyBudget.toLocaleString("en-IN")}
                </p>
              </div>

              <div className="flex items-start gap-2.5 pt-1">
                <input
                  id="team-coordination-toggle"
                  type="checkbox"
                  checked={teamMode}
                  onChange={(e) => setTeamMode(e.target.checked)}
                  className="mt-1 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                />
                <label htmlFor="team-coordination-toggle" className="text-xs text-slate-700 cursor-pointer">
                  <span className="font-medium block">Coordinate multiple assistants</span>
                  <span className="text-[11px] text-slate-500">
                    Let assistants collaborate across marketing, sales, and operations when needed.
                  </span>
                </label>
              </div>
            </div>
          </div>
        )}
      </form>
    </ResponsiveModal>
  );
}
