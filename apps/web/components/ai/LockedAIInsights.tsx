"use client";

import React from "react";
import { usePlan } from "@/lib/plan-context";

type Props = {
  mode?: "card" | "center";
  className?: string;
  title?: string;
};

/**
 * Reusable locked AI insights preview component for Free plan users.
 * Renders blurred synthetic placeholder preview cards (zero real customer data)
 * with a clean, high-contrast lock overlay and upgrade trigger.
 */
export function LockedAIInsights({
  mode = "card",
  className = "",
  title = "AI Insights",
}: Props) {
  const { openLock } = usePlan();

  if (mode === "center") {
    return (
      <div
        className={`relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-card ${className}`}
        data-testid="locked-ai-followup-center"
      >
        {/* Synthetic Masked Preview (Zero real customer data exposed) */}
        <div className="select-none pointer-events-none filter blur-[3.5px] opacity-35 space-y-3" aria-hidden="true">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <div className="flex gap-2">
              <span className="h-6 w-16 bg-slate-200 dark:bg-slate-700 rounded-md" />
              <span className="h-6 w-20 bg-slate-200 dark:bg-slate-700 rounded-md" />
              <span className="h-6 w-20 bg-slate-200 dark:bg-slate-700 rounded-md" />
            </div>
            <span className="h-6 w-24 bg-slate-200 dark:bg-slate-700 rounded-md" />
          </div>

          {[
            {
              lead: "Acme Enterprises Inc.",
              tag: "High Priority Lead",
              reason: "Lead viewed proposal 3 times today · AI Confidence Score 94%",
              action: "Schedule Closing Call",
            },
            {
              lead: "Global Logistics Group",
              tag: "Follow-up Overdue",
              reason: "Inbound quote requested 4 days ago · Sentiment positive",
              action: "Send WhatsApp Follow-up",
            },
            {
              lead: "Zenith Real Estate Co.",
              tag: "Deal Velocity Accelerating",
              reason: "Decision maker actively reviewing contract terms",
              action: "Send Revised Quote",
            },
          ].map((item, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 bg-slate-50/80 dark:border-slate-700 dark:bg-slate-800/40"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-800 dark:text-slate-200 text-sm">
                    {item.lead}
                  </span>
                  <span className="text-[10px] bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300 font-semibold px-2 py-0.5 rounded-full">
                    {item.tag}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{item.reason}</p>
              </div>
              <div className="h-8 px-3 bg-indigo-600/30 text-indigo-700 rounded-lg text-xs font-semibold flex items-center">
                {item.action}
              </div>
            </div>
          ))}
        </div>

        {/* Clean Modern Lock Overlay */}
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-6 text-center bg-white/75 backdrop-blur-[2px] dark:bg-slate-900/80">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 border border-indigo-100 text-indigo-600 shadow-sm dark:bg-indigo-950/60 dark:border-indigo-800/80 dark:text-indigo-400 mb-3">
            <svg
              className="h-6 w-6"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
              />
            </svg>
          </div>

          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Unlock AI Intelligence with a paid plan
          </h3>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 max-w-md leading-relaxed">
            AI-powered lead scoring, smart priority follow-ups, and 24/7 business recommendations are available on paid plans.
          </p>

          <button
            type="button"
            onClick={() => openLock("ai_sales")}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
          >
            <span>Upgrade Plan</span>
            <span>→</span>
          </button>
        </div>
      </div>
    );
  }

  // Default: Dashboard Card Format
  return (
    <article
      className={`relative overflow-hidden rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm dark:border-slate-800 dark:bg-card ${className}`}
      data-testid="locked-ai-insights-card"
    >
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-foreground flex items-center gap-2">
          <span
            className="flex h-6 w-6 items-center justify-center rounded-md bg-indigo-50 border border-indigo-100 text-[10px] font-bold text-indigo-600 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-400"
            aria-hidden
          >
            AI
          </span>
          <span>{title}</span>
          <span className="text-xs text-slate-400 dark:text-slate-500">🔒</span>
        </h3>
        <button
          type="button"
          onClick={() => openLock("ai_sales")}
          className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
        >
          Upgrade
        </button>
      </div>

      {/* Synthetic Masked Preview (Zero real customer data exposed) */}
      <div className="select-none pointer-events-none filter blur-[3px] opacity-35 space-y-2.5 py-1" aria-hidden="true">
        <div className="rounded-lg border border-slate-200 bg-slate-50/90 p-2.5 dark:border-slate-700 dark:bg-slate-800/40">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-red-400 shrink-0" />
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              High Priority Lead · Acme Corp
            </div>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Lead score 92 · Deal value ₹1,20,000 · Proposal pending review
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/90 p-2.5 dark:border-slate-700 dark:bg-slate-800/40">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-amber-400 shrink-0" />
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              WhatsApp Follow-up Due · Apex Global
            </div>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Last active 3 days ago · Predicted conversion 78%
          </p>
        </div>
      </div>

      {/* Clean Lock Overlay */}
      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-4 text-center bg-white/80 backdrop-blur-[2px] dark:bg-slate-900/85">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 shadow-sm dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-400 mb-2">
          <svg
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
            />
          </svg>
        </div>

        <h4 className="text-xs font-bold text-slate-900 dark:text-white">
          Unlock AI Intelligence with a paid plan
        </h4>
        <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300 max-w-[220px] leading-relaxed">
          AI lead scoring, smart follow-ups and business insights are available on paid plans.
        </p>

        <button
          type="button"
          onClick={() => openLock("ai_sales")}
          className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <span>Upgrade Plan</span>
          <span>→</span>
        </button>
      </div>
    </article>
  );
}
