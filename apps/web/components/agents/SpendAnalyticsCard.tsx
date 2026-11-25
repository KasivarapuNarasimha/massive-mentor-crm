"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { AgentSpendAnalytics } from "@/types/agent";

interface SpendAnalyticsCardProps {
  token: string | null;
}

export function SpendAnalyticsCard({ token }: SpendAnalyticsCardProps) {
  const [analytics, setAnalytics] = useState<AgentSpendAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    const fetchSpend = async () => {
      try {
        setLoading(true);
        const res = await api.getAgentSpendAnalytics({ days: 30 }, token);
        if (cancelled) return;
        if (res.success && res.data?.analytics) {
          setAnalytics(res.data.analytics);
        }
      } catch (err) {
        console.error("Failed to load spend analytics:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchSpend();

    return () => {
      cancelled = true;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs text-xs text-slate-400">
        Loading spend breakdown...
      </div>
    );
  }

  if (!analytics) return null;

  const totalCost = analytics.totals?.totalCostInr || 0;
  const tokenCost = analytics.totals?.totalTokenCostInr || 0;
  const externalCost = analytics.totals?.totalExternalCostInr || 0;
  const adSpendCost = analytics.byCostType?.AD_SPEND || 0;

  const tokenPct = totalCost > 0 ? Math.round((tokenCost / totalCost) * 100) : 0;
  const externalPct = totalCost > 0 ? Math.round((externalCost / totalCost) * 100) : 0;
  const adPct = totalCost > 0 ? Math.round((adSpendCost / totalCost) * 100) : 0;

  return (
    <div className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-purple-500" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            30-Day Autonomous Spend Breakdown
          </h4>
        </div>
        <span className="text-xs font-bold text-slate-900 dark:text-white">
          Total: ₹{totalCost.toFixed(2)} INR
        </span>
      </div>

      {/* Multi-segment progress bar */}
      <div className="mt-4">
        <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2.5 flex overflow-hidden">
          <div className="bg-blue-500 h-2.5 transition-all" style={{ width: `${tokenPct}%` }} title={`AI Tokens: ${tokenPct}%`} />
          <div className="bg-amber-500 h-2.5 transition-all" style={{ width: `${externalPct}%` }} title={`External Tools: ${externalPct}%`} />
          <div className="bg-emerald-500 h-2.5 transition-all" style={{ width: `${adPct}%` }} title={`Ad Spend: ${adPct}%`} />
        </div>
      </div>

      {/* Legend & Categories */}
      <div className="mt-3.5 grid grid-cols-3 gap-3 text-xs">
        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
          <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 text-[11px]">
            <span className="w-2 h-2 rounded-full bg-blue-500" />
            <span>AI Tokens ({tokenPct}%)</span>
          </div>
          <div className="mt-1 font-bold text-slate-900 dark:text-white">
            ₹{tokenCost.toFixed(2)}
          </div>
          <div className="text-[10px] text-slate-400">
            {(analytics.totals?.totalTokens || 0).toLocaleString()} tokens
          </div>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
          <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 text-[11px]">
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            <span>External APIs ({externalPct}%)</span>
          </div>
          <div className="mt-1 font-bold text-slate-900 dark:text-white">
            ₹{externalCost.toFixed(2)}
          </div>
          <div className="text-[10px] text-slate-400">WhatsApp / Tools</div>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
          <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 text-[11px]">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>Ad Sandbox / Spend ({adPct}%)</span>
          </div>
          <div className="mt-1 font-bold text-slate-900 dark:text-white">
            ₹{adSpendCost.toFixed(2)}
          </div>
          <div className="text-[10px] text-slate-400">Campaign spend</div>
        </div>
      </div>
    </div>
  );
}
