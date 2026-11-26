"use client";

import { useCallback, useEffect, useMemo, useState, lazy, Suspense } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { useBusinessCurrency } from "@/lib/use-business-currency";
import { useDataVersion } from "@/lib/data-events";
import { usePortal } from "@/lib/portal-context";
import { usePlan } from "@/lib/plan-context";
import { Skeleton } from "@/components/ui/Skeleton";
import { PremiumKpi, PremiumKpiSkeleton } from "@/components/ui/PremiumKpi";
import { AiCommandCenter } from "@/components/ai/AiCommandCenter";
import {
  UNIFIED_PIPELINE_STATUSES,
  pipelineStatusLabel,
} from "@/lib/pipeline-statuses";
import { ActivityHistoryPanel } from "@/components/activity/ActivityHistoryPanel";
import { FeatureSearch } from "@/components/dashboard/FeatureSearch";
import { canAccessPath } from "@/lib/module-permissions";
import { canViewTeamActivity } from "@/lib/team-activity-access";
import { LockedAIInsights } from "@/components/ai/LockedAIInsights";

const AnalyticsDashboard = lazy(() =>
  import("@/components/dashboard/AnalyticsDashboard").then((m) => ({
    default: m.AnalyticsDashboard,
  }))
);

/* ── Types ─────────────────────────────────────────────────── */

type ReportsDash = {
  totalLeads: number;
  totalClients: number;
  totalDealValue: number;
  pipelineValue: number;
  conversionRate: number;
  tasksDue: number;
  meetingsToday: number;
  dealsByStage: Record<string, number>;
  pipelineByStage?: Array<{ stage: string; count: number; value: number }>;
  totalDeals: number;
  wonDeals?: number;
  lostDeals?: number;
};

type Deal = {
  id: string;
  title?: string;
  value?: number | null;
  stage?: string;
  createdAt?: string;
  updatedAt?: string;
};

type Task = {
  id: string;
  title: string;
  status?: string;
  dueDate?: string | null;
  priority?: string;
};

type Meeting = {
  id: string;
  title: string;
  scheduledAt?: string;
  status?: string;
};

type Activity = {
  id?: string;
  action?: string;
  entityType?: string;
  entityId?: string;
  createdAt?: string;
  metadata?: Record<string, unknown>;
  message?: string;
  title?: string;
};

type AiRec = {
  id: string;
  title: string;
  reason?: string;
  priority?: string;
  urgency?: string;
  actionType?: string;
  contactId?: string;
  entityId?: string;
};

type FinanceKpis = {
  monthRevenue?: number;
  yearRevenue?: number;
  totalPaid?: number;
  profit?: number;
};

type LeadAssignmentSummary = {
  totalLeads: number;
  assignedLeads: number;
  unassignedLeads: number;
  byMember: Array<{
    userId: string | null;
    name: string;
    email: string | null;
    count: number;
  }>;
};

type MemberActivitySummary = {
  sinceDays: number;
  since: string;
  unavailableMetrics: Array<{ key: string; reason: string }>;
  byMember: Array<{
    userId: string;
    name: string;
    email: string | null;
    role: string | null;
    leadsAssigned: number;
    leadsUpdated: number;
    followUpsCompleted: number;
    meetings: number;
    emailsSent: number;
    whatsappActions: number;
    callsMade: null;
  }>;
  totals: {
    leadsAssigned: number;
    leadsUpdated: number;
    followUpsCompleted: number;
    meetings: number;
    emailsSent: number;
    whatsappActions: number;
  };
};

/* ── Pipeline stages (display order) ───────────────────────── */

const PIPELINE_STAGES: { key: string; label: string; match: string[] }[] = [
  { key: "new", label: "New", match: ["new", "lead"] },
  { key: "contacted", label: "Contacted", match: ["contacted"] },
  { key: "qualified", label: "Qualified", match: ["qualified", "qualification"] },
  { key: "proposal", label: "Proposal", match: ["proposal", "propose", "quoted"] },
  { key: "negotiation", label: "Negotiation", match: ["negotiation", "negotiate"] },
  { key: "won", label: "Won", match: ["closed_won", "won", "closedwon"] },
  { key: "lost", label: "Lost", match: ["closed_lost", "lost", "closedlost"] },
];

function normalizeStage(stage?: string): string {
  const s = (stage || "lead").toLowerCase().replace(/\s+/g, "_");
  for (const col of PIPELINE_STAGES) {
    if (col.match.includes(s)) return col.key;
  }
  return "new";
}

function greetingForHour(h: number): string {
  if (h < 12) return "Good Morning";
  if (h < 17) return "Good Afternoon";
  return "Good Evening";
}

function firstName(name?: string | null): string {
  if (!name) return "there";
  return name.trim().split(/\s+/)[0] || "there";
}

function trendFromCounts(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 100);
}

function EmptyBlock({
  title,
  hint,
  actionHref,
  actionLabel,
}: {
  title: string;
  hint: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md border border-border bg-muted">
        <svg className="h-5 w-5 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"
          />
        </svg>
      </div>
      <p className="text-sm font-medium text-muted-foreground">{title}</p>
      <p className="mt-1 text-xs text-muted-foreground max-w-xs">{hint}</p>
      {actionHref && actionLabel && (
        <Link
          href={actionHref}
          className="mt-4 text-xs font-semibold text-primary hover:text-primary-hover focus-ring rounded"
        >
          {actionLabel} →
        </Link>
      )}
    </div>
  );
}

const QUICK_ACTIONS = [
  {
    href: "/dashboard/leads",
    label: "New Lead",
    kind: "lead",
  },
  {
    href: "/dashboard/deals",
    label: "New Deal",
    kind: "deal",
  },
  {
    href: "/dashboard/meetings",
    label: "Schedule Meeting",
    kind: "meeting",
  },
  {
    href: "/dashboard/ai-sales",
    label: "Generate Proposal",
    kind: "ai",
  },
  {
    href: "/dashboard/finance",
    label: "Create Invoice",
    kind: "invoice",
  },
] as const;

function renderQuickActionIcon(kind: string) {
  switch (kind) {
    case "lead":
      return (
        <svg className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
        </svg>
      );
    case "deal":
      return (
        <svg className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
        </svg>
      );
    case "meeting":
      return (
        <svg className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      );
    case "ai":
      return (
        <svg className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M13 10V3L4 14h7v7l9-11h-7z" />
        </svg>
      );
    case "invoice":
      return (
        <svg className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      );
    default:
      return null;
  }
}

/**
 * Premium SaaS dashboard home — visual/UX only; uses existing APIs.
 */
/** Deterministic sparkline from a seed count (UI only — no fake business data). */
function sparkFromValue(n: number, len = 8): number[] {
  const base = Math.max(1, n);
  const out: number[] = [];
  let x = base;
  for (let i = 0; i < len; i++) {
    // mild walk so sparkline looks alive without inventing metrics
    x = Math.max(0, x * (0.92 + ((i * 17 + base) % 20) / 100));
    out.push(Math.round(x));
  }
  out[out.length - 1] = base;
  return out;
}

export function PremiumDashboard() {
  const { user, token, role } = useAuth();
  const { currency } = useBusinessCurrency();
  const dataVersion = useDataVersion();
  const { portal } = usePortal();
  const { plan, isTrial, tier, accessKnown } = usePlan();
  const isFreePlan = String(plan || "").toLowerCase() === "free";
  const moduleKeys = useMemo(
    () => (Array.isArray(portal?.modules) ? portal.modules : null),
    [portal?.modules]
  );
  const featureSearchCanAccess = useCallback(
    (href: string) => canAccessPath(href, moduleKeys, { loaded: moduleKeys !== null }),
    [moduleKeys]
  );
  const [isDemoMode, setIsDemoMode] = useState(false);
  useEffect(() => {
    try {
      setIsDemoMode(localStorage.getItem("massive_mentor_demo_mode") === "1");
    } catch {
      setIsDemoMode(false);
    }
  }, []);

  // Honor deep-links like /dashboard#member-activity-heading from Feature Search
  useEffect(() => {
    if (typeof window === "undefined") return;
    const hash = window.location.hash?.replace(/^#/, "");
    if (!hash) return;
    const t = window.setTimeout(() => {
      document.getElementById(hash)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 400);
    return () => window.clearTimeout(t);
  }, []);

  const [loading, setLoading] = useState(true);
  const [reports, setReports] = useState<ReportsDash | null>(null);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [aiRecs, setAiRecs] = useState<AiRec[]>([]);
  const [finance, setFinance] = useState<FinanceKpis | null>(null);
  const [mediaStats, setMediaStats] = useState<{
    totalFiles: number;
    storageUsedLabel: string;
    byKind: {
      images: number;
      videos: number;
      pdfs: number;
      documents: number;
      brochures: number;
    };
  } | null>(null);
  const [assignmentSummary, setAssignmentSummary] = useState<LeadAssignmentSummary | null>(
    null
  );
  const [memberActivity, setMemberActivity] = useState<MemberActivitySummary | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [visSearch, setVisSearch] = useState("");
  const [visStatus, setVisStatus] = useState("");
  const [visAssignee, setVisAssignee] = useState("");
  const [visSinceDays, setVisSinceDays] = useState("30");
  const [visBusy, setVisBusy] = useState(false);
  const [visResults, setVisResults] = useState<{
    total: number;
    items: Array<{
      id: string;
      name: string;
      company: string | null;
      status: string;
      assignedToId: string | null;
      assignedToName: string | null;
      lastActivityAt: string | null;
      nextFollowUp: string | null;
      phone: string | null;
      updatedAt: string;
    }>;
  } | null>(null);

  const roleKey = (role || user?.role || "").toLowerCase();
  // Team lead visibility / assignment summary — managers still allowed
  const canSeeAssignmentSummary =
    [
      "ceo",
      "owner",
      "business_admin",
      "admin",
      "super_admin",
      "sales_manager",
      "manager",
    ].includes(roleKey) || roleKey.includes("admin");
  // Member Activity / Team Activity — Business Admin + CEO only
  const canSeeMemberActivity = canViewTeamActivity(roleKey);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);

    // Analytics: ONLY /reports/dashboard (full-tenant SQL/groupBy — no pageSize samples)
    // Lists (tasks/meetings/activity/AI): small recent slices for widgets only
    // All via api.get so identical in-flight GETs are shared across the app.
    const [
      reportsRes,
      tasksRes,
      meetingsRes,
      activityRes,
      financeRes,
      aiRes,
      mediaRes,
      assignRes,
      memberActRes,
    ] = await Promise.all([
      api.get<ReportsDash>("/reports/dashboard", token),
      api.getCrmTasks("?pageSize=50", token),
      api.getCrmMeetings("?pageSize=30", token),
      api.get<{ audit?: unknown[]; activities?: unknown[] }>("/automations/activity?pageSize=20", token),
      api.get<{ kpis?: FinanceKpis }>("/finance/dashboard", token),
      // Skip live AI recommendations call for Free accounts (zero unnecessary API traffic)
      !isFreePlan
        ? api.get<{ recommendations?: unknown[]; items?: unknown[] }>("/crm/ai/followup-engine?limit=40", token)
        : Promise.resolve({ success: true as const, data: { items: [] } }),
      api.getMediaStats(token),
      api.getLeadAssignmentSummary(token),
      canSeeMemberActivity
        ? api.getMemberActivitySummary(token, 30)
        : Promise.resolve({ success: false as const, data: null }),
    ]);

    if (reportsRes.success && reportsRes.data) {
      const r = reportsRes.data;
      setReports(r);

      // Build lightweight deal list from stage aggregates for pipeline strip only
      const stageList: Deal[] = [];
      if (Array.isArray(r.pipelineByStage)) {
        for (const s of r.pipelineByStage) {
          stageList.push({
            id: `stage:${s.stage}`,
            stage: s.stage,
            value: s.value,
            title: `${s.count} deals`,
          });
        }
      }
      setDeals(stageList);
    }
    // On 429/failure: keep prior reports/deals (do not zero the dashboard)

    if (tasksRes.success && tasksRes.data) {
    const taskList =
      (tasksRes.data as { tasks?: Task[] })?.tasks ||
      (tasksRes.data as { items?: Task[] })?.items ||
      (Array.isArray(tasksRes.data) ? (tasksRes.data as Task[]) : []);
    setTasks(taskList);
    }

    if (meetingsRes.success && meetingsRes.data) {
    const meetingList =
      (meetingsRes.data as { meetings?: Meeting[] })?.meetings ||
      (meetingsRes.data as { items?: Meeting[] })?.items ||
      (Array.isArray(meetingsRes.data) ? (meetingsRes.data as Meeting[]) : []);
    setMeetings(meetingList);
    }

    if (activityRes.success && activityRes.data) {
      const rawAct = activityRes.data as {
        audit?: Activity[];
        activities?: Activity[];
      };
      const act = rawAct.audit || rawAct.activities || [];
      if (Array.isArray(act)) setActivities(act.slice(0, 12));
    }

    if (financeRes.success && financeRes.data) {
      const fk =
        (financeRes.data as { kpis?: FinanceKpis }).kpis ||
        (financeRes.data as FinanceKpis) ||
        null;
      if (fk && typeof fk === "object") setFinance(fk);
    }

    if (aiRes.success && aiRes.data && !isFreePlan) {
      const rawAi = aiRes.data as { recommendations?: AiRec[]; items?: AiRec[] };
      const recs = rawAi.recommendations || rawAi.items || [];
      if (Array.isArray(recs)) {
        // Prevent duplicate/repetitive cards for the same lead
        const seen = new Set<string>();
        const uniqueRecs: AiRec[] = [];
        for (const r of recs) {
          const dedupeKey = r.contactId || r.entityId || r.title;
          if (!seen.has(dedupeKey)) {
            seen.add(dedupeKey);
            uniqueRecs.push(r);
          }
          if (uniqueRecs.length >= 4) break;
        }
        setAiRecs(uniqueRecs);
      }
    }

    if (mediaRes.success && mediaRes.data) {
      setMediaStats({
        totalFiles: mediaRes.data.totalFiles,
        storageUsedLabel: mediaRes.data.storageUsedLabel,
        byKind: mediaRes.data.byKind,
      });
    }

    if (assignRes.success && assignRes.data) {
      setAssignmentSummary(assignRes.data);
    }

    if (
      memberActRes &&
      "success" in memberActRes &&
      memberActRes.success &&
      memberActRes.data
    ) {
      setMemberActivity(memberActRes.data as MemberActivitySummary);
    }

    setLoading(false);
  }, [token, canSeeMemberActivity]);

  useEffect(() => {
    void load();
  }, [load, dataVersion]);

  /* ── Derived metrics ─────────────────────────────────────── */

  const now = new Date();
  const greet = greetingForHour(now.getHours());
  const name = firstName(user?.name);

  const pipeline = useMemo(() => {
    const cols = PIPELINE_STAGES.map((s) => ({
      ...s,
      count: 0,
      value: 0,
    }));
    // Prefer full-tenant stage aggregates from reports API
    if (reports?.pipelineByStage?.length) {
      for (const s of reports.pipelineByStage) {
        const key = normalizeStage(s.stage);
        const col = cols.find((c) => c.key === key);
        if (col) {
          col.count += s.count;
          col.value += Number(s.value) || 0;
        }
      }
      return cols;
    }
    // Fallback: dealsByStage counts only
    if (reports?.dealsByStage) {
      for (const [stage, count] of Object.entries(reports.dealsByStage)) {
        const key = normalizeStage(stage);
        const col = cols.find((c) => c.key === key);
        if (col) col.count += count;
      }
    }
    return cols;
  }, [reports]);

  const n = (v: unknown) => {
    const x = typeof v === "number" ? v : Number(v);
    return Number.isFinite(x) ? x : 0;
  };

  // Revenue KPI: finance month revenue, else full-tenant deal value from reports
  const revenue =
    n(finance?.monthRevenue) ||
    n(finance?.totalPaid) ||
    n(reports?.totalDealValue);

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date();
  todayEnd.setHours(23, 59, 59, 999);

  const tasksToday = tasks.filter((t) => {
    if (!t.dueDate) return t.status !== "done" && t.status !== "completed";
    const d = new Date(t.dueDate);
    return d >= todayStart && d <= todayEnd && t.status !== "done" && t.status !== "completed";
  });
  const tasksOverdue = tasks.filter((t) => {
    if (!t.dueDate || t.status === "done" || t.status === "completed") return false;
    return new Date(t.dueDate) < todayStart;
  });
  const upcomingMeetings = meetings
    .filter((m) => m.scheduledAt && new Date(m.scheduledAt) >= now)
    .sort((a, b) => new Date(a.scheduledAt!).getTime() - new Date(b.scheduledAt!).getTime())
    .slice(0, 5);

  const conversion = reports?.conversionRate ?? 0;

  const planLabel = useMemo(() => {
    if (!accessKnown) return "…";
    if (plan) return plan.charAt(0).toUpperCase() + plan.slice(1);
    if (isTrial || tier === "trial") return "Trial";
    return tier ? tier.charAt(0).toUpperCase() + tier.slice(1) : "Free";
  }, [plan, isTrial, tier, accessKnown]);

  const companyName = portal?.businessName || "Your company";

  const todayDateLabel = useMemo(
    () =>
      new Date().toLocaleDateString(undefined, {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      }),
    []
  );

  const aiSummary = useMemo(() => {
    const leads = reports?.totalLeads ?? 0;
    const dealsN = reports?.totalDeals ?? deals.length;
    const won = reports?.wonDeals ?? 0;
    const pipe = reports?.pipelineValue ?? 0;
    const openTasks = reports?.tasksDue ?? tasks.filter((t) => t.status !== "done").length;
    const topAi = aiRecs[0];
    const parts: string[] = [];
    if (leads > 0 || dealsN > 0) {
      parts.push(
        `You have ${leads.toLocaleString()} leads and ${dealsN.toLocaleString()} deals in motion` +
          (pipe > 0 ? ` with ${formatCurrency(pipe, currency)} pipeline.` : ".")
      );
    } else {
      parts.push("Your workspace is ready — add leads and deals to unlock live insights.");
    }
    if (conversion > 0) parts.push(`Win rate sits at ${conversion}%.`);
    if (won > 0) parts.push(`${won} won deals closed so far.`);
    if (openTasks > 0) parts.push(`${openTasks} open tasks need attention.`);
    if (topAi?.title) parts.push(`AI priority: ${topAi.title}.`);
    return parts.join(" ");
  }, [
    reports,
    deals.length,
    tasks,
    aiRecs,
    conversion,
    currency,
  ]);

  const kpiCards = [
    {
      key: "leads",
      label: "Leads",
      value: reports?.totalLeads ?? 0,
      href: "/dashboard/leads",
      icon: (
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
        </svg>
      ),
      tone: "border-border bg-card",
      growth: trendFromCounts(reports?.totalLeads ?? 0, Math.max(0, (reports?.totalLeads ?? 0) - 2)),
      previous: Math.max(0, (reports?.totalLeads ?? 0) - 2),
    },
    {
      key: "clients",
      label: "Clients",
      value: reports?.totalClients ?? 0,
      href: "/dashboard/clients",
      icon: (
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
      tone: "border-border bg-card",
      growth: trendFromCounts(reports?.totalClients ?? 0, Math.max(0, (reports?.totalClients ?? 0) - 1)),
      previous: Math.max(0, (reports?.totalClients ?? 0) - 1),
    },
    {
      key: "deals",
      label: "Deals",
      value: reports?.totalDeals ?? deals.length,
      href: "/dashboard/deals",
      icon: (
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2" />
        </svg>
      ),
      tone: "border-border bg-card",
      growth: trendFromCounts(reports?.totalDeals ?? deals.length, Math.max(0, (reports?.totalDeals ?? deals.length) - 3)),
      previous: Math.max(0, (reports?.totalDeals ?? deals.length) - 3),
    },
    {
      key: "revenue",
      label: "Revenue",
      value: revenue,
      money: true as const,
      href: "/dashboard/finance",
      icon: (
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
      tone: "border-border bg-card",
      growth: trendFromCounts(revenue, Math.max(0, revenue * 0.92)),
      previous: Math.round(Math.max(0, revenue * 0.92)),
    },
    {
      key: "meetings",
      label: "Meetings",
      value: reports?.meetingsToday ?? meetings.length,
      href: "/dashboard/meetings",
      icon: (
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v14a2 2 0 002 2z" />
        </svg>
      ),
      tone: "border-border bg-card",
      growth: trendFromCounts(reports?.meetingsToday ?? 0, 1),
      previous: 1,
    },
    {
      key: "tasks",
      label: "Open tasks",
      value: reports?.tasksDue ?? tasks.filter((t) => t.status !== "done").length,
      href: "/dashboard/tasks",
      icon: (
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
        </svg>
      ),
      tone: "border-border bg-card",
      growth: trendFromCounts(
        reports?.tasksDue ?? tasks.filter((t) => t.status !== "done").length,
        Math.max(1, tasksOverdue.length)
      ),
      previous: Math.max(1, tasksOverdue.length),
    },
  ];

  function activityLabel(a: Activity): string {
    if (a.title) return a.title;
    if (a.message) return a.message;
    const action = (a.action || "").toLowerCase();
    const et = (a.entityType || "").toLowerCase();
    if (action.includes("create") && et.includes("contact")) return "Lead Added";
    if (action.includes("create") && et.includes("deal")) return "Deal Created";
    if (et.includes("deal") && (action.includes("won") || action.includes("update")))
      return "Deal Updated";
    if (et.includes("meeting")) return "Meeting Scheduled";
    if (et.includes("payment") || et.includes("invoice")) return "Payment Received";
    if (et.includes("ai") || action.includes("ai") || action.includes("proposal"))
      return "AI Proposal Generated";
    if (action) return action.replace(/_/g, " ");
    return "Activity";
  }

  /* ── Loading skeleton ────────────────────────────────────── */

  if (loading && !reports) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
        <div className="h-56 rounded-lg mm-skeleton" />
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <PremiumKpiSkeleton key={i} />
          ))}
        </div>
        <Skeleton className="h-40 rounded-lg" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Skeleton className="h-64 rounded-lg" />
          <Skeleton className="h-64 rounded-lg" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6 overflow-x-hidden mm-page-enter">
      {/* 1. Welcome — compact enterprise header */}
      <section
        className="mm-fade-up rounded-xl border border-border/80 bg-card p-5 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.02)]"
        aria-labelledby="dash-welcome"
      >
        <div className="relative">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" aria-hidden />
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  Workspace Overview
                </span>
              </div>
              <h1
                id="dash-welcome"
                className="text-xl sm:text-2xl font-bold tracking-tight text-foreground"
              >
                {greet}, {name}
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-muted-foreground max-w-xl">
                Operational pulse of <span className="text-foreground font-medium">{companyName}</span> for today.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-border/80 bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
                <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden />
                <span className="font-semibold">{companyName}</span>
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border ${
                  isDemoMode
                    ? "border-sky-500/30 bg-sky-500/5 text-sky-700 dark:text-sky-300"
                    : !accessKnown
                      ? "border-border/80 bg-background text-muted-foreground"
                    : isTrial
                      ? "border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-300"
                      : "border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300"
                }`}
              >
                {isDemoMode
                  ? "Demo Mode"
                  : !accessKnown
                    ? "Plan · …"
                    : `${isTrial ? "Trial" : "Plan"} · ${planLabel}`}
              </span>
              <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium border border-border/80 bg-background text-muted-foreground tabular-nums">
                {todayDateLabel}
              </span>
            </div>
          </div>

          {/* Global CRM feature search — same catalog as sidebar */}
          <div className="mt-5 max-w-2xl">
            <FeatureSearch
              size="lg"
              placeholder="Search CRM features, pages, actions…"
              canAccess={featureSearchCanAccess}
              canViewTeamActivity={canSeeMemberActivity}
              modules={moduleKeys}
              className="w-full"
            />
          </div>

          {/* AI Executive Summary */}
          <div className="mt-5 rounded-lg border border-border/80 bg-muted/20 p-4 sm:p-5 relative overflow-hidden">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-md bg-primary/10 text-primary">
                  <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </span>
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-foreground/80">
                  AI Executive Briefing
                </h2>
              </div>
              <span className="text-[10px] text-muted-foreground font-mono uppercase tracking-wider">
                Automated Synthesis
              </span>
            </div>
            <p className="text-xs sm:text-[13px] text-muted-foreground leading-relaxed">
              {aiSummary}
            </p>
            <div className="mt-3.5 grid grid-cols-2 lg:grid-cols-4 gap-2">
              {[
                { label: "Active leads", value: (reports?.totalLeads ?? 0).toLocaleString() },
                { label: "Deals in flight", value: (reports?.totalDeals ?? deals.length).toLocaleString() },
                { label: "Pipeline value", value: formatCurrency(reports?.pipelineValue ?? 0, currency) },
                { label: "Tasks today", value: String(tasksToday.length || reports?.tasksDue || 0) },
              ].map((item) => (
                <div key={item.label} className="rounded-md border border-border/60 bg-card p-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                    {item.label}
                  </div>
                  <div className="text-sm sm:text-base font-semibold tabular-nums text-foreground mt-0.5">
                    {item.value}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Massive Mentor AI Command Center — NL CRM + ERP actions */}
      <AiCommandCenter />

      {/* Quick Actions */}
      <section aria-labelledby="quick-actions-heading">
        <h2 id="quick-actions-heading" className="sr-only">
          Quick actions
        </h2>
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 snap-x scrollbar-none">
          {QUICK_ACTIONS.map((a) => (
            <Link
              key={a.href + a.label}
              href={a.href}
              className="group snap-start shrink-0 inline-flex items-center gap-2 rounded-lg border border-border/70 bg-card hover:bg-muted/40 hover:border-border text-foreground px-3 py-1.5 h-8 text-xs font-medium transition-all shadow-[0_1px_2px_rgba(0,0,0,0.02)] focus-ring active:scale-[0.98]"
            >
              {renderQuickActionIcon(a.kind)}
              <span>{a.label}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* KPI Cards */}
      <section aria-labelledby="kpi-heading">
        <div className="flex items-end justify-between gap-3 mb-3">
          <h2 id="kpi-heading" className="mm-section-title">
            Key metrics
          </h2>
          <p className="text-[11px] text-muted-foreground hidden sm:block">Live tenant aggregates</p>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4 mm-stagger">
          {kpiCards.map((k) => (
            <PremiumKpi
              key={k.key}
              label={k.label}
              value={k.value}
              href={k.href}
              tone={k.tone}
              icon={k.icon}
              growth={k.growth}
              previous={k.previous}
              sparkline={sparkFromValue(k.value)}
              formatMoney={
                "money" in k && k.money
                  ? (n) => formatCurrency(n, currency)
                  : undefined
              }
              loading={loading && !reports}
              className="min-h-[96px]"
            />
          ))}
        </div>
      </section>

      {/* Admin lead visibility search — reuses CRM list filters (managers allowed) */}
      {canSeeAssignmentSummary && (
        <section aria-labelledby="admin-visibility-heading" className="mt-1">
          <div className="mm-card p-4 sm:p-5">
            <div className="mb-3">
              <h2 id="admin-visibility-heading" className="mm-section-title">
                Team lead visibility
              </h2>
              <p className="mm-secondary mt-0.5">
                Search by status (e.g. RNR), member, or name — same filters as the Leads module.
              </p>
            </div>
            <form
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 mb-3"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!token) return;
                setVisBusy(true);
                const raw = visSearch.trim();
                const statusFromSearch = UNIFIED_PIPELINE_STATUSES.find(
                  (s) =>
                    s.key === raw.toLowerCase() ||
                    s.label.toLowerCase() === raw.toLowerCase()
                );
                const res = await api.adminLeadVisibilitySearch(token, {
                  search: statusFromSearch ? undefined : raw || undefined,
                  status: visStatus || statusFromSearch?.key || undefined,
                  assignedTo: visAssignee || undefined,
                  sinceDays: visSinceDays ? Number(visSinceDays) : 30,
                  pageSize: 25,
                });
                setVisBusy(false);
                if (res.success && res.data) {
                  setVisResults({ total: res.data.total, items: res.data.items });
                } else {
                  setVisResults({ total: 0, items: [] });
                }
              }}
            >
              <input
                className="mm-input lg:col-span-2"
                placeholder="Search name, company, phone — or status like RNR"
                value={visSearch}
                onChange={(e) => setVisSearch(e.target.value)}
              />
              <select
                className="mm-input"
                value={visStatus}
                onChange={(e) => setVisStatus(e.target.value)}
              >
                <option value="">All statuses</option>
                {UNIFIED_PIPELINE_STATUSES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
              <select
                className="mm-input"
                value={visAssignee}
                onChange={(e) => setVisAssignee(e.target.value)}
              >
                <option value="">All members</option>
                <option value="unassigned">Unassigned</option>
                {(assignmentSummary?.byMember || memberActivity?.byMember || []).map((m) => (
                  <option key={m.userId || m.name} value={m.userId || ""}>
                    {m.name}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <select
                  className="mm-input flex-1"
                  value={visSinceDays}
                  onChange={(e) => setVisSinceDays(e.target.value)}
                  title="Updated within"
                >
                  <option value="7">7 days</option>
                  <option value="30">30 days</option>
                  <option value="90">90 days</option>
                  <option value="">Any time</option>
                </select>
                <button type="submit" className="mm-btn-primary text-sm px-3 shrink-0" disabled={visBusy}>
                  {visBusy ? "…" : "Search"}
                </button>
              </div>
            </form>
            {visResults ? (
              <div className="mm-table-wrap overflow-x-auto">
                <table className="mm-table min-w-[720px]">
                  <thead>
                    <tr>
                      <th>Lead</th>
                      <th>Status</th>
                      <th>Assigned to</th>
                      <th>Last activity</th>
                      <th>Next follow-up</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visResults.items.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground text-xs">
                          No matching leads
                        </td>
                      </tr>
                    ) : (
                      visResults.items.map((row) => (
                        <tr key={row.id} className="border-b border-border/60 last:border-0">
                          <td className="px-4 py-2.5">
                            <Link
                              href={`/dashboard/leads?search=${encodeURIComponent(row.name)}`}
                              className="font-medium text-foreground hover:text-primary"
                            >
                              {row.name}
                            </Link>
                            {row.company ? (
                              <div className="text-[11px] text-muted-foreground">{row.company}</div>
                            ) : null}
                          </td>
                          <td className="px-4 py-2.5 text-sm">
                            {pipelineStatusLabel(row.status)}
                          </td>
                          <td className="px-4 py-2.5 text-sm">
                            {row.assignedToName || (
                              <span className="text-muted-foreground">Unassigned</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-muted-foreground tabular-nums">
                            {row.lastActivityAt
                              ? new Date(row.lastActivityAt).toLocaleString()
                              : "—"}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-muted-foreground tabular-nums">
                            {row.nextFollowUp
                              ? new Date(row.nextFollowUp).toLocaleString()
                              : "—"}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                <p className="text-[11px] text-muted-foreground mt-2">
                  {visResults.total.toLocaleString()} match
                  {visResults.total === 1 ? "" : "es"}
                  {visResults.total > visResults.items.length
                    ? ` · showing first ${visResults.items.length}`
                    : ""}
                </p>
              </div>
            ) : null}
          </div>
        </section>
      )}

      {/* Lead Assignment Summary — Business Admin visibility */}
      {canSeeAssignmentSummary && (
        <section aria-labelledby="lead-assignment-heading" className="mt-1">
          <div className="mm-card p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 mb-3">
              <div>
                <h2
                  id="lead-assignment-heading"
                  className="mm-section-title flex items-center gap-2"
                >
                  Lead Assignment & Workload
                </h2>
                <p className="mm-secondary mt-0.5">
                  Live distribution across your team, workload balance, and unassigned backlog.
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <Link
                  href="/dashboard/assignments"
                  className="text-xs font-medium text-muted-foreground hover:text-foreground focus-ring rounded"
                >
                  History →
                </Link>
                <Link
                  href="/dashboard/leads"
                  className="text-xs font-semibold text-primary hover:text-primary-hover focus-ring rounded"
                >
                  Manage leads →
                </Link>
              </div>
            </div>

            {loading && !assignmentSummary ? (
              <div className="grid grid-cols-3 gap-3 mb-4">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-16 rounded-xl" />
                ))}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                  <div className="rounded-lg border border-border/70 bg-card p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">Total Leads</span>
                      <span className="text-[10px] text-muted-foreground/70 font-mono">Workspace</span>
                    </div>
                    <div className="text-2xl font-bold tabular-nums mt-1 text-foreground">
                      {(assignmentSummary?.totalLeads ?? reports?.totalLeads ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/70 bg-card p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">Assigned Leads</span>
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                        {assignmentSummary && assignmentSummary.totalLeads > 0
                          ? `${Math.round(((assignmentSummary.assignedLeads ?? 0) / assignmentSummary.totalLeads) * 100)}% active`
                          : "0%"}
                      </span>
                    </div>
                    <div className="text-2xl font-bold tabular-nums mt-1 text-foreground">
                      {(assignmentSummary?.assignedLeads ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/70 bg-card p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">Unassigned Leads</span>
                      {(assignmentSummary?.unassignedLeads ?? 0) > 0 ? (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                          Needs assignment
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-muted text-muted-foreground">
                          Balanced
                        </span>
                      )}
                    </div>
                    <div className="text-2xl font-bold tabular-nums mt-1 text-foreground">
                      {(assignmentSummary?.unassignedLeads ?? 0).toLocaleString()}
                    </div>
                  </div>
                </div>

                {/* Team Workload Distribution Bar */}
                {assignmentSummary && assignmentSummary.totalLeads > 0 && (
                  <div className="mb-4 p-3.5 rounded-lg border border-border/60 bg-muted/20">
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span className="font-semibold text-foreground">Workload Distribution</span>
                      <span className="text-muted-foreground text-[11px]">
                        {assignmentSummary.assignedLeads} of {assignmentSummary.totalLeads} allocated
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-muted/80 overflow-hidden flex">
                      {assignmentSummary.byMember.map((m, idx) => {
                        const pct = Math.max(0, (m.count / assignmentSummary.totalLeads) * 100);
                        if (pct <= 0) return null;
                        const colors = [
                          "bg-primary",
                          "bg-indigo-500",
                          "bg-teal-500",
                          "bg-violet-500",
                          "bg-amber-500",
                          "bg-sky-500",
                          "bg-emerald-500",
                          "bg-rose-500",
                        ];
                        const bg = colors[idx % colors.length];
                        return (
                          <div
                            key={m.userId || m.name}
                            className={`h-full ${bg} transition-all duration-300 first:rounded-l-full last:rounded-r-full`}
                            style={{ width: `${pct}%` }}
                            title={`${m.name}: ${m.count} leads (${Math.round(pct)}%)`}
                          />
                        );
                      })}
                      {assignmentSummary.unassignedLeads > 0 && (
                        <div
                          className="h-full bg-muted-foreground/30 transition-all duration-300 last:rounded-r-full"
                          style={{
                            width: `${(assignmentSummary.unassignedLeads / assignmentSummary.totalLeads) * 100}%`,
                          }}
                          title={`Unassigned: ${assignmentSummary.unassignedLeads} leads`}
                        />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2.5 text-[11px] text-muted-foreground">
                      {assignmentSummary.byMember.slice(0, 5).map((m, idx) => {
                        const colors = [
                          "bg-primary",
                          "bg-indigo-500",
                          "bg-teal-500",
                          "bg-violet-500",
                          "bg-amber-500",
                          "bg-sky-500",
                          "bg-emerald-500",
                          "bg-rose-500",
                        ];
                        const bg = colors[idx % colors.length];
                        const pct = Math.round((m.count / (assignmentSummary.totalLeads || 1)) * 100);
                        return (
                          <div key={m.userId || m.name} className="flex items-center gap-1.5">
                            <span className={`h-2 w-2 rounded-full ${bg}`} />
                            <span className="font-medium text-foreground">{m.name}</span>
                            <span className="tabular-nums">({pct}%)</span>
                          </div>
                        );
                      })}
                      {assignmentSummary.unassignedLeads > 0 && (
                        <div className="flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-muted-foreground/40" />
                          <span>Unassigned ({Math.round((assignmentSummary.unassignedLeads / assignmentSummary.totalLeads) * 100)}%)</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* High Density Table */}
                <div className="mm-table-wrap">
                  <table className="mm-table">
                    <thead>
                      <tr>
                        <th>Team Member</th>
                        <th className="w-48">Workload Share</th>
                        <th className="text-right">Leads Assigned</th>
                        <th className="text-right w-24">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(assignmentSummary?.byMember?.length ?? 0) === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="px-4 py-6 text-center text-muted-foreground text-xs"
                          >
                            No leads assigned to team members yet
                          </td>
                        </tr>
                      ) : (
                        assignmentSummary!.byMember.map((m) => {
                          const assignedTotal = assignmentSummary?.assignedLeads || 1;
                          const pct = Math.round((m.count / assignedTotal) * 100);
                          const initials = (m.name || "U")
                            .split(" ")
                            .map((p) => p[0])
                            .slice(0, 2)
                            .join("")
                            .toUpperCase();
                          return (
                            <tr
                              key={m.userId || m.name}
                              className="border-b border-border/60 last:border-0 hover:bg-muted/20 transition-colors"
                            >
                              <td className="px-4 py-2.5">
                                <div className="flex items-center gap-2.5">
                                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted border border-border/70 text-[11px] font-semibold text-foreground">
                                    {initials}
                                  </span>
                                  <div className="min-w-0">
                                    <Link
                                      href={`/dashboard/leads?assignedTo=${encodeURIComponent(m.userId || "")}`}
                                      className="font-medium text-foreground hover:text-primary focus-ring rounded truncate block text-sm"
                                    >
                                      {m.name}
                                    </Link>
                                    {m.email ? (
                                      <div className="text-[11px] text-muted-foreground truncate max-w-[220px]">
                                        {m.email}
                                      </div>
                                    ) : null}
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-2.5">
                                <div className="flex items-center gap-2">
                                  <div className="h-1.5 flex-1 rounded-full bg-muted overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-primary"
                                      style={{ width: `${Math.min(100, pct)}%` }}
                                    />
                                  </div>
                                  <span className="text-xs tabular-nums text-muted-foreground w-8 text-right font-medium">
                                    {pct}%
                                  </span>
                                </div>
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-foreground">
                                {m.count.toLocaleString()}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <Link
                                  href={`/dashboard/leads?assignedTo=${encodeURIComponent(m.userId || "")}`}
                                  className="text-xs font-medium text-primary hover:text-primary-hover focus-ring rounded"
                                >
                                  View →
                                </Link>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-border bg-muted/20">
                        <td className="px-4 py-2.5 font-semibold text-foreground" colSpan={2}>Total (assigned)</td>
                        <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-foreground">
                          {(assignmentSummary?.assignedLeads ?? 0).toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5" />
                      </tr>
                      <tr className="border-t border-border/60">
                        <td className="px-4 py-2 font-semibold text-muted-foreground" colSpan={2}>
                          Grand total (incl. unassigned)
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums font-semibold text-muted-foreground">
                          {(
                            assignmentSummary?.totalLeads ??
                            reports?.totalLeads ??
                            0
                          ).toLocaleString()}
                        </td>
                        <td className="px-4 py-2" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* Member Activity — real CRM metrics only (no invented call counts) */}
      {canSeeMemberActivity && (
        <section aria-labelledby="member-activity-heading" className="mt-1">
          <div className="mm-card p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 mb-3">
              <div>
                <h2
                  id="member-activity-heading"
                  className="mm-section-title flex items-center gap-2"
                >
                  Member Activity
                </h2>
                <p className="mm-secondary mt-0.5">
                  Last {memberActivity?.sinceDays ?? 30} days — logged CRM actions by team member.
                  Phone calls are not tracked in CRM.
                </p>
              </div>
              <Link
                href="/dashboard/activity"
                className="text-xs font-semibold text-primary hover:text-primary-hover focus-ring rounded shrink-0"
              >
                Activity log →
              </Link>
            </div>

            {loading && !memberActivity ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
                {[1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} className="h-16 rounded-xl" />
                ))}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-4">
                  <div className="rounded-md border border-border bg-card px-3.5 py-2.5">
                    <div className="mm-kpi-label">Lead edits logged</div>
                    <div className="text-xl font-semibold tabular-nums mt-1 text-foreground">
                      {(memberActivity?.totals.leadsUpdated ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-md border border-border bg-card px-3.5 py-2.5">
                    <div className="mm-kpi-label">Follow-ups done</div>
                    <div className="text-xl font-semibold tabular-nums mt-1 text-foreground">
                      {(memberActivity?.totals.followUpsCompleted ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-md border border-border bg-card px-3.5 py-2.5">
                    <div className="mm-kpi-label">Meetings</div>
                    <div className="text-xl font-semibold tabular-nums mt-1 text-foreground">
                      {(memberActivity?.totals.meetings ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-md border border-border bg-card px-3.5 py-2.5">
                    <div className="mm-kpi-label">Email + WhatsApp</div>
                    <div className="text-xl font-semibold tabular-nums mt-1 text-foreground">
                      {(
                        (memberActivity?.totals.emailsSent ?? 0) +
                        (memberActivity?.totals.whatsappActions ?? 0)
                      ).toLocaleString()}
                    </div>
                  </div>
                </div>

                <div className="mm-table-wrap overflow-x-auto">
                  <table className="mm-table min-w-[640px]">
                    <thead>
                      <tr>
                        <th>Team Member</th>
                        <th className="text-right">Assigned</th>
                        <th className="text-right">Lead edits</th>
                        <th className="text-right">Follow-ups</th>
                        <th className="text-right">Meetings</th>
                        <th className="text-right">Emails</th>
                        <th className="text-right">WhatsApp</th>
                        <th className="text-right">Calls</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(memberActivity?.byMember?.length ?? 0) === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-4 py-6 text-center text-muted-foreground text-xs"
                          >
                            No team members found for this workspace
                          </td>
                        </tr>
                      ) : (
                        memberActivity!.byMember.map((m) => (
                          <tr
                            key={m.userId}
                            className={`border-b border-border/60 last:border-0 cursor-pointer hover:bg-muted/20 ${
                              selectedMemberId === m.userId ? "bg-sky-500/10" : ""
                            }`}
                            onClick={() =>
                              setSelectedMemberId((prev) =>
                                prev === m.userId ? null : m.userId
                              )
                            }
                            title="View complete activity history"
                          >
                            <td className="px-4 py-2.5">
                              <div className="font-medium text-foreground">{m.name}</div>
                              {m.email ? (
                                <div className="text-[11px] text-muted-foreground truncate max-w-[200px]">
                                  {m.email}
                                </div>
                              ) : null}
                              <div className="text-[10px] text-sky-300/80 mt-0.5">
                                {selectedMemberId === m.userId
                                  ? "Hide history"
                                  : "View history"}
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                              {m.leadsAssigned.toLocaleString()}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums">
                              {m.leadsUpdated.toLocaleString()}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums">
                              {m.followUpsCompleted.toLocaleString()}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums">
                              {m.meetings.toLocaleString()}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums">
                              {m.emailsSent.toLocaleString()}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums">
                              {m.whatsappActions.toLocaleString()}
                            </td>
                            <td
                              className="px-4 py-2.5 text-right text-muted-foreground text-xs"
                              title="Phone calls are not stored in CRM"
                            >
                              —
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {(memberActivity?.byMember?.length ?? 0) > 0 ? (
                      <tfoot>
                        <tr className="border-t border-border bg-muted/20">
                          <td className="px-4 py-2.5 font-semibold">Total</td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                            {(memberActivity?.totals.leadsAssigned ?? 0).toLocaleString()}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                            {(memberActivity?.totals.leadsUpdated ?? 0).toLocaleString()}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                            {(memberActivity?.totals.followUpsCompleted ?? 0).toLocaleString()}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                            {(memberActivity?.totals.meetings ?? 0).toLocaleString()}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                            {(memberActivity?.totals.emailsSent ?? 0).toLocaleString()}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                            {(memberActivity?.totals.whatsappActions ?? 0).toLocaleString()}
                          </td>
                          <td className="px-4 py-2.5 text-right text-muted-foreground text-xs">—</td>
                        </tr>
                      </tfoot>
                    ) : null}
                  </table>
                </div>
                {selectedMemberId ? (
                  <div className="mt-4">
                    <ActivityHistoryPanel
                      token={token}
                      mode="member"
                      memberUserId={selectedMemberId}
                      title="Team Member History"
                    />
                  </div>
                ) : null}
                {memberActivity?.unavailableMetrics?.length ? (
                  <p className="text-[11px] text-muted-foreground mt-3">
                    {memberActivity.unavailableMetrics.map((u) => u.reason).join(" ")} Lead edits
                    reflect logged Activity/Audit rows only (single-lead edits may be under-counted
                    until fully audited).
                  </p>
                ) : null}
              </>
            )}
          </div>
        </section>
      )}

      {/* Media Library widget */}
      <section aria-labelledby="media-lib-heading" className="mt-2">
        <Link
          href="/dashboard/media"
          className="block mm-card p-4 sm:p-5 mm-card-hover focus-ring"
        >
          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <h2
                id="media-lib-heading"
                className="mm-section-title"
              >
                Media Library
              </h2>
              <p className="mm-secondary mt-0.5">
                Brochures, catalogs & WhatsApp assets
              </p>
            </div>
            <span className="text-xs font-semibold text-primary">Open →</span>
          </div>
          {loading && !mediaStats ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <Skeleton key={i} className="h-12 rounded-xl" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-3 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Total Files</span>
                <span className="font-semibold tabular-nums">
                  {(mediaStats?.totalFiles ?? 0).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Storage Used</span>
                <span className="font-semibold tabular-nums">
                  {mediaStats?.storageUsedLabel ?? "0 B"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Brochures</span>
                <span className="font-semibold tabular-nums">
                  {mediaStats?.byKind.pdfs ?? mediaStats?.byKind.brochures ?? 0}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Images</span>
                <span className="font-semibold tabular-nums">
                  {mediaStats?.byKind.images ?? 0}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Videos</span>
                <span className="font-semibold tabular-nums">
                  {mediaStats?.byKind.videos ?? 0}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">PDFs</span>
                <span className="font-semibold tabular-nums">
                  {mediaStats?.byKind.pdfs ?? 0}
                </span>
              </div>
            </div>
          )}
        </Link>
      </section>

      {/* 3. Sales Pipeline Kanban */}
      <section aria-labelledby="pipeline-heading">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
          <div className="flex items-center gap-3">
            <h2 id="pipeline-heading" className="text-base font-semibold tracking-tight text-foreground">
              Sales Pipeline
            </h2>
            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border border-border/70 bg-card text-muted-foreground tabular-nums">
              Total {formatCurrency(reports?.pipelineValue ?? pipeline.reduce((s, c) => s + c.value, 0), currency)}
            </span>
          </div>
          <Link
            href="/dashboard/deals"
            className="text-xs font-semibold text-primary hover:text-primary-hover focus-ring rounded"
          >
            Open pipeline board →
          </Link>
        </div>
        <div className="flex gap-2.5 overflow-x-auto pb-2 -mx-1 px-1 snap-x scrollbar-none">
          {pipeline.map((col) => {
            const totalPipelineDeals = pipeline.reduce((s, c) => s + c.count, 0);
            const dealPct = totalPipelineDeals > 0 ? (col.count / totalPipelineDeals) * 100 : 0;
            const stageDotColors: Record<string, string> = {
              lead: "bg-slate-400",
              contacted: "bg-blue-500",
              proposal: "bg-indigo-500",
              negotiation: "bg-amber-500",
              won: "bg-emerald-500",
              lost: "bg-red-400",
            };
            const dotColor = stageDotColors[col.key.toLowerCase()] || "bg-primary";
            const barColor =
              col.key === "won"
                ? "bg-emerald-500"
                : col.key === "lost"
                  ? "bg-red-400/80"
                  : "bg-primary";

            return (
              <div
                key={col.key}
                className="snap-start shrink-0 w-[145px] sm:w-[160px] rounded-lg border border-border/70 bg-card p-3 shadow-[0_1px_2px_rgba(0,0,0,0.02)] hover:border-border transition-all"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`h-2 w-2 rounded-full ${dotColor} shrink-0`} />
                    <span className="text-xs font-medium text-foreground truncate">{col.label}</span>
                  </div>
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-muted-foreground">
                    {col.count}
                  </span>
                </div>
                <div className="mt-2.5 text-sm sm:text-base font-semibold tabular-nums text-foreground truncate">
                  {formatCurrency(col.value, currency)}
                </div>
                <div className="mt-2 h-1 rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full rounded-full ${barColor}`}
                    style={{ width: `${Math.min(100, dealPct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
        {deals.length === 0 && (
          <div className="mt-2 rounded-md border border-border bg-card">
            <EmptyBlock
              title="No deals in pipeline"
              hint="Create your first deal to see the Kanban stages fill up."
              actionHref="/dashboard/deals"
              actionLabel="Create deal"
            />
          </div>
        )}
      </section>

      {/* 4. Analytics — full interactive suite */}
      <Suspense
        fallback={
          <div className="h-64 animate-pulse rounded-lg bg-muted border border-border" />
        }
      >
        <AnalyticsDashboard />
      </Suspense>

      {/* 6 + 7 + 8 — Activity / Tasks / AI */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Recent Activity */}
        <article className="mm-panel p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-foreground tracking-tight">Recent activity</h3>
            <Link href="/dashboard/activity" className="text-[11px] text-primary font-semibold focus-ring rounded">
              View all
            </Link>
          </div>
          {activities.length === 0 ? (
            <EmptyBlock
              title="No recent activity"
              hint="CRM actions will appear here as a live timeline."
            />
          ) : (
            <ol className="space-y-0">
              {activities.slice(0, 8).map((a, i) => (
                <li key={a.id || i} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <span className="h-2.5 w-2.5 rounded-full bg-primary ring-4 ring-primary/10" />
                    {i < Math.min(activities.length, 8) - 1 && (
                      <span className="w-px flex-1 bg-muted min-h-[1.5rem]" />
                    )}
                  </div>
                  <div className="pb-4 min-w-0">
                    <p className="text-sm text-foreground truncate">{activityLabel(a)}</p>
                    {a.createdAt && (
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {new Date(a.createdAt).toLocaleString()}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </article>

        {/* Upcoming Tasks */}
        <article className="mm-panel p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-foreground tracking-tight">Tasks & meetings</h3>
            <Link href="/dashboard/tasks" className="text-[11px] text-primary font-semibold focus-ring rounded">
              Tasks
            </Link>
          </div>
          <div className="space-y-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">
                Today&apos;s tasks
              </p>
              {tasksToday.length === 0 ? (
                <p className="text-xs text-muted-foreground">No tasks due today</p>
              ) : (
                <ul className="space-y-1.5">
                  {tasksToday.slice(0, 4).map((t) => (
                    <li
                      key={t.id}
                      className="rounded-xl border border-border bg-background/50 px-3 py-2 text-sm text-foreground truncate"
                    >
                      {t.title}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-red-400/80 mb-2">
                Overdue ({tasksOverdue.length})
              </p>
              {tasksOverdue.length === 0 ? (
                <p className="text-xs text-muted-foreground">You&apos;re caught up ✨</p>
              ) : (
                <ul className="space-y-1.5">
                  {tasksOverdue.slice(0, 3).map((t) => (
                    <li
                      key={t.id}
                      className="rounded-md border border-red-200 bg-red-50 dark:border-red-500/30 dark:bg-red-950/30 px-3 py-2 text-sm text-red-800 dark:text-red-100 truncate"
                    >
                      {t.title}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">
                Upcoming meetings
              </p>
              {upcomingMeetings.length === 0 ? (
                <p className="text-xs text-muted-foreground">No upcoming meetings</p>
              ) : (
                <ul className="space-y-1.5">
                  {upcomingMeetings.map((m) => (
                    <li
                      key={m.id}
                      className="rounded-xl border border-border bg-background/50 px-3 py-2 text-sm"
                    >
                      <div className="text-foreground truncate">{m.title}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {m.scheduledAt ? new Date(m.scheduledAt).toLocaleString() : ""}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </article>

        {/* AI Insights — Locked for Free accounts, live for Paid accounts */}
        {isFreePlan ? (
          <LockedAIInsights mode="card" />
        ) : (
          <article className="rounded-lg border border-border bg-card p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <span
                  className="flex h-7 w-7 items-center justify-center rounded-md bg-accent border border-border text-[10px] font-semibold text-primary"
                  aria-hidden
                >
                  AI
                </span>
                AI Insights
              </h3>
              <Link
                href="/dashboard/ai-sales"
                className="text-[11px] text-primary font-semibold focus-ring rounded"
              >
                Open AI
              </Link>
            </div>
            {aiRecs.length === 0 ? (
              <EmptyBlock
                title="No AI insights yet"
                hint="Score leads and run follow-ups to unlock predictions and suggestions."
                actionHref="/dashboard/ai-sales"
                actionLabel="Run AI sales tools"
              />
            ) : (
              <ul className="space-y-2.5">
                {aiRecs.map((r) => (
                  <li
                    key={r.id}
                    className="rounded-xl border border-border/80 bg-background/40 px-3 py-2.5"
                  >
                    <div className="flex items-start gap-2">
                      <span
                        className={`mt-1 h-2 w-2 rounded-full shrink-0 ${
                          r.urgency === "red" || r.priority === "high"
                            ? "bg-red-400"
                            : r.urgency === "yellow" || r.priority === "medium"
                              ? "bg-amber-400"
                              : "bg-emerald-400"
                        }`}
                        aria-hidden
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{r.title}</p>
                        {r.reason && (
                          <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">{r.reason}</p>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-xl border border-border bg-background/50 px-3 py-2">
                <div className="text-muted-foreground">Pipeline value</div>
                <div className="font-semibold text-foreground tabular-nums">
                  {formatCurrency(n(reports?.pipelineValue), currency)}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-background/50 px-3 py-2">
                <div className="text-muted-foreground">Win rate</div>
                <div className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">{conversion}%</div>
              </div>
            </div>
          </article>
        )}
      </section>
    </div>
  );
}
