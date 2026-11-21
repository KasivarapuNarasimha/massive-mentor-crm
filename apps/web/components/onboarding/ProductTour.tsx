"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "@/lib/auth-context";
import { usePortal } from "@/lib/portal-context";
import { api } from "@/lib/api";

export interface TourStep {
  id: string;
  targetSelector?: string;
  title: string;
  description: string;
  moduleKey?: string;
  position?: "top" | "bottom" | "left" | "right" | "center";
}

const ALL_TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    title: "Welcome to Massive Mentor CRM",
    description:
      "Let's take a quick interactive tour of your customized workspace to help you get started with high productivity.",
    position: "center",
  },
  {
    id: "dashboard",
    targetSelector: '[data-tour="dashboard-overview"]',
    title: "Executive Dashboard",
    description:
      "Monitor your sales performance, pipeline health, conversion metrics, and today's urgent follow-ups in real time.",
    position: "bottom",
  },
  {
    id: "sidebar",
    targetSelector: '[data-tour="sidebar"]',
    title: "Main Navigation",
    description:
      "Quickly navigate between your sales pipeline, productivity tools, customer directories, and workspace settings.",
    position: "right",
  },
  {
    id: "leads",
    targetSelector: '[data-tour="nav-leads"]',
    title: "Lead Management",
    description:
      "Capture, organize, and assign customer inquiries. Track lead stages, sources, and log WhatsApp messages.",
    moduleKey: "leads",
    position: "right",
  },
  {
    id: "deals",
    targetSelector: '[data-tour="nav-deals"]',
    title: "Deals & Pipeline",
    description:
      "Visualize your sales funnel with customized Kanban stages tailored specifically to your business type.",
    moduleKey: "deals",
    position: "right",
  },
  {
    id: "tasks",
    targetSelector: '[data-tour="nav-tasks"]',
    title: "Tasks & Follow-ups",
    description:
      "Keep your deals moving forward. Schedule follow-up calls, client visits, and task reminders for your team.",
    moduleKey: "tasks",
    position: "right",
  },
  {
    id: "clients",
    targetSelector: '[data-tour="nav-clients"]',
    title: "Clients & Accounts",
    description:
      "Centralized 360-degree customer records with full activity logs, documents, notes, and contact history.",
    moduleKey: "clients",
    position: "right",
  },
  {
    id: "reports",
    targetSelector: '[data-tour="nav-reports"]',
    title: "Reports & Analytics",
    description:
      "Track conversion ratios, team quota fulfillment, and export comprehensive business reports in one click.",
    moduleKey: "reports",
    position: "right",
  },
  {
    id: "ai_sales",
    targetSelector: '[data-tour="nav-ai-sales"]',
    title: "AI Sales Intelligence",
    description:
      "Accelerate closing with automated proposal generation, SWOT competitive analysis, and next-action advice.",
    moduleKey: "ai_sales",
    position: "right",
  },
  {
    id: "settings",
    targetSelector: '[data-tour="nav-settings"]',
    title: "Workspace Settings",
    description:
      "Customize fields, update business profiles, invite team members, and adjust your pipelines whenever needed.",
    position: "top",
  },
];

const TOUR_STORAGE_KEY = "massive_mentor_tour_state_v1";

export function ProductTour() {
  const { token } = useAuth();
  const { portal } = usePortal();

  const [isOpen, setIsOpen] = useState(false);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);

  // Filter steps based on active modules in portal
  const activeSteps = useMemo(() => {
    if (!portal || !portal.modules) return ALL_TOUR_STEPS;
    return ALL_TOUR_STEPS.filter((step) => {
      if (!step.moduleKey) return true;
      return portal.modules.includes(step.moduleKey);
    });
  }, [portal]);

  const currentStep = activeSteps[currentStepIndex] || activeSteps[0];

  // Check initial tour state on mount or when ?tour=start is in URL
  useEffect(() => {
    if (typeof window === "undefined") return;
    const urlParams = new URLSearchParams(window.location.search);
    const forceStart = urlParams.get("tour") === "start";

    const saved = localStorage.getItem(TOUR_STORAGE_KEY);
    if (forceStart) {
      setIsOpen(true);
      setCurrentStepIndex(0);
      // Clean query parameter from address bar
      window.history.replaceState({}, document.title, window.location.pathname);
    } else if (!saved) {
      // First time user on dashboard
      setIsOpen(true);
      setCurrentStepIndex(0);
    }
  }, []);

  // Listen for global restart tour events
  useEffect(() => {
    const handleRestart = () => {
      setIsOpen(true);
      setCurrentStepIndex(0);
    };
    window.addEventListener("restart-product-tour", handleRestart);
    return () => window.removeEventListener("restart-product-tour", handleRestart);
  }, []);

  // Highlight and position on target element
  const updateTargetPosition = useCallback(() => {
    if (!isOpen || !currentStep?.targetSelector) {
      setTargetRect(null);
      return;
    }

    const el = document.querySelector(currentStep.targetSelector);
    if (el) {
      // Scroll element into view smoothly if not visible
      el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
      const rect = el.getBoundingClientRect();
      setTargetRect(rect);
    } else {
      setTargetRect(null);
    }
  }, [isOpen, currentStep]);

  useEffect(() => {
    updateTargetPosition();
    window.addEventListener("resize", updateTargetPosition);
    window.addEventListener("scroll", updateTargetPosition, true);
    return () => {
      window.removeEventListener("resize", updateTargetPosition);
      window.removeEventListener("scroll", updateTargetPosition, true);
    };
  }, [updateTargetPosition]);

  const handleNext = () => {
    if (currentStepIndex < activeSteps.length - 1) {
      setCurrentStepIndex((prev) => prev + 1);
    } else {
      handleFinish();
    }
  };

  const handlePrev = () => {
    if (currentStepIndex > 0) {
      setCurrentStepIndex((prev) => prev - 1);
    }
  };

  const handleFinish = () => {
    setIsOpen(false);
    if (typeof window !== "undefined") {
      localStorage.setItem(TOUR_STORAGE_KEY, JSON.stringify({ completed: true, timestamp: Date.now() }));
    }
    if (token) {
      api.updateTourProgress({ tourCompleted: true, currentStep: activeSteps.length }, token).catch(() => {});
    }
  };

  const handleSkip = () => {
    setIsOpen(false);
    if (typeof window !== "undefined") {
      localStorage.setItem(TOUR_STORAGE_KEY, JSON.stringify({ completed: true, skipped: true, timestamp: Date.now() }));
    }
    if (token) {
      api.updateTourProgress({ tourCompleted: true, currentStep: currentStepIndex }, token).catch(() => {});
    }
  };

  if (!isOpen) return null;

  // Determine popover position
  const isCenter = currentStep.position === "center" || !targetRect;

  return (
    <div className="fixed inset-0 z-[9999] pointer-events-auto">
      {/* Dimmed backdrop */}
      <div
        className="absolute inset-0 bg-black/60 transition-opacity duration-300 backdrop-blur-[1px]"
        onClick={handleSkip}
      />

      {/* Target Spotlight cutout / highlight */}
      {targetRect && (
        <div
          className="absolute rounded-xl border-2 border-violet-400 bg-violet-400/10 shadow-[0_0_0_9999px_rgba(0,0,0,0.55)] transition-all duration-300 pointer-events-none"
          style={{
            top: targetRect.top - 4,
            left: targetRect.left - 4,
            width: targetRect.width + 8,
            height: targetRect.height + 8,
          }}
        />
      )}

      {/* Popover Card */}
      <div
        className={`absolute z-10 transition-all duration-300 ${
          isCenter
            ? "top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[92vw] max-w-md"
            : "w-[92vw] max-w-sm"
        }`}
        style={
          !isCenter && targetRect
            ? {
                top: Math.min(
                  window.innerHeight - 260,
                  Math.max(16, targetRect.bottom + 12)
                ),
                left: Math.min(
                  window.innerWidth - 360,
                  Math.max(16, targetRect.left)
                ),
              }
            : undefined
        }
      >
        <div className="bg-card text-card-foreground border border-border shadow-2xl rounded-2xl p-5 sm:p-6 space-y-4">
          {/* Header */}
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-400">
              Product Tour · Step {currentStepIndex + 1} of {activeSteps.length}
            </span>
            <button
              type="button"
              onClick={handleSkip}
              className="text-xs text-muted-foreground hover:text-foreground p-1"
            >
              Skip
            </button>
          </div>

          {/* Body */}
          <div>
            <h3 className="text-base sm:text-lg font-bold text-foreground">
              {currentStep.title}
            </h3>
            <p className="mt-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              {currentStep.description}
            </p>
          </div>

          {/* Progress bar */}
          <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-violet-600 transition-all duration-300"
              style={{
                width: `${((currentStepIndex + 1) / activeSteps.length) * 100}%`,
              }}
            />
          </div>

          {/* Navigation Controls */}
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={handlePrev}
              disabled={currentStepIndex === 0}
              className="px-3 py-1.5 rounded-lg border border-border text-xs font-medium text-foreground hover:bg-slate-100 dark:hover:bg-accent/40 disabled:opacity-30 disabled:pointer-events-none"
            >
              Previous
            </button>

            <div className="flex items-center gap-2">
              {currentStepIndex < activeSteps.length - 1 ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold shadow-sm transition-all"
                >
                  Next →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleFinish}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition-all"
                >
                  Finish Tour ✓
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Global trigger helper for restarting product tour */
export function restartProductTour() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("restart-product-tour"));
  }
}
