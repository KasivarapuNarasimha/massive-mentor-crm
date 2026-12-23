"use client";

import React, { useMemo, useState } from "react";
import type { AgentType, WorkflowEdge, WorkflowNode } from "@/types/agent";

export type AutomationMode = "templates" | "natural" | "advanced";

export type SimpleAutomationTemplate = {
  id: string;
  title: string;
  summary: string;
  trigger: string;
  actions: string[];
  recipient: string;
  requiresExternalConfirm: boolean;
  requiresFinancialConfirm: boolean;
  agentType: AgentType;
  budgetInr: number;
};

export const READY_MADE_TEMPLATES: SimpleAutomationTemplate[] = [
  {
    id: "tpl-new-lead-assignment",
    title: "New lead assignment",
    summary: "Automatically assign incoming leads to an available sales executive.",
    trigger: "When a new lead is added",
    actions: ["Check lead location & source", "Assign to an available sales executive", "Create an intro call task"],
    recipient: "Sales executive",
    requiresExternalConfirm: false,
    requiresFinancialConfirm: false,
    agentType: "SALES_AGENT",
    budgetInr: 10,
  },
  {
    id: "tpl-auto-lead-followup",
    title: "Automatic lead follow-up",
    summary: "Schedule follow-up tasks and draft a polite check-in for untouched leads.",
    trigger: "When a lead has no activity for 24 hours",
    actions: ["Review last lead interaction", "Create follow-up task for tomorrow", "Prepare follow-up message draft"],
    recipient: "Assigned sales executive",
    requiresExternalConfirm: true,
    requiresFinancialConfirm: false,
    agentType: "SALES_AGENT",
    budgetInr: 15,
  },
  {
    id: "tpl-whatsapp-reminders",
    title: "WhatsApp reminders",
    summary: "Send approved WhatsApp reminders for upcoming demos or pending replies.",
    trigger: "When a scheduled reminder time is reached",
    actions: ["Prepare personalized WhatsApp reminder", "Request Founder/Manager approval before sending"],
    recipient: "Lead / Customer (via WhatsApp)",
    requiresExternalConfirm: true,
    requiresFinancialConfirm: false,
    agentType: "MARKETING_AGENT",
    budgetInr: 15,
  },
  {
    id: "tpl-pending-payment-reminders",
    title: "Pending payment reminders",
    summary: "Notify finance and prepare polite payment reminders for overdue invoices.",
    trigger: "When an invoice payment is pending past due date",
    actions: ["Check outstanding balance", "Draft payment reminder notice", "Flag for finance approval before sending"],
    recipient: "Customer & Finance team",
    requiresExternalConfirm: true,
    requiresFinancialConfirm: true,
    agentType: "OPERATIONS_AGENT",
    budgetInr: 15,
  },
  {
    id: "tpl-quotation-followup",
    title: "Quotation follow-up",
    summary: "Follow up on sent quotations that have not been accepted yet.",
    trigger: "2 days after a quotation is sent",
    actions: ["Check quotation status", "Create follow-up task for sales executive", "Draft polite check-in note"],
    recipient: "Assigned sales executive & Customer",
    requiresExternalConfirm: true,
    requiresFinancialConfirm: true,
    agentType: "SALES_AGENT",
    budgetInr: 15,
  },
  {
    id: "tpl-meeting-reminders",
    title: "Meeting reminders",
    summary: "Remind attendees and sales reps 1 hour before scheduled CRM meetings.",
    trigger: "1 hour before a scheduled meeting",
    actions: ["Gather meeting agenda & lead notes", "Send internal reminder to host", "Prepare attendee reminder"],
    recipient: "Meeting host & Attendees",
    requiresExternalConfirm: true,
    requiresFinancialConfirm: false,
    agentType: "OPERATIONS_AGENT",
    budgetInr: 10,
  },
  {
    id: "tpl-low-stock-alerts",
    title: "Low-stock alerts",
    summary: "Alert procurement and managers when inventory drops below reorder level.",
    trigger: "When product stock falls below threshold",
    actions: ["Check warehouse stock balances", "Identify preferred vendor", "Send low-stock alert & draft purchase request"],
    recipient: "Inventory & Procurement manager",
    requiresExternalConfirm: false,
    requiresFinancialConfirm: true,
    agentType: "OPERATIONS_AGENT",
    budgetInr: 10,
  },
  {
    id: "tpl-daily-sales-reports",
    title: "Daily sales reports",
    summary: "Compile daily leads, deals, quotations, and revenue summary every evening.",
    trigger: "Every day at 6:00 PM",
    actions: ["Summarize new leads & won deals", "Calculate daily revenue & pending quotes", "Send summary to business owner"],
    recipient: "Business owner / Manager",
    requiresExternalConfirm: false,
    requiresFinancialConfirm: false,
    agentType: "OPERATIONS_AGENT",
    budgetInr: 10,
  },
  {
    id: "tpl-ai-lead-prioritization",
    title: "AI lead prioritization",
    summary: "Score new leads by budget, urgency, and fit so reps call top prospects first.",
    trigger: "When a new lead is added or updated",
    actions: ["Analyze lead profile & budget", "Assign priority score (High / Medium / Low)", "Notify top-priority lead owner"],
    recipient: "Sales team",
    requiresExternalConfirm: false,
    requiresFinancialConfirm: false,
    agentType: "SALES_AGENT",
    budgetInr: 15,
  },
];

const TRIGGER_OPTIONS = [
  "When a new lead is added",
  "When a lead has no activity for 24 hours",
  "2 days after a quotation is sent",
  "When an invoice payment is pending past due date",
  "1 hour before a scheduled meeting",
  "When product stock falls below threshold",
  "Every day at 6:00 PM",
];

const RECIPIENT_OPTIONS = [
  "Sales executive",
  "Assigned sales executive",
  "Business owner / Manager",
  "Customer / Lead (requires approval)",
  "Finance team",
  "Inventory & Procurement manager",
];

function parseNaturalLanguage(instruction: string): SimpleAutomationTemplate {
  const lower = instruction.toLowerCase();
  let trigger = "When a new lead is added";
  if (lower.includes("payment") || lower.includes("invoice") || lower.includes("overdue")) {
    trigger = "When an invoice payment is pending past due date";
  } else if (lower.includes("quotation") || lower.includes("quote")) {
    trigger = "2 days after a quotation is sent";
  } else if (lower.includes("meeting")) {
    trigger = "1 hour before a scheduled meeting";
  } else if (lower.includes("stock") || lower.includes("inventory")) {
    trigger = "When product stock falls below threshold";
  } else if (lower.includes("daily") || lower.includes("every day") || lower.includes("report")) {
    trigger = "Every day at 6:00 PM";
  }

  const actions: string[] = [];
  if (lower.includes("assign")) actions.push("Assign lead to a sales executive");
  if (lower.includes("follow-up") || lower.includes("follow up") || lower.includes("task")) {
    actions.push("Create a follow-up task for tomorrow");
  }
  if (lower.includes("whatsapp")) actions.push("Prepare WhatsApp message (approval required)");
  if (lower.includes("email")) actions.push("Prepare email message (approval required)");
  if (lower.includes("priorit") || lower.includes("score")) actions.push("Score & prioritize lead with AI");
  if (lower.includes("report") || lower.includes("summary")) actions.push("Generate summary report");
  if (lower.includes("stock") || lower.includes("alert")) actions.push("Alert manager about low stock");
  if (actions.length === 0) {
    actions.push(instruction.trim() || "Execute requested business task");
  }

  let recipient = "Sales executive";
  if (lower.includes("customer") || lower.includes("lead") && (lower.includes("whatsapp") || lower.includes("email") || lower.includes("send"))) {
    recipient = "Customer / Lead (requires approval)";
  } else if (lower.includes("finance") || lower.includes("payment")) {
    recipient = "Finance team";
  } else if (lower.includes("manager") || lower.includes("owner")) {
    recipient = "Business owner / Manager";
  }

  const requiresExternalConfirm =
    lower.includes("whatsapp") || lower.includes("email") || lower.includes("send") || lower.includes("message");
  const requiresFinancialConfirm =
    lower.includes("payment") || lower.includes("invoice") || lower.includes("quotation") || lower.includes("purchase");

  const agentType: AgentType =
    lower.includes("whatsapp") || lower.includes("campaign") || lower.includes("marketing")
      ? "MARKETING_AGENT"
      : lower.includes("stock") || lower.includes("invoice") || lower.includes("payment") || lower.includes("report")
      ? "OPERATIONS_AGENT"
      : "SALES_AGENT";

  return {
    id: `custom-nl-${Date.now()}`,
    title: instruction.trim().slice(0, 60) || "Custom Automation",
    summary: instruction.trim(),
    trigger,
    actions,
    recipient,
    requiresExternalConfirm,
    requiresFinancialConfirm,
    agentType,
    budgetInr: 15,
  };
}

export function buildNodesFromSimpleAutomation(draft: {
  title: string;
  trigger: string;
  actions: string[];
  recipient: string;
  agentType: AgentType;
  budgetInr: number;
}): { nodes: WorkflowNode[]; edges: WorkflowEdge[] } {
  const actions = draft.actions.filter((a) => a.trim().length > 0);
  const perNodeBudget = Math.max(5, Math.round(draft.budgetInr / Math.max(1, actions.length)));
  const nodes: WorkflowNode[] = actions.map((action, idx) => ({
    id: `step-${idx + 1}`,
    agentType: draft.agentType,
    label: action.slice(0, 48),
    instructions: `Trigger: ${draft.trigger}. Action: ${action}. Recipient: ${draft.recipient}.`,
    allocatedBudgetInr: perNodeBudget,
    position: { x: 80 + idx * 310, y: 120 },
  }));
  const edges: WorkflowEdge[] = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    edges.push({
      id: `${nodes[i].id}->${nodes[i + 1].id}`,
      source: nodes[i].id,
      target: nodes[i + 1].id,
    });
  }
  return { nodes, edges };
}

interface Props {
  mode: AutomationMode;
  onModeChange: (mode: AutomationMode) => void;
  onSaveAutomation: (payload: {
    name: string;
    description: string;
    nodes: WorkflowNode[];
    edges: WorkflowEdge[];
  }) => Promise<void>;
  onActivateAndRun: (payload: {
    name: string;
    description: string;
    nodes: WorkflowNode[];
    edges: WorkflowEdge[];
  }) => Promise<void>;
  onOpenInAdvanced: (payload: {
    name: string;
    description: string;
    nodes: WorkflowNode[];
    edges: WorkflowEdge[];
  }) => void;
  saving: boolean;
  launching: boolean;
}

export function SimpleAutomationBuilder({
  mode,
  onModeChange,
  onSaveAutomation,
  onActivateAndRun,
  onOpenInAdvanced,
  saving,
  launching,
}: Props) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(READY_MADE_TEMPLATES[0].id);
  const [naturalText, setNaturalText] = useState<string>(
    "When a new lead is added, assign it to a sales executive and create a follow-up task for tomorrow."
  );

  const [title, setTitle] = useState<string>(READY_MADE_TEMPLATES[0].title);
  const [trigger, setTrigger] = useState<string>(READY_MADE_TEMPLATES[0].trigger);
  const [actions, setActions] = useState<string[]>(READY_MADE_TEMPLATES[0].actions);
  const [recipient, setRecipient] = useState<string>(READY_MADE_TEMPLATES[0].recipient);
  const [agentType, setAgentType] = useState<AgentType>(READY_MADE_TEMPLATES[0].agentType);
  const [budgetInr, setBudgetInr] = useState<number>(READY_MADE_TEMPLATES[0].budgetInr);
  const [newActionInput, setNewActionInput] = useState<string>("");
  const [confirmSensitive, setConfirmSensitive] = useState<boolean>(false);

  const needsSafetyConfirm = useMemo(() => {
    const joined = `${trigger} ${actions.join(" ")} ${recipient}`.toLowerCase();
    return (
      joined.includes("whatsapp") ||
      joined.includes("email") ||
      joined.includes("customer") ||
      joined.includes("payment") ||
      joined.includes("invoice") ||
      joined.includes("quotation") ||
      joined.includes("purchase") ||
      joined.includes("approval")
    );
  }, [trigger, actions, recipient]);

  const applyTemplate = (tpl: SimpleAutomationTemplate) => {
    setSelectedTemplateId(tpl.id);
    setTitle(tpl.title);
    setTrigger(tpl.trigger);
    setActions([...tpl.actions]);
    setRecipient(tpl.recipient);
    setAgentType(tpl.agentType);
    setBudgetInr(tpl.budgetInr);
    setConfirmSensitive(false);
    setStep(4);
  };

  const handleGenerateFromNaturalLanguage = () => {
    const parsed = parseNaturalLanguage(naturalText);
    setTitle(parsed.title);
    setTrigger(parsed.trigger);
    setActions(parsed.actions);
    setRecipient(parsed.recipient);
    setAgentType(parsed.agentType);
    setBudgetInr(parsed.budgetInr);
    setConfirmSensitive(false);
    setStep(4);
  };

  const buildPayload = () => {
    const { nodes, edges } = buildNodesFromSimpleAutomation({
      title,
      trigger,
      actions,
      recipient,
      agentType,
      budgetInr,
    });
    return {
      name: title.trim() || "Business Automation",
      description: `When: ${trigger} | Actions: ${actions.join(" -> ")} | Recipient: ${recipient}`,
      nodes,
      edges,
    };
  };

  return (
    <div className="space-y-5">
      {/* Mode Switcher: 3 Creation Methods */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => onModeChange("templates")}
          className={`text-left rounded-xl border p-4 transition ${
            mode === "templates"
              ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30 shadow-xs"
              : "border-border bg-card hover:bg-muted/40"
          }`}
        >
          <div className="text-sm font-bold text-foreground">1. Ready-Made Templates</div>
          <p className="mt-1 text-xs text-muted-foreground">
            Pick a proven business automation for leads, WhatsApp, payments, quotes, or stock.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onModeChange("natural")}
          className={`text-left rounded-xl border p-4 transition ${
            mode === "natural"
              ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30 shadow-xs"
              : "border-border bg-card hover:bg-muted/40"
          }`}
        >
          <div className="text-sm font-bold text-foreground">2. Create with Plain English</div>
          <p className="mt-1 text-xs text-muted-foreground">
            Describe what you want in your own words and review the editable preview.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onModeChange("advanced")}
          className={`text-left rounded-xl border p-4 transition ${
            mode === "advanced"
              ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30 shadow-xs"
              : "border-border bg-card hover:bg-muted/40"
          }`}
        >
          <div className="text-sm font-bold text-foreground">3. Advanced Workflow Builder</div>
          <p className="mt-1 text-xs text-muted-foreground">
            Visual multi-step canvas for experienced users and custom team workflows.
          </p>
        </button>
      </div>

      {mode === "templates" && (
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-foreground">Ready-Made Business Automations</h2>
              <p className="text-xs text-muted-foreground">
                Select any template below to preview and customize it in 4 simple steps.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {READY_MADE_TEMPLATES.map((tpl) => {
              const active = selectedTemplateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className={`text-left rounded-lg border p-3.5 transition flex flex-col justify-between ${
                    active
                      ? "border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/20"
                      : "border-border bg-background hover:bg-muted/40"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground">{tpl.title}</span>
                      {(tpl.requiresExternalConfirm || tpl.requiresFinancialConfirm) && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                          Approval
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{tpl.summary}</p>
                  </div>
                  <div className="mt-2.5 pt-2 border-t border-border/60 text-[11px] text-indigo-600 dark:text-indigo-400 font-medium">
                    Use template →
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {mode === "natural" && (
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div>
            <h2 className="text-sm font-bold text-foreground">Describe Your Automation</h2>
            <p className="text-xs text-muted-foreground">
              Write what should happen in plain English. You can edit every step in the preview before activating.
            </p>
          </div>
          <textarea
            rows={3}
            value={naturalText}
            onChange={(e) => setNaturalText(e.target.value)}
            placeholder='Example: "When a new lead is added, assign it to a sales executive and create a follow-up task for tomorrow."'
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {[
                "When a new lead is added, assign it to a sales executive and create a follow-up task for tomorrow.",
                "Send a WhatsApp reminder 1 hour before a scheduled meeting.",
                "Alert the finance team when an invoice payment is overdue.",
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setNaturalText(sample)}
                  className="text-[11px] px-2.5 py-1 rounded-full border border-border bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground"
                >
                  {sample.slice(0, 48)}...
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleGenerateFromNaturalLanguage}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition"
            >
              Create Editable Preview →
            </button>
          </div>
        </div>
      )}

      {/* 4-Step Guided Setup (shown for Templates and Natural Language) */}
      {mode !== "advanced" && (
        <div className="rounded-xl border border-border bg-card p-5 space-y-5">
          {/* 4-Step Progress Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { num: 1 as const, label: "1. When should it start?" },
              { num: 2 as const, label: "2. What should happen?" },
              { num: 3 as const, label: "3. Who should receive it?" },
              { num: 4 as const, label: "4. Review and activate" },
            ].map((item) => (
              <button
                key={item.num}
                type="button"
                onClick={() => setStep(item.num)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold text-left border transition ${
                  step === item.num
                    ? "border-indigo-500 bg-indigo-600 text-white"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {step === 1 && (
            <div className="space-y-3">
              <label className="block text-sm font-semibold text-foreground">
                Automation Name
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </label>
              <div>
                <div className="text-sm font-semibold text-foreground mb-2">When should it start?</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {TRIGGER_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setTrigger(opt)}
                      className={`text-left px-3 py-2.5 rounded-lg border text-xs font-medium transition ${
                        trigger === opt
                          ? "border-indigo-500 bg-indigo-50 text-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200"
                          : "border-border bg-background text-foreground hover:bg-muted/50"
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                >
                  Next: What should happen? →
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div className="text-sm font-semibold text-foreground">What should happen?</div>
              <div className="space-y-2">
                {actions.map((act, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-xs font-bold text-muted-foreground w-6">#{idx + 1}</span>
                    <input
                      type="text"
                      value={act}
                      onChange={(e) =>
                        setActions((prev) => prev.map((item, i) => (i === idx ? e.target.value : item)))
                      }
                      className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                    />
                    <button
                      type="button"
                      onClick={() => setActions((prev) => prev.filter((_, i) => i !== idx))}
                      disabled={actions.length <= 1}
                      className="px-2.5 py-2 rounded-lg border border-border text-xs text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newActionInput}
                  onChange={(e) => setNewActionInput(e.target.value)}
                  placeholder="Add another step (e.g. Create a follow-up task for tomorrow)"
                  className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newActionInput.trim()) return;
                    setActions((prev) => [...prev, newActionInput.trim()]);
                    setNewActionInput("");
                  }}
                  className="px-3 py-2 rounded-lg border border-border bg-muted hover:bg-muted/80 text-xs font-semibold"
                >
                  + Add Step
                </button>
              </div>
              <div className="flex justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-3 py-2 rounded-lg border border-border text-xs font-semibold"
                >
                  ← Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                >
                  Next: Who should receive it? →
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <div className="text-sm font-semibold text-foreground">Who should receive it?</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {RECIPIENT_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setRecipient(opt)}
                    className={`text-left px-3 py-2.5 rounded-lg border text-xs font-medium transition ${
                      recipient === opt
                        ? "border-indigo-500 bg-indigo-50 text-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200"
                        : "border-border bg-background text-foreground hover:bg-muted/50"
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
              <div className="flex justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-3 py-2 rounded-lg border border-border text-xs font-semibold"
                >
                  ← Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                >
                  Next: Review and activate →
                </button>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div className="rounded-lg border border-border bg-background p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                      Editable Automation Preview
                    </div>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="mt-1 text-base font-bold text-foreground bg-transparent border-b border-dashed border-border focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenInAdvanced(buildPayload())}
                    className="text-xs font-medium text-indigo-600 hover:underline"
                  >
                    Open in Advanced Builder →
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg bg-muted/40 p-3">
                    <div className="font-semibold text-muted-foreground">1. When it starts</div>
                    <div className="mt-1 font-medium text-foreground">{trigger}</div>
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="mt-1.5 text-[11px] text-indigo-600 hover:underline"
                    >
                      Edit trigger
                    </button>
                  </div>
                  <div className="rounded-lg bg-muted/40 p-3">
                    <div className="font-semibold text-muted-foreground">2. What happens</div>
                    <ul className="mt-1 space-y-1 list-disc list-inside text-foreground">
                      {actions.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="mt-1.5 text-[11px] text-indigo-600 hover:underline"
                    >
                      Edit steps
                    </button>
                  </div>
                  <div className="rounded-lg bg-muted/40 p-3">
                    <div className="font-semibold text-muted-foreground">3. Who receives it</div>
                    <div className="mt-1 font-medium text-foreground">{recipient}</div>
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="mt-1.5 text-[11px] text-indigo-600 hover:underline"
                    >
                      Edit recipient
                    </button>
                  </div>
                </div>
              </div>

              {needsSafetyConfirm && (
                <label className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-3 text-xs text-amber-900 dark:text-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmSensitive}
                    onChange={(e) => setConfirmSensitive(e.target.checked)}
                    className="mt-0.5 rounded border-amber-400"
                  />
                  <span>
                    <strong>Confirmation required:</strong> This automation includes external messaging (WhatsApp/Email)
                    or financial actions (Payments/Quotations/Purchases). I confirm that external sends and financial
                    actions must follow workspace approval rules.
                  </span>
                </label>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="px-3 py-2 rounded-lg border border-border text-xs font-semibold"
                >
                  ← Back
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={saving || (needsSafetyConfirm && !confirmSensitive)}
                    onClick={() => onSaveAutomation(buildPayload())}
                    className="px-4 py-2 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold disabled:opacity-40"
                  >
                    {saving ? "Saving..." : "Save Automation"}
                  </button>
                  <button
                    type="button"
                    disabled={launching || (needsSafetyConfirm && !confirmSensitive)}
                    onClick={() => onActivateAndRun(buildPayload())}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-40"
                  >
                    {launching ? "Activating..." : "Activate & Run Now"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
