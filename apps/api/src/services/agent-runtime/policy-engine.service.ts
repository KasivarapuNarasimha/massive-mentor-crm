import crypto from "crypto";
import { prisma } from "../../lib/prisma.js";

export type RiskTier = "TIER_1_LOW" | "TIER_2_MEDIUM" | "TIER_3_DESTRUCTIVE" | "TIER_3_EXTERNAL_COMMS" | "TIER_3_FINANCIAL";

export interface ActionPolicyMeta {
  name: string;
  category: "crm" | "operations" | "finance" | "erp" | "marketing" | "comms" | "insights" | "sandbox";
  riskTier: RiskTier;
  isDestructive: boolean;
  isExternalAction: boolean;
  isFinancialCommitment: boolean;
  requiresStrictApproval: boolean;
}

/**
 * Authoritative Risk & Policy Classification for all 28 registered Phase 1 actions
 * plus sandbox and marketing tools.
 */
export const ACTION_POLICY_CLASSIFICATION: Record<string, ActionPolicyMeta> = {
  analyze_crm_leads_report: {
    name: "analyze_crm_leads_report",
    category: "insights",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  // --- CRM & Directory Actions ---
  search_contacts: {
    name: "search_contacts",
    category: "crm",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  create_lead: {
    name: "create_lead",
    category: "crm",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  create_client: {
    name: "create_client",
    category: "crm",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  update_contact: {
    name: "update_contact",
    category: "crm",
    riskTier: "TIER_2_MEDIUM",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  assign_contact: {
    name: "assign_contact",
    category: "crm",
    riskTier: "TIER_2_MEDIUM",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  delete_contact: {
    name: "delete_contact",
    category: "crm",
    riskTier: "TIER_3_DESTRUCTIVE",
    isDestructive: true,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: true,
  },

  // --- Deals & Pipeline Actions ---
  create_deal: {
    name: "create_deal",
    category: "crm",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  update_deal: {
    name: "update_deal",
    category: "crm",
    riskTier: "TIER_2_MEDIUM",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  change_deal_stage: {
    name: "change_deal_stage",
    category: "crm",
    riskTier: "TIER_2_MEDIUM",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  delete_deal: {
    name: "delete_deal",
    category: "crm",
    riskTier: "TIER_3_DESTRUCTIVE",
    isDestructive: true,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: true,
  },
  list_deals: {
    name: "list_deals",
    category: "crm",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },

  // --- Operations & Tasks Actions ---
  create_task: {
    name: "create_task",
    category: "operations",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  complete_task: {
    name: "complete_task",
    category: "operations",
    riskTier: "TIER_2_MEDIUM",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  delete_task: {
    name: "delete_task",
    category: "operations",
    riskTier: "TIER_3_DESTRUCTIVE",
    isDestructive: true,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: true,
  },
  list_tasks: {
    name: "list_tasks",
    category: "operations",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  create_meeting: {
    name: "create_meeting",
    category: "operations",
    riskTier: "TIER_2_MEDIUM",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  create_note: {
    name: "create_note",
    category: "crm",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },

  // --- Finance Actions ---
  create_invoice: {
    name: "create_invoice",
    category: "finance",
    riskTier: "TIER_3_FINANCIAL",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: true,
    requiresStrictApproval: true,
  },
  list_invoices: {
    name: "list_invoices",
    category: "finance",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  list_overdue_invoices: {
    name: "list_overdue_invoices",
    category: "finance",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  record_payment: {
    name: "record_payment",
    category: "finance",
    riskTier: "TIER_3_FINANCIAL",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: true,
    requiresStrictApproval: true,
  },
  create_expense: {
    name: "create_expense",
    category: "finance",
    riskTier: "TIER_3_FINANCIAL",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: true,
    requiresStrictApproval: true,
  },

  // --- ERP Actions ---
  create_product: {
    name: "create_product",
    category: "erp",
    riskTier: "TIER_2_MEDIUM",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  adjust_stock: {
    name: "adjust_stock",
    category: "erp",
    riskTier: "TIER_2_MEDIUM",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  list_low_stock: {
    name: "list_low_stock",
    category: "erp",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  search_products: {
    name: "search_products",
    category: "erp",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },

  // --- Communications Actions ---
  draft_whatsapp: {
    name: "draft_whatsapp",
    category: "comms",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  synthesize_multilingual_speech: {
    name: "synthesize_multilingual_speech",
    category: "comms",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  draft_revenue_email: {
    name: "draft_revenue_email",
    category: "comms",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  send_revenue_email_mock: {
    name: "send_revenue_email_mock",
    category: "comms",
    riskTier: "TIER_3_EXTERNAL_COMMS",
    isDestructive: false,
    isExternalAction: true,
    isFinancialCommitment: false,
    requiresStrictApproval: true,
  },
  send_approved_email: {
    name: "send_approved_email",
    category: "comms",
    riskTier: "TIER_3_EXTERNAL_COMMS",
    isDestructive: false,
    isExternalAction: true,
    isFinancialCommitment: false,
    requiresStrictApproval: true,
  },
  send_approved_whatsapp: {
    name: "send_approved_whatsapp",
    category: "comms",
    riskTier: "TIER_3_EXTERNAL_COMMS",
    isDestructive: false,
    isExternalAction: true,
    isFinancialCommitment: false,
    requiresStrictApproval: true,
  },
  list_calendar_events: {
    name: "list_calendar_events",
    category: "crm",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  prioritize_revenue_comms: {
    name: "prioritize_revenue_comms",
    category: "crm",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  send_whatsapp_message: {
    name: "send_whatsapp_message",
    category: "comms",
    riskTier: "TIER_3_EXTERNAL_COMMS",
    isDestructive: false,
    isExternalAction: true,
    isFinancialCommitment: false,
    requiresStrictApproval: true,
  },
  send_email: {
    name: "send_email",
    category: "comms",
    riskTier: "TIER_3_EXTERNAL_COMMS",
    isDestructive: false,
    isExternalAction: true,
    isFinancialCommitment: false,
    requiresStrictApproval: true,
  },

  // --- Insights & Marketing Actions ---
  priority_focus_today: {
    name: "priority_focus_today",
    category: "insights",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  get_recent_marketing_content: {
    name: "get_recent_marketing_content",
    category: "marketing",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  generate_marketing_brief: {
    name: "generate_marketing_brief",
    category: "marketing",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },

  // --- Sandbox Simulation ---
  mock_ads_simulate: {
    name: "mock_ads_simulate",
    category: "sandbox",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },

  // --- AI CRO Revenue Workforce Actions ---
  decompose_revenue_target: {
    name: "decompose_revenue_target",
    category: "insights",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  audit_pipeline_velocity: {
    name: "audit_pipeline_velocity",
    category: "insights",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  trigger_speed_to_lead: {
    name: "trigger_speed_to_lead",
    category: "crm",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },

  // --- Phase C Commercial Quotation Actions ---
  draft_quotation: {
    name: "draft_quotation",
    category: "finance",
    riskTier: "TIER_2_MEDIUM",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  request_quotation_approval: {
    name: "request_quotation_approval",
    category: "finance",
    riskTier: "TIER_2_MEDIUM",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: true,
    requiresStrictApproval: true,
  },
  dispatch_quotation_link: {
    name: "dispatch_quotation_link",
    category: "comms",
    riskTier: "TIER_3_EXTERNAL_COMMS",
    isDestructive: false,
    isExternalAction: true,
    isFinancialCommitment: false,
    requiresStrictApproval: true,
  },
  check_quotation_status: {
    name: "check_quotation_status",
    category: "insights",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },

  // --- Stage 9.11 AI Demo Agent Actions ---
  schedule_demo: {
    name: "schedule_demo",
    category: "crm",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  create_demo_reminder: {
    name: "create_demo_reminder",
    category: "operations",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  record_demo_outcome: {
    name: "record_demo_outcome",
    category: "crm",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },

  // --- Stage 9.11 AI Negotiation Agent Actions ---
  log_customer_objection: {
    name: "log_customer_objection",
    category: "crm",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  formulate_negotiation_strategy: {
    name: "formulate_negotiation_strategy",
    category: "insights",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  draft_quotation_revision: {
    name: "draft_quotation_revision",
    category: "finance",
    riskTier: "TIER_2_MEDIUM",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: true,
    requiresStrictApproval: true,
  },

  // --- Stage 9.12 AI Customer Onboarding Agent Actions ---
  create_onboarding_plan: {
    name: "create_onboarding_plan",
    category: "operations",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  track_onboarding_progress: {
    name: "track_onboarding_progress",
    category: "operations",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  update_onboarding_milestone: {
    name: "update_onboarding_milestone",
    category: "operations",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },

  // --- Stage 9.12 AI Customer Success Agent Actions ---
  track_customer_health: {
    name: "track_customer_health",
    category: "insights",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  identify_pending_issues: {
    name: "identify_pending_issues",
    category: "insights",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  recommend_retention_actions: {
    name: "recommend_retention_actions",
    category: "insights",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },

  // --- Stage 9.13 AI Revenue Intelligence Agent Actions ---
  analyze_revenue_performance: {
    name: "analyze_revenue_performance",
    category: "insights",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  analyze_conversion_funnel: {
    name: "analyze_conversion_funnel",
    category: "insights",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  analyze_sales_team_performance: {
    name: "analyze_sales_team_performance",
    category: "insights",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  analyze_marketing_roi: {
    name: "analyze_marketing_roi",
    category: "insights",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  analyze_churn_and_retention: {
    name: "analyze_churn_and_retention",
    category: "insights",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  detect_business_bottlenecks: {
    name: "detect_business_bottlenecks",
    category: "insights",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
  dispatch_revenue_intelligence_brief: {
    name: "dispatch_revenue_intelligence_brief",
    category: "insights",
    riskTier: "TIER_1_LOW",
    isDestructive: false,
    isExternalAction: false,
    isFinancialCommitment: false,
    requiresStrictApproval: false,
  },
};

export interface PolicyEvaluationResult {
  allowed: boolean;
  reason?: string;
  riskTier: RiskTier;
  isApprovalRequired: boolean;
}

export interface PolicyEvaluationParams {
  businessId: string;
  actionName: string;
  proposedCostInr: number;
  payload?: Record<string, unknown>;
  environment?: "production" | "sandbox" | "development";
}

/**
 * Centralized Approval Policy Engine
 * Evaluates whether an action can execute automatically or requires founder approval.
 */
export async function evaluateActionPolicy(
  params: PolicyEvaluationParams
): Promise<PolicyEvaluationResult> {
  const { businessId, actionName, proposedCostInr, payload, environment } = params;

  // 1. Fetch risk metadata
  let meta = ACTION_POLICY_CLASSIFICATION[actionName];
  if (!meta) {
    // Dynamic fallback classification for custom/unregistered tools
    const isDestructive = actionName.includes("delete") || actionName.includes("remove") || actionName.includes("drop");
    const isExternal = actionName.includes("send") || actionName.includes("whatsapp") || actionName.includes("email") || actionName.includes("sms");
    const isFinancial = actionName.includes("invoice") || actionName.includes("payment") || actionName.includes("expense") || actionName.includes("charge") || actionName.includes("quote") || actionName.includes("discount");

    meta = {
      name: actionName,
      category: isExternal ? "comms" : isFinancial ? "finance" : "crm",
      riskTier: isDestructive
        ? "TIER_3_DESTRUCTIVE"
        : isExternal
          ? "TIER_3_EXTERNAL_COMMS"
          : isFinancial
            ? "TIER_3_FINANCIAL"
            : "TIER_2_MEDIUM",
      isDestructive,
      isExternalAction: isExternal,
      isFinancialCommitment: isFinancial,
      requiresStrictApproval: isDestructive || isExternal || isFinancial,
    };
  }

  // 2. Destructive Actions Policy: NEVER auto-approves
  if (meta.isDestructive) {
    return {
      allowed: false,
      reason: `DESTRUCTIVE_ACTION_APPROVAL_REQUIRED: Destructive operation "${actionName}" permanently modifies or removes business data and strictly requires explicit founder authorization.`,
      riskTier: meta.riskTier,
      isApprovalRequired: true,
    };
  }

  // 3. External Outbound Communications: NEVER auto-approves
  if (meta.isExternalAction) {
    return {
      allowed: false,
      reason: `EXTERNAL_COMMS_APPROVAL_REQUIRED: Action "${actionName}" transmits outbound communications to external recipients and strictly requires explicit founder authorization.`,
      riskTier: meta.riskTier,
      isApprovalRequired: true,
    };
  }

  // 4. Financial Commitments & Commercial Action Policy
  // Check explicit discount % in payload: Discounts > 10% strictly require Founder approval
  if (payload) {
    const discountVal = Number((payload as any).discountPercent ?? (payload as any).discount ?? 0);
    if (!isNaN(discountVal) && discountVal > 10) {
      return {
        allowed: false,
        reason: `EXCESSIVE_DISCOUNT_APPROVAL_REQUIRED: Proposed discount of ${discountVal}% exceeds the 10% maximum auto-approval threshold and strictly requires Founder approval.`,
        riskTier: "TIER_3_FINANCIAL",
        isApprovalRequired: true,
      };
    }
  }

  if (meta.isFinancialCommitment) {
    return {
      allowed: false,
      reason: `FINANCIAL_COMMITMENT_APPROVAL_REQUIRED: Action "${actionName}" creates legal or accounting financial liabilities and strictly requires explicit founder authorization.`,
      riskTier: meta.riskTier,
      isApprovalRequired: true,
    };
  }

  // 5. Fetch Workspace Custom Policy Overrides
  // Production baseline ceiling is STRICTLY ₹500.00
  // Higher evaluation (e.g. ₹25,000) can ONLY be evaluated in sandbox mode and cannot alter production
  let ceilingInr = 500.0;
  let requireAllApproval = false;
  let customAllowedTools: string[] | null = null;

  try {
    const policyConfig = await prisma.agentPolicyConfig.findUnique({
      where: { businessId },
    });
    if (policyConfig) {
      const configuredCeiling = Number(policyConfig.autoApproveCeilingInr);
      // If environment is production, enforce hard cap of ₹500 unless explicit Founder override logic is present
      const isSandbox = environment === "sandbox";
      ceilingInr = isSandbox ? configuredCeiling : Math.min(configuredCeiling, 500.0);
      requireAllApproval = policyConfig.requireAllApproval;
      if (Array.isArray(policyConfig.allowedAutoTools)) {
        customAllowedTools = policyConfig.allowedAutoTools as string[];
      }
    }
  } catch {
    // Default safe fallback if table lookup fails
  }

  if (requireAllApproval) {
    return {
      allowed: false,
      reason: `WORKSPACE_POLICY_RESTRICTION: Workspace founder has configured strict mode requiring approval for all autonomous agent actions.`,
      riskTier: meta.riskTier,
      isApprovalRequired: true,
    };
  }

  if (customAllowedTools && !customAllowedTools.includes(actionName)) {
    return {
      allowed: false,
      reason: `TOOL_NOT_IN_WORKSPACE_ALLOWLIST: Action "${actionName}" is not on the workspace's explicit auto-approval allowlist.`,
      riskTier: meta.riskTier,
      isApprovalRequired: true,
    };
  }

  // 6. Proposed Spend Ceiling Check (<= ₹500 default)
  if (proposedCostInr > ceilingInr) {
    return {
      allowed: false,
      reason: `SPEND_CEILING_EXCEEDED: Action proposed spend of ₹${proposedCostInr.toFixed(2)} exceeds the auto-approval threshold of ₹${ceilingInr.toFixed(2)}.`,
      riskTier: meta.riskTier,
      isApprovalRequired: true,
    };
  }

  // 7. Auto-approve only Tier 1 (Low) actions
  if (meta.riskTier !== "TIER_1_LOW") {
    return {
      allowed: false,
      reason: `MEDIUM_RISK_APPROVAL_REQUIRED: Action "${actionName}" carries ${meta.riskTier} risk and requires confirmation.`,
      riskTier: meta.riskTier,
      isApprovalRequired: true,
    };
  }

  return {
    allowed: true,
    riskTier: meta.riskTier,
    isApprovalRequired: false,
  };
}

/**
 * Generates a deterministic provider idempotency key passed to external APIs
 * (e.g. Razorpay X-Razorpay-Idempotency, Meta client_request_id, SmartFlo reference_id).
 */
export function generateProviderIdempotencyKey(params: {
  businessId: string;
  runId: string;
  stepNumber: number;
  leaseGeneration?: number;
}): string {
  const bizPrefix = params.businessId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8);
  const runPrefix = params.runId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 10);
  const gen = params.leaseGeneration ?? 0;
  return `mm-agt-${bizPrefix}-${runPrefix}-s${params.stepNumber}-g${gen}`;
}

/**
 * Computes a deterministic SHA-256 hash of tool argument payloads for cryptographic binding.
 */
export function computePayloadHash(payload: unknown): string {
  const normalized = JSON.stringify(payload ?? {}, Object.keys((payload as object) || {}).sort());
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

/**
 * Evaluates whether an external network failure represents an uncertain outcome
 * requiring quarantine and human reconciliation rather than automatic blind retry.
 */
export function isUncertainExternalOutcome(error: any): boolean {
  if (!error) return false;
  const msg = (error.message || "").toLowerCase();
  const code = (error.code || "").toUpperCase();

  // Network timeouts where request may have reached upstream provider
  if (
    code === "ETIMEDOUT" ||
    code === "ESOCKETTIMEDOUT" ||
    code === "ECONNRESET" ||
    msg.includes("timeout") ||
    msg.includes("timed out")
  ) {
    return true;
  }

  // HTTP 502 Bad Gateway / 504 Gateway Timeout (upstream provider state uncertain)
  if (error.status === 502 || error.status === 504 || msg.includes("502") || msg.includes("504")) {
    return true;
  }

  return false;
}
