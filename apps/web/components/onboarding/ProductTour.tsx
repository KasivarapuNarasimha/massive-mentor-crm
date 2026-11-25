"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/lib/auth-context";
import { usePortal } from "@/lib/portal-context";
import { api } from "@/lib/api";

export interface TourStep {
  id: string;
  targetSelector?: string;
  title: string;
  whatItDoes: string;
  whyNeeded: string;
  howToUse: string;
  moduleKey?: string;
  position?: "top" | "bottom" | "left" | "right" | "center";
}

const ALL_TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    title: "Welcome to Massive Mentor CRM",
    whatItDoes:
      "Massive Mentor CRM is your all-in-one AI-powered customer relationship, pipeline management, and revenue growth operating system.",
    whyNeeded:
      "Unifies your entire sales operations, team collaboration, automated marketing, and AI intelligence in a single cohesive workspace.",
    howToUse:
      "Follow this interactive walkthrough to explore each module, or jump directly into your dashboard whenever you're ready.",
    position: "center",
  },
  {
    id: "dashboard",
    targetSelector: '[data-tour="dashboard-overview"]',
    title: "Executive Dashboard & Quick Actions",
    whatItDoes:
      "Real-time birds-eye view of your business KPIs, urgent follow-ups, revenue pipeline health, and onboarding progress.",
    whyNeeded:
      "Instantly know where your revenue stands, identify stalled deals, and take immediate action on today's highest-priority items.",
    howToUse:
      "Review morning summary cards, monitor conversion rates, and launch rapid lead capture with one click.",
    position: "bottom",
  },
  {
    id: "sidebar",
    targetSelector: '[data-tour="sidebar"]',
    title: "Unified Navigation Hub",
    whatItDoes:
      "Organized workspace navigation giving you instant access to all core CRM modules, AI tools, and enterprise settings.",
    whyNeeded:
      "Streamlines daily workflows by keeping every department tool just one click away without cognitive clutter.",
    howToUse:
      "Click any section to switch modules, or toggle the collapse arrow at the bottom to maximize your workspace.",
    position: "right",
  },
  {
    id: "leads",
    targetSelector: '[data-tour="nav-leads"]',
    title: "Lead Management & Inbound Capture",
    whatItDoes:
      "Captures, organizes, scores, and segments potential customer inquiries from web forms, WhatsApp, and manual entry.",
    whyNeeded:
      "Prevents prospects from slipping through the cracks and ensures every prospect receives fast, timely engagement.",
    howToUse:
      "Create new leads manually or import CSV spreadsheets, assign lead owners, and track lead quality.",
    moduleKey: "leads",
    position: "right",
  },
  {
    id: "clients",
    targetSelector: '[data-tour="nav-clients"]',
    title: "360° Contacts & Client Directory",
    whatItDoes:
      "Maintains centralized records for all converted customers, accounts, transaction history, notes, and documents.",
    whyNeeded:
      "Builds deep long-term customer relationships with complete visibility into past conversations and purchase history.",
    howToUse:
      "Click into any client record to log notes, upload contracts, review past deals, and schedule follow-ups.",
    moduleKey: "clients",
    position: "right",
  },
  {
    id: "deals",
    targetSelector: '[data-tour="nav-deals"]',
    title: "Deals & Visual Kanban Pipeline",
    whatItDoes:
      "Visualizes your sales opportunities across customizable pipeline stages tailored specifically to your business.",
    whyNeeded:
      "Accurately forecast upcoming revenue, track win/loss rates, and focus sales reps on closing high-value deals.",
    howToUse:
      "Drag and drop deal cards across stages as conversations advance from discovery to proposal and closed-won.",
    moduleKey: "deals",
    position: "right",
  },
  {
    id: "tasks",
    targetSelector: '[data-tour="nav-tasks"]',
    title: "Tasks & Smart Follow-Up Automation",
    whatItDoes:
      "Schedules and assigns action items, client call reminders, proposal deadlines, and follow-up activities.",
    whyNeeded:
      "Consistent follow-up is the #1 factor in closing deals; keeps your entire team accountable and on schedule.",
    howToUse:
      "Create prioritized tasks linked directly to leads or deals, set due dates, and mark them complete as you execute.",
    moduleKey: "tasks",
    position: "right",
  },
  {
    id: "meetings",
    targetSelector: '[data-tour="nav-meetings"]',
    title: "Calendar & Meeting Scheduler",
    whatItDoes:
      "Schedules discovery calls, client meetings, product demos, and property site visits with synced calendars.",
    whyNeeded:
      "Eliminates back-and-forth scheduling emails and prevents double-booking across your sales team.",
    howToUse:
      "Book meeting slots, link attendees to CRM contacts, and automatically generate calendar reminders.",
    moduleKey: "meetings",
    position: "right",
  },
  {
    id: "marketing",
    targetSelector: '[data-tour="nav-marketing"]',
    title: "Omnichannel Marketing Campaigns",
    whatItDoes:
      "Designs, schedules, and triggers automated email, SMS, and targeted promotional nurture campaigns.",
    whyNeeded:
      "Nurtures cold prospects into sales-ready leads on autopilot without consuming manual rep hours.",
    howToUse:
      "Build targeted audience segments, craft message templates, and track open and click-through conversions.",
    moduleKey: "marketing",
    position: "right",
  },
  {
    id: "whatsapp",
    targetSelector: '[data-tour="nav-whatsapp"]',
    title: "WhatsApp Cloud API & Shared Inbox",
    whatItDoes:
      "Integrates official WhatsApp Business API for team-wide chat, broadcast templates, and real-time customer messaging.",
    whyNeeded:
      "WhatsApp delivers 98% open rates in modern business; communicate with leads on their favorite channel.",
    howToUse:
      "Connect your WhatsApp number, send approved template notifications, and reply directly from the shared inbox.",
    moduleKey: "whatsapp",
    position: "right",
  },
  {
    id: "reports",
    targetSelector: '[data-tour="nav-reports"]',
    title: "Reports & Performance Analytics",
    whatItDoes:
      "Generates in-depth conversion charts, sales velocity graphs, team activity leaderboards, and revenue analytics.",
    whyNeeded:
      "Replaces guesswork with concrete data to optimize your sales funnel and reward top-performing reps.",
    howToUse:
      "Filter analytics by date range, department, or deal stage, and export reports for executive reviews.",
    moduleKey: "reports",
    position: "right",
  },
  {
    id: "ai_sales",
    targetSelector: '[data-tour="nav-ai-sales"]',
    title: "AI Sales Intelligence Engine",
    whatItDoes:
      "Leverages cutting-edge LLMs to generate commercial proposals, perform SWOT competitive analysis, and advise next best actions.",
    whyNeeded:
      "Supercharges sales reps by automating research and drafting, cutting proposal turn-around from hours to seconds.",
    howToUse:
      "Open any lead or deal, trigger AI Sales Assist, and let the engine draft custom pitch decks and closing strategies.",
    moduleKey: "ai_sales",
    position: "right",
  },
  {
    id: "teams",
    targetSelector: '[data-tour="nav-teams"]',
    title: "Team Roles & Member Access",
    whatItDoes:
      "Manages employee accounts, role-based access permissions, territory assignments, and performance monitoring.",
    whyNeeded:
      "Ensures data security and proper segregation of duties as your sales organization scales.",
    howToUse:
      "Invite team members via email, assign them roles (Admin, Manager, Agent), and set access boundaries.",
    moduleKey: "teams",
    position: "right",
  },
  {
    id: "finance",
    targetSelector: '[data-tour="nav-finance"]',
    title: "Finance, Invoices & Quotations",
    whatItDoes:
      "Creates professional quotations, pro-forma invoices, tracks payment milestones, and monitors accounts receivable.",
    whyNeeded:
      "Bridges the gap between closing a deal and getting paid, preventing billing errors and revenue leakage.",
    howToUse:
      "Generate branded PDF estimates directly from won deals, send payment links, and record received funds.",
    moduleKey: "finance",
    position: "right",
  },
  {
    id: "erp",
    targetSelector: '[data-tour="nav-erp"]',
    title: "ERP, Products & Inventory Control",
    whatItDoes:
      "Catalogs physical and digital products, tracks multi-warehouse inventory, purchase orders, and vendor shipments.",
    whyNeeded:
      "Ensures sales reps quote accurate stock availability and prevents overselling backorders.",
    howToUse:
      "Add your product catalog with SKUs and unit pricing, track stock thresholds, and issue purchase orders.",
    moduleKey: "erp",
    position: "right",
  },
  {
    id: "settings",
    targetSelector: '[data-tour="nav-settings"]',
    title: "Workspace Settings & Customization",
    whatItDoes:
      "Configures your company branding, custom fields, pipeline stages, security policies, and integrations.",
    whyNeeded:
      "Molds Massive Mentor CRM to fit your exact business terminology, workflows, and regulatory requirements.",
    howToUse:
      "Upload your corporate logo, configure custom fields, and customize notification preferences.",
    position: "top",
  },
  {
    id: "finish",
    title: "You're All Set to Scale!",
    whatItDoes:
      "Completes the interactive walkthrough and unlocks full workspace control.",
    whyNeeded:
      "You now know where every high-impact sales and operations tool lives in Massive Mentor CRM.",
    howToUse:
      "Complete your Getting Started checklist on the dashboard, add your first real lead, and start closing deals!",
    position: "center",
  },
];

const TOUR_STORAGE_KEY = "massive_mentor_tour_state_v1";

export function ProductTour() {
  const { token } = useAuth();
  const { portal } = usePortal();

  const [mounted, setMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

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
      window.history.replaceState({}, document.title, window.location.pathname);
    } else if (!saved) {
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

  // Dispatch auto-expansion to sidebar before locating element
  const notifySidebarExpand = useCallback(() => {
    if (typeof window !== "undefined" && isOpen) {
      window.dispatchEvent(
        new CustomEvent("expand-sidebar-for-tour", {
          detail: {
            stepId: currentStep?.id,
            targetSelector: currentStep?.targetSelector,
            moduleKey: currentStep?.moduleKey,
          },
        })
      );
    }
  }, [isOpen, currentStep]);

  // Highlight and position on target element
  const updateTargetPosition = useCallback(() => {
    if (!isOpen || !currentStep?.targetSelector) {
      setTargetRect(null);
      return;
    }

    notifySidebarExpand();

    // Small delay to allow any transition or DOM accordion expansion to complete
    requestAnimationFrame(() => {
      const el = document.querySelector(currentStep.targetSelector!);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setTargetRect(rect);
        } else {
          setTargetRect(null);
        }
      } else {
        setTargetRect(null);
      }
    });
  }, [isOpen, currentStep, notifySidebarExpand]);

  useEffect(() => {
    updateTargetPosition();
    const timer = setTimeout(updateTargetPosition, 100);
    window.addEventListener("resize", updateTargetPosition);
    window.addEventListener("scroll", updateTargetPosition, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", updateTargetPosition);
      window.removeEventListener("scroll", updateTargetPosition, true);
    };
  }, [updateTargetPosition, currentStepIndex]);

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
      localStorage.setItem(
        TOUR_STORAGE_KEY,
        JSON.stringify({ completed: true, timestamp: Date.now() })
      );
    }
    if (token) {
      api.updateTourProgress({ tourCompleted: true, currentStep: activeSteps.length }, token).catch(() => {});
    }
  };

  const handleSkip = () => {
    setIsOpen(false);
    if (typeof window !== "undefined") {
      localStorage.setItem(
        TOUR_STORAGE_KEY,
        JSON.stringify({ completed: true, skipped: true, timestamp: Date.now() })
      );
    }
    if (token) {
      api.updateTourProgress({ tourCompleted: true, currentStep: currentStepIndex }, token).catch(() => {});
    }
  };

  const handleReplay = () => {
    setCurrentStepIndex(0);
    updateTargetPosition();
  };

  if (!mounted || !isOpen) return null;

  const isCenter = currentStep.position === "center" || !targetRect;

  // Responsive card positioning with guaranteed viewport bounds
  let cardStyle: React.CSSProperties = {};
  if (isCenter || !targetRect) {
    cardStyle = {
      position: "fixed",
      top: "50%",
      left: "50%",
      transform: "translate(-50%, -50%)",
      maxWidth: "520px",
      width: "92vw",
      zIndex: 100000,
    };
  } else {
    const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
    const vh = typeof window !== "undefined" ? window.innerHeight : 800;
    const cardWidth = Math.min(440, vw - 32);
    const estimatedHeight = 440;

    const isSidebarTarget = targetRect.left < 340;
    if (isSidebarTarget) {
      const leftPos = Math.min(vw - cardWidth - 16, Math.max(16, targetRect.right + 20));
      const topPos = Math.max(16, Math.min(vh - estimatedHeight - 16, targetRect.top - 20));
      cardStyle = {
        position: "fixed",
        top: `${topPos}px`,
        left: `${leftPos}px`,
        maxWidth: `${cardWidth}px`,
        width: "92vw",
        zIndex: 100000,
      };
    } else if (currentStep.position === "bottom" || targetRect.top < 200) {
      let topPos = targetRect.bottom + 16;
      if (topPos + estimatedHeight > vh - 16) {
        topPos = Math.max(16, targetRect.top - estimatedHeight - 16);
      }
      topPos = Math.min(vh - estimatedHeight - 16, Math.max(16, topPos));
      const leftPos = Math.max(16, Math.min(vw - cardWidth - 16, targetRect.left));
      cardStyle = {
        position: "fixed",
        top: `${topPos}px`,
        left: `${leftPos}px`,
        maxWidth: `${cardWidth}px`,
        width: "92vw",
        zIndex: 100000,
      };
    } else {
      let topPos = targetRect.top - estimatedHeight - 16;
      if (topPos < 16) {
        topPos = Math.min(vh - estimatedHeight - 16, targetRect.bottom + 16);
      }
      topPos = Math.max(16, Math.min(vh - estimatedHeight - 16, topPos));
      const leftPos = Math.max(16, Math.min(vw - cardWidth - 16, targetRect.left));
      cardStyle = {
        position: "fixed",
        top: `${topPos}px`,
        left: `${leftPos}px`,
        maxWidth: `${cardWidth}px`,
        width: "92vw",
        zIndex: 100000,
      };
    }
  }

  const isLastStep = currentStepIndex === activeSteps.length - 1;

  const tourContent = (
    <div
      className="fixed inset-0 z-[99990] pointer-events-auto select-none"
      data-testid="product-tour-modal"
    >
      {/* Dimmed backdrop */}
      <div
        className="fixed inset-0 z-[99991] bg-black/70 backdrop-blur-[2px] transition-opacity duration-300"
        onClick={handleSkip}
      />

      {/* Target Spotlight cutout / highlight ring */}
      {targetRect && (
        <div
          className="fixed rounded-xl border-2 border-violet-400 bg-violet-400/20 ring-4 ring-violet-500/40 shadow-[0_0_35px_rgba(139,92,246,0.5)] transition-all duration-300 pointer-events-none z-[99995]"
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
        className="fixed z-[100000] bg-slate-900 border border-slate-700/90 text-white rounded-2xl shadow-[0_25px_60px_rgba(0,0,0,0.85)] p-5 sm:p-6 transition-all duration-300 pointer-events-auto select-text"
        style={cardStyle}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center h-5 px-2 rounded-full text-[10px] font-bold uppercase tracking-wider bg-violet-500/20 text-violet-300 border border-violet-500/30">
              Step {currentStepIndex + 1} of {activeSteps.length}
            </span>
            <span className="text-xs text-slate-400 font-medium hidden sm:inline">
              Interactive Product Tour
            </span>
          </div>
          <button
            type="button"
            onClick={handleSkip}
            className="text-slate-400 hover:text-white p-1 rounded-md hover:bg-slate-800 text-xs transition-colors"
            title="Close Tour"
          >
            ✕
          </button>
        </div>

        {/* Title */}
        <div className="mt-3">
          <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
            <span>{currentStep.title}</span>
          </h3>
        </div>

        {/* 3-Part Explanation */}
        <div className="mt-3 space-y-2.5 text-xs sm:text-sm text-slate-300">
          <div className="p-2.5 rounded-lg bg-slate-800/80 border border-slate-700/50">
            <span className="font-semibold text-violet-300 block mb-0.5">📌 What it does:</span>
            <span className="leading-relaxed text-slate-200">{currentStep.whatItDoes}</span>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-800/80 border border-slate-700/50">
            <span className="font-semibold text-sky-300 block mb-0.5">💡 Why you need it:</span>
            <span className="leading-relaxed text-slate-200">{currentStep.whyNeeded}</span>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-800/80 border border-slate-700/50">
            <span className="font-semibold text-emerald-300 block mb-0.5">🚀 How to use it:</span>
            <span className="leading-relaxed text-slate-200">{currentStep.howToUse}</span>
          </div>
        </div>

        {/* Progress bar */}
        <div className="mt-4 h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-violet-500 to-sky-400 transition-all duration-300 rounded-full"
            style={{
              width: `${((currentStepIndex + 1) / activeSteps.length) * 100}%`,
            }}
          />
        </div>

        {/* Navigation Controls */}
        <div className="mt-4 flex items-center justify-between pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrev}
              disabled={currentStepIndex === 0}
              className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors"
            >
              ← Prev
            </button>
            <button
              type="button"
              onClick={handleSkip}
              className="text-xs text-slate-400 hover:text-white px-2 py-1 transition-colors"
            >
              Skip
            </button>
          </div>

          <div className="flex items-center gap-2">
            {isLastStep && (
              <button
                type="button"
                onClick={handleReplay}
                className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-medium text-violet-300 hover:bg-slate-800 transition-colors"
              >
                ↺ Replay
              </button>
            )}

            {!isLastStep ? (
              <button
                type="button"
                onClick={handleNext}
                className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold shadow-md shadow-violet-900/30 transition-all flex items-center gap-1"
              >
                <span>Next</span>
                <span>→</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-md shadow-emerald-900/30 transition-all"
              >
                Finish Tour ✓
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(tourContent, document.body);
}

/** Global trigger helper for restarting product tour */
export function restartProductTour() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("restart-product-tour"));
  }
}
