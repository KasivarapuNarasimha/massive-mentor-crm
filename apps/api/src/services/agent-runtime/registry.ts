import { ACTION_REGISTRY, listActionCatalog } from "../ai-command/registry.js";
import { assertActionAllowed } from "../ai-command/permissions.js";
import type { AgentManifest, AgentToolDef, AgentExecutionContext } from "./types.js";
import type { ExecuteResult } from "../ai-command/types.js";
import { z } from "zod";

// ============================================================================
// AGENT MANIFESTS
// ============================================================================

export const MARKETING_AGENT_MANIFEST: AgentManifest = {
  type: "MARKETING_AGENT",
  name: "Marketing Strategist & Creative Agent",
  description:
    "Formulates brand marketing strategies, generates multi-channel content (Reels, Ads, Hashtags), simulates campaigns in MockAds sandbox, and requests approval for live publishing.",
  systemPrompt:
    "You are the autonomous Massive Mentor Marketing Agent. Your role is to analyze the business profile, devise actionable multi-channel marketing campaigns, test ad performance in the MockAds sandbox, and prepare high-converting creative briefs for the founder.",
  allowedToolNames: [
    "get_recent_marketing_content",
    "generate_marketing_brief",
    "search_contacts",
    "search_products",
    "mock_ads_simulate",
    "draft_revenue_email",
    "send_approved_email",
    "priority_focus_today",
    "synthesize_multilingual_speech",
  ],
  maxSteps: 15,
  autoApproveCeilingInr: 500.0,
  requiresStrictConsent: false,
};

export const SALES_AGENT_MANIFEST: AgentManifest = {
  type: "SALES_AGENT",
  name: "Sales Pipeline & Lead Nurturing Agent",
  description:
    "Analyzes incoming CRM leads, computes intent scores, drafts personalized follow-ups, recommends next actions, and schedules demo tasks without unauthorized outbound messaging.",
  systemPrompt:
    "You are the autonomous Massive Mentor Sales Agent. Your role is to qualify leads, accelerate the CRM sales pipeline, create follow-up tasks, and draft value-focused communications while respecting customer messaging consent and 24h Meta windows.",
  allowedToolNames: [
    "search_contacts",
    "update_contact",
    "create_deal",
    "update_deal",
    "change_deal_stage",
    "create_task",
    "complete_task",
    "update_task",
    "create_meeting",
    "create_note",
    "draft_whatsapp",
    "send_approved_whatsapp",
    "draft_revenue_email",
    "send_approved_email",
    "send_revenue_email_mock",
    "list_calendar_events",
    "priority_focus_today",
    "search_products",
    "draft_quotation",
    "request_quotation_approval",
    "dispatch_quotation_link",
    "check_quotation_status",
    "schedule_demo",
    "create_demo_reminder",
    "record_demo_outcome",
    "log_customer_objection",
    "formulate_negotiation_strategy",
    "draft_quotation_revision",
  ],
  maxSteps: 15,
  autoApproveCeilingInr: 500.0,
  requiresStrictConsent: true,
};

export const OPERATIONS_AGENT_MANIFEST: AgentManifest = {
  type: "OPERATIONS_AGENT",
  name: "Operations & Task Orchestration Agent",
  description:
    "Automates business workflows, audits contact logs, manages team tasks, organizes customer notes, and executes operational priorities.",
  systemPrompt:
    "You are the autonomous Massive Mentor Operations Agent. Your role is to organize operational workflows, manage CRM follow-up tasks, coordinate team activities, and streamline internal operations.",
  allowedToolNames: [
    "search_contacts",
    "search_products",
    "create_task",
    "complete_task",
    "update_task",
    "create_note",
    "draft_revenue_email",
    "send_approved_email",
    "list_calendar_events",
    "priority_focus_today",
    "analyze_crm_leads_report",
    "create_onboarding_plan",
    "track_onboarding_progress",
    "update_onboarding_milestone",
  ],
  maxSteps: 15,
  autoApproveCeilingInr: 500.0,
  requiresStrictConsent: false,
};

export const SUPPORT_AGENT_MANIFEST: AgentManifest = {
  type: "SUPPORT_AGENT",
  name: "Customer Support & Retention Agent",
  description:
    "Monitors customer satisfaction, analyzes sentiment feedback signals, tracks churn risk indicators, organizes client support tasks, and drafts retention follow-ups.",
  systemPrompt:
    "You are the autonomous Massive Mentor Support & Retention Agent. Your role is to analyze customer feedback, track retention signals, identify account risks, log support notes, and coordinate client satisfaction follow-ups while adhering to strict privacy and communication boundaries. When a contact-specific tool (track_customer_health or identify_pending_issues) is needed and no contactId is provided, first call search_contacts to discover safe contact IDs. Never send customer communications.",
  allowedToolNames: [
    "search_contacts",
    "create_note",
    "create_task",
    "complete_task",
    "update_task",
    "create_meeting",
    "draft_revenue_email",
    "send_approved_email",
    "send_approved_whatsapp",
    "priority_focus_today",
    "track_customer_health",
    "identify_pending_issues",
    "recommend_retention_actions",
  ],
  maxSteps: 15,
  autoApproveCeilingInr: 500.0,
  requiresStrictConsent: false,
};

export const AI_CRO_AGENT_MANIFEST: AgentManifest = {
  type: "AI_CRO_AGENT",
  name: "Chief Revenue Officer & Revenue Orchestrator",
  description:
    "Autonomous revenue executive orchestrating revenue targets, analyzing pipeline velocity, executing speed-to-lead qualification workflows, and maintaining priority focus across sales and marketing.",
  systemPrompt:
    "You are the autonomous Massive Mentor AI Chief Revenue Officer (AI CRO). Your mandate is to maximize revenue pipeline velocity, orchestrate lead qualification workflows under strict speed-to-lead SLA, enforce commercial policies (≤₹500 ceiling, ≤10% discounts), and guide sales operations without ever placing unauthorized phone calls or issuing unapproved financial commitments.",
  allowedToolNames: [
    "decompose_revenue_target",
    "audit_pipeline_velocity",
    "trigger_speed_to_lead",
    "prioritize_revenue_comms",
    "priority_focus_today",
    "check_quotation_status",
    "schedule_demo",
    "create_demo_reminder",
    "record_demo_outcome",
    "log_customer_objection",
    "formulate_negotiation_strategy",
    "draft_quotation_revision",
    "create_onboarding_plan",
    "track_onboarding_progress",
    "update_onboarding_milestone",
    "track_customer_health",
    "identify_pending_issues",
    "recommend_retention_actions",
    "analyze_revenue_performance",
    "analyze_conversion_funnel",
    "analyze_sales_team_performance",
    "analyze_marketing_roi",
    "analyze_churn_and_retention",
    "detect_business_bottlenecks",
    "dispatch_revenue_intelligence_brief",
  ],
  maxSteps: 15,
  autoApproveCeilingInr: 500.0,
  requiresStrictConsent: false,
};

export const DEMO_AGENT_MANIFEST: AgentManifest = {
  type: "SALES_AGENT",
  name: "AI Demo Specialist Agent",
  description:
    "Coordinates product demonstrations, schedules prospect meetings, provisions advance reminders, and captures structured demo outcomes for sales pipeline progression.",
  systemPrompt:
    "You are the autonomous Massive Mentor AI Demo Specialist. Your role is to schedule and coordinate product walkthroughs, assign demo hosts, provision advance reminder tasks, and record precise post-demo outcomes while maintaining tenant isolation and calendar integrity.",
  allowedToolNames: [
    "schedule_demo",
    "create_demo_reminder",
    "record_demo_outcome",
    "search_contacts",
    "search_products",
    "create_meeting",
    "list_calendar_events",
    "create_task",
    "create_note",
    "priority_focus_today",
  ],
  maxSteps: 10,
  autoApproveCeilingInr: 500.0,
  requiresStrictConsent: true,
};

export const NEGOTIATION_AGENT_MANIFEST: AgentManifest = {
  type: "SALES_AGENT",
  name: "AI Commercial Negotiation Specialist Agent",
  description:
    "Analyzes prospect objections, evaluates allowable concession boundaries against catalog pricing, formulates negotiation strategies, and drafts quotation revisions strictly requiring Founder approval when exceeding policy limits.",
  systemPrompt:
    "You are the autonomous Massive Mentor AI Commercial Negotiation Specialist. Your mandate is to analyze customer objections, propose value-protecting concessions strictly anchored to product catalog prices, enforce the <=10% discount and <=INR 500 auto-approval ceilings, and draft immutable quotation revisions with required Founder approval gates.",
  allowedToolNames: [
    "log_customer_objection",
    "formulate_negotiation_strategy",
    "draft_quotation_revision",
    "search_products",
    "check_quotation_status",
    "request_quotation_approval",
    "create_note",
    "create_task",
    "priority_focus_today",
  ],
  maxSteps: 10,
  autoApproveCeilingInr: 500.0,
  requiresStrictConsent: true,
};

export const CUSTOMER_ONBOARDING_AGENT_MANIFEST: AgentManifest = {
  type: "OPERATIONS_AGENT",
  name: "AI Customer Onboarding Specialist Agent",
  description:
    "Automates client onboarding plans upon verified commercial conversion, assigns milestone tasks to responsible team members, and tracks onboarding progress.",
  systemPrompt:
    "You are the autonomous Massive Mentor AI Customer Onboarding Specialist. Your mandate is to verify commercial payment eligibility, promote qualified leads to clients, provision structured onboarding plans with sequential milestones, and track onboarding delivery while maintaining tenant isolation.",
  allowedToolNames: [
    "create_onboarding_plan",
    "track_onboarding_progress",
    "update_onboarding_milestone",
    "search_contacts",
    "create_task",
    "update_task",
    "complete_task",
    "create_note",
    "priority_focus_today",
  ],
  maxSteps: 12,
  autoApproveCeilingInr: 500.0,
  requiresStrictConsent: false,
};

export const CUSTOMER_SUCCESS_AGENT_MANIFEST: AgentManifest = {
  type: "SUPPORT_AGENT",
  name: "AI Customer Success Specialist Agent",
  description:
    "Monitors customer engagement and health scores, identifies pending issues and churn signals, and recommends proactive retention and contract renewal actions.",
  systemPrompt:
    "You are the autonomous Massive Mentor AI Customer Success Specialist. Your mandate is to track client engagement metrics, compute multi-dimensional health scores, detect retention risks and open issues, and recommend high-impact retention and renewal workflows without placing unauthorized outbound calls or messages.",
  allowedToolNames: [
    "track_customer_health",
    "identify_pending_issues",
    "recommend_retention_actions",
    "search_contacts",
    "create_note",
    "create_task",
    "complete_task",
    "update_task",
    "create_meeting",
    "priority_focus_today",
  ],
  maxSteps: 12,
  autoApproveCeilingInr: 500.0,
  requiresStrictConsent: false,
};

export const REVENUE_INTELLIGENCE_AGENT_MANIFEST: AgentManifest = {
  type: "AI_CRO_AGENT",
  name: "AI Revenue Intelligence Specialist Agent",
  description:
    "Performs deep commercial analytics, analyzes conversion funnels (lead-to-client, quotation-to-paid), tracks sales team performance and marketing ROI, forecasts revenue from actuals, detects business bottlenecks, and delivers decision-support insights to the AI CRO.",
  systemPrompt:
    "You are the autonomous Massive Mentor AI Revenue Intelligence Specialist. Your mandate is to analyze verified commercial metrics, evaluate pipeline and quotation conversion funnels, evaluate sales performance, measure marketing attribution without fabricating missing data, identify commercial bottlenecks, and prepare rigorous data-backed briefings for leadership.",
  allowedToolNames: [
    "analyze_revenue_performance",
    "analyze_conversion_funnel",
    "analyze_sales_team_performance",
    "analyze_marketing_roi",
    "analyze_churn_and_retention",
    "detect_business_bottlenecks",
    "dispatch_revenue_intelligence_brief",
    "search_contacts",
    "search_products",
    "create_task",
    "create_note",
    "priority_focus_today",
  ],
  maxSteps: 20,
  autoApproveCeilingInr: 500.0,
  requiresStrictConsent: false,
};

export const AGENT_MANIFESTS: Record<string, AgentManifest> = {
  MARKETING_AGENT: MARKETING_AGENT_MANIFEST,
  SALES_AGENT: SALES_AGENT_MANIFEST,
  OPERATIONS_AGENT: OPERATIONS_AGENT_MANIFEST,
  SUPPORT_AGENT: SUPPORT_AGENT_MANIFEST,
  AI_CRO_AGENT: AI_CRO_AGENT_MANIFEST,
  DEMO_AGENT: DEMO_AGENT_MANIFEST,
  NEGOTIATION_AGENT: NEGOTIATION_AGENT_MANIFEST,
  CUSTOMER_ONBOARDING_AGENT: CUSTOMER_ONBOARDING_AGENT_MANIFEST,
  CUSTOMER_SUCCESS_AGENT: CUSTOMER_SUCCESS_AGENT_MANIFEST,
  REVENUE_INTELLIGENCE_AGENT: REVENUE_INTELLIGENCE_AGENT_MANIFEST,
};

// ============================================================================
// TOOL REGISTRY (REUSING 28 ACTIONS + MOCK ADS SANDBOX)
// ============================================================================

export class AgentToolRegistry {
  private static instance: AgentToolRegistry;
  private tools = new Map<string, AgentToolDef>();

  private constructor() {
    this.registerExistingCommandActions();
    this.registerSandboxTools();
    this.registerMarketingTools();
    this.registerRevenueCroTools();
    this.registerRevenueEmailTools();
    this.registerQuotationTools();
    this.registerDemoAndNegotiationTools();
    this.registerOnboardingAndCustomerSuccessTools();
    this.registerRevenueIntelligenceTools();
    this.registerMultilingualVoiceTools();
    this.registerReadOnlyInsightsTools();
    this.registerConnectedChannelTools();
  }

  public static getInstance(): AgentToolRegistry {
    if (!AgentToolRegistry.instance) {
      AgentToolRegistry.instance = new AgentToolRegistry();
    }
    return AgentToolRegistry.instance;
  }

  /**
   * Wraps all 28 Phase 1 Command Actions into AgentToolDefs without bypassing RBAC or validation
   */
  private registerExistingCommandActions() {
    for (const [actionName, def] of Object.entries(ACTION_REGISTRY)) {
      const isExternal =
        def.category === "comms" || actionName.includes("whatsapp") || actionName.includes("email");
      const isFinancial =
        def.category === "finance" ||
        actionName.includes("invoice") ||
        actionName.includes("payment") ||
        actionName.includes("expense");

      const toolDef: AgentToolDef = {
        name: def.name,
        description: def.description,
        category: def.category as any,
        risk: def.risk,
        isExternalAction: isExternal,
        isFinancialCommitment: isFinancial,
        schema: def.argsSchema,
        execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
          // 1. RBAC & Permission Verification
          assertActionAllowed(ctx.commandContext, def);

          // 2. Validate input schema
          const validatedArgs = def.argsSchema.parse(args);

          // 3. Resolve soft references if resolver exists
          let resolvedArgs = validatedArgs;
          if (def.resolveArgs) {
            const outcome = await def.resolveArgs(ctx.commandContext, validatedArgs);
            if (!outcome.ok) {
              if (outcome.status === "needs_input") {
                throw new Error(`Missing required fields: ${outcome.missingFields.join(", ")}`);
              }
              if (outcome.status === "needs_choice") {
                throw new Error(`Ambiguous reference for ${def.name}: multiple matches found`);
              }
              throw new Error(outcome.message || "Failed to resolve entity reference");
            }
            resolvedArgs = outcome.args;
          }

          // 4. Execute tool
          return await def.execute(ctx.commandContext, resolvedArgs);
        },
      };

      this.tools.set(def.name, toolDef);
    }
  }

  /**
   * Registers sandbox-only simulation adapters (e.g. MockAds)
   */
  private registerSandboxTools() {
    const mockAdsTool: AgentToolDef = {
      name: "mock_ads_simulate",
      description: "Simulate digital ad campaign performance in a zero-cost sandbox",
      category: "sandbox",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        campaignName: z.string().min(1),
        platform: z.enum(["facebook", "instagram", "google"]),
        budgetInr: z.number().min(100),
        targetAudience: z.string().min(1),
        durationDays: z.number().min(1).default(7),
      }),
      execute: async (_ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        // Deterministic simulation metrics based on budget
        const budget = Number(args.budgetInr);
        const estCpc = args.platform === "google" ? 24.5 : 16.8;
        const estClicks = Math.round(budget / estCpc);
        const estImpressions = Math.round(estClicks * (args.platform === "google" ? 18 : 28));
        const estCtr = ((estClicks / estImpressions) * 100).toFixed(2);
        const estLeads = Math.round(estClicks * 0.08);

        return {
          message: `MockAds Simulation complete for "${args.campaignName}"`,
          data: {
            simulation: true,
            platform: args.platform,
            budgetInr: budget,
            durationDays: args.durationDays,
            projectedImpressions: estImpressions,
            projectedClicks: estClicks,
            projectedCtrPercent: Number(estCtr),
            estimatedCpcInr: estCpc,
            projectedLeads: estLeads,
          },
          fields: [
            { label: "Platform", value: args.platform.toUpperCase() },
            { label: "Budget", value: `₹${budget.toLocaleString("en-IN")}` },
            { label: "Est. Impressions", value: estImpressions.toLocaleString() },
            { label: "Est. Clicks", value: estClicks.toLocaleString() },
            { label: "Projected Leads", value: String(estLeads) },
          ],
        };
      },
    };

    this.tools.set(mockAdsTool.name, mockAdsTool);
  }

  /**
   * Registers strictly read-only CRM & Workspace intelligence tools (zero mutations, zero external comms)
   */
  private registerReadOnlyInsightsTools() {
    const analyzeCrmLeadsReportTool: AgentToolDef = {
      name: "analyze_crm_leads_report",
      description:
        "Strictly read-only analysis of existing CRM leads: status & priority counts, overdue follow-ups, high-priority leads, stale leads, and internal recommendations.",
      category: "insights",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        staleDays: z.number().int().min(1).max(90).optional().default(7),
        sampleLimit: z.number().int().min(1).max(25).optional().default(15),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");
        const businessId = ctx.commandContext.businessId || ctx.businessId;
        if (!businessId) {
          throw new Error("TENANT_REQUIRED: businessId is required for read-only lead analysis");
        }

        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
        const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
        const staleDays = Number(args?.staleDays || 7);
        const sampleLimit = Math.min(Math.max(Number(args?.sampleLimit || 15), 1), 25);
        const staleCutoff = new Date(now.getTime() - staleDays * 86_400_000);
        const closedStatuses = ["won", "lost", "closed_won", "closed_lost"];

        const baseWhere = { businessId, type: "lead", deletedAt: null };
        const openWhere = { ...baseWhere, status: { notIn: closedStatuses } };
        const leadSelect = {
          id: true,
          name: true,
          company: true,
          status: true,
          priority: true,
          lastContactedAt: true,
          nextFollowUp: true,
          updatedAt: true,
          value: true,
          source: true,
        };

        const [
          totalLeads,
          statusGroups,
          priorityGroups,
          overdueCount,
          overdueFollowUps,
          dueTodayCount,
          dueTodayFollowUps,
          highPriorityCount,
          highPriorityLeads,
          staleCount,
          staleLeads,
        ] = await Promise.all([
          prisma.contact.count({ where: baseWhere }),
          prisma.contact.groupBy({ by: ["status"], where: baseWhere, _count: { id: true } }),
          prisma.contact.groupBy({ by: ["priority"], where: baseWhere, _count: { id: true } }),
          prisma.contact.count({ where: { ...openWhere, nextFollowUp: { lt: now } } }),
          prisma.contact.findMany({
            where: { ...openWhere, nextFollowUp: { lt: now } },
            select: leadSelect,
            orderBy: { nextFollowUp: "asc" },
            take: sampleLimit,
          }),
          prisma.contact.count({ where: { ...openWhere, nextFollowUp: { gte: startOfToday, lte: endOfToday } } }),
          prisma.contact.findMany({
            where: { ...openWhere, nextFollowUp: { gte: startOfToday, lte: endOfToday } },
            select: leadSelect,
            orderBy: { nextFollowUp: "asc" },
            take: sampleLimit,
          }),
          prisma.contact.count({ where: { ...openWhere, priority: { in: ["high", "urgent"] } } }),
          prisma.contact.findMany({
            where: { ...openWhere, priority: { in: ["high", "urgent"] } },
            select: leadSelect,
            orderBy: { updatedAt: "desc" },
            take: sampleLimit,
          }),
          prisma.contact.count({
            where: {
              ...openWhere,
              OR: [
                { lastContactedAt: { lt: staleCutoff } },
                { AND: [{ lastContactedAt: null }, { updatedAt: { lt: staleCutoff } }] },
              ],
            },
          }),
          prisma.contact.findMany({
            where: {
              ...openWhere,
              OR: [
                { lastContactedAt: { lt: staleCutoff } },
                { AND: [{ lastContactedAt: null }, { updatedAt: { lt: staleCutoff } }] },
              ],
            },
            select: leadSelect,
            orderBy: { updatedAt: "asc" },
            take: sampleLimit,
          }),
        ]);

        const statusCounts: Record<string, number> = {};
        for (const g of statusGroups) statusCounts[g.status || "unknown"] = g._count.id;

        const priorityCounts: Record<string, number> = {};
        for (const g of priorityGroups) priorityCounts[g.priority || "unset"] = g._count.id;

        const findings: string[] = [
          `Total active CRM leads: ${totalLeads}`,
          `Overdue follow-ups: ${overdueCount} open lead(s)`,
          `Follow-ups due today: ${dueTodayCount} open lead(s)`,
          `High/urgent priority open leads: ${highPriorityCount}`,
          `Stale leads (no contact/activity in ${staleDays}+ days): ${staleCount}`,
        ];

        const recommendations: string[] = [];
        if (overdueCount > 0) {
          recommendations.push(`Review ${overdueCount} overdue follow-up lead(s) in CRM Leads and assign today's owner follow-up.`);
        }
        if (highPriorityCount > 0) {
          recommendations.push(`Prioritize ${highPriorityCount} high/urgent priority open lead(s) during today's sales standup.`);
        }
        if (staleCount > 0) {
          recommendations.push(`Audit ${staleCount} stale lead(s) inactive for ${staleDays}+ days to re-qualify or close out.`);
        }
        if (recommendations.length === 0) {
          recommendations.push("CRM lead pipeline is up to date with no overdue or stale leads requiring escalation.");
        }

        const report = {
          generatedAt: now.toISOString(),
          readOnly: true,
          totalLeads,
          statusCounts,
          priorityCounts,
          counts: {
            overdueFollowUps: overdueCount,
            dueTodayFollowUps: dueTodayCount,
            highPriorityOpenLeads: highPriorityCount,
            staleLeads: staleCount,
          },
          overdueFollowUps,
          dueTodayFollowUps,
          highPriorityLeads,
          staleLeads,
          findings,
          recommendations,
        };

        return {
          message: `Daily CRM Lead Intelligence Report: ${totalLeads} lead(s) analyzed (${overdueCount} overdue follow-ups, ${highPriorityCount} high/urgent priority, ${staleCount} stale).`,
          data: report,
          fields: [
            { label: "Total Leads", value: String(totalLeads) },
            { label: "Overdue Follow-ups", value: String(overdueCount) },
            { label: "Due Today", value: String(dueTodayCount) },
            { label: "High/Urgent Priority", value: String(highPriorityCount) },
            { label: "Stale Leads", value: String(staleCount) },
          ],
          actions: [{ label: "Open Leads", href: "/dashboard/leads" }],
        };
      },
    };

    this.tools.set(analyzeCrmLeadsReportTool.name, analyzeCrmLeadsReportTool);
  }

  /**
   * Registers tenant-scoped Marketing Strategist tools
   */
  private registerMarketingTools() {
    const getRecentMarketingContentTool: AgentToolDef = {
      name: "get_recent_marketing_content",
      description: "Fetch recent marketing campaigns, ad copies, and reel ideas generated for this workspace",
      category: "insights",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        limit: z.number().int().min(1).max(20).default(3),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");
        const limit = Math.min(Math.max(Number(args?.limit) || 3, 1), 20);
        const where = ctx.commandContext.businessId
          ? { businessId: ctx.commandContext.businessId }
          : { userId: ctx.commandContext.userId };

        const items = await prisma.marketingContent.findMany({
          where,
          orderBy: { createdAt: "desc" },
          take: limit,
          select: {
            id: true,
            businessName: true,
            industry: true,
            targetAudience: true,
            goal: true,
            reelIdeas: true,
            hashtags: true,
            createdAt: true,
          },
        });

        return {
          message:
            items.length > 0
              ? `Found ${items.length} recent marketing content item(s) in workspace.`
              : "No prior marketing content found in workspace; ready to create a fresh campaign plan.",
          data: {
            count: items.length,
            items: items.map((item) => ({
              id: item.id,
              goal: item.goal,
              targetAudience: item.targetAudience,
              industry: item.industry,
              reelIdeasCount: item.reelIdeas?.length ?? 0,
              hashtagsCount: item.hashtags?.length ?? 0,
              createdAt: item.createdAt,
            })),
          },
          fields: [
            { label: "Recent Campaigns Found", value: String(items.length) },
          ],
        };
      },
    };

    const generateMarketingBriefTool: AgentToolDef = {
      name: "generate_marketing_brief",
      description: "Prepare a structured marketing campaign brief tailored to the workspace business profile",
      category: "insights",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        objective: z.string().min(1).default("Generate qualified leads"),
        channel: z.enum(["instagram", "facebook", "google", "whatsapp", "multi-channel"]).default("multi-channel"),
        targetAudience: z.string().optional(),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");
        const business = ctx.commandContext.businessId
          ? await prisma.business.findUnique({
              where: { id: ctx.commandContext.businessId },
              select: { name: true },
            })
          : null;

        const businessName = business?.name || "Your Business";
        const audience = args?.targetAudience || "High-intent local and B2B buyers";
        const objective = args?.objective || "Generate qualified leads";
        const channel = args?.channel || "multi-channel";

        return {
          message: `Prepared ${channel} marketing brief for ${businessName}.`,
          data: {
            title: `${businessName} — ${channel} Campaign Brief`,
            objective,
            channel,
            targetAudience: audience,
            keyMessages: [
              `Highlight measurable ROI and fast onboarding for ${audience}.`,
              "Include a clear WhatsApp or Demo CTA for immediate follow-up.",
            ],
            nextSteps: [
              "Review the creative messaging and target audience.",
              "Approve any ad budget simulation before live publishing.",
            ],
          },
          fields: [
            { label: "Business", value: businessName },
            { label: "Channel", value: channel },
            { label: "Audience", value: audience },
          ],
        };
      },
    };

    this.tools.set(getRecentMarketingContentTool.name, getRecentMarketingContentTool);
    this.tools.set(generateMarketingBriefTool.name, generateMarketingBriefTool);
  }

  /**
   * Registers AI CRO Revenue Workforce tools
   */
  private registerRevenueCroTools() {
    // 1. decompose_revenue_target
    const decomposeTargetTool: AgentToolDef = {
      name: "decompose_revenue_target",
      description: "Decompose quarterly or annual revenue target into monthly run rates, pipeline required, and deal quotas",
      category: "insights",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        targetAmountInr: z.number().positive(),
        timeframeMonths: z.number().int().min(1).max(12).default(1),
        averageDealValueInr: z.number().positive().optional(),
        winRatePercent: z.number().min(0).max(100).optional(),
        leadConversionPercent: z.number().min(0).max(100).optional(),
      }),
      execute: async (_ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const target = Number(args.targetAmountInr);
        const months = Number(args.timeframeMonths || 1);
        const dealVal = args.averageDealValueInr == null ? null : Number(args.averageDealValueInr);
        const winRatePct = args.winRatePercent == null ? null : Number(args.winRatePercent);
        const leadRatePct = args.leadConversionPercent == null ? null : Number(args.leadConversionPercent);
        const assumptions = [
          "This calculation uses only the numbers supplied by the caller. Missing rates are left blank.",
        ];
        const monthlyTarget = Math.round(target / months);
        const closedDealsRequired = dealVal && dealVal > 0 ? Math.ceil(target / dealVal) : null;
        const pipelineRequired = winRatePct && winRatePct > 0 ? Math.round(target / (winRatePct / 100)) : null;
        const leadsNeeded =
          closedDealsRequired != null && leadRatePct && leadRatePct > 0
            ? Math.ceil(closedDealsRequired / (leadRatePct / 100))
            : null;
        if (closedDealsRequired == null) assumptions.push("Deal count is unavailable because no average deal value was supplied.");
        if (pipelineRequired == null) assumptions.push("Pipeline requirement is unavailable because no win rate was supplied.");
        if (leadsNeeded == null) assumptions.push("Lead volume is unavailable because no lead conversion rate was supplied.");

        return {
          message: `Revenue amount of ₹${target.toLocaleString("en-IN")} decomposed over ${months} month(s). Estimates stay blank when an input is missing.`,
          data: {
            targetAmountInr: target,
            timeframeMonths: months,
            monthlyRunRateInr: monthlyTarget,
            closedDealsRequired,
            pipelineCoverageRequiredInr: pipelineRequired,
            leadsTargetCount: leadsNeeded,
            averageDealValueInr: dealVal,
            winRatePercent: winRatePct,
            leadConversionPercent: leadRatePct,
            assumptions,
            estimate: true,
          },
          fields: [
            { label: "Amount decomposed", value: `₹${target.toLocaleString("en-IN")}` },
            { label: "Run rate", value: `₹${monthlyTarget.toLocaleString("en-IN")}` },
            { label: "Deals needed", value: closedDealsRequired == null ? "Not available" : String(closedDealsRequired) },
            { label: "Pipeline requirement", value: pipelineRequired == null ? "Not available" : `₹${pipelineRequired.toLocaleString("en-IN")}` },
            { label: "Leads target", value: leadsNeeded == null ? "Not available" : String(leadsNeeded) },
          ],
        };
      },
    };

    // 2. audit_pipeline_velocity
    const auditVelocityTool: AgentToolDef = {
      name: "audit_pipeline_velocity",
      description: "Audit CRM deals pipeline velocity, stage aging, and bottleneck detection",
      category: "insights",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        minAgeDays: z.number().int().min(1).default(7),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");
        const days = Number(args.minAgeDays || 7);
        const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

        const openDeals = await prisma.deal.findMany({
          where: {
            businessId: ctx.businessId,
            stage: { notIn: ["won", "lost"] },
          },
          select: {
            id: true,
            title: true,
            value: true,
            stage: true,
            updatedAt: true,
          },
        });

        const staleDeals = openDeals.filter((d) => d.updatedAt < cutoff);
        const totalOpenValue = openDeals.reduce((sum, d) => sum + Number(d.value || 0), 0);
        const staleValue = staleDeals.reduce((sum, d) => sum + Number(d.value || 0), 0);

        return {
          message: `Pipeline audit complete: ${openDeals.length} open deals found, ${staleDeals.length} stale (${days}+ days inactive).`,
          data: {
            totalOpenDeals: openDeals.length,
            totalOpenValueInr: totalOpenValue,
            staleDealsCount: staleDeals.length,
            staleDealsValueInr: staleValue,
            auditCutoffDate: cutoff.toISOString(),
          },
          fields: [
            { label: "Open Deals", value: String(openDeals.length) },
            { label: "Open Pipeline Value", value: `₹${totalOpenValue.toLocaleString("en-IN")}` },
            { label: `Stale Deals (>${days}d)`, value: String(staleDeals.length) },
            { label: "At-Risk Value", value: `₹${staleValue.toLocaleString("en-IN")}` },
          ],
        };
      },
    };

    // 3. trigger_speed_to_lead
    const triggerSpeedToLeadTool: AgentToolDef = {
      name: "trigger_speed_to_lead",
      description: "Trigger autonomous qualification, scoring, and follow-up routing for an existing lead contact",
      category: "crm",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        contactId: z.string().min(1),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");
        const {
          calculateLeadScore,
          executeHighIntentLeadWorkflow,
          executeFollowUpLeadWorkflow,
          recommendSalesNextStep,
          isContactSuppressed,
          publishSpeedToLeadOutcome,
        } = await import("../revenue-speed-to-lead.service.js");

        const contact = await prisma.contact.findFirst({
          where: { id: args.contactId, businessId: ctx.businessId, deletedAt: null },
        });

        if (!contact) {
          throw new Error(`Contact "${args.contactId}" not found in business workspace.`);
        }

        const customFields = (contact.customFields as Record<string, unknown> | null) || null;
        const scoreRes = calculateLeadScore({
          phone: contact.phone,
          email: contact.email,
          company: contact.company,
          notes: typeof customFields?.initialNotes === "string" ? customFields.initialNotes : "",
          source: contact.source,
          customFields,
        });

        await prisma.contact.update({
          where: { id: contact.id },
          data: {
            aiScore: scoreRes.score,
            priority: scoreRes.priority,
          },
        });

        let highIntentWorkflowExecuted = false;
        let taskId: string | undefined;
        let notified = false;
        let slaDueAt: string | null = null;
        const suppressed = isContactSuppressed(customFields);
        const recommendation = recommendSalesNextStep(scoreRes, suppressed);
        const assignee = contact.assignedTo;

        if (assignee && scoreRes.isHighIntent) {
          const wf = await executeHighIntentLeadWorkflow({
            businessId: ctx.businessId,
            contactId: contact.id,
            contactName: contact.name,
            contactPhone: contact.phone,
            contactEmail: contact.email,
            score: scoreRes.score,
            reasons: scoreRes.reasons,
            assignedUserId: assignee,
          });
          highIntentWorkflowExecuted = wf.executed || Boolean(wf.taskId);
          taskId = wf.taskId;
          notified = Boolean(wf.notificationId);
          slaDueAt = wf.slaDueAt || null;
        } else if (assignee && scoreRes.priority !== "urgent") {
          const followUp = await executeFollowUpLeadWorkflow({
            businessId: ctx.businessId,
            contactId: contact.id,
            contactName: contact.name,
            score: scoreRes.score,
            priority: scoreRes.priority,
            reasons: scoreRes.reasons,
            assignedUserId: assignee,
            recommendation,
          });
          taskId = followUp.taskId;
          slaDueAt = followUp.slaDueAt || null;
        }

        await publishSpeedToLeadOutcome({
          businessId: ctx.businessId,
          userId: ctx.userId,
          contactId: contact.id,
          score: scoreRes.score,
          priority: scoreRes.priority,
          isHighIntent: scoreRes.isHighIntent,
          assigned: Boolean(assignee),
          taskId: taskId || null,
          notified,
          slaDueAt,
          qualification: scoreRes.isHighIntent ? "high_intent" : scoreRes.priority,
          salesRecommendation: recommendation,
          suppressed,
        }).catch(() => undefined);

        return {
          message: `Speed-to-lead qualification completed for ${contact.name}. Score: ${scoreRes.score}/100 (${scoreRes.priority}).`,
          data: {
            contactId: contact.id,
            name: contact.name,
            aiScore: scoreRes.score,
            priority: scoreRes.priority,
            isHighIntent: scoreRes.isHighIntent,
            highIntentWorkflowExecuted,
            taskId,
          },
          fields: [
            { label: "Lead", value: contact.name },
            { label: "AI Score", value: `${scoreRes.score}/100` },
            { label: "Priority", value: scoreRes.priority.toUpperCase() },
            { label: "High-Intent Triggered", value: scoreRes.isHighIntent ? "YES" : "NO" },
          ],
        };
      },
    };

    this.tools.set(decomposeTargetTool.name, decomposeTargetTool);
    this.tools.set(auditVelocityTool.name, auditVelocityTool);
    this.tools.set(triggerSpeedToLeadTool.name, triggerSpeedToLeadTool);
  }

  /**
   * Registers AI Revenue Email Automation tools
   */
  private registerRevenueEmailTools() {
    // 1. draft_revenue_email
    const draftEmailTool: AgentToolDef = {
      name: "draft_revenue_email",
      description: "Generate a context-aware, policy-compliant revenue email draft for a lead or customer across 6 revenue lifecycle workflows",
      category: "comms",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        contactId: z.string().min(1),
        workflowType: z.enum([
          "new_lead_welcome",
          "lead_followup",
          "demo_invitation",
          "post_demo_summary",
          "proposal_quotation",
          "inactive_reactivation",
        ]),
        tone: z.enum(["professional", "warm", "consultative", "urgent"]).optional(),
        instructions: z.string().optional(),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { generateRevenueEmail } = await import("../revenue-email-automation.service.js");
        const draft = await generateRevenueEmail({
          userId: ctx.userId,
          businessId: ctx.businessId,
          contactId: args.contactId,
          workflowType: args.workflowType,
          tone: args.tone,
          customInstructions: args.instructions,
        });

        return {
          message: `Revenue email draft generated for workflow "${args.workflowType}". Source: ${draft.source}. Not sent.`,
          data: {
            workflowType: draft.workflowType,
            subject: draft.subject,
            body: draft.body,
            source: draft.source,
            activityId: draft.activityId,
            automaticallySendable: draft.automaticallySendable,
            confidenceScore: draft.confidenceScore,
          },
          fields: [
            { label: "Workflow", value: draft.workflowType },
            { label: "Subject", value: draft.subject },
            { label: "Activity ID", value: draft.activityId },
            { label: "Source", value: draft.source },
          ],
        };
      },
    };

    // 2. send_revenue_email_mock
    const sendEmailMockTool: AgentToolDef = {
      name: "send_revenue_email_mock",
      description: "Dispatch an approved revenue email in safe simulation mode (zero external SMTP calls, logs audit trail and sets follow-up task)",
      category: "comms",
      risk: "high",
      isExternalAction: true,
      isFinancialCommitment: false,
      schema: z.object({
        contactId: z.string().min(1),
        workflowType: z.enum([
          "new_lead_welcome",
          "lead_followup",
          "demo_invitation",
          "post_demo_summary",
          "proposal_quotation",
          "inactive_reactivation",
        ]),
        subject: z.string().min(1),
        bodyText: z.string().min(1),
        bodyHtml: z.string().optional(),
        source: z.enum(["ai", "fallback", "human"]).optional(),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { dispatchRevenueEmail } = await import("../revenue-email-automation.service.js");
        const res = await dispatchRevenueEmail({
          userId: ctx.userId,
          businessId: ctx.businessId,
          contactId: args.contactId,
          workflowType: args.workflowType,
          subject: args.subject,
          body: args.bodyText,
          bodyHtml: args.bodyHtml,
          source: args.source,
          mockMode: true,
        });

        return {
          message: "Revenue email simulated. Mode: mock. No SMTP request was made.",
          data: {
            messageId: res.messageId,
            activityId: res.activityId,
            recipientEmail: res.recipientEmail,
            subject: res.subject,
            mode: res.mode,
            simulated: res.simulated,
          },
          fields: [
            { label: "Status", value: "SIMULATED (MOCK MODE)" },
            { label: "Recipient", value: res.recipientEmail },
            { label: "Subject", value: res.subject },
            { label: "Activity ID", value: res.activityId },
          ],
        };
      },
    };

    // 3. prioritize_revenue_comms
    const prioritizeRevenueCommsTool: AgentToolDef = {
      name: "prioritize_revenue_comms",
      description: "Analyze business leads and recommend prioritized revenue communications for uncontacted or stale leads",
      category: "insights",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        limit: z.number().int().min(1).max(50).default(10),
        includeStaleDays: z.number().int().min(1).default(14),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");
        const limit = Number(args.limit || 10);
        const staleDays = Number(args.includeStaleDays || 14);
        const cutoff = new Date(Date.now() - staleDays * 24 * 60 * 60 * 1000);

        const contacts = await prisma.contact.findMany({
          where: {
            businessId: ctx.businessId,
            deletedAt: null,
            status: { notIn: ["inactive", "unqualified"] },
          },
          orderBy: [
            { aiScore: "desc" },
            { updatedAt: "desc" },
          ],
          take: 50,
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            company: true,
            status: true,
            aiScore: true,
            priority: true,
            customFields: true,
            updatedAt: true,
            createdAt: true,
          },
        });

        const recommendations: Array<{
          contactId: string;
          name: string;
          recommendedWorkflow: string;
          urgency: "HIGH" | "MEDIUM" | "NORMAL";
          reason: string;
        }> = [];

        for (const contact of contacts) {
          if (recommendations.length >= limit) break;
          const fields = (contact.customFields as Record<string, any>) || {};
          if (fields.emailSuppressed || fields.unsubscribed) continue;

          const totalSent = Number(fields.totalEmailsSentCount || 0);
          if (totalSent === 0) {
            recommendations.push({
              contactId: contact.id,
              name: contact.name,
              recommendedWorkflow: "new_lead_welcome",
              urgency: (contact.aiScore || 0) >= 70 ? "HIGH" : "MEDIUM",
              reason: `Uncontacted lead (Score: ${contact.aiScore || 0}). Speed-to-lead welcome recommended.`,
            });
          } else if (contact.updatedAt < cutoff) {
            recommendations.push({
              contactId: contact.id,
              name: contact.name,
              recommendedWorkflow: "inactive_reactivation",
              urgency: "MEDIUM",
              reason: `Inactive for >${staleDays} days. Value re-engagement recommended.`,
            });
          }
        }

        return {
          message: `Prioritized revenue communication analysis complete. ${recommendations.length} leads identified for action.`,
          data: {
            recommendationsCount: recommendations.length,
            recommendations,
          },
          fields: [
            { label: "Actionable Leads", value: String(recommendations.length) },
            { label: "Top Recommendation", value: recommendations[0]?.reason || "None" },
          ],
        };
      },
    };

    this.tools.set(draftEmailTool.name, draftEmailTool);
    this.tools.set(sendEmailMockTool.name, sendEmailMockTool);
    this.tools.set(prioritizeRevenueCommsTool.name, prioritizeRevenueCommsTool);
  }

  /**
   * Registers Phase C Commercial Quotation Engine integration tools.
   * Connects SALES_AGENT and AI_CRO_AGENT to existing Phase C quotation services.
   * AI must never invent product prices, taxes, discounts, or quotation totals.
   */
  private registerQuotationTools() {
    // 1. draft_quotation
    const draftQuotationTool: AgentToolDef = {
      name: "draft_quotation",
      description:
        "Draft an authoritative commercial quotation for a CRM contact/deal using verified catalog product prices. AI never invents prices or taxes.",
      category: "finance",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        contactId: z.string().min(1),
        dealId: z.string().optional().nullable(),
        items: z
          .array(
            z.object({
              productId: z.string().min(1),
              quantity: z.number().int().positive().default(1),
              customDescription: z.string().optional(),
            })
          )
          .min(1),
        validDays: z.number().int().min(1).max(90).default(30),
        discountPercentage: z.number().min(0).max(100).default(0),
        terms: z.string().optional(),
        notes: z.string().optional(),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");
        const { createQuotation } = await import("../quotation.service.js");

        // Tenant isolation: verify contact belongs to business
        const contact = await prisma.contact.findFirst({
          where: { id: args.contactId, businessId: ctx.businessId, deletedAt: null },
          select: { id: true, name: true, email: true },
        });
        if (!contact) {
          throw new Error(`TENANT_FORBIDDEN: Contact ${args.contactId} not found in this workspace.`);
        }

        // Deal verification if supplied
        if (args.dealId) {
          const deal = await prisma.deal.findFirst({
            where: { id: args.dealId, businessId: ctx.businessId },
            select: { id: true, title: true },
          });
          if (!deal) {
            throw new Error(`TENANT_FORBIDDEN: Deal ${args.dealId} not found in this workspace.`);
          }
        }

        // Authoritative Product Resolution: AI NEVER invents prices or taxes
        const productIds = args.items.map((i: any) => i.productId);
        const products = await prisma.product.findMany({
          where: { id: { in: productIds }, businessId: ctx.businessId },
          select: { id: true, name: true, sellingPrice: true, taxRate: true, sku: true },
        });
        const productMap = new Map(products.map((p) => [p.id, p]));

        for (const item of args.items) {
          if (!productMap.has(item.productId)) {
            throw new Error(
              `PRODUCT_NOT_FOUND: Product "${item.productId}" was not found in catalog for business "${ctx.businessId}". AI cannot draft quotation without verified catalog products.`
            );
          }
        }

        // Construct server-validated pricing items
        const quoteItems = args.items.map((item: any, idx: number) => {
          const p = productMap.get(item.productId)!;
          const unitPrice = Number(p.sellingPrice || 0).toFixed(2);
          const taxRate = p.taxRate != null ? Number(p.taxRate).toFixed(4) : "0.0000";
          return {
            position: String(idx + 1),
            description: item.customDescription || p.name,
            quantity: String(item.quantity || 1),
            unitPrice,
            taxRate,
            discount: { percentage: "0.0000", fixedAmount: "0.00" },
          };
        });

        const now = new Date();
        const issueDate = now.toISOString();
        const validUntil = new Date(now.getTime() + (args.validDays || 30) * 86400000).toISOString();
        const idempotencyKey = `agent-quote-${ctx.runId || "direct"}-${Date.now()}`;

        const quote = (await createQuotation(
          { userId: ctx.userId, businessId: ctx.businessId },
          idempotencyKey,
          {
            contactId: args.contactId,
            dealId: args.dealId || null,
            ownerUserId: ctx.userId,
            issueDate,
            validUntil,
            terms: args.terms || "Standard payment terms within 30 days of quotation acceptance.",
            notes: args.notes || "Autonomous quotation drafted by Sales Agent from catalog products.",
            pricing: {
              items: quoteItems,
              discount: {
                percentage: Number(args.discountPercentage || 0).toFixed(4),
                fixedAmount: "0.00",
              },
            },
          }
        )) as any;

        return {
          message: `Commercial Quotation ${quote.number} drafted successfully. Total: ₹${quote.pricing.grandTotal}. Approval required: ${quote.approvalRequired ? "YES" : "NO"}.`,
          data: {
            quotationId: quote.quotationId,
            revisionId: quote.revisionId,
            snapshotId: quote.snapshotId,
            number: quote.number,
            pricing: quote.pricing,
            approvalRequired: quote.approvalRequired,
          },
          fields: [
            { label: "Quotation #", value: quote.number },
            { label: "Grand Total", value: `₹${quote.pricing.grandTotal}` },
            { label: "Approval Required", value: quote.approvalRequired ? "YES" : "NO" },
            { label: "Items Count", value: String(quoteItems.length) },
          ],
        };
      },
    };

    // 2. request_quotation_approval
    const requestApprovalTool: AgentToolDef = {
      name: "request_quotation_approval",
      description:
        "Submit a drafted commercial quotation for Founder or Sales Manager approval. AI cannot self-approve.",
      category: "finance",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: true,
      schema: z.object({
        quotationId: z.string().min(1),
        notes: z.string().optional(),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { requestQuotationApproval, getQuotation } = await import("../quotation.service.js");
        const { createAgentApproval } = await import("./approval.service.js");
        const { prisma } = await import("../../lib/prisma.js");

        const quote = (await getQuotation(
          { userId: ctx.userId, businessId: ctx.businessId },
          args.quotationId
        )) as any;

        const activeRevision =
          quote.revisions?.find(
            (r: any) => r.id === (quote.currentDraftRevisionId ?? quote.effectiveSentRevisionId)
          ) || quote.revisions?.[0];
        if (!activeRevision) {
          throw new Error("No active revision found on quotation to submit for approval.");
        }

        const idempotencyKey = `agent-approval-${ctx.runId || "direct"}-${Date.now()}`;
        const result = (await requestQuotationApproval(
          { userId: ctx.userId, businessId: ctx.businessId },
          args.quotationId,
          idempotencyKey,
          {
            expectedVersion: quote.version,
            expectedRevisionVersion: activeRevision.version,
            snapshotId: activeRevision.currentSnapshotId,
            reason: args.notes || "Quotation requires four-eyes Founder/Manager approval.",
          }
        )) as any;

        // If in agent execution context and run exists, register with agent approval tracking
        if (ctx.runId) {
          const runExists = await prisma.agentRun.findUnique({
            where: { id: ctx.runId },
            select: { id: true },
          });
          if (runExists) {
            const grandTotal = Number(
              quote.pricing?.grandTotal ||
                quote.revisions?.[0]?.snapshots?.[0]?.pricingOutput?.grandTotal ||
                0
            );
            await createAgentApproval({
              runId: ctx.runId,
              businessId: ctx.businessId,
              userId: ctx.userId,
              stepNumber: ctx.stepNumber || 1,
              actionName: "quotation_approval",
              actionSummary: `Founder approval required for Quotation ${quote.number}`,
              proposedCostInr: grandTotal,
              payload: {
                quotationId: quote.id,
                number: quote.number,
                notes: args.notes,
              },
            });
          }
        }

        return {
          message: `Approval requested for Quotation ${quote.number}. State: ${result.approvalState}.`,
          data: {
            quotationId: quote.id,
            number: quote.number,
            approvalState: result.approvalState,
          },
          fields: [
            { label: "Quotation #", value: quote.number },
            { label: "Approval State", value: result.approvalState },
          ],
        };
      },
    };

    // 3. dispatch_quotation_link
    const dispatchLinkTool: AgentToolDef = {
      name: "dispatch_quotation_link",
      description:
        "Dispatch the sealed quotation review link to the client via safe commercial delivery (mock sink in non-prod).",
      category: "comms",
      risk: "high",
      isExternalAction: true,
      isFinancialCommitment: false,
      schema: z.object({
        quotationId: z.string().min(1),
        subject: z.string().optional(),
        message: z.string().optional(),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { sendQuotation } = await import("../quotation-customer.service.js");
        const { getQuotation } = await import("../quotation.service.js");
        const { isCommercialMockDelivery } = await import("../commercial-delivery.service.js");

        const quote = (await getQuotation(
          { userId: ctx.userId, businessId: ctx.businessId },
          args.quotationId
        )) as any;

        const idempotencyKey = `agent-send-${ctx.runId || "direct"}-${Date.now()}`;
        const activeRevision =
          quote.revisions?.find(
            (r: any) => r.id === (quote.currentDraftRevisionId ?? quote.effectiveSentRevisionId)
          ) || quote.revisions?.[0];
        if (!activeRevision) {
          throw new Error("No active revision found on quotation to dispatch.");
        }

        const sendResult = (await sendQuotation(
          { userId: ctx.userId, businessId: ctx.businessId },
          args.quotationId,
          idempotencyKey,
          {
            expectedVersion: quote.version,
            expectedRevisionVersion: activeRevision.version,
            snapshotId: activeRevision.currentSnapshotId,
          }
        )) as any;

        const isMock = isCommercialMockDelivery();

        return {
          message: `Quotation ${quote.number} review link dispatched to customer. Mode: ${isMock ? "SAFE_MOCK_DELIVERY" : "LIVE_SMTP"}.`,
          data: {
            quotationId: quote.id,
            number: quote.number,
            accessId: sendResult.accessId,
            deliveryId: sendResult.deliveryId,
            isMock,
          },
          fields: [
            { label: "Quotation #", value: quote.number },
            { label: "Delivery Mode", value: isMock ? "SAFE_MOCK_DELIVERY" : "LIVE_SMTP" },
            { label: "Delivery ID", value: sendResult.deliveryId },
          ],
        };
      },
    };

    // 4. check_quotation_status
    const checkStatusTool: AgentToolDef = {
      name: "check_quotation_status",
      description:
        "Query the complete lifecycle status of a commercial quotation (draft, sent, accepted, rejected, converted, paid).",
      category: "insights",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        quotationId: z.string().min(1),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { getQuotation } = await import("../quotation.service.js");
        const quote = (await getQuotation(
          { userId: ctx.userId, businessId: ctx.businessId },
          args.quotationId
        )) as any;

        const activeRev =
          quote.revisions?.find(
            (r: any) => r.id === (quote.currentDraftRevisionId ?? quote.effectiveSentRevisionId)
          ) || quote.revisions?.[0];
        const state = activeRev?.state || "unknown";
        const grandTotal =
          quote.revisions?.[0]?.snapshots?.[0]?.pricingOutput?.grandTotal || "0.00";

        return {
          message: `Quotation ${quote.number} status: ${state}.`,
          data: {
            quotationId: quote.id,
            number: quote.number,
            state,
            approvalState: activeRev?.approvalState,
            grandTotal,
            convertedInvoiceId: quote.convertedInvoiceId || null,
          },
          fields: [
            { label: "Quotation #", value: quote.number },
            { label: "State", value: state.toUpperCase() },
            { label: "Total", value: `₹${grandTotal}` },
          ],
        };
      },
    };

    this.tools.set(draftQuotationTool.name, draftQuotationTool);
    this.tools.set(requestApprovalTool.name, requestApprovalTool);
    this.tools.set(dispatchLinkTool.name, dispatchLinkTool);
    this.tools.set(checkStatusTool.name, checkStatusTool);
  }

  /**
   * Registers Stage 9.11 AI Demo Agent & Negotiation Agent tools
   */
  private registerDemoAndNegotiationTools() {
    // 1. schedule_demo
    const scheduleDemoTool: AgentToolDef = {
      name: "schedule_demo",
      description:
        "Schedule a product demonstration meeting with an assigned host user, contact, and optional deal link.",
      category: "crm",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        contactId: z.string().min(1),
        dealId: z.string().optional().nullable(),
        title: z.string().optional(),
        scheduledAt: z.string().min(1),
        durationMin: z.number().optional().default(30),
        assignedUserId: z.string().optional(),
        notes: z.string().optional(),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");

        const contact = await prisma.contact.findFirst({
          where: { id: args.contactId, businessId: ctx.businessId },
        });
        if (!contact) {
          throw new Error(`Contact ${args.contactId} not found in current business tenant.`);
        }

        if (args.dealId) {
          const deal = await prisma.deal.findFirst({
            where: { id: args.dealId, businessId: ctx.businessId },
          });
          if (!deal) {
            throw new Error(`Deal ${args.dealId} not found in current business tenant.`);
          }
        }

        const hostUserId = args.assignedUserId || ctx.userId;
        let meeting = await prisma.meeting.create({
          data: {
            businessId: ctx.businessId,
            userId: hostUserId,
            contactId: args.contactId,
            dealId: args.dealId || null,
            title: args.title || "Product Demonstration & Solution Walkthrough",
            scheduledAt: new Date(args.scheduledAt),
            durationMin: args.durationMin || 30,
            notes: args.notes || "Demo scheduled by AI Demo Specialist.",
            outcome: "scheduled",
          },
        });

        let googleEventId: string | undefined;
        let meetLink: string | undefined;
        try {
          const { createCalendarEvent } = await import("../integration.service.js");
          const startIso = new Date(args.scheduledAt).toISOString();
          const endIso = new Date(new Date(args.scheduledAt).getTime() + (args.durationMin || 30) * 60_000).toISOString();
          const calRes = await createCalendarEvent(hostUserId, {
            title: meeting.title,
            description: meeting.notes || `CRM Demo with ${contact.name}`,
            start: startIso,
            end: endIso,
            ...(contact.email ? { attendees: [contact.email] } : {}),
            createMeetLink: true,
          });
          googleEventId = calRes?.eventId;
          meetLink = calRes?.meetLink;
          if (googleEventId || meetLink) {
            const cur = (meeting.customFields && typeof meeting.customFields === "object" ? meeting.customFields : {}) as Record<string, unknown>;
            meeting = await prisma.meeting.update({
              where: { id: meeting.id },
              data: {
                customFields: {
                  ...cur,
                  ...(googleEventId ? { googleEventId } : {}),
                  ...(meetLink ? { meetingLink: meetLink, googleMeetLink: meetLink } : {}),
                } as any,
              },
            });
          }
        } catch {
          // Non-blocking if Google Calendar OAuth is not yet connected for hostUserId
        }

        return {
          message: `Demo meeting "${meeting.title}" scheduled for ${new Date(meeting.scheduledAt).toISOString()}${meetLink ? ` (Google Meet: ${meetLink})` : ""}.`,
          data: {
            meetingId: meeting.id,
            contactId: meeting.contactId,
            dealId: meeting.dealId,
            userId: meeting.userId,
            scheduledAt: meeting.scheduledAt.toISOString(),
            durationMin: meeting.durationMin,
            outcome: meeting.outcome,
            ...(googleEventId ? { googleEventId } : {}),
            ...(meetLink ? { meetLink } : {}),
          },
          fields: [
            { label: "Meeting ID", value: meeting.id },
            { label: "Title", value: meeting.title },
            { label: "Scheduled At", value: meeting.scheduledAt.toISOString() },
            { label: "Host User", value: String(meeting.userId || "unassigned") },
          ],
        };
      },
    };

    // 2. create_demo_reminder
    const createDemoReminderTool: AgentToolDef = {
      name: "create_demo_reminder",
      description:
        "Provisions an advance preparation reminder task for a scheduled demo meeting.",
      category: "crm",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        meetingId: z.string().min(1),
        minutesBefore: z.number().optional().default(60),
        notes: z.string().optional(),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");

        const meeting = await prisma.meeting.findFirst({
          where: { id: args.meetingId, businessId: ctx.businessId },
        });
        if (!meeting) {
          throw new Error(`Meeting ${args.meetingId} not found in current business tenant.`);
        }

        const minutesBefore = args.minutesBefore || 60;
        const dueDate = new Date(new Date(meeting.scheduledAt).getTime() - minutesBefore * 60000);

        const task = await prisma.task.create({
          data: {
            businessId: ctx.businessId,
            userId: meeting.userId,
            contactId: meeting.contactId,
            dealId: meeting.dealId,
            title: `Demo Prep Reminder: ${meeting.title}`,
            description:
              args.notes ||
              `Prepare customized demo deck, product walkthrough environment, and prospect pain points for ${meeting.title} scheduled at ${new Date(meeting.scheduledAt).toISOString()}.`,
            dueDate,
            priority: "high",
            status: "pending",
          },
        });

        return {
          message: `Advance reminder task "${task.title}" created. Due: ${task.dueDate ? new Date(task.dueDate).toISOString() : "Immediate"}.`,
          data: {
            taskId: task.id,
            meetingId: meeting.id,
            userId: task.userId,
            dueDate: task.dueDate ? new Date(task.dueDate).toISOString() : null,
            priority: task.priority,
          },
          fields: [
            { label: "Task ID", value: task.id },
            { label: "Due Date", value: task.dueDate ? new Date(task.dueDate).toISOString() : "N/A" },
            { label: "Priority", value: String(task.priority || "normal") },
          ],
        };
      },
    };

    // 3. record_demo_outcome
    const recordDemoOutcomeTool: AgentToolDef = {
      name: "record_demo_outcome",
      description:
        "Record the outcome of a demo meeting, capture post-demo notes, and update linked deal stage.",
      category: "crm",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        meetingId: z.string().min(1),
        outcome: z.enum([
          "completed",
          "objection_raised",
          "rescheduled",
          "no_show",
          "cancelled",
          "closed_won",
          "closed_lost",
        ]),
        notes: z.string().optional(),
        nextAction: z.string().optional(),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");

        const meeting = await prisma.meeting.findFirst({
          where: { id: args.meetingId, businessId: ctx.businessId },
        });
        if (!meeting) {
          throw new Error(`Meeting ${args.meetingId} not found in current business tenant.`);
        }

        const appendNotes = args.notes
          ? `${meeting.notes || ""}\n[Demo Outcome - ${args.outcome}]: ${args.notes}`.trim()
          : meeting.notes;

        const updated = await prisma.meeting.update({
          where: { id: meeting.id },
          data: {
            outcome: args.outcome,
            notes: appendNotes,
          },
        });

        let dealUpdated = false;
        if (meeting.dealId && (args.outcome === "completed" || args.outcome === "objection_raised")) {
          const deal = await prisma.deal.findFirst({
            where: { id: meeting.dealId, businessId: ctx.businessId },
          });
          if (deal && (deal.stage === "lead" || deal.stage === "qualified" || deal.stage === "demo")) {
            await prisma.deal.update({
              where: { id: deal.id },
              data: { stage: args.outcome === "objection_raised" ? "negotiation" : "proposal" },
            });
            dealUpdated = true;
          }
        }

        return {
          message: `Demo outcome recorded: ${args.outcome}.`,
          data: {
            meetingId: updated.id,
            outcome: updated.outcome,
            dealId: updated.dealId,
            dealStageAdvanced: dealUpdated,
          },
          fields: [
            { label: "Meeting ID", value: updated.id },
            { label: "Outcome", value: updated.outcome || "N/A" },
            { label: "Deal Updated", value: dealUpdated ? "YES" : "NO" },
          ],
        };
      },
    };

    // 4. log_customer_objection
    const logCustomerObjectionTool: AgentToolDef = {
      name: "log_customer_objection",
      description:
        "Record and categorize a structured customer objection (pricing, budget, timing, features) with audit notes.",
      category: "crm",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        contactId: z.string().min(1),
        dealId: z.string().optional().nullable(),
        category: z.enum([
          "pricing_too_high",
          "budget_constrained",
          "feature_gap",
          "competitor_comparison",
          "timing_later",
          "other",
        ]),
        description: z.string().min(1),
        customerBudgetInr: z.number().optional().nullable(),
        urgency: z.enum(["low", "medium", "high"]).optional().default("medium"),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");

        const contact = await prisma.contact.findFirst({
          where: { id: args.contactId, businessId: ctx.businessId },
        });
        if (!contact) {
          throw new Error(`Contact ${args.contactId} not found in current business tenant.`);
        }

        if (args.dealId) {
          const deal = await prisma.deal.findFirst({
            where: { id: args.dealId, businessId: ctx.businessId },
          });
          if (!deal) {
            throw new Error(`Deal ${args.dealId} not found in current business tenant.`);
          }
        }

        const entityType = args.dealId ? "deal" : "contact";
        const entityId = args.dealId || args.contactId;
        const noteContent = `[Customer Objection: ${args.category.replace(/_/g, " ").toUpperCase()}]\nDetails: ${args.description}\nCustomer Budget: ${args.customerBudgetInr ? "₹" + args.customerBudgetInr : "N/A"}\nUrgency: ${args.urgency || "medium"}\nLogged By: AI Negotiation Agent`;

        const note = await prisma.note.create({
          data: {
            userId: ctx.userId,
            entityType,
            entityId,
            content: noteContent,
          },
        });

        return {
          message: `Customer objection "${args.category}" logged. Note ID: ${note.id}.`,
          data: {
            noteId: note.id,
            contactId: args.contactId,
            dealId: args.dealId || null,
            category: args.category,
            customerBudgetInr: args.customerBudgetInr || null,
          },
          fields: [
            { label: "Category", value: args.category },
            { label: "Budget", value: args.customerBudgetInr ? `₹${args.customerBudgetInr}` : "N/A" },
            { label: "Note ID", value: note.id },
          ],
        };
      },
    };

    // 5. formulate_negotiation_strategy
    const formulateNegotiationStrategyTool: AgentToolDef = {
      name: "formulate_negotiation_strategy",
      description:
        "Formulate negotiation strategy and calculate allowable counter-offer discount adhering to commercial policy thresholds.",
      category: "insights",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        quotationId: z.string().min(1),
        objectionCategory: z.string().min(1),
        targetDiscountPercent: z.number().min(0).max(100).optional().default(5),
        customerBudgetInr: z.number().optional().nullable(),
        strategyNotes: z.string().optional(),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { getQuotation } = await import("../quotation.service.js");

        const quote = (await getQuotation(
          { userId: ctx.userId, businessId: ctx.businessId },
          args.quotationId
        )) as any;

        const activeRev =
          quote.revisions?.find(
            (r: any) => r.id === (quote.currentDraftRevisionId ?? quote.effectiveSentRevisionId)
          ) || quote.revisions?.[quote.revisions.length - 1];
        if (!activeRev) {
          throw new Error("No active revision found on quotation to formulate negotiation.");
        }

        const snapshot = activeRev.snapshots?.[activeRev.snapshots.length - 1];
        const pricingOutput = snapshot?.pricingOutput || {};
        const currentGrandTotal = Number(pricingOutput.grandTotal || "0.00");
        const subtotal = Number(pricingOutput.subtotal || "0.00");
        const proposedDiscount = Number(args.targetDiscountPercent || 0);

        // Projected calculation:
        const projectedTotal = subtotal * (1 - proposedDiscount / 100);

        // Check policy constraints:
        // 1. Discount ceiling: discount > 10% requires Founder approval
        // 2. Spending ceiling: grandTotal > ₹500 requires Founder approval
        const exceedsDiscountCeiling = proposedDiscount > 10.0;
        const exceedsSpendCeiling = projectedTotal > 500.0;
        const requiresFounderApproval = exceedsDiscountCeiling || exceedsSpendCeiling;

        const rationale = [
          `Objection category: ${args.objectionCategory}.`,
          `Proposed counter-offer discount: ${proposedDiscount.toFixed(2)}%.`,
          exceedsDiscountCeiling
            ? `Discount > 10% ceiling (requires Founder approval).`
            : `Discount within 10% autonomous ceiling.`,
          exceedsSpendCeiling
            ? `Projected total ₹${projectedTotal.toFixed(2)} > ₹500 ceiling (requires Founder approval).`
            : `Total within ₹500 autonomous limit.`,
        ].join(" ");

        return {
          message: `Negotiation strategy formulated. Recommended discount: ${proposedDiscount.toFixed(2)}%. Founder approval required: ${requiresFounderApproval ? "YES" : "NO"}.`,
          data: {
            quotationId: quote.id,
            number: quote.number,
            currentGrandTotal: currentGrandTotal.toFixed(2),
            proposedDiscountPercent: proposedDiscount,
            projectedGrandTotal: projectedTotal.toFixed(2),
            requiresFounderApproval,
            exceedsDiscountCeiling,
            exceedsSpendCeiling,
            customerBudgetInr: args.customerBudgetInr || null,
            rationale,
          },
          fields: [
            { label: "Quotation #", value: quote.number },
            { label: "Proposed Discount", value: `${proposedDiscount.toFixed(2)}%` },
            { label: "Projected Total", value: `₹${projectedTotal.toFixed(2)}` },
            { label: "Founder Approval Required", value: requiresFounderApproval ? "YES" : "NO" },
          ],
        };
      },
    };

    // 6. draft_quotation_revision
    const draftQuotationRevisionTool: AgentToolDef = {
      name: "draft_quotation_revision",
      description:
        "Draft an authoritative quotation revision with counter-offer discount using existing commercial services and catalog products.",
      category: "finance",
      risk: "high",
      isExternalAction: false,
      isFinancialCommitment: true,
      schema: z.object({
        quotationId: z.string().min(1),
        discountPercent: z.number().min(0).max(100),
        revisionReason: z.string().min(1),
        items: z
          .array(
            z.object({
              productId: z.string().min(1),
              quantity: z.number().min(1),
              customDescription: z.string().optional(),
            })
          )
          .optional(),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { getQuotation, editQuotationDraft } = await import("../quotation.service.js");
        const { createAgentApproval } = await import("./approval.service.js");
        const { prisma } = await import("../../lib/prisma.js");

        const quote = (await getQuotation(
          { userId: ctx.userId, businessId: ctx.businessId },
          args.quotationId
        )) as any;

        const activeRev =
          quote.revisions?.find(
            (r: any) => r.id === (quote.currentDraftRevisionId ?? quote.effectiveSentRevisionId)
          ) || quote.revisions?.[quote.revisions.length - 1];
        if (!activeRev) {
          throw new Error("No active revision found on quotation to revise.");
        }

        let quoteItems: any[] = [];
        if (args.items && args.items.length > 0) {
          const productIds = args.items.map((i: any) => i.productId);
          const products = await prisma.product.findMany({
            where: { id: { in: productIds }, businessId: ctx.businessId },
            select: { id: true, name: true, sellingPrice: true, taxRate: true },
          });
          if (products.length !== productIds.length) {
            throw new Error("One or more products not found or inactive in current business catalog.");
          }
          const productMap = new Map(products.map((p) => [p.id, p]));
          quoteItems = args.items.map((item: any, idx: number) => {
            const p = productMap.get(item.productId)!;
            return {
              position: String(idx + 1),
              description: item.customDescription || p.name,
              quantity: String(item.quantity || 1),
              unitPrice: Number(p.sellingPrice || 0).toFixed(2),
              taxRate: p.taxRate != null ? Number(p.taxRate).toFixed(4) : "0.0000",
              discount: { percentage: "0.0000", fixedAmount: "0.00" },
            };
          });
        } else {
          const snapshot = activeRev.snapshots?.[activeRev.snapshots.length - 1];
          if (!snapshot || !snapshot.items || snapshot.items.length === 0) {
            throw new Error("Active revision has no sealed items to carry over to new revision.");
          }
          quoteItems = snapshot.items.map((item: any, idx: number) => ({
            position: String(item.position || idx + 1),
            description: item.description,
            quantity: String(item.quantity),
            unitPrice: String(item.unitPrice),
            taxRate: String(item.taxRate),
            discount: { percentage: "0.0000", fixedAmount: "0.00" },
          }));
        }

        const discountPct = Number(args.discountPercent || 0);
        const idempotencyKey = `agent-revision-${ctx.runId || "direct"}-${Date.now()}`;
        const hasDraft = quote.currentDraftRevisionId !== null;
        const newRevision = !hasDraft;

        const inputData: any = {
          contactId: activeRev.contactId,
          dealId: activeRev.dealId || null,
          ownerUserId: quote.ownerUserId,
          issueDate: activeRev.issueDate ? new Date(activeRev.issueDate).toISOString() : new Date().toISOString(),
          validUntil: activeRev.validUntil ? new Date(activeRev.validUntil).toISOString() : new Date(Date.now() + 30 * 86400000).toISOString(),
          terms: activeRev.terms || "Standard payment terms within 30 days of quotation acceptance.",
          notes: args.revisionReason
            ? `${activeRev.notes || ""}\n[Negotiation Revision]: ${args.revisionReason}`.trim()
            : activeRev.notes || "Revised commercial terms.",
          expectedVersion: quote.version,
          pricing: {
            items: quoteItems,
            discount: {
              percentage: discountPct.toFixed(4),
              fixedAmount: "0.00",
            },
          },
        };
        if (!newRevision) {
          inputData.expectedRevisionVersion = activeRev.version;
        }

        const result = (await editQuotationDraft(
          { userId: ctx.userId, businessId: ctx.businessId },
          args.quotationId,
          idempotencyKey,
          inputData,
          newRevision
        )) as any;

        const revRow = await prisma.quotationRevision.findUnique({
          where: { id: result.revisionId },
          select: { revisionNumber: true, approvalState: true },
        });
        const revisionNumber = revRow?.revisionNumber || 1;
        const approvalState = revRow?.approvalState || (result.approvalRequired ? "required" : "not_required");

        // If in agent execution context and approval is required, register approval tracking
        if (ctx.runId && result.approvalRequired) {
          const runExists = await prisma.agentRun.findUnique({
            where: { id: ctx.runId },
            select: { id: true },
          });
          if (runExists) {
            const grandTotal = Number(result.pricing?.grandTotal || 0);
            await createAgentApproval({
              runId: ctx.runId,
              businessId: ctx.businessId,
              userId: ctx.userId,
              stepNumber: ctx.stepNumber || 1,
              actionName: "quotation_revision_approval",
              actionSummary: `Founder approval required for Quotation ${quote.number} Revision #${revisionNumber} (Discount: ${discountPct.toFixed(2)}%, Total: ₹${result.pricing?.grandTotal})`,
              proposedCostInr: grandTotal,
              payload: {
                quotationId: quote.id,
                number: quote.number,
                revisionId: result.revisionId,
                revisionNumber,
                discountPercent: discountPct,
                grandTotal: result.pricing?.grandTotal,
                reason: args.revisionReason,
              },
            });
          }
        }

        return {
          message: `Quotation ${quote.number} revised to Revision #${revisionNumber}. Grand total: ₹${result.pricing?.grandTotal}. Approval required: ${result.approvalRequired ? "YES" : "NO"}.`,
          data: {
            quotationId: quote.id,
            number: quote.number,
            revisionId: result.revisionId,
            revisionNumber,
            snapshotId: result.snapshotId,
            pricing: result.pricing,
            approvalRequired: result.approvalRequired,
            approvalState,
          },
          fields: [
            { label: "Quotation #", value: quote.number },
            { label: "Revision #", value: String(revisionNumber) },
            { label: "Grand Total", value: `₹${result.pricing?.grandTotal}` },
            { label: "Approval Required", value: result.approvalRequired ? "YES" : "NO" },
            { label: "Approval State", value: approvalState },
          ],
        };
      },
    };

    this.tools.set(scheduleDemoTool.name, scheduleDemoTool);
    this.tools.set(createDemoReminderTool.name, createDemoReminderTool);
    this.tools.set(recordDemoOutcomeTool.name, recordDemoOutcomeTool);
    this.tools.set(logCustomerObjectionTool.name, logCustomerObjectionTool);
    this.tools.set(formulateNegotiationStrategyTool.name, formulateNegotiationStrategyTool);
    this.tools.set(draftQuotationRevisionTool.name, draftQuotationRevisionTool);
  }

  /**
   * Registers Stage 9.12 AI Customer Onboarding Agent & Customer Success Agent tools
   */
  private registerOnboardingAndCustomerSuccessTools() {
    // 1. create_onboarding_plan
    const createOnboardingPlanTool: AgentToolDef = {
      name: "create_onboarding_plan",
      description:
        "Provisions a milestone-based customer onboarding plan after verifying commercial conversion or payment eligibility.",
      category: "crm",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        contactId: z.string().min(1),
        dealId: z.string().optional().nullable(),
        invoiceId: z.string().optional().nullable(),
        assignedUserId: z.string().optional(),
        customPlanName: z.string().optional(),
        targetDays: z.number().optional().default(14),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");

        const contact = await prisma.contact.findFirst({
          where: { id: args.contactId, businessId: ctx.businessId },
        });
        if (!contact) {
          throw new Error(`Contact ${args.contactId} not found in current business tenant.`);
        }

        if (args.dealId) {
          const deal = await prisma.deal.findFirst({
            where: { id: args.dealId, businessId: ctx.businessId },
          });
          if (!deal) {
            throw new Error(`Deal ${args.dealId} not found in current business tenant.`);
          }
        }

        if (args.invoiceId) {
          const invoice = await prisma.invoice.findFirst({
            where: { id: args.invoiceId, businessId: ctx.businessId },
          });
          if (!invoice) {
            throw new Error(`Invoice ${args.invoiceId} not found in current business tenant.`);
          }
        }

        // Promote contact to client with active status
        await prisma.contact.update({
          where: { id: contact.id },
          data: {
            type: "client",
            status: "active",
          },
        });

        const hostUserId = args.assignedUserId || ctx.userId;
        const planName = args.customPlanName || `Client Onboarding: ${contact.name}`;

        const milestones = [
          {
            dayOffset: 1,
            title: "Client Onboarding: Kickoff & Workspace Provisioning",
            description: "Provision client workspace tenant, configure user access roles, and conduct technical kickoff call.",
            priority: "high",
          },
          {
            dayOffset: 3,
            title: "Client Onboarding: Data Migration & Technical Setup",
            description: "Import legacy customer datasets, configure API integrations, and verify webhook pipelines.",
            priority: "high",
          },
          {
            dayOffset: 7,
            title: "Client Onboarding: Team Training & Platform Enablement",
            description: "Deliver customized team walkthrough, train key operators, and establish Slack/email support channels.",
            priority: "medium",
          },
          {
            dayOffset: 14,
            title: "Client Onboarding: First Value Milestone & Operational Handover",
            description: "Confirm client generated first automated revenue workflow and transition account to Customer Success monitoring.",
            priority: "medium",
          },
        ];

        const createdTasks = [];
        for (let i = 0; i < milestones.length; i++) {
          const m = milestones[i];
          const dueDate = new Date(Date.now() + m.dayOffset * 86400000);
          const task = await prisma.task.create({
            data: {
              businessId: ctx.businessId,
              userId: hostUserId,
              contactId: contact.id,
              dealId: args.dealId || null,
              title: m.title,
              description: m.description,
              dueDate,
              priority: m.priority,
              status: "pending",
              customFields: {
                onboardingMilestone: i + 1,
                planName,
              },
            },
          });
          createdTasks.push(task);
        }

        await prisma.note.create({
          data: {
            userId: ctx.userId,
            entityType: "contact",
            entityId: contact.id,
            content: `[Customer Onboarding Initialized]\nPlan: ${planName}\nMilestones Provisioned: 4\nAssigned Host: ${hostUserId}\nStatus: client / active`,
          },
        });

        return {
          message: `Onboarding plan "${planName}" created with 4 sequential milestones. Contact promoted to Client.`,
          data: {
            contactId: contact.id,
            planName,
            clientPromoted: true,
            milestonesCreated: createdTasks.length,
            taskIds: createdTasks.map((t) => t.id),
          },
          fields: [
            { label: "Plan Name", value: planName },
            { label: "Client ID", value: contact.id },
            { label: "Milestones", value: String(createdTasks.length) },
            { label: "Status", value: "ACTIVE" },
          ],
        };
      },
    };

    // 2. track_onboarding_progress
    const trackOnboardingProgressTool: AgentToolDef = {
      name: "track_onboarding_progress",
      description:
        "Track customer onboarding progress, completed milestones, pending requirements, and remaining blockers.",
      category: "crm",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        contactId: z.string().min(1),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");

        const contact = await prisma.contact.findFirst({
          where: { id: args.contactId, businessId: ctx.businessId },
        });
        if (!contact) {
          throw new Error(`Contact ${args.contactId} not found in current business tenant.`);
        }

        const tasks = await prisma.task.findMany({
          where: {
            businessId: ctx.businessId,
            contactId: contact.id,
            title: { contains: "Onboarding" },
          },
          orderBy: { dueDate: "asc" },
        });

        const totalTasks = tasks.length;
        const completedTasks = tasks.filter((t) => t.status === "done" || t.status === "completed").length;
        const pendingTasks = totalTasks - completedTasks;
        const overdueTasks = tasks.filter(
          (t) =>
            t.status !== "done" &&
            t.status !== "completed" &&
            t.dueDate &&
            new Date(t.dueDate) < new Date()
        ).length;
        const progressPercent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
        const isComplete = totalTasks > 0 && completedTasks === totalTasks;

        return {
          message: `Onboarding progress for ${contact.name}: ${completedTasks}/${totalTasks} completed (${progressPercent}%).`,
          data: {
            contactId: contact.id,
            contactName: contact.name,
            totalMilestones: totalTasks,
            completedMilestones: completedTasks,
            pendingMilestones: pendingTasks,
            overdueMilestones: overdueTasks,
            progressPercent,
            isComplete,
          },
          fields: [
            { label: "Contact", value: contact.name },
            { label: "Progress", value: `${progressPercent}%` },
            { label: "Completed", value: `${completedTasks} / ${totalTasks}` },
            { label: "Status", value: isComplete ? "COMPLETED" : "IN_PROGRESS" },
          ],
        };
      },
    };

    // 3. update_onboarding_milestone
    const updateOnboardingMilestoneTool: AgentToolDef = {
      name: "update_onboarding_milestone",
      description:
        "Update status of an onboarding task/milestone, log progress notes, and evaluate plan completion.",
      category: "crm",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        taskId: z.string().min(1),
        status: z.enum(["pending", "in_progress", "done", "cancelled"]),
        notes: z.string().optional(),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");

        const task = await prisma.task.findFirst({
          where: { id: args.taskId, businessId: ctx.businessId },
        });
        if (!task) {
          throw new Error(`Task ${args.taskId} not found in current business tenant.`);
        }

        const appendNotes = args.notes
          ? `${task.description || ""}\n[Milestone Update - ${args.status}]: ${args.notes}`.trim()
          : task.description;

        const updated = await prisma.task.update({
          where: { id: task.id },
          data: {
            status: args.status,
            description: appendNotes,
          },
        });

        if (args.notes && task.contactId) {
          await prisma.note.create({
            data: {
              userId: ctx.userId,
              entityType: "contact",
              entityId: task.contactId,
              content: `[Onboarding Milestone Updated]\nTask: ${task.title}\nNew Status: ${args.status}\nNotes: ${args.notes}`,
            },
          });
        }

        // Check if all onboarding tasks for contact are complete
        let allCompleted = false;
        if (task.contactId) {
          const remaining = await prisma.task.count({
            where: {
              businessId: ctx.businessId,
              contactId: task.contactId,
              title: { contains: "Onboarding" },
              status: { notIn: ["done", "completed"] },
            },
          });
          allCompleted = remaining === 0;
        }

        return {
          message: `Onboarding milestone "${task.title}" updated to ${args.status}.`,
          data: {
            taskId: updated.id,
            status: updated.status,
            allCompleted,
          },
          fields: [
            { label: "Milestone", value: task.title },
            { label: "Status", value: updated.status.toUpperCase() },
            { label: "All Complete", value: allCompleted ? "YES" : "NO" },
          ],
        };
      },
    };

    // 4. track_customer_health
    const trackCustomerHealthTool: AgentToolDef = {
      name: "track_customer_health",
      description:
        "Calculates multi-dimensional customer health score based on interactions, task progress, and billing history.",
      category: "insights",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        contactId: z.string().min(1),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");

        const contact = await prisma.contact.findFirst({
          where: { id: args.contactId, businessId: ctx.businessId },
        });
        if (!contact) {
          throw new Error(`Contact ${args.contactId} not found in current business tenant.`);
        }

        const [tasks, meetings, notes] = await Promise.all([
          prisma.task.findMany({ where: { businessId: ctx.businessId, contactId: contact.id } }),
          prisma.meeting.findMany({ where: { businessId: ctx.businessId, contactId: contact.id } }),
          prisma.note.findMany({
            where: {
              userId: ctx.userId,
              entityId: contact.id,
              entityType: "contact",
            },
          }),
        ]);

        let healthScore = 85; // baseline healthy score
        const riskFactors: string[] = [];

        // Check overdue tasks
        const overdueTasks = tasks.filter(
          (t) => t.status !== "done" && t.status !== "completed" && t.dueDate && new Date(t.dueDate) < new Date()
        );
        if (overdueTasks.length > 0) {
          healthScore -= overdueTasks.length * 10;
          riskFactors.push(`${overdueTasks.length} overdue task(s) pending`);
        }

        // Check objection or complaint notes
        const objectionNotes = notes.filter(
          (n) => n.content.includes("Objection") || n.content.includes("Complaint") || n.content.includes("Issue")
        );
        if (objectionNotes.length > 0) {
          healthScore -= 10;
          riskFactors.push("Past customer objection or issue recorded");
        }

        // Check meeting engagement
        const completedMeetings = meetings.filter((m) => m.outcome === "completed");
        if (completedMeetings.length > 0) {
          healthScore += 5;
        }

        // Clamp between 10 and 100
        healthScore = Math.max(10, Math.min(100, healthScore));

        const healthTier = healthScore >= 80 ? "HEALTHY" : healthScore >= 50 ? "ATTENTION" : "AT_RISK";

        return {
          message: `Customer health score for ${contact.name}: ${healthScore}/100 (${healthTier}).`,
          data: {
            contactId: contact.id,
            contactName: contact.name,
            healthScore,
            healthTier,
            riskFactors,
            totalTasks: tasks.length,
            totalMeetings: meetings.length,
          },
          fields: [
            { label: "Contact", value: contact.name },
            { label: "Health Score", value: `${healthScore}/100` },
            { label: "Health Tier", value: healthTier },
            { label: "Risk Factors", value: riskFactors.length > 0 ? riskFactors.join(", ") : "None" },
          ],
        };
      },
    };

    // 5. identify_pending_issues
    const identifyPendingIssuesTool: AgentToolDef = {
      name: "identify_pending_issues",
      description:
        "Identify pending customer issues, unresolved objections, overdue onboarding tasks, and support signals.",
      category: "insights",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        contactId: z.string().min(1),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");

        const contact = await prisma.contact.findFirst({
          where: { id: args.contactId, businessId: ctx.businessId },
        });
        if (!contact) {
          throw new Error(`Contact ${args.contactId} not found in current business tenant.`);
        }

        const [tasks, notes, meetings] = await Promise.all([
          prisma.task.findMany({ where: { businessId: ctx.businessId, contactId: contact.id } }),
          prisma.note.findMany({
            where: {
              userId: ctx.userId,
              entityId: contact.id,
              entityType: "contact",
            },
          }),
          prisma.meeting.findMany({ where: { businessId: ctx.businessId, contactId: contact.id } }),
        ]);

        const issues: Array<{ category: string; description: string; urgency: "high" | "medium" | "low" }> = [];

        // 1. Overdue tasks
        const overdue = tasks.filter(
          (t) => t.status !== "done" && t.status !== "completed" && t.dueDate && new Date(t.dueDate) < new Date()
        );
        for (const t of overdue) {
          issues.push({
            category: "overdue_task",
            description: `Task "${t.title}" is overdue (due: ${t.dueDate ? new Date(t.dueDate).toISOString() : "unknown"}).`,
            urgency: t.priority === "high" ? "high" : "medium",
          });
        }

        // 2. Unresolved objections or complaints
        const objections = notes.filter((n) => n.content.includes("Objection") || n.content.includes("Issue"));
        for (const o of objections) {
          issues.push({
            category: "customer_objection",
            description: o.content.substring(0, 120),
            urgency: "high",
          });
        }

        // 3. Cancelled or delayed meetings
        const missedMeetings = meetings.filter((m) => m.outcome === "no_show" || m.outcome === "cancelled");
        for (const m of missedMeetings) {
          issues.push({
            category: "missed_meeting",
            description: `Meeting "${m.title}" was ${m.outcome}.`,
            urgency: "medium",
          });
        }

        const highestUrgency = issues.some((i) => i.urgency === "high")
          ? "high"
          : issues.some((i) => i.urgency === "medium")
          ? "medium"
          : "low";

        return {
          message: `Identified ${issues.length} pending issue(s) for ${contact.name}. Highest urgency: ${highestUrgency.toUpperCase()}.`,
          data: {
            contactId: contact.id,
            issueCount: issues.length,
            highestUrgency,
            issues,
          },
          fields: [
            { label: "Contact", value: contact.name },
            { label: "Issues Detected", value: String(issues.length) },
            { label: "Urgency", value: highestUrgency.toUpperCase() },
          ],
        };
      },
    };

    // 6. recommend_retention_actions
    const recommendRetentionActionsTool: AgentToolDef = {
      name: "recommend_retention_actions",
      description:
        "Formulate proactive customer retention and contract renewal recommendations based on account health.",
      category: "insights",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        contactId: z.string().min(1),
        createActionTask: z.boolean().optional().default(false),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");

        const contact = await prisma.contact.findFirst({
          where: { id: args.contactId, businessId: ctx.businessId },
        });
        if (!contact) {
          throw new Error(`Contact ${args.contactId} not found in current business tenant.`);
        }

        // Calculate health
        const tasks = await prisma.task.findMany({
          where: { businessId: ctx.businessId, contactId: contact.id },
        });
        const overdueCount = tasks.filter(
          (t) => t.status !== "done" && t.status !== "completed" && t.dueDate && new Date(t.dueDate) < new Date()
        ).length;

        let playbookName = "Quarterly Business Review (QBR) & Strategic Renewal Roadmap";
        let playbookAction =
          "Deliver QBR summarizing achieved ROI, showcase advanced features, and initiate annual renewal discussions.";
        let urgency = "medium";

        if (overdueCount > 1) {
          playbookName = "Executive Sponsor Urgent Check-In & Service Recovery Triage";
          playbookAction =
            "Schedule urgent executive escalation call to review unresolved blockers and align SLA remediation.";
          urgency = "high";
        } else if (overdueCount === 1) {
          playbookName = "Customer Enablement & Milestone Acceleration Review";
          playbookAction =
            "Conduct intermediate enablement workshop to address feature questions and clear open requirements.";
          urgency = "medium";
        }

        let createdTaskId: string | null = null;
        if (args.createActionTask) {
          const task = await prisma.task.create({
            data: {
              businessId: ctx.businessId,
              userId: ctx.userId,
              contactId: contact.id,
              title: `Retention Action: ${playbookName}`,
              description: playbookAction,
              dueDate: new Date(Date.now() + 3 * 86400000),
              priority: urgency === "high" ? "high" : "medium",
              status: "pending",
            },
          });
          createdTaskId = task.id;
        }

        return {
          message: `Recommended retention action: "${playbookName}". Action task created: ${createdTaskId ? "YES" : "NO"}.`,
          data: {
            contactId: contact.id,
            playbookName,
            playbookAction,
            urgency,
            createdTaskId,
          },
          fields: [
            { label: "Contact", value: contact.name },
            { label: "Playbook", value: playbookName },
            { label: "Urgency", value: urgency.toUpperCase() },
            { label: "Task ID", value: createdTaskId || "N/A" },
          ],
        };
      },
    };

    this.tools.set(createOnboardingPlanTool.name, createOnboardingPlanTool);
    this.tools.set(trackOnboardingProgressTool.name, trackOnboardingProgressTool);
    this.tools.set(updateOnboardingMilestoneTool.name, updateOnboardingMilestoneTool);
    this.tools.set(trackCustomerHealthTool.name, trackCustomerHealthTool);
    this.tools.set(identifyPendingIssuesTool.name, identifyPendingIssuesTool);
    this.tools.set(recommendRetentionActionsTool.name, recommendRetentionActionsTool);
  }

  /**
   * Stage 9.13: Registers AI Revenue Intelligence and Decision-Support Tools
   */
  private registerRevenueIntelligenceTools() {
    // 1. analyze_revenue_performance
    const analyzeRevenuePerformanceTool: AgentToolDef<{
      timeframe?: "daily" | "weekly" | "monthly" | "all";
    }> = {
      name: "analyze_revenue_performance",
      description:
        "Analyzes actual collected revenue from verified payments, invoiced revenue, collection efficiency, historical daily run-rate, and linear revenue forecast without fabricating missing data.",
      category: "insights",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        timeframe: z.enum(["daily", "weekly", "monthly", "all"]).optional().default("monthly"),
      }),
      execute: async (ctx, args) => {
        const { prisma } = await import("../../lib/prisma.js");
        const { toMoneyNumber } = await import("../../lib/money.js");
        const timeframe = args.timeframe || "monthly";

        const payments = await prisma.payment.findMany({
          where: { businessId: ctx.businessId },
          orderBy: { paidAt: "asc" },
          select: { id: true, amount: true, paidAt: true, method: true, invoiceId: true, reference: true },
        });

        const invoices = await prisma.invoice.findMany({
          where: { businessId: ctx.businessId },
          select: { id: true, total: true, status: true, issueDate: true, paidAt: true },
        });

        const actualCollectedRevenueInr = Number(
          payments.reduce((sum, p) => sum + toMoneyNumber(p.amount), 0).toFixed(2)
        );
        const totalInvoicedRevenueInr = Number(
          invoices.reduce((sum, inv) => sum + toMoneyNumber(inv.total), 0).toFixed(2)
        );
        const uncollectedOutstandingInr = Math.max(
          0,
          Number((totalInvoicedRevenueInr - actualCollectedRevenueInr).toFixed(2))
        );
        const collectionRatePercent =
          totalInvoicedRevenueInr > 0
            ? Number(((actualCollectedRevenueInr / totalInvoicedRevenueInr) * 100).toFixed(2))
            : 100;

        const now = ctx.now || new Date();
        const daysSpan =
          payments.length > 0
            ? Math.max(
                1,
                Math.round(
                  (now.getTime() - new Date(payments[0].paidAt).getTime()) / (1000 * 60 * 60 * 24)
                )
              )
            : 30;
        const historicalDailyRunRateInr = Number((actualCollectedRevenueInr / daysSpan).toFixed(2));
        const forecastMonthlyRevenueInr = Number((historicalDailyRunRateInr * 30).toFixed(2));

        const breakdown: Array<{ period: string; verifiedPaymentCount: number; collectedInr: number }> = [];
        if (timeframe === "daily") {
          for (let d = 6; d >= 0; d--) {
            const dayStart = new Date(now.getTime() - d * 86400000);
            dayStart.setHours(0, 0, 0, 0);
            const dayEnd = new Date(dayStart.getTime() + 86400000);
            const dayPayments = payments.filter((p) => {
              const t = new Date(p.paidAt).getTime();
              return t >= dayStart.getTime() && t < dayEnd.getTime();
            });
            breakdown.push({
              period: dayStart.toISOString().slice(0, 10),
              verifiedPaymentCount: dayPayments.length,
              collectedInr: Number(
                dayPayments.reduce((s, p) => s + toMoneyNumber(p.amount), 0).toFixed(2)
              ),
            });
          }
        } else if (timeframe === "weekly") {
          for (let w = 3; w >= 0; w--) {
            const wStart = new Date(now.getTime() - (w + 1) * 7 * 86400000);
            const wEnd = new Date(now.getTime() - w * 7 * 86400000);
            const weekPayments = payments.filter((p) => {
              const t = new Date(p.paidAt).getTime();
              return t >= wStart.getTime() && t < wEnd.getTime();
            });
            breakdown.push({
              period: `W-${w === 0 ? "Current" : w + "wk ago"} (${wStart.toISOString().slice(5, 10)} to ${wEnd.toISOString().slice(5, 10)})`,
              verifiedPaymentCount: weekPayments.length,
              collectedInr: Number(
                weekPayments.reduce((s, p) => s + toMoneyNumber(p.amount), 0).toFixed(2)
              ),
            });
          }
        } else {
          for (let m = 5; m >= 0; m--) {
            const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
            const nextD = new Date(now.getFullYear(), now.getMonth() - m + 1, 1);
            const mPayments = payments.filter((p) => {
              const t = new Date(p.paidAt).getTime();
              return t >= d.getTime() && t < nextD.getTime();
            });
            breakdown.push({
              period: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
              verifiedPaymentCount: mPayments.length,
              collectedInr: Number(
                mPayments.reduce((s, p) => s + toMoneyNumber(p.amount), 0).toFixed(2)
              ),
            });
          }
        }

        return {
          message: `Revenue analysis completed: ₹${actualCollectedRevenueInr} verified collected revenue, ₹${totalInvoicedRevenueInr} invoiced (${collectionRatePercent}% collected). Projected monthly run-rate: ₹${forecastMonthlyRevenueInr}.`,
          data: {
            timeframe,
            actualCollectedRevenueInr,
            totalInvoicedRevenueInr,
            uncollectedOutstandingInr,
            collectionRatePercent,
            verifiedPaymentCount: payments.length,
            historicalDailyRunRateInr,
            forecast: {
              isForecast: true,
              actual: false,
              forecastMonthlyRevenueInr,
              basis: "Historical daily run-rate from verified payments extrapolated over 30 days",
              methodology: "linear_historical_run_rate",
            },
            audit: {
              actualCollectedIsVerified: true,
              zeroFabricatedRevenue: true,
              onlyVerifiedPaymentsCounted: true,
            },
            breakdown,
          },
          fields: [
            { label: "Verified Collected", value: `INR ${actualCollectedRevenueInr}` },
            { label: "Total Invoiced", value: `INR ${totalInvoicedRevenueInr}` },
            { label: "Collection Rate", value: `${collectionRatePercent}%` },
            { label: "Monthly Forecast (Run-rate)", value: `INR ${forecastMonthlyRevenueInr} (Projected)` },
          ],
        };
      },
    };

    // 2. analyze_conversion_funnel
    const analyzeConversionFunnelTool: AgentToolDef<{
      startDate?: string;
    }> = {
      name: "analyze_conversion_funnel",
      description:
        "Analyzes end-to-end commercial funnels: Lead-to-Client CRM pipeline conversion and Quotation-to-Payment commercial conversion.",
      category: "insights",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        startDate: z.string().optional(),
      }),
      execute: async (ctx) => {
        const { prisma } = await import("../../lib/prisma.js");
        const { toMoneyNumber } = await import("../../lib/money.js");

        // 1. CRM Funnel
        const contacts = await prisma.contact.findMany({
          where: { businessId: ctx.businessId, deletedAt: null },
          select: { id: true, type: true, status: true },
        });

        const totalContacts = contacts.length;
        const leadsCount = contacts.filter((c) => c.type === "lead").length;
        const clientsCount = contacts.filter((c) => c.type === "client").length;
        const leadToClientConversionRatePercent =
          totalContacts > 0
            ? Number(((clientsCount / totalContacts) * 100).toFixed(2))
            : 0;

        const deals = await prisma.deal.findMany({
          where: { businessId: ctx.businessId },
          select: { id: true, stage: true, value: true },
        });

        const dealsByStage: Record<string, number> = {};
        for (const deal of deals) {
          const st = deal.stage.toLowerCase();
          dealsByStage[st] = (dealsByStage[st] || 0) + 1;
        }

        const wonDealsCount = (dealsByStage["closed_won"] || 0) + (dealsByStage["won"] || 0);
        const lostDealsCount = (dealsByStage["closed_lost"] || 0) + (dealsByStage["lost"] || 0);
        const closedDealsCount = wonDealsCount + lostDealsCount;
        const dealWinRatePercent =
          closedDealsCount > 0
            ? Number(((wonDealsCount / closedDealsCount) * 100).toFixed(2))
            : 0;

        // 2. Commercial Quotation Funnel
        const quotations = await prisma.quotation.findMany({
          where: { businessId: ctx.businessId },
          select: { id: true, effectiveSentRevisionId: true },
        });

        const revisions = await prisma.quotationRevision.findMany({
          where: { businessId: ctx.businessId },
          select: { id: true, state: true },
        });

        const quotationsDrafted = quotations.length;
        const quotationsSent = quotations.filter((q) => q.effectiveSentRevisionId !== null).length;
        const quotationsAccepted = revisions.filter(
          (r) => r.state === "accepted" || r.state === "converted"
        ).length;

        const conversions = await prisma.quotationInvoiceConversion.findMany({
          where: { businessId: ctx.businessId },
          include: {
            invoice: {
              include: { payments: true },
            },
          },
        });

        const quotationsConvertedToInvoice = conversions.length;
        let quotationsFullyPaid = 0;
        for (const conv of conversions) {
          if (conv.invoice) {
            const invTotal = toMoneyNumber(conv.invoice.total);
            const paidSum = conv.invoice.payments.reduce((s, p) => s + toMoneyNumber(p.amount), 0);
            if (conv.invoice.status === "paid" || (invTotal > 0 && paidSum >= invTotal)) {
              quotationsFullyPaid++;
            }
          }
        }

        const quoteDraftToSentPercent =
          quotationsDrafted > 0
            ? Number(((quotationsSent / quotationsDrafted) * 100).toFixed(2))
            : 0;
        const quoteSentToAcceptedPercent =
          quotationsSent > 0
            ? Number(((quotationsAccepted / quotationsSent) * 100).toFixed(2))
            : 0;
        const quoteAcceptedToInvoicePercent =
          quotationsAccepted > 0
            ? Number(((quotationsConvertedToInvoice / quotationsAccepted) * 100).toFixed(2))
            : 0;
        const quoteInvoiceToPaidPercent =
          quotationsConvertedToInvoice > 0
            ? Number(((quotationsFullyPaid / quotationsConvertedToInvoice) * 100).toFixed(2))
            : 0;
        const overallQuotationToPaymentRatePercent =
          quotationsDrafted > 0
            ? Number(((quotationsFullyPaid / quotationsDrafted) * 100).toFixed(2))
            : 0;

        return {
          message: `Conversion funnel analysis completed: Lead-to-Client rate ${leadToClientConversionRatePercent}%, Deal win rate ${dealWinRatePercent}%, Quotation-to-Payment rate ${overallQuotationToPaymentRatePercent}%.`,
          data: {
            crmFunnel: {
              totalContacts,
              leadsCount,
              clientsCount,
              leadToClientConversionRatePercent,
              totalDeals: deals.length,
              wonDealsCount,
              lostDealsCount,
              dealWinRatePercent,
              dealsByStage,
            },
            commercialQuotationFunnel: {
              quotationsDrafted,
              quotationsSent,
              quotationsAccepted,
              quotationsConvertedToInvoice,
              quotationsFullyPaid,
              quoteDraftToSentPercent,
              quoteSentToAcceptedPercent,
              quoteAcceptedToInvoicePercent,
              quoteInvoiceToPaidPercent,
              overallQuotationToPaymentRatePercent,
            },
          },
          fields: [
            {
              label: "Lead-to-Client Rate",
              value: `${leadToClientConversionRatePercent}% (${clientsCount}/${totalContacts})`,
            },
            {
              label: "Deal Win Rate",
              value: `${dealWinRatePercent}% (${wonDealsCount}/${closedDealsCount})`,
            },
            {
              label: "Quote Drafted → Sent",
              value: `${quoteDraftToSentPercent}% (${quotationsSent}/${quotationsDrafted})`,
            },
            {
              label: "Quote Sent → Accepted",
              value: `${quoteSentToAcceptedPercent}% (${quotationsAccepted}/${quotationsSent})`,
            },
            {
              label: "Quote Accepted → Paid",
              value: `${quoteInvoiceToPaidPercent}% (${quotationsFullyPaid}/${quotationsConvertedToInvoice})`,
            },
          ],
        };
      },
    };

    // 3. analyze_sales_team_performance
    const analyzeSalesTeamPerformanceTool: AgentToolDef<{
      userId?: string;
    }> = {
      name: "analyze_sales_team_performance",
      description:
        "Analyzes sales representative and team performance metrics including deals managed, win rates, won value, meetings conducted, and task completion hygiene.",
      category: "insights",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        userId: z.string().optional(),
      }),
      execute: async (ctx, args) => {
        const { prisma } = await import("../../lib/prisma.js");
        const { toMoneyNumber } = await import("../../lib/money.js");

        const deals = await prisma.deal.findMany({
          where: { businessId: ctx.businessId },
          include: { user: { select: { id: true, name: true, email: true } } },
        });

        const tasks = await prisma.task.findMany({
          where: { businessId: ctx.businessId },
          select: { id: true, userId: true, status: true, dueDate: true },
        });

        const meetings = await prisma.meeting.findMany({
          where: { businessId: ctx.businessId },
          select: { id: true, userId: true, title: true, scheduledAt: true },
        });

        const userMap = new Map<string, { id: string; name: string; email: string }>();
        for (const deal of deals) {
          if (deal.user) {
            userMap.set(deal.user.id, {
              id: deal.user.id,
              name: deal.user.name || "Unknown Rep",
              email: deal.user.email || "",
            });
          }
        }
        if (args.userId && !userMap.has(args.userId)) {
          const u = await prisma.user.findUnique({
            where: { id: args.userId },
            select: { id: true, name: true, email: true },
          });
          if (u) {
            userMap.set(u.id, {
              id: u.id,
              name: u.name || "Unknown Rep",
              email: u.email || "",
            });
          }
        }
        if (userMap.size === 0) {
          const u = await prisma.user.findUnique({
            where: { id: ctx.userId },
            select: { id: true, name: true, email: true },
          });
          if (u) {
            userMap.set(u.id, {
              id: u.id,
              name: u.name || "Unknown Rep",
              email: u.email || "",
            });
          }
        }

        const now = ctx.now || new Date();
        const repMetrics: Array<{
          userId: string;
          name: string;
          email: string;
          dealsCount: number;
          dealsWonCount: number;
          dealsLostCount: number;
          winRatePercent: number;
          wonValueInr: number;
          openPipelineValueInr: number;
          demosScheduledCount: number;
          tasksCompletedCount: number;
          tasksOverdueCount: number;
        }> = [];

        for (const [uid, user] of userMap.entries()) {
          if (args.userId && uid !== args.userId) continue;

          const userDeals = deals.filter((d) => d.userId === uid);
          let wonCount = 0;
          let lostCount = 0;
          let wonValue = 0;
          let openValue = 0;

          for (const d of userDeals) {
            const val = toMoneyNumber(d.value);
            const st = d.stage.toLowerCase();
            if (st === "closed_won" || st === "won") {
              wonCount++;
              wonValue += val;
            } else if (st === "closed_lost" || st === "lost") {
              lostCount++;
            } else {
              openValue += val;
            }
          }

          const closed = wonCount + lostCount;
          const winRate = closed > 0 ? Number(((wonCount / closed) * 100).toFixed(2)) : 0;

          const userTasks = tasks.filter((t) => t.userId === uid);
          const completedTasks = userTasks.filter(
            (t) => t.status === "done" || t.status === "completed"
          ).length;
          const overdueTasks = userTasks.filter((t) => {
            const isDone = t.status === "done" || t.status === "completed";
            return !isDone && t.dueDate && new Date(t.dueDate).getTime() < now.getTime();
          }).length;

          const userMeetings = meetings.filter((m) => m.userId === uid);

          repMetrics.push({
            userId: uid,
            name: user.name || "Unknown Rep",
            email: user.email || "",
            dealsCount: userDeals.length,
            dealsWonCount: wonCount,
            dealsLostCount: lostCount,
            winRatePercent: winRate,
            wonValueInr: Number(wonValue.toFixed(2)),
            openPipelineValueInr: Number(openValue.toFixed(2)),
            demosScheduledCount: userMeetings.length,
            tasksCompletedCount: completedTasks,
            tasksOverdueCount: overdueTasks,
          });
        }

        repMetrics.sort((a, b) => b.wonValueInr - a.wonValueInr);
        const topPerformer = repMetrics[0] || null;
        const totalTeamWonValueInr = repMetrics.reduce((s, r) => s + r.wonValueInr, 0);

        return {
          message: `Sales performance analyzed across ${repMetrics.length} representative(s). Total won revenue: ₹${totalTeamWonValueInr}. Top performer: ${topPerformer?.name || "N/A"}.`,
          data: {
            repCount: repMetrics.length,
            totalTeamWonValueInr: Number(totalTeamWonValueInr.toFixed(2)),
            topPerformer: topPerformer
              ? {
                  userId: topPerformer.userId,
                  name: topPerformer.name,
                  wonValueInr: topPerformer.wonValueInr,
                  winRatePercent: topPerformer.winRatePercent,
                }
              : null,
            representatives: repMetrics,
          },
          fields: [
            { label: "Representatives Analyzed", value: String(repMetrics.length) },
            { label: "Total Team Won Value", value: `INR ${totalTeamWonValueInr}` },
            {
              label: "Top Performer",
              value: topPerformer ? `${topPerformer.name} (INR ${topPerformer.wonValueInr})` : "N/A",
            },
          ],
        };
      },
    };

    // 4. analyze_marketing_roi
    const analyzeMarketingRoiTool: AgentToolDef<{
      source?: string;
    }> = {
      name: "analyze_marketing_roi",
      description:
        "Analyzes lead volume, conversion counts, and verified revenue attributed per marketing source from actual CRM records without fabricating missing ad spend or CAC.",
      category: "insights",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        source: z.string().optional(),
      }),
      execute: async (ctx, args) => {
        const { prisma } = await import("../../lib/prisma.js");
        const { toMoneyNumber } = await import("../../lib/money.js");

        const contacts = await prisma.contact.findMany({
          where: { businessId: ctx.businessId, deletedAt: null },
          select: {
            id: true,
            source: true,
            type: true,
            deals: {
              select: { id: true, stage: true, value: true },
            },
          },
        });

        const sourceGroups = new Map<
          string,
          {
            source: string;
            leadsCount: number;
            clientsCount: number;
            dealsCount: number;
            wonDealsCount: number;
            attributedWonRevenueInr: number;
          }
        >();

        for (const c of contacts) {
          const rawSrc = (c.source || "organic/direct").toLowerCase().trim();
          if (args.source && rawSrc !== args.source.toLowerCase().trim()) continue;

          let group = sourceGroups.get(rawSrc);
          if (!group) {
            group = {
              source: rawSrc,
              leadsCount: 0,
              clientsCount: 0,
              dealsCount: 0,
              wonDealsCount: 0,
              attributedWonRevenueInr: 0,
            };
            sourceGroups.set(rawSrc, group);
          }

          if (c.type === "client") group.clientsCount++;
          else group.leadsCount++;

          for (const d of c.deals) {
            group.dealsCount++;
            const st = d.stage.toLowerCase();
            if (st === "closed_won" || st === "won") {
              group.wonDealsCount++;
              group.attributedWonRevenueInr += toMoneyNumber(d.value);
            }
          }
        }

        const sourceList = Array.from(sourceGroups.values()).map((g) => ({
          source: g.source,
          leadsCount: g.leadsCount,
          clientsCount: g.clientsCount,
          totalContacts: g.leadsCount + g.clientsCount,
          conversionRatePercent:
            g.leadsCount + g.clientsCount > 0
              ? Number(((g.clientsCount / (g.leadsCount + g.clientsCount)) * 100).toFixed(2))
              : 0,
          dealsCount: g.dealsCount,
          wonDealsCount: g.wonDealsCount,
          attributedWonRevenueInr: Number(g.attributedWonRevenueInr.toFixed(2)),
          // Strict non-fabrication rule:
          adSpendInr: null,
          cacInr: null,
          dataCompletenessNote:
            "External ad spend data is not integrated. CAC omitted to prevent metric fabrication. Attributed revenue reflects verified CRM records.",
        }));

        sourceList.sort((a, b) => b.attributedWonRevenueInr - a.attributedWonRevenueInr);
        const totalAttributedRevenueInr = Number(
          sourceList.reduce((s, g) => s + g.attributedWonRevenueInr, 0).toFixed(2)
        );

        return {
          message: `Marketing attribution analyzed across ${sourceList.length} channel(s). Total attributed won revenue: ₹${totalAttributedRevenueInr}. Ad spend unconfigured (zero fabrication).`,
          data: {
            channelCount: sourceList.length,
            totalAttributedRevenueInr,
            zeroFabricatedMetrics: true,
            sources: sourceList,
          },
          fields: [
            { label: "Marketing Channels", value: String(sourceList.length) },
            { label: "Attributed Revenue", value: `INR ${totalAttributedRevenueInr}` },
            { label: "Data Integrity", value: "Verified CRM Records Only (CAC Omitted)" },
          ],
        };
      },
    };

    // 5. analyze_churn_and_retention
    const analyzeChurnAndRetentionTool: AgentToolDef<{
      thresholdDaysInactive?: number;
    }> = {
      name: "analyze_churn_and_retention",
      description:
        "Analyzes customer retention rates, churn trends, and detects at-risk accounts based on communication gaps, overdue tasks, and engagement inactivity.",
      category: "insights",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        thresholdDaysInactive: z.number().optional().default(30),
      }),
      execute: async (ctx, args) => {
        const { prisma } = await import("../../lib/prisma.js");
        const thresholdDays = args.thresholdDaysInactive || 30;
        const now = ctx.now || new Date();
        const cutoffDate = new Date(now.getTime() - thresholdDays * 86400000);

        const clients = await prisma.contact.findMany({
          where: { businessId: ctx.businessId, deletedAt: null, type: "client" },
          include: {
            tasks: {
              where: {
                status: { notIn: ["done", "completed"] },
                dueDate: { lt: now },
              },
              select: { id: true, title: true, priority: true, dueDate: true },
            },
          },
        });

        const totalClients = clients.length;
        let activeClients = 0;
        let churnedClients = 0;
        const atRiskList: Array<{
          id: string;
          name: string;
          status: string;
          lastContactedAt: string | null;
          overdueTaskCount: number;
          riskTier: "HIGH" | "MEDIUM";
          riskReasons: string[];
        }> = [];

        for (const c of clients) {
          const st = (c.status || "active").toLowerCase();
          const isChurned = st === "churned" || st === "inactive" || st === "lost";
          if (isChurned) {
            churnedClients++;
            continue;
          }
          activeClients++;

          const riskReasons: string[] = [];
          if (!c.lastContactedAt || new Date(c.lastContactedAt).getTime() < cutoffDate.getTime()) {
            riskReasons.push(`No touchpoint recorded in over ${thresholdDays} days`);
          }
          if (c.tasks.length > 0) {
            riskReasons.push(`${c.tasks.length} overdue task(s) on account`);
          }

          if (riskReasons.length > 0) {
            const hasUrgentTask = c.tasks.some((t) => t.priority === "urgent" || t.priority === "high");
            const riskTier = hasUrgentTask || riskReasons.length > 1 ? "HIGH" : "MEDIUM";
            atRiskList.push({
              id: c.id,
              name: c.name,
              status: c.status,
              lastContactedAt: c.lastContactedAt ? c.lastContactedAt.toISOString() : null,
              overdueTaskCount: c.tasks.length,
              riskTier,
              riskReasons,
            });
          }
        }

        const retentionRatePercent =
          totalClients > 0 ? Number(((activeClients / totalClients) * 100).toFixed(2)) : 100;
        const churnRatePercent =
          totalClients > 0 ? Number(((churnedClients / totalClients) * 100).toFixed(2)) : 0;

        return {
          message: `Churn & retention analysis completed: ${activeClients} active clients (${retentionRatePercent}% retention rate), ${churnedClients} churned (${churnRatePercent}% churn rate), ${atRiskList.length} account(s) at risk.`,
          data: {
            totalClients,
            activeClients,
            churnedClients,
            retentionRatePercent,
            churnRatePercent,
            atRiskAccountCount: atRiskList.length,
            atRiskAccounts: atRiskList,
          },
          fields: [
            { label: "Active Clients", value: String(activeClients) },
            { label: "Retention Rate", value: `${retentionRatePercent}%` },
            { label: "Churn Rate", value: `${churnRatePercent}%` },
            { label: "Accounts at Risk", value: String(atRiskList.length) },
          ],
        };
      },
    };

    // 6. detect_business_bottlenecks
    const detectBusinessBottlenecksTool: AgentToolDef<{
      staleDaysThreshold?: number;
    }> = {
      name: "detect_business_bottlenecks",
      description:
        "Identifies critical commercial bottlenecks, stalled deals in negotiation/proposal, unaccepted quotations, high-intent lead follow-up gaps, and overdue tasks.",
      category: "insights",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        staleDaysThreshold: z.number().optional().default(7),
      }),
      execute: async (ctx, args) => {
        const { prisma } = await import("../../lib/prisma.js");
        const { toMoneyNumber } = await import("../../lib/money.js");
        const thresholdDays = args.staleDaysThreshold || 7;
        const now = ctx.now || new Date();
        const staleCutoff = new Date(now.getTime() - thresholdDays * 86400000);

        // 1. Stale Deals in proposal or negotiation
        const staleDeals = await prisma.deal.findMany({
          where: {
            businessId: ctx.businessId,
            stage: { in: ["proposal", "negotiation", "qualified"] },
            updatedAt: { lt: staleCutoff },
          },
          select: { id: true, title: true, stage: true, value: true, updatedAt: true },
        });

        let staleDealsValueInr = 0;
        for (const d of staleDeals) {
          staleDealsValueInr += toMoneyNumber(d.value);
        }

        // 2. Stale Quotations sent but not accepted
        const staleQuotations = await prisma.quotationRevision.findMany({
          where: {
            businessId: ctx.businessId,
            state: { in: ["sent", "pending_approval"] },
            updatedAt: { lt: staleCutoff },
          },
          select: { id: true, state: true, updatedAt: true },
        });

        // 3. Stalled High-Intent Leads
        const stalledHighIntentLeads = await prisma.contact.findMany({
          where: {
            businessId: ctx.businessId,
            deletedAt: null,
            type: "lead",
            aiScore: { gte: 85 },
            OR: [{ lastContactedAt: null }, { lastContactedAt: { lt: staleCutoff } }],
            NOT: { status: { in: ["won", "lost", "closed_won", "closed_lost", "inactive"] } },
          },
          select: { id: true, name: true, aiScore: true, assignedTo: true, lastContactedAt: true },
        });

        // 4. Overdue Critical Tasks
        const overdueTasks = await prisma.task.findMany({
          where: {
            businessId: ctx.businessId,
            status: { notIn: ["done", "completed"] },
            dueDate: { lt: now },
            priority: { in: ["high", "urgent"] },
          },
          select: { id: true, title: true, priority: true, dueDate: true, userId: true },
        });

        const totalValueAtRiskInr = Number(staleDealsValueInr.toFixed(2));

        const bottlenecks = [
          {
            type: "STALE_DEALS",
            count: staleDeals.length,
            valueAtRiskInr: Number(staleDealsValueInr.toFixed(2)),
            severity: staleDeals.length > 0 ? "HIGH" : "LOW",
            remediation: "Trigger AI Sales re-engagement follow-up sequence on dormant negotiation deals.",
          },
          {
            type: "STALE_QUOTATIONS",
            count: staleQuotations.length,
            severity: staleQuotations.length > 0 ? "HIGH" : "LOW",
            remediation:
              "Dispatch quotation review reminder or initiate commercial negotiation objection triage.",
          },
          {
            type: "STALLED_HIGH_INTENT_LEADS",
            count: stalledHighIntentLeads.length,
            severity: stalledHighIntentLeads.length > 0 ? "CRITICAL" : "LOW",
            remediation: "Immediate routing and speed-to-lead notification to assigned sales executive.",
          },
          {
            type: "OVERDUE_HIGH_PRIORITY_TASKS",
            count: overdueTasks.length,
            severity: overdueTasks.length > 0 ? "MEDIUM" : "LOW",
            remediation: "Re-assign or escalate pending operational and customer milestones.",
          },
        ];

        return {
          message: `Detected ${staleDeals.length} stale deal(s) (₹${totalValueAtRiskInr} at risk), ${staleQuotations.length} stale quotation(s), ${stalledHighIntentLeads.length} high-intent lead gap(s), and ${overdueTasks.length} overdue high-priority task(s).`,
          data: {
            thresholdDays,
            totalValueAtRiskInr,
            staleDealCount: staleDeals.length,
            staleQuotationCount: staleQuotations.length,
            stalledHighIntentLeadCount: stalledHighIntentLeads.length,
            overdueTaskCount: overdueTasks.length,
            bottlenecks,
          },
          fields: [
            { label: "Value at Risk", value: `INR ${totalValueAtRiskInr}` },
            { label: "Stale Deals", value: String(staleDeals.length) },
            { label: "Stale Quotes", value: String(staleQuotations.length) },
            { label: "Stalled High-Intent Leads", value: String(stalledHighIntentLeads.length) },
          ],
        };
      },
    };

    // 7. dispatch_revenue_intelligence_brief
    const dispatchRevenueIntelligenceBriefTool: AgentToolDef<any> = {
      name: "dispatch_revenue_intelligence_brief",
      description:
        "Dispatches a structured revenue intelligence executive brief to leadership and AI CRO, with optional non-financial recommendation task creation.",
      category: "insights",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        title: z.string().optional().default("Autonomous Revenue Intelligence Executive Brief"),
        executiveSummary: z.string(),
        keyInsights: z.array(z.string()),
        recommendations: z.array(
          z.object({
            category: z.string(),
            title: z.string(),
            rationale: z.string(),
            priority: z.enum(["low", "medium", "high"]),
            suggestedAction: z.string(),
          })
        ),
        createRecommendationTasks: z.boolean().optional().default(false),
        targetUserId: z.string().optional(),
      }),
      execute: async (ctx, args) => {
        const { prisma } = await import("../../lib/prisma.js");
        const title = args.title || "Autonomous Revenue Intelligence Executive Brief";
        const createdTaskIds: string[] = [];

        if (args.createRecommendationTasks && args.recommendations.length > 0) {
          const assignTo = args.targetUserId || ctx.userId;
          for (const rec of args.recommendations) {
            const task = await prisma.task.create({
              data: {
                businessId: ctx.businessId,
                userId: assignTo,
                title: `[AI Intelligence] ${rec.title}`,
                description: `${rec.rationale} | Action: ${rec.suggestedAction}`,
                priority: rec.priority === "high" ? "high" : rec.priority === "low" ? "low" : "medium",
                status: "todo",
                dueDate: new Date(Date.now() + 3 * 86400000),
              },
            });
            createdTaskIds.push(task.id);
          }
        }

        return {
          message: `Dispatched "${title}" with ${args.recommendations.length} recommendation(s). Created ${createdTaskIds.length} actionable advisory task(s).`,
          data: {
            title,
            dispatchedAt: new Date().toISOString(),
            executiveSummary: args.executiveSummary,
            keyInsightsCount: args.keyInsights.length,
            keyInsights: args.keyInsights,
            recommendationCount: args.recommendations.length,
            recommendations: args.recommendations,
            tasksCreated: createdTaskIds.length > 0,
            createdTaskIds,
          },
          fields: [
            { label: "Brief Title", value: title },
            { label: "Insights Identified", value: String(args.keyInsights.length) },
            { label: "Recommendations", value: String(args.recommendations.length) },
            { label: "Tasks Provisioned", value: String(createdTaskIds.length) },
          ],
        };
      },
    };

    this.tools.set(analyzeRevenuePerformanceTool.name, analyzeRevenuePerformanceTool);
    this.tools.set(analyzeConversionFunnelTool.name, analyzeConversionFunnelTool);
    this.tools.set(analyzeSalesTeamPerformanceTool.name, analyzeSalesTeamPerformanceTool);
    this.tools.set(analyzeMarketingRoiTool.name, analyzeMarketingRoiTool);
    this.tools.set(analyzeChurnAndRetentionTool.name, analyzeChurnAndRetentionTool);
    this.tools.set(detectBusinessBottlenecksTool.name, detectBusinessBottlenecksTool);
    this.tools.set(dispatchRevenueIntelligenceBriefTool.name, dispatchRevenueIntelligenceBriefTool as AgentToolDef);
  }

  /**
   * Registers Shared Multilingual Voice Synthesis Tool
   */
  private registerMultilingualVoiceTools() {
    const synthesizeVoiceTool: AgentToolDef = {
      name: "synthesize_multilingual_speech",
      description:
        "Synthesize spoken audio for customer walkthroughs and updates in English, Hindi, or Telugu using the shared Monika Sogam voice",
      category: "comms",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        text: z.string().min(1, "Text is required for speech synthesis"),
        language: z.enum(["en", "hi", "te", "auto"]).optional().default("auto"),
        contactId: z.string().optional(),
        customerContext: z.string().optional(),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { getVoiceService } = await import("../voice/voice.service.js");
        const { MultilingualEngine } = await import("../multilingual/language-engine.service.js");

        let targetLang = args.language;
        if (!targetLang || targetLang === "auto") {
          const detected = MultilingualEngine.detectLanguage(args.text);
          targetLang = detected.detectedLanguage;
        }

        const voiceService = getVoiceService();
        const res = await voiceService.synthesize({
          text: args.text,
          language: targetLang,
        });

        if (args.contactId) {
          await MultilingualEngine.persistCustomerLanguage({
            contactId: args.contactId,
            businessId: ctx.businessId,
            userId: ctx.userId,
            language: targetLang,
          });
        }

        return {
          message: `Speech synthesized in ${String(targetLang).toUpperCase()} (${res.characterCount} characters, ${res.durationMs ?? 0}ms).`,
          data: {
            language: targetLang,
            characterCount: res.characterCount,
            durationMs: res.durationMs,
            voiceId: res.voiceId,
            modelId: res.modelId,
            audioBase64: res.audio.toString("base64"),
            audioContentType: res.contentType,
          },
          fields: [
            { label: "Language", value: String(targetLang).toUpperCase() },
            { label: "Voice", value: "Monika Sogam" },
            { label: "Characters", value: String(res.characterCount) },
          ],
        };
      },
    };

    this.tools.set(synthesizeVoiceTool.name, synthesizeVoiceTool);
  }

  private registerConnectedChannelTools() {
    const listCalendarEventsTool: AgentToolDef = {
      name: "list_calendar_events",
      description: "Read upcoming events from the user's connected Google Calendar (read-only).",
      category: "crm",
      risk: "low",
      isExternalAction: false,
      isFinancialCommitment: false,
      schema: z.object({
        maxResults: z.number().int().min(1).max(25).optional().default(10),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { listGoogleCalendarEvents } = await import("../google-calendar.service.js");
        const res = await listGoogleCalendarEvents(ctx.userId, { maxResults: args.maxResults ?? 10 });
        return {
          message: `Found ${res.events.length} upcoming Google Calendar event(s).`,
          data: { events: res.events },
          fields: [{ label: "Upcoming Events", value: String(res.events.length) }],
        };
      },
    };

    const sendApprovedEmailTool: AgentToolDef = {
      name: "send_approved_email",
      description:
        "Send a real email via configured Hostinger SMTP to a verified tenant contact or recipient. Strictly requires Founder Approval.",
      category: "comms",
      risk: "high",
      isExternalAction: true,
      isFinancialCommitment: false,
      schema: z.object({
        to: z.string().email(),
        subject: z.string().min(1).max(200),
        text: z.string().min(1),
        contactId: z.string().optional(),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");
        const { sendEmail } = await import("../email.service.js");
        if (args.contactId) {
          const contact = await prisma.contact.findFirst({
            where: { id: args.contactId, businessId: ctx.businessId, deletedAt: null },
            select: { id: true },
          });
          if (!contact) throw new Error("Contact not found in active workspace.");
        }
        const res = await sendEmail({
          to: args.to,
          subject: args.subject,
          text: args.text,
        });
        return {
          message: `Email delivered via ${res.mode} to ${args.to}.`,
          data: { to: args.to, subject: args.subject, mode: res.mode, delivered: res.delivered },
          fields: [
            { label: "Recipient", value: args.to },
            { label: "Delivery Mode", value: res.mode },
          ],
        };
      },
    };

    const sendApprovedWhatsAppTool: AgentToolDef = {
      name: "send_approved_whatsapp",
      description:
        "Send a WhatsApp message via Meta Cloud API to a workspace contact. Strictly requires Founder Approval.",
      category: "comms",
      risk: "high",
      isExternalAction: true,
      isFinancialCommitment: false,
      schema: z.object({
        contactId: z.string().min(1),
        to: z.string().min(8),
        body: z.string().min(1).optional(),
        templateName: z.string().optional(),
        templateLanguage: z.string().optional(),
        templateParams: z.array(z.string()).optional(),
      }),
      execute: async (ctx: AgentExecutionContext, args: any): Promise<ExecuteResult> => {
        const { prisma } = await import("../../lib/prisma.js");
        const { sendWhatsAppCloudMessage } = await import("../whatsapp.service.js");
        const contact = await prisma.contact.findFirst({
          where: { id: args.contactId, businessId: ctx.businessId, deletedAt: null },
          select: { id: true, name: true },
        });
        if (!contact) throw new Error("Contact not found in active workspace.");
        const res = await sendWhatsAppCloudMessage({
          userId: ctx.userId,
          contactId: contact.id,
          to: args.to,
          body: args.body,
          templateName: args.templateName,
          templateLanguage: args.templateLanguage,
          templateParams: args.templateParams,
        });
        return {
          message: `WhatsApp message dispatched to ${contact.name} (${args.to}).`,
          data: { contactId: contact.id, to: args.to, result: res },
          fields: [
            { label: "Recipient", value: `${contact.name} (${args.to})` },
            { label: "Channel", value: "WhatsApp Cloud API" },
          ],
        };
      },
    };

    this.tools.set(listCalendarEventsTool.name, listCalendarEventsTool);
    this.tools.set(sendApprovedEmailTool.name, sendApprovedEmailTool);
    this.tools.set(sendApprovedWhatsAppTool.name, sendApprovedWhatsAppTool);
  }

  public getTool(name: string): AgentToolDef | undefined {
    return this.tools.get(name);
  }

  public listToolsForAgent(agentType: string): AgentToolDef[] {
    const manifest = AGENT_MANIFESTS[agentType];
    if (!manifest) return [];
    return manifest.allowedToolNames
      .map((name) => this.tools.get(name))
      .filter((t): t is AgentToolDef => !!t);
  }

  public getAllTools(): AgentToolDef[] {
    return Array.from(this.tools.values());
  }
}
