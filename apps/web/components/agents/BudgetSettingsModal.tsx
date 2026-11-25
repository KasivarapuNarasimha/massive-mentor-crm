"use client";

import { useState, useEffect } from "react";
import { ResponsiveModal } from "@/components/ui/PageShell";
import { api } from "@/lib/api";
import type { AgentBudgetStatus } from "@/types/agent";

interface BudgetSettingsModalProps {
  open: boolean;
  budget: AgentBudgetStatus | null;
  token: string | null;
  onClose: () => void;
  onSaved: () => void;
}

export function BudgetSettingsModal({
  open,
  budget,
  token,
  onClose,
  onSaved,
}: BudgetSettingsModalProps) {
  const [dailyLimit, setDailyLimit] = useState<number>(5000);
  const [monthlyLimit, setMonthlyLimit] = useState<number>(50000);
  const [autoApproveCeiling, setAutoApproveCeiling] = useState<number>(500);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (budget) {
      setDailyLimit(budget.dailyLimitInr || 5000);
      setMonthlyLimit(budget.monthlyLimitInr || 50000);
    }
  }, [budget]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || submitting) return;

    if (dailyLimit <= 0 || monthlyLimit <= 0) {
      setErrorMsg("Daily and monthly spend limits must be greater than zero.");
      return;
    }

    if (dailyLimit > monthlyLimit) {
      setErrorMsg("Daily spend limit cannot exceed monthly spend limit.");
      return;
    }

    try {
      setSubmitting(true);
      setErrorMsg(null);
      const res = await api.updateAgentBudget(
        {
          dailyLimitInr: Number(dailyLimit),
          monthlyLimitInr: Number(monthlyLimit),
          autoApproveCeiling: Number(autoApproveCeiling),
        },
        token
      );
      if (res.success) {
        onSaved();
        onClose();
      } else {
        setErrorMsg(res.error || "Failed to update workspace budget policy.");
      }
    } catch (err: unknown) {
      setErrorMsg((err instanceof Error ? err.message : undefined) || "Failed to update workspace budget policy.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title="Autonomous Agent Financial Safety Limits"
      size="md"
      footer={
        <div className="flex w-full justify-end gap-2.5">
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
            disabled={submitting}
            className="px-5 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white shadow-sm transition flex items-center gap-2"
          >
            {submitting ? "Saving Limits..." : "Save Budget Policies"}
          </button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4 py-2 text-sm">
        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
            Workspace Daily Spend Ceiling (₹ INR)
          </label>
          <input
            type="number"
            min={500}
            max={500000}
            step={500}
            value={dailyLimit}
            onChange={(e) => setDailyLimit(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
          <p className="mt-1 text-xs text-slate-500">
            Current daily spend: ₹{budget?.dailySpentInr || 0}
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
            Workspace Monthly Spend Ceiling (₹ INR)
          </label>
          <input
            type="number"
            min={1000}
            max={5000000}
            step={1000}
            value={monthlyLimit}
            onChange={(e) => setMonthlyLimit(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
          <p className="mt-1 text-xs text-slate-500">
            Current monthly spend: ₹{budget?.monthlySpentInr || 0}
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
            Auto-Approval Threshold Cap (₹ INR)
          </label>
          <input
            type="number"
            min={0}
            max={500}
            step={50}
            value={autoApproveCeiling}
            onChange={(e) => setAutoApproveCeiling(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
          <p className="mt-1 text-xs text-slate-500">
            Hard policy ceiling is ₹500. Actions exceeding this or with external impact always require approval.
          </p>
        </div>
      </form>
    </ResponsiveModal>
  );
}
