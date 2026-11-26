"use client";

import React, { useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { useSafePortal } from "@/lib/portal-context";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { friendlyError } from "@/lib/user-messages";

function SparklesIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3Z" />
    </svg>
  );
}
function XIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 6 6 18" /><path d="m6 6 12 12" />
    </svg>
  );
}
function SendIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" />
    </svg>
  );
}
function BotIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="18" height="10" x="3" y="11" rx="2" /><circle cx="12" cy="5" r="2" /><path d="M12 7v4" /><line x1="8" x2="8" y1="16" y2="16" /><line x1="16" x2="16" y1="16" y2="16" />
    </svg>
  );
}
function ArrowRightIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14" /><path d="m12 5 7 7-7 7" />
    </svg>
  );
}
function ShieldAlertIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" /><path d="M12 8v4" /><path d="M12 16h.01" />
    </svg>
  );
}
function LoaderIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}

type ModuleContextDef = {
  key: string;
  label: string;
  prompts: string[];
  agentHint: string;
};

function resolveModuleContext(pathname: string): ModuleContextDef {
  const p = (pathname || "").toLowerCase();
  if (p.includes("/quotations") || p.includes("/deals") || p.includes("/field-sales") || p.includes("/ai-sales")) {
    return {
      key: "sales",
      label: "Sales & Quotations",
      prompts: [
        "Show priority leads",
        "Summarize open deals closing this week",
        "Check quotation approval status",
      ],
      agentHint: "Sales Agent (CRM & Quotations)",
    };
  }
  if (p.includes("/leads") || p.includes("/clients") || p.includes("/assignments")) {
    return {
      key: "crm",
      label: "CRM",
      prompts: [
        "Show priority leads",
        "What needs attention today?",
        "Create a follow-up for my newest lead tomorrow at 10 AM",
      ],
      agentHint: "AI Chief of Staff / Sales Agent",
    };
  }
  if (p.includes("/marketing")) {
    return {
      key: "marketing",
      label: "Marketing",
      prompts: [
        "Analyze top lead sources this month",
        "Suggest campaign follow-up ideas",
      ],
      agentHint: "Marketing Agent",
    };
  }
  if (p.includes("/finance") || p.includes("/billing")) {
    return {
      key: "finance",
      label: "Finance",
      prompts: [
        "Show overdue invoices",
        "Summarize monthly revenue and collections",
      ],
      agentHint: "AI CRO / Finance Insights",
    };
  }
  if (p.includes("/erp/products") || p.includes("/erp/inventory") || p.includes("/erp/warehouses")) {
    return {
      key: "inventory",
      label: "Inventory",
      prompts: [
        "Show low-stock products",
        "Summarize warehouse stock alerts",
      ],
      agentHint: "Operations Agent",
    };
  }
  if (p.includes("/erp")) {
    return {
      key: "erp",
      label: "ERP Operations",
      prompts: [
        "Show low-stock products",
        "Summarize pending purchase orders",
      ],
      agentHint: "Operations Agent",
    };
  }
  if (p.includes("/team") && !p.includes("/team-chat")) {
    return {
      key: "hr",
      label: "Team & HR",
      prompts: [
        "What needs attention today?",
        "Summarize team activity today",
      ],
      agentHint: "Operations Agent",
    };
  }
  if (p.includes("/whatsapp") || p.includes("/dialer") || p.includes("/communication") || p.includes("/team-chat")) {
    return {
      key: "communication",
      label: "Communication",
      prompts: [
        "Show priority leads",
        "What needs attention today?",
      ],
      agentHint: "Sales & Support Agents",
    };
  }
  if (p.includes("/documents") || p.includes("/media")) {
    return {
      key: "documents",
      label: "Documents",
      prompts: [
        "What needs attention today?",
        "Find recent client proposals",
      ],
      agentHint: "Operations Agent",
    };
  }
  if (p.includes("/approvals") || p.includes("/tasks") || p.includes("/agents")) {
    return {
      key: "support",
      label: "Support & Approvals",
      prompts: [
        "What needs attention today?",
        "Show pending approvals and tasks",
      ],
      agentHint: "Support Agent & Supervisor",
    };
  }
  return {
    key: "crm",
    label: "Workspace Overview",
    prompts: [
      "What needs attention today?",
      "Show priority leads",
      "Show overdue invoices",
      "Show low-stock products",
    ],
    agentHint: "AI Chief of Staff",
  };
}

export function GlobalAiAssistant() {
  const pathname = usePathname();
  const router = useRouter();
  const { token, isAuthenticated } = useAuth();
  const portal = useSafePortal();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [sessionId, setSessionId] = useState<string | undefined>();
  const [summary, setSummary] = useState<string | null>(null);
  const [cards, setCards] = useState<Array<{ title: string; subtitle?: string; fields?: Array<{ label: string; value: string }> }>>([]);
  const [orchestratedRunId, setOrchestratedRunId] = useState<string | null>(null);

  const ctx = useMemo(() => resolveModuleContext(pathname || ""), [pathname]);

  const canUseAi = useMemo(() => {
    const mods = portal?.portal?.modules;
    if (!mods) return false;
    return mods.includes("mentor") || mods.includes("ai_sales");
  }, [portal]);

  const canAccessAutonomous = useMemo(() => {
    const mods = portal?.portal?.modules;
    if (!mods) return false;
    return mods.includes("mentor");
  }, [portal]);

  if (!isAuthenticated || !canUseAi) return null;

  const runCommand = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || !token || busy) return;
    setBusy(true);
    setOrchestratedRunId(null);
    try {
      const res = await api.runAiCommand({ message: trimmed, sessionId }, token);
      if (!res.success || !res.data) {
        const msg = friendlyError(typeof res.error === "string" ? res.error : undefined, "AI command could not complete.");
        setSummary(msg);
        setCards([]);
        toast.error(msg);
        return;
      }
      const data = res.data as { summary?: string; sessionId?: string; cards?: typeof cards };
      if (data.sessionId) setSessionId(data.sessionId);
      setSummary(data.summary || "Completed.");
      setCards(Array.isArray(data.cards) ? data.cards : []);
    } catch {
      toast.error("Failed to reach AI command service.");
    } finally {
      setBusy(false);
    }
  };

  const launchAgentMission = async (goalText: string) => {
    const trimmed = goalText.trim();
    if (!trimmed || !token || busy) return;
    setBusy(true);
    try {
      const res = await api.launchAutonomousOrchestration(
        { goal: `[Context: ${ctx.label}] ${trimmed}` },
        token
      );
      if (!res.success || !res.data?.run) {
        const msg = friendlyError(typeof res.error === "string" ? res.error : undefined, "Could not start AI Workforce mission.");
        toast.error(msg);
        return;
      }
      setOrchestratedRunId(res.data.run.id);
      setSummary(`AI Workforce mission queued under ${ctx.agentHint}.`);
      setCards([]);
      toast.success("AI Workforce mission started");
    } catch {
      toast.error("Failed to launch AI Workforce mission.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Global AI Assistant"
          className="fixed bottom-5 right-20 z-40 inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-4 py-2.5 text-xs font-semibold text-neutral-900 shadow-lg transition hover:border-neutral-300 hover:bg-neutral-50"
        >
          <SparklesIcon className="h-4 w-4 text-neutral-800" />
          <span>Ask AI</span>
          <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600">
            {ctx.label}
          </span>
        </button>
      )}

      {open && (
        <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-neutral-200 bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50">
                <BotIcon className="h-4 w-4 text-neutral-800" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Massive Mentor Global AI</h2>
                <p className="text-[11px] text-neutral-500">
                  Context: {ctx.label} · {ctx.agentHint}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800"
              aria-label="Close Global AI Assistant"
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>

          <div className="border-b border-neutral-100 bg-neutral-50/70 px-4 py-2 text-[11px] text-neutral-600 flex items-center gap-1.5">
            <ShieldAlertIcon className="h-3.5 w-3.5 shrink-0 text-neutral-500" />
            <span>Governance active: Actions &gt; ₹500 or &gt;10% discount require Founder Approval.</span>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                Contextual Actions ({ctx.label})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {ctx.prompts.map((p) => (
                  <button
                    key={p}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setInput(p);
                      void runCommand(p);
                    }}
                    className="rounded-md border border-neutral-200 bg-white px-2.5 py-1.5 text-left text-xs text-neutral-700 transition hover:border-neutral-300 hover:bg-neutral-50 disabled:opacity-50"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            {busy && (
              <div className="flex items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-600">
                <LoaderIcon className="h-4 w-4 animate-spin" />
                <span>Executing via tenant-scoped AI runtime…</span>
              </div>
            )}

            {summary && !busy && (
              <div className="space-y-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3">
                <p className="text-xs leading-relaxed text-neutral-800">{summary}</p>
                {orchestratedRunId && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      router.push(`/dashboard/agents/runs/${orchestratedRunId}`);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-900 underline"
                  >
                    <span>Monitor Run Execution</span>
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            {cards.length > 0 && !busy && (
              <div className="space-y-2">
                {cards.slice(0, 4).map((c, idx) => (
                  <div key={idx} className="rounded-lg border border-neutral-200 bg-white p-3">
                    <div className="text-xs font-semibold text-neutral-900">{c.title}</div>
                    {c.subtitle && <div className="text-[11px] text-neutral-500">{c.subtitle}</div>}
                    {c.fields && c.fields.length > 0 && (
                      <div className="mt-2 grid grid-cols-2 gap-1.5 border-t border-neutral-100 pt-2">
                        {c.fields.slice(0, 4).map((f, fi) => (
                          <div key={fi} className="text-[11px]">
                            <span className="text-neutral-500">{f.label}: </span>
                            <span className="font-medium text-neutral-800">{f.value}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-neutral-200 p-3 space-y-2 bg-white">
            <div className="flex gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void runCommand(input);
                  }
                }}
                placeholder={`Ask AI about ${ctx.label}…`}
                className="flex-1 rounded-md border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:outline-none"
              />
              <button
                type="button"
                disabled={busy || !input.trim()}
                onClick={() => void runCommand(input)}
                className="inline-flex items-center justify-center rounded-md bg-neutral-900 px-3 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                title="Run AI Command"
              >
                <SendIcon className="h-3.5 w-3.5" />
              </button>
            </div>
            {canAccessAutonomous && (
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  disabled={busy || !input.trim()}
                  onClick={() => void launchAgentMission(input)}
                  className="text-[11px] font-medium text-neutral-700 hover:text-neutral-900 underline disabled:opacity-40"
                >
                  Delegate as Multi-Agent Mission →
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    router.push("/dashboard/ai-autonomous");
                  }}
                  className="text-[11px] font-medium text-neutral-500 hover:text-neutral-800"
                >
                  Open AI Command Center
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
