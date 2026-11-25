"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api, API_BASE_URL } from "@/lib/api";
import { PageShell } from "@/components/ui/PageShell";
import { toast } from "sonner";
import type {
  AgentBudgetStatus,
  AgentManifest,
  AgentRunListItem,
  AgentApprovalItem,
} from "@/types/agent";

import { WorkforceHeader } from "@/components/agents/WorkforceHeader";
import { WorkforceOverviewKpi } from "@/components/agents/WorkforceOverviewKpi";
import { AgentDirectory } from "@/components/agents/AgentDirectory";
import { LiveExecutionMonitor } from "@/components/agents/LiveExecutionMonitor";
import { PendingApprovalsDrawer } from "@/components/agents/PendingApprovalsDrawer";
import { SpendAnalyticsCard } from "@/components/agents/SpendAnalyticsCard";
import { LaunchAgentModal } from "@/components/agents/LaunchAgentModal";
import { AgentDetailsModal } from "@/components/agents/AgentDetailsModal";
import { RunTreeModal } from "@/components/agents/RunTreeModal";
import { EmergencyStopModal } from "@/components/agents/EmergencyStopModal";
import { BudgetSettingsModal } from "@/components/agents/BudgetSettingsModal";

export default function WorkforceCommandCenterPage() {
  const { token, isAuthenticated } = useAuth();
  const router = useRouter();

  // Primary Data State
  const [manifests, setManifests] = useState<AgentManifest[]>([]);
  const [budget, setBudget] = useState<AgentBudgetStatus | null>(null);
  const [runs, setRuns] = useState<AgentRunListItem[]>([]);
  const [approvals, setApprovals] = useState<AgentApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Modal Dialog States
  const [launchModalOpen, setLaunchModalOpen] = useState(false);
  const [selectedAgentForLaunch, setSelectedAgentForLaunch] = useState<AgentManifest | null>(null);

  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [inspectingAgent, setInspectingAgent] = useState<AgentManifest | null>(null);

  const [treeModalOpen, setTreeModalOpen] = useState(false);
  const [selectedRunIdForTree, setSelectedRunIdForTree] = useState<string | null>(null);

  const [emergencyModalOpen, setEmergencyModalOpen] = useState(false);
  const [emergencyLoading, setEmergencyLoading] = useState(false);

  const [budgetModalOpen, setBudgetModalOpen] = useState(false);

  // Polling ref for background refresh when runs are active
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Master Data Fetcher
  const fetchData = useCallback(
    async (isBackground = false) => {
      if (!token) return;
      try {
        if (!isBackground) setRefreshing(true);

        const [manifestsRes, budgetRes, runsRes, approvalsRes] = await Promise.all([
          api.listAgentManifests(token),
          api.getAgentBudget(token),
          api.listAgentRuns({ limit: 30 }, token),
          api.listAgentApprovals({ status: "PENDING" }, token),
        ]);

        if (manifestsRes.success && manifestsRes.data?.agents) {
          setManifests(manifestsRes.data.agents);
        }
        if (budgetRes.success && budgetRes.data?.budget) {
          setBudget(budgetRes.data.budget);
        }
        if (runsRes.success && runsRes.data?.runs) {
          setRuns(runsRes.data.runs);
        }
        if (approvalsRes.success && approvalsRes.data?.approvals) {
          setApprovals(approvalsRes.data.approvals);
        }
      } catch (err: unknown) {
        console.error("Failed to load workforce command center data:", err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token]
  );

  useEffect(() => {
    if (isAuthenticated) {
      fetchData();
    }
  }, [isAuthenticated, fetchData]);

  // Periodic polling for active background runs
  useEffect(() => {
    const hasActiveRuns = runs.some(
      (r) => r.status === "RUNNING" || r.status === "QUEUED" || r.status === "WAITING_FOR_APPROVAL"
    );

    if (hasActiveRuns && !pollTimerRef.current) {
      pollTimerRef.current = setInterval(() => {
        fetchData(true);
      }, 5000);
    } else if (!hasActiveRuns && pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }

    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [runs, fetchData]);

  // Launch Agent Handler
  const handleLaunchAgent = async (params: {
    agentType: string;
    goal: string;
    maxBudgetInr: number;
    idempotencyKey: string;
    isAutonomousOrchestration?: boolean;
  }) => {
    if (!token) return;

    if (params.isAutonomousOrchestration) {
      const res = await api.launchAutonomousOrchestration(
        {
          goal: params.goal,
          allocatedBudgetInr: params.maxBudgetInr,
          idempotencyKey: params.idempotencyKey,
        },
        token
      );
      if (res.success && res.data?.run) {
        toast.success("Autonomous multi-agent orchestration launched!");
        setLaunchModalOpen(false);
        setSelectedAgentForLaunch(null);
        router.push(`/dashboard/agents/runs/${res.data.run.id}`);
        return;
      } else {
        throw new Error(res.error || "Failed to start autonomous multi-agent orchestration.");
      }
    }

    const res = await api.createAgentRun(
      {
        agentType: params.agentType,
        goal: params.goal,
        maxBudgetInr: params.maxBudgetInr,
      },
      token
    );

    if (res.success && res.data?.run) {
      toast.success("Autonomous agent task dispatched successfully!");
      setLaunchModalOpen(false);
      setSelectedAgentForLaunch(null);
      // Navigate to live trace stream
      router.push(`/dashboard/agents/runs/${res.data.run.id}`);
    } else {
      throw new Error(res.error || "Failed to start autonomous agent run.");
    }
  };

  // Emergency Stop Toggle
  const handleToggleEmergencyStop = async () => {
    if (!token || !budget) return;
    setEmergencyLoading(true);
    try {
      const willHalt = !budget.isEmergencyStopActive;
      const res = await api.toggleAgentEmergencyStop(
        {
          paused: willHalt,
          reason: willHalt
            ? "Emergency halt activated from Workforce Command Center"
            : "Emergency halt cleared by founder",
        },
        token
      );

      if (res.success) {
        setBudget((prev) => (prev ? { ...prev, isEmergencyStopActive: willHalt } : null));
        setEmergencyModalOpen(false);
        if (willHalt) {
          toast.error("Emergency Stop engaged: All agent execution halted.");
        } else {
          toast.success("Emergency Stop cleared: Operations resumed.");
        }
        fetchData();
      } else {
        toast.error(res.error || "Failed to toggle emergency stop.");
      }
    } catch (err: unknown) {
      toast.error((err instanceof Error ? err.message : undefined) || "Failed to communicate with emergency stop service.");
    } finally {
      setEmergencyLoading(false);
    }
  };

  // Run Controls: Pause, Resume, Cancel
  const handlePauseRun = async (id: string) => {
    if (!token) return;
    const res = await api.pauseAgentRun(id, token);
    if (res.success) {
      toast.info("Agent run paused.");
      fetchData();
    } else {
      toast.error(res.error || "Failed to pause run.");
    }
  };

  const handleResumeRun = async (id: string) => {
    if (!token) return;
    const res = await api.resumeAgentRun(id, token);
    if (res.success) {
      toast.success("Agent run resumed.");
      fetchData();
    } else {
      toast.error(res.error || "Failed to resume run.");
    }
  };

  const handleCancelRun = async (id: string, reason?: string) => {
    if (!token) return;
    const res = await api.cancelAgentRun(id, reason, token);
    if (res.success) {
      toast.warning("Agent run and descendants cancelled.");
      fetchData();
    } else {
      toast.error(res.error || "Failed to cancel run.");
    }
  };

  // Approval Handlers
  const handleApproveAction = async (item: AgentApprovalItem) => {
    if (!token) return;
    const res = await api.respondAgentApproval(
      item.id,
      {
        decision: "APPROVED",
        challengeNonce: item.challengeNonce,
      },
      token
    );
    if (res.success) {
      toast.success(`Action "${item.actionName}" approved.`);
      fetchData();
    } else {
      toast.error(res.error || "Failed to approve action.");
    }
  };

  const handleRejectAction = async (item: AgentApprovalItem, reason: string) => {
    if (!token) return;
    const res = await api.respondAgentApproval(
      item.id,
      {
        decision: "REJECTED",
        challengeNonce: item.challengeNonce,
        rejectedReason: reason,
      },
      token
    );
    if (res.success) {
      toast.info(`Action "${item.actionName}" rejected.`);
      fetchData();
    } else {
      toast.error(res.error || "Failed to reject action.");
    }
  };

  // Open modals helper
  const handleOpenLaunch = (agent?: AgentManifest) => {
    if (agent) {
      setSelectedAgentForLaunch(agent);
    } else if (manifests.length > 0) {
      setSelectedAgentForLaunch(manifests[0]);
    }
    setLaunchModalOpen(true);
  };

  const handleInspectAgent = (agent: AgentManifest) => {
    setInspectingAgent(agent);
    setDetailsModalOpen(true);
  };

  const handleOpenRunTree = (runId: string) => {
    setSelectedRunIdForTree(runId);
    setTreeModalOpen(true);
  };

  const pendingApprovalsCount = approvals.filter((a) => a.status === "PENDING").length;

  return (
    <PageShell wide={true} className="space-y-6">
      {/* 1. Header with Global Status & Quick Controls */}
      <WorkforceHeader
        budget={budget}
        pendingApprovalsCount={pendingApprovalsCount}
        onOpenLaunchModal={() => handleOpenLaunch()}
        onOpenEmergencyStop={() => setEmergencyModalOpen(true)}
        onRefresh={() => fetchData()}
        refreshing={refreshing}
      />

      {/* Emergency Stop Active Alert Banner */}
      {budget?.isEmergencyStopActive && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-4 text-rose-900 dark:text-rose-200 flex items-start gap-3 shadow-xs">
          <svg className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <div className="flex-1">
            <h4 className="font-bold text-sm text-rose-800 dark:text-rose-300">
              WORKSPACE EMERGENCY STOP IS ENGAGED
            </h4>
            <p className="text-xs text-rose-700 dark:text-rose-300/80 mt-0.5 leading-relaxed">
              All agent execution, background jobs, and tool calls are halted across your entire workspace. Disengage the emergency kill switch to resume autonomous operations.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEmergencyModalOpen(true)}
            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shrink-0 shadow-2xs transition"
          >
            Resume Operations
          </button>
        </div>
      )}

      {/* 2. Overview Dashboard KPI Strip */}
      <WorkforceOverviewKpi
        totalAgents={manifests.length}
        runs={runs}
        pendingApprovalsCount={pendingApprovalsCount}
        budget={budget}
        onOpenBudgetModal={() => setBudgetModalOpen(true)}
      />

      {/* 3. Pending Human Approvals Authorization Strip (if any or empty state) */}
      <PendingApprovalsDrawer
        approvals={approvals}
        loading={loading}
        onApprove={handleApproveAction}
        onReject={handleRejectAction}
      />

      {/* 4. 30-Day Spend Analytics Breakdown */}
      <SpendAnalyticsCard token={token} />

      {/* 5. Autonomous Agent Directory */}
      <AgentDirectory
        manifests={manifests}
        budget={budget}
        onSelectAgentForLaunch={handleOpenLaunch}
        onViewAgentDetails={handleInspectAgent}
      />

      {/* 6. Live Execution Monitor Table */}
      <LiveExecutionMonitor
        runs={runs}
        loading={loading}
        onRefresh={() => fetchData()}
        onOpenRunTree={handleOpenRunTree}
        onPause={handlePauseRun}
        onResume={handleResumeRun}
        onCancel={handleCancelRun}
      />

      {/* Dialog Modals */}
      <LaunchAgentModal
        open={launchModalOpen}
        agents={manifests}
        selectedAgent={selectedAgentForLaunch}
        budget={budget}
        loading={refreshing}
        onClose={() => {
          setLaunchModalOpen(false);
          setSelectedAgentForLaunch(null);
        }}
        onLaunch={handleLaunchAgent}
      />

      <AgentDetailsModal
        open={detailsModalOpen}
        agent={inspectingAgent}
        onClose={() => {
          setDetailsModalOpen(false);
          setInspectingAgent(null);
        }}
        onLaunch={(agent) => handleOpenLaunch(agent)}
      />

      <RunTreeModal
        open={treeModalOpen}
        runId={selectedRunIdForTree}
        token={token}
        onClose={() => {
          setTreeModalOpen(false);
          setSelectedRunIdForTree(null);
        }}
        onViewTrace={(id) => {
          setTreeModalOpen(false);
          router.push(`/dashboard/agents/runs/${id}`);
        }}
      />

      <EmergencyStopModal
        open={emergencyModalOpen}
        isStopActive={budget?.isEmergencyStopActive ?? false}
        loading={emergencyLoading}
        onClose={() => setEmergencyModalOpen(false)}
        onConfirm={handleToggleEmergencyStop}
      />

      <BudgetSettingsModal
        open={budgetModalOpen}
        budget={budget}
        token={token}
        onClose={() => setBudgetModalOpen(false)}
        onSaved={() => fetchData()}
      />
    </PageShell>
  );
}
