"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { toast } from "sonner";
import type { AgentBudgetStatus, AgentManifest } from "@/types/agent";
import { EmergencyStopModal } from "@/components/agents/EmergencyStopModal";

interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  metadata?: {
    intent?: string;
    executionPlan?: ExecutionPlan | null;
    runId?: string;
    error?: boolean;
  } | null;
  createdAt: string;
}

interface PlannedAgent {
  nodeId: string;
  agentType: string;
  label: string;
  rationale: string;
  instructions: string;
  allocatedBudgetInr: number;
  allowedTools: string[];
  requiresApproval: boolean;
  dependencies: string[];
}

interface ExecutionPlan {
  goal: string;
  expectedOutcome: string;
  budgetInr: number;
  deadline: string;
  mode: "AUTO" | "MANUAL";
  assignedAgents: PlannedAgent[];
  actionsRequiringApproval: string[];
  externalIntegrationsRequired: string[];
  compatibilityWarnings: string[];
}

interface ConversationSummary {
  id: string;
  title: string;
  mode: string;
  linkedRunId: string | null;
  linkedRunStatus: string | null;
  updatedAt: string;
}

interface LinkedRunData {
  id: string;
  status: string;
  goal: string;
  failureReason?: string | null;
  inputParams?: {
    workflowName?: string;
    nodes?: Array<{ id: string; agentType: string; label: string }>;
    dagState?: { nodeStates?: Record<string, string>; nodeRunIds?: Record<string, string>; completedNodeIds?: string[]; failedNodeIds?: string[] };
  };
  outputResult?: {
    consolidatedReport?: {
      missionTitle?: string;
      executiveSummary?: string;
      metrics?: { totalAgents?: number; completedAgents?: number; failedAgents?: number; toolsExecutedCount?: number; tasksCreatedCount?: number; draftsPreparedCount?: number };
      externalDependencies?: string[];
    };
  };
  approvals?: Array<{
    id: string;
    actionName: string;
    actionSummary: string;
    proposedCostInr: number | string;
    status: string;
    challengeNonce: string;
    payload?: Record<string, unknown>;
  }>;
  childRuns?: Array<{
    id: string;
    agentType: string;
    status: string;
    goal: string;
    failureReason?: string | null;
    outputResult?: { message?: string };
    steps?: Array<{
      stepNumber: number;
      toolName?: string | null;
      status: string;
      summary: string;
      toolOutput?: { executionMode?: string };
      errorMessage?: string | null;
    }>;
  }>;
}

const STARTER_PROMPTS = [
  "Analyze stale CRM leads and create follow-up tasks for the sales team",
  "Audit our current sales pipeline and identify top revenue opportunities",
  "Check customer health and prepare a marketing campaign brief to acquire 10 new customers",
];

export default function WorkforceCommandCenterPage() {
  const { token, isAuthenticated } = useAuth();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [manifests, setManifests] = useState<AgentManifest[]>([]);
  const [budget, setBudget] = useState<AgentBudgetStatus | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [currentPlan, setCurrentPlan] = useState<ExecutionPlan | null>(null);
  const [linkedRun, setLinkedRun] = useState<LinkedRunData | null>(null);

  const [mode, setMode] = useState<"AUTO" | "MANUAL">("AUTO");
  const [selectedAgents, setSelectedAgents] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [editingPlan, setEditingPlan] = useState(false);
  const [draftPlan, setDraftPlan] = useState<ExecutionPlan | null>(null);
  const [approvalBusy, setApprovalBusy] = useState<string | null>(null);
  const [emergencyModalOpen, setEmergencyModalOpen] = useState(false);
  const [emergencyLoading, setEmergencyLoading] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadBaseData = useCallback(async () => {
    if (!token) return;
    const [mRes, bRes, cRes] = await Promise.all([
      api.listAgentManifests(token),
      api.getAgentBudget(token),
      api.listAgentChatConversations(token),
    ]);
    if (mRes.success && mRes.data?.agents) setManifests(mRes.data.agents);
    if (bRes.success && bRes.data?.budget) setBudget(bRes.data.budget);
    if (cRes.success && cRes.data?.conversations) setConversations(cRes.data.conversations);
  }, [token]);

  const loadConversation = useCallback(
    async (convId: string) => {
      if (!token) return;
      const res = await api.getAgentChatConversation(convId, token);
      if (res.success && res.data?.conversation) {
        const c = res.data.conversation as {
          id: string;
          messages?: unknown[];
          currentPlan?: unknown;
          mode?: string;
          selectedAgents?: string[];
        };
        setActiveConvId(c.id);
        setMessages((c.messages || []) as ChatMessage[]);
        setCurrentPlan((c.currentPlan as ExecutionPlan) || null);
        setDraftPlan((c.currentPlan as ExecutionPlan) || null);
        setMode(c.mode === "MANUAL" ? "MANUAL" : "AUTO");
        setSelectedAgents(Array.isArray(c.selectedAgents) ? c.selectedAgents : []);
        setLinkedRun((res.data.linkedRun as unknown as LinkedRunData) || null);
      }
    },
    [token]
  );

  useEffect(() => {
    if (isAuthenticated) {
      void loadBaseData();
    }
  }, [isAuthenticated, loadBaseData]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, linkedRun?.status]);

  // Poll active mission execution every 2.5s
  useEffect(() => {
    if (!token || !activeConvId || !linkedRun) return;
    if (!["QUEUED", "RUNNING", "WAITING_FOR_APPROVAL"].includes(linkedRun.status)) return;
    const timer = setInterval(() => {
      void loadConversation(activeConvId);
    }, 2500);
    return () => clearInterval(timer);
  }, [token, activeConvId, linkedRun?.status, loadConversation]);

  const handleNewConversation = () => {
    setActiveConvId(null);
    setMessages([]);
    setCurrentPlan(null);
    setDraftPlan(null);
    setLinkedRun(null);
    setEditingPlan(false);
  };

  const toggleAgentSelection = (agentType: string) => {
    setSelectedAgents((prev) =>
      prev.includes(agentType) ? prev.filter((a) => a !== agentType) : [...prev, agentType]
    );
  };

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || !token || sending) return;
    if (mode === "MANUAL" && selectedAgents.length === 0) {
      toast.error("Select at least one agent in Manual Mode.");
      return;
    }

    setSending(true);
    if (!overrideText) setInput("");

    try {
      let convId = activeConvId;
      if (!convId) {
        const created = await api.createAgentChatConversation({ mode, selectedAgents }, token);
        if (!created.success || !created.data?.conversation) {
          toast.error(created.error || "Could not start conversation");
          return;
        }
        convId = String((created.data.conversation as { id: string }).id);
        setActiveConvId(convId);
      }

      const optimisticUser: ChatMessage = {
        id: `tmp-${Date.now()}`,
        role: "user",
        content: text,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticUser]);

      const res = await api.sendAgentChatMessage(
        convId,
        { message: text, mode, selectedAgents },
        token
      );

      if (res.success && res.data) {
        await loadConversation(convId);
        await loadBaseData();
      } else {
        toast.error(res.error || "AI Chief of Staff could not reply");
      }
    } finally {
      setSending(false);
    }
  };

  const handleSavePlanEdits = async () => {
    if (!token || !activeConvId || !draftPlan) return;
    const res = await api.updateAgentChatPlan(activeConvId, draftPlan as unknown as Record<string, unknown>, token);
    if (res.success && res.data?.plan) {
      setCurrentPlan(res.data.plan as unknown as ExecutionPlan);
      setDraftPlan(res.data.plan as unknown as ExecutionPlan);
      setEditingPlan(false);
      toast.success("Execution plan updated");
    } else {
      toast.error(res.error || "Failed to update plan");
    }
  };

  const handleLaunchMission = async () => {
    if (!token || !activeConvId || launching) return;
    setLaunching(true);
    try {
      const res = await api.launchAgentChatMission(
        activeConvId,
        { idempotencyKey: `chat-${activeConvId}-${Date.now()}` },
        token
      );
      if (res.success && res.data?.run) {
        toast.success("Mission launched through AgentSupervisor & Workflow DAG");
        await loadConversation(activeConvId);
        await loadBaseData();
      } else {
        toast.error(res.error || "Could not launch mission");
      }
    } finally {
      setLaunching(false);
    }
  };

  const handleApproval = async (
    approvalId: string,
    challengeNonce: string,
    decision: "APPROVED" | "REJECTED"
  ) => {
    if (!token || !activeConvId) return;
    setApprovalBusy(approvalId);
    try {
      const res = await api.respondAgentApproval(
        approvalId,
        { decision, challengeNonce },
        token
      );
      if (res.success) {
        toast.success(`Approval ${decision.toLowerCase()}`);
        await loadConversation(activeConvId);
      } else {
        toast.error(res.error || "Failed to submit approval");
      }
    } finally {
      setApprovalBusy(null);
    }
  };

  const handleEmergencyToggle = async () => {
    if (!token || !budget) return;
    setEmergencyLoading(true);
    try {
      const nextPaused = !budget.isEmergencyStopActive;
      const res = await api.toggleAgentEmergencyStop({ paused: nextPaused }, token);
      if (res.success) {
        toast.success(nextPaused ? "Emergency Stop activated" : "AI Execution resumed");
        setEmergencyModalOpen(false);
        await loadBaseData();
      } else {
        toast.error(res.error || "Failed to toggle Emergency Stop");
      }
    } finally {
      setEmergencyLoading(false);
    }
  };

  const pendingApprovals = (linkedRun?.approvals || []).filter((a) => a.status === "PENDING");
  const childById = new Map((linkedRun?.childRuns || []).map((c) => [c.id, c]));

  return (
    <div className="flex h-[calc(100vh-4rem)] bg-white text-slate-900 overflow-hidden">
      {/* Collapsible Left Sidebar */}
      {sidebarOpen && (
        <aside className="w-72 shrink-0 border-r border-slate-200 bg-slate-50/70 flex flex-col">
          <div className="p-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleNewConversation}
              className="flex-1 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition flex items-center justify-center gap-1.5"
            >
              <span>+</span>
              <span>New Mission Chat</span>
            </button>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-800 text-xs"
              title="Collapse sidebar"
            >
              ◀
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Recent Conversations
            </div>
            {conversations.length === 0 ? (
              <p className="px-2 py-4 text-xs text-slate-400">No conversations yet.</p>
            ) : (
              conversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => void loadConversation(c.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg text-xs transition border ${activeConvId === c.id
                    ? "bg-white border-slate-300 shadow-2xs font-medium text-slate-900"
                    : "border-transparent hover:bg-white/70 text-slate-700"
                    }`}
                >
                  <div className="truncate">{c.title}</div>
                  <div className="flex items-center justify-between mt-1 text-[10px] text-slate-400">
                    <span>{c.mode}</span>
                    {c.linkedRunStatus && (
                      <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-medium">
                        {c.linkedRunStatus}
                      </span>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="p-3 border-t border-slate-200 space-y-1.5 text-xs">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1">
              Workforce Pages
            </div>
            <Link href="/dashboard/agents/runs" className="block px-2.5 py-1.5 rounded-md hover:bg-white text-slate-700">
              Mission Runs &amp; History
            </Link>
            <Link href="/dashboard/agents/approvals" className="block px-2.5 py-1.5 rounded-md hover:bg-white text-slate-700">
              Pending Approvals
            </Link>
            <Link href="/dashboard/agents/workflows" className="block px-2.5 py-1.5 rounded-md hover:bg-white text-slate-700">
              Workflow DAG Canvas
            </Link>
            <Link href="/dashboard/agents/budget" className="block px-2.5 py-1.5 rounded-md hover:bg-white text-slate-700">
              Budget &amp; Policies
            </Link>
            <Link href="/dashboard/integrations" className="block px-2.5 py-1.5 rounded-md hover:bg-white text-slate-700">
              Connected Integrations
            </Link>
          </div>
        </aside>
      )}

      {/* Main Conversational Area */}
      <main className="flex-1 flex flex-col min-w-0 bg-white">
        {/* Top Bar */}
        <header className="h-14 shrink-0 border-b border-slate-200 px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs"
                title="Open sidebar"
              >
                ☰
              </button>
            )}
            <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center text-xs font-bold shrink-0">
              M
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 truncate">
                Massive Mentor AI — Chief of Staff
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {manifests.length} registered specialists · ₹{budget?.dailySpentInr ?? 0} / ₹{budget?.dailyLimitInr ?? 500} daily
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Auto / Manual Mode Toggle */}
            <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
              <button
                type="button"
                onClick={() => setMode("AUTO")}
                className={`px-2.5 py-1 rounded-md font-medium transition ${mode === "AUTO" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"
                  }`}
              >
                Auto Assign
              </button>
              <button
                type="button"
                onClick={() => setMode("MANUAL")}
                className={`px-2.5 py-1 rounded-md font-medium transition ${mode === "MANUAL" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"
                  }`}
              >
                Manual
              </button>
            </div>

            <button
              type="button"
              onClick={() => setEmergencyModalOpen(true)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${budget?.isEmergencyStopActive
                ? "bg-rose-600 text-white border-rose-600"
                : "bg-white text-rose-700 border-rose-200 hover:bg-rose-50"
                }`}
            >
              {budget?.isEmergencyStopActive ? "Emergency Stop ON" : "Emergency Stop"}
            </button>
          </div>
        </header>

        {/* Manual Mode Agent Selector */}
        {mode === "MANUAL" && (
          <div className="border-b border-slate-200 bg-slate-50/80 px-4 py-2.5">
            <div className="max-w-4xl mx-auto">
              <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
                Select Specialists ({selectedAgents.length} selected — loaded from backend registry):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {manifests.map((m) => {
                  const active = selectedAgents.includes(m.type);
                  return (
                    <button
                      key={m.type}
                      type="button"
                      onClick={() => toggleAgentSelection(m.type)}
                      title={`${m.description} | Tools: ${(m.allowedTools || []).join(", ")}`}
                      className={`px-2.5 py-1 rounded-full text-xs border transition ${active
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-white text-slate-700 border-slate-200 hover:border-slate-300"
                        }`}
                    >
                      {active ? "✓ " : "+ "}
                      {m.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Messages & Live Execution Stream */}
        <div className="flex-1 overflow-y-auto px-4 py-6">
          <div className="max-w-3xl mx-auto space-y-6">
            {messages.length === 0 ? (
              <div className="pt-12 text-center space-y-6">
                <div className="space-y-2">
                  <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
                    What would you like your AI Workforce to accomplish?
                  </h1>
                  <p className="text-sm text-slate-500 max-w-lg mx-auto">
                    Describe a business goal in plain language. AI Chief of Staff will gather requirements,
                    assign specialists, and execute through your CRM with Founder Approval safeguards.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void handleSend(prompt)}
                      className="p-3.5 rounded-xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50/70 text-xs text-slate-700 leading-relaxed transition"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  {msg.role !== "user" && (
                    <div className="w-7 h-7 rounded-full bg-slate-900 text-white flex items-center justify-center text-[11px] font-bold shrink-0 mt-0.5">
                      AI
                    </div>
                  )}
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${msg.role === "user"
                      ? "bg-slate-900 text-white"
                      : "bg-slate-50 border border-slate-200 text-slate-800"
                      }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  </div>
                </div>
              ))
            )}

            {/* Compact Execution Plan Confirmation Card */}
            {currentPlan && !linkedRun && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
                      Proposed Execution Plan ({currentPlan.mode} Mode)
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 mt-0.5">
                      {currentPlan.goal}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftPlan(currentPlan);
                      setEditingPlan((v) => !v);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {editingPlan ? "Cancel Edit" : "Edit Plan"}
                  </button>
                </div>

                {editingPlan && draftPlan ? (
                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="font-semibold text-slate-700">Goal</label>
                      <input
                        className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5"
                        value={draftPlan.goal}
                        onChange={(e) => setDraftPlan({ ...draftPlan, goal: e.target.value })}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="font-semibold text-slate-700">Budget (INR)</label>
                        <input
                          type="number"
                          className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5"
                          value={draftPlan.budgetInr}
                          onChange={(e) => setDraftPlan({ ...draftPlan, budgetInr: Number(e.target.value) })}
                        />
                      </div>
                      <div>
                        <label className="font-semibold text-slate-700">Deadline</label>
                        <input
                          className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5"
                          value={draftPlan.deadline}
                          onChange={(e) => setDraftPlan({ ...draftPlan, deadline: e.target.value })}
                        />
                      </div>
                    </div>
                    {draftPlan.assignedAgents.map((a, idx) => (
                      <div key={a.nodeId} className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800">{a.label} ({a.agentType})</span>
                          <label className="flex items-center gap-1.5 text-[11px]">
                            <input
                              type="checkbox"
                              checked={a.requiresApproval}
                              onChange={(e) => {
                                const next = [...draftPlan.assignedAgents];
                                next[idx] = { ...a, requiresApproval: e.target.checked };
                                setDraftPlan({ ...draftPlan, assignedAgents: next });
                              }}
                            />
                            Require Approval
                          </label>
                        </div>
                        <textarea
                          rows={2}
                          className="w-full rounded border border-slate-200 bg-white px-2.5 py-1 text-xs"
                          value={a.instructions}
                          onChange={(e) => {
                            const next = [...draftPlan.assignedAgents];
                            next[idx] = { ...a, instructions: e.target.value };
                            setDraftPlan({ ...draftPlan, assignedAgents: next });
                          }}
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => void handleSavePlanEdits()}
                      className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold text-xs"
                    >
                      Save Plan Changes
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-[10px] font-semibold uppercase text-slate-400">Expected Outcome</div>
                        <div className="text-slate-800 mt-0.5">{currentPlan.expectedOutcome}</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-[10px] font-semibold uppercase text-slate-400">Budget</div>
                        <div className="text-slate-800 font-semibold mt-0.5">₹{currentPlan.budgetInr}</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-[10px] font-semibold uppercase text-slate-400">Deadline</div>
                        <div className="text-slate-800 mt-0.5">{currentPlan.deadline}</div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-slate-700">Assigned Specialists</div>
                      {currentPlan.assignedAgents.map((a) => (
                        <div key={a.nodeId} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900">{a.label}</span>
                            <span className="font-mono text-[10px] text-slate-500">{a.agentType}</span>
                          </div>
                          <p className="text-slate-600">{a.rationale}</p>
                          <div className="flex flex-wrap gap-1 pt-1">
                            {a.allowedTools.map((t) => (
                              <span key={t} className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-slate-700">
                                {t}
                              </span>
                            ))}
                            {a.dependencies.length > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px]">
                                After: {a.dependencies.join(", ")}
                              </span>
                            )}
                            {a.requiresApproval && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px] font-medium">
                                Founder Approval Required
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {currentPlan.compatibilityWarnings.length > 0 && (
                      <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-900 space-y-1">
                        <div className="font-semibold">Capability Warnings</div>
                        {currentPlan.compatibilityWarnings.map((w, i) => (
                          <div key={i}>• {w}</div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => void handleLaunchMission()}
                        disabled={launching || Boolean(budget?.isEmergencyStopActive)}
                        className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold transition"
                      >
                        {launching ? "Launching Mission..." : "Confirm & Launch Mission"}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Live Mission Execution & Interactive Approvals Card */}
            {linkedRun && (
              <div className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
                      Live Mission Execution
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      {linkedRun.inputParams?.workflowName || linkedRun.goal}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full text-xs font-semibold border border-slate-200 bg-slate-50 text-slate-800">
                      {linkedRun.status}
                    </span>
                    <Link
                      href={`/dashboard/agents/runs/${linkedRun.id}`}
                      className="text-xs font-medium text-indigo-600 hover:underline"
                    >
                      Full Trace →
                    </Link>
                  </div>
                </div>

                {linkedRun.failureReason && (
                  <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-800">
                    <strong>Execution Error:</strong> {linkedRun.failureReason}
                  </div>
                )}

                {/* Interactive Approvals Inside Chat */}
                {pendingApprovals.map((appr) => (
                  <div key={appr.id} className="p-4 rounded-xl border border-amber-300 bg-amber-50/70 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-amber-900">Founder Approval Required</span>
                      <span className="font-semibold text-slate-800">
                        Proposed Cost: ₹{Number(appr.proposedCostInr || 0)}
                      </span>
                    </div>
                    <div className="text-slate-800">{appr.actionSummary}</div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={approvalBusy === appr.id}
                        onClick={() => void handleApproval(appr.id, appr.challengeNonce, "REJECTED")}
                        className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-medium"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        disabled={approvalBusy === appr.id}
                        onClick={() => void handleApproval(appr.id, appr.challengeNonce, "APPROVED")}
                        className="px-4 py-1.5 rounded-lg bg-slate-900 text-white font-semibold"
                      >
                        {approvalBusy === appr.id ? "Submitting..." : "Approve & Continue"}
                      </button>
                    </div>
                  </div>
                ))}

                {/* Specialist Agent Live Status & Tools */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(linkedRun.inputParams?.nodes || []).map((node) => {
                    const nodeState = linkedRun.inputParams?.dagState?.nodeStates?.[node.id] || "PENDING";
                    const childId = linkedRun.inputParams?.dagState?.nodeRunIds?.[node.id];
                    const child = childId ? childById.get(childId) : undefined;
                    const toolSteps = (child?.steps || []).filter((s) => Boolean(s.toolName));
                    return (
                      <div key={node.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 truncate">{node.label}</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-slate-200 bg-white">
                            {nodeState}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-500">{node.agentType}</div>
                        {toolSteps.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {toolSteps.map((s) => (
                              <span key={s.stepNumber} className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px]">
                                {s.toolName} [{s.toolOutput?.executionMode || "REAL"}] ({s.status})
                              </span>
                            ))}
                          </div>
                        )}
                        {child?.outputResult?.message && (
                          <p className="text-slate-700 line-clamp-2">{child.outputResult.message}</p>
                        )}
                        {child?.failureReason && (
                          <p className="text-rose-700 font-medium">{child.failureReason}</p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Final Consolidated Business Report */}
                {linkedRun.outputResult?.consolidatedReport && (
                  <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-2 text-xs">
                    <div className="font-semibold text-emerald-900 uppercase tracking-wider text-[11px]">
                      Final Consolidated Business Report
                    </div>
                    <p className="text-sm font-medium text-slate-900">
                      {linkedRun.outputResult.consolidatedReport.executiveSummary}
                    </p>
                    {linkedRun.outputResult.consolidatedReport.externalDependencies && (
                      <ul className="list-disc list-inside text-[11px] text-slate-600 space-y-0.5">
                        {linkedRun.outputResult.consolidatedReport.externalDependencies.map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Fixed Bottom Input */}
        <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3">
          <div className="max-w-3xl mx-auto flex items-end gap-2">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder="Tell your AI Chief of Staff what you want to achieve..."
              className="flex-1 resize-none rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-400"
            />
            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={sending || !input.trim()}
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold transition"
            >
              {sending ? "Thinking..." : "Send"}
            </button>
          </div>
        </div>
      </main>

      <EmergencyStopModal
        open={emergencyModalOpen}
        isStopActive={Boolean(budget?.isEmergencyStopActive)}
        loading={emergencyLoading}
        onClose={() => setEmergencyModalOpen(false)}
        onConfirm={handleEmergencyToggle}
      />
    </div>
  );
}
