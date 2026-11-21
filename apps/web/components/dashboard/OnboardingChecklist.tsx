"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { restartProductTour } from "@/components/onboarding/ProductTour";

export interface ChecklistItem {
  id: string;
  label: string;
  description: string;
  completed: boolean;
  href?: string;
  action?: string;
}

export function OnboardingChecklist() {
  const { token } = useAuth();
  const [loading, setLoading] = useState(true);
  const [dismissed, setDismissed] = useState(false);
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [stats, setStats] = useState<{
    leadCount: number;
    maxLeads: number;
    memberCount: number;
    maxUsers: number;
    plan: string;
  }>({
    leadCount: 0,
    maxLeads: 500,
    memberCount: 1,
    maxUsers: 2,
    plan: "free",
  });

  const loadChecklist = useCallback(async () => {
    if (!token) return;
    try {
      const res = await api.getOnboardingChecklist(token);
      if (res.success && res.data) {
        setItems(res.data.items);
        setDismissed(res.data.dismissed);
        if (res.data.stats) {
          setStats(res.data.stats);
        }
      }
    } catch {
      // Non-blocking
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadChecklist();
  }, [loadChecklist]);

  const handleDismiss = async () => {
    setDismissed(true);
    if (token) {
      await api.dismissChecklist(token).catch(() => {});
    }
  };

  const handleReopen = async () => {
    setDismissed(false);
    if (token) {
      await api.reopenChecklist(token).catch(() => {});
    }
  };

  if (loading) return null;

  const completedCount = items.filter((i) => i.completed).length;
  const totalCount = items.length || 6;
  const progressPercent = Math.round((completedCount / totalCount) * 100);

  if (dismissed) {
    return (
      <div className="flex justify-end mb-4">
        <button
          type="button"
          onClick={handleReopen}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card text-xs font-medium text-muted-foreground hover:text-foreground shadow-xs transition-colors"
        >
          <span>📋</span>
          <span>Show Getting Started Checklist ({completedCount}/{totalCount})</span>
        </button>
      </div>
    );
  }

  return (
    <div className="mb-6 rounded-2xl border border-violet-500/20 bg-gradient-to-br from-violet-50/50 via-card to-indigo-50/30 dark:from-violet-950/20 dark:via-card dark:to-indigo-950/10 p-5 sm:p-6 shadow-sm transition-all">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border/60">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-lg">🚀</span>
            <h2 className="text-base sm:text-lg font-bold text-foreground">
              Getting Started with Massive Mentor CRM
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300 text-[11px] font-semibold">
              Free Plan
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Complete these essential steps to set up your sales automation and workflow.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {/* Usage pill */}
          <div className="text-right hidden md:block">
            <div className="text-xs font-semibold text-foreground">
              {stats.leadCount} / {stats.maxLeads} Leads
            </div>
            <div className="text-[10px] text-muted-foreground">
              {stats.memberCount} / {stats.maxUsers} Active Seats
            </div>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            className="text-xs text-muted-foreground hover:text-foreground px-2 py-1 rounded-md hover:bg-slate-100 dark:hover:bg-accent/40 transition-colors"
            title="Dismiss checklist"
          >
            Dismiss
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="py-4">
        <div className="flex justify-between items-center text-xs font-medium mb-1.5">
          <span className="text-muted-foreground">
            Setup Progress: <strong className="text-foreground">{completedCount} of {totalCount} completed</strong>
          </span>
          <span className="font-semibold text-violet-600 dark:text-violet-400">
            {progressPercent}%
          </span>
        </div>
        <div className="h-2 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-violet-600 to-indigo-600 transition-all duration-500 ease-out"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Checklist Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
        {items.map((item) => {
          const isAction = item.action === "restart_tour";
          return (
            <div
              key={item.id}
              className={`p-3.5 rounded-xl border text-left transition-all flex items-start gap-3 ${
                item.completed
                  ? "border-emerald-500/20 bg-emerald-50/30 dark:bg-emerald-950/10 opacity-80"
                  : "border-border bg-card hover:border-violet-300 dark:hover:border-violet-800"
              }`}
            >
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center text-xs shrink-0 mt-0.5 ${
                  item.completed
                    ? "bg-emerald-500 text-white font-bold"
                    : "border-2 border-border text-transparent"
                }`}
              >
                ✓
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <h4
                    className={`text-xs font-semibold ${
                      item.completed
                        ? "line-through text-muted-foreground"
                        : "text-foreground"
                    }`}
                  >
                    {item.label}
                  </h4>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">
                  {item.description}
                </p>

                <div className="mt-2">
                  {isAction ? (
                    <button
                      type="button"
                      onClick={() => restartProductTour()}
                      className="inline-flex text-[11px] font-semibold text-violet-600 dark:text-violet-400 hover:underline"
                    >
                      {item.completed ? "Replay Tour ↺" : "Start Tour →"}
                    </button>
                  ) : item.href ? (
                    <Link
                      href={item.href}
                      className="inline-flex text-[11px] font-semibold text-violet-600 dark:text-violet-400 hover:underline"
                    >
                      {item.completed ? "Review" : "Complete Now →"}
                    </Link>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Upgrade Banner for Free Plan */}
      <div className="mt-4 pt-4 border-t border-border/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
        <span className="text-muted-foreground">
          Need more than 2 users or 500 leads? Upgrade to Starter or Professional for unlimited pipelines & WhatsApp automation.
        </span>
        <Link
          href="/dashboard/billing"
          className="px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white font-semibold shrink-0 shadow-xs transition-colors"
        >
          View Plans & Upgrade
        </Link>
      </div>
    </div>
  );
}
