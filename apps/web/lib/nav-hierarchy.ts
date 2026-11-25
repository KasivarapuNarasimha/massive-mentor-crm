/**
 * Approved Stage 2 navigation hierarchy.
 * MAIN MODULE → SUB-MODULE → FEATURE (existing routes only).
 * ABSENT product ideas are intentionally omitted.
 */

export type NavMainKey = "crm" | "erp" | "ai-autonomous" | "settings";

export type NavFeatureDef = {
  id: string;
  label: string;
  /** Existing app route — never invent */
  href: string;
};

export type NavSubModuleDef = {
  id: string;
  label: string;
  features: NavFeatureDef[];
  /**
   * When set, render as a one-click sidebar link (no accordion).
   * `features` still feed Feature Search / catalog.
   */
  directHref?: string;
};

export type NavMainModuleDef = {
  id: NavMainKey;
  label: string;
  subModules: NavSubModuleDef[];
};

export const NAV_HIERARCHY: NavMainModuleDef[] = [
  {
    id: "crm",
    label: "CRM",
    subModules: [
      {
        id: "crm-dashboard",
        label: "Dashboard",
        /** One click → /dashboard (no Overview wrapper) */
        directHref: "/dashboard",
        features: [{ id: "crm-dashboard", label: "Dashboard", href: "/dashboard" }],
      },
      {
        id: "crm-sales",
        label: "Sales & Pipeline",
        features: [
          { id: "crm-leads", label: "Leads", href: "/dashboard/leads" },
          { id: "crm-assignments", label: "Assignments", href: "/dashboard/assignments" },
          { id: "crm-deals", label: "Deals", href: "/dashboard/deals" },
          { id: "crm-quotations", label: "Quotations", href: "/dashboard/quotations" },
          { id: "crm-clients", label: "Clients", href: "/dashboard/clients" },
          { id: "crm-field-sales", label: "Field Sales", href: "/dashboard/field-sales" },
        ],
      },
      {
        id: "crm-productivity",
        label: "Productivity",
        features: [
          { id: "crm-tasks", label: "Tasks", href: "/dashboard/tasks" },
          { id: "crm-meetings", label: "Meetings", href: "/dashboard/meetings" },
          { id: "crm-notes", label: "Notes", href: "/dashboard/notes" },
          { id: "crm-documents", label: "Documents", href: "/dashboard/documents" },
          { id: "crm-activity", label: "Activity", href: "/dashboard/activity" },
        ],
      },
      {
        id: "crm-communication",
        label: "Communication",
        features: [
          { id: "crm-whatsapp", label: "WhatsApp", href: "/dashboard/whatsapp" },
          { id: "crm-team-chat", label: "Team Chat", href: "/dashboard/communication/chat" },
          { id: "crm-dialer", label: "Dialer", href: "/dashboard/dialer" },
          { id: "crm-media", label: "Media Library", href: "/dashboard/media" },
          { id: "crm-integrations", label: "Integrations", href: "/dashboard/integrations" },
        ],
      },
      {
        id: "crm-marketing",
        label: "Marketing",
        features: [
          { id: "crm-marketing-ai", label: "Marketing AI", href: "/dashboard/marketing" },
        ],
      },
      {
        id: "crm-insights",
        label: "Insights",
        features: [
          { id: "crm-revenue", label: "Revenue", href: "/dashboard/revenue" },
          { id: "crm-reports", label: "Reports", href: "/dashboard/reports" },
          { id: "crm-swot", label: "SWOT", href: "/dashboard/swot" },
          { id: "crm-roadmap", label: "Growth Roadmap", href: "/dashboard/roadmap" },
          { id: "crm-health", label: "Health Score", href: "/dashboard/health" },
        ],
      },
    ],
  },
  {
    id: "erp",
    label: "ERP",
    subModules: [
      {
        id: "erp-overview",
        label: "Overview",
        features: [{ id: "erp-dashboard", label: "ERP Dashboard", href: "/dashboard/erp" }],
      },
      {
        id: "erp-finance",
        label: "Finance",
        features: [
          { id: "erp-finance-hub", label: "Finance Hub", href: "/dashboard/finance" },
          { id: "erp-approvals", label: "Approvals", href: "/dashboard/approvals" },
        ],
      },
      {
        id: "erp-sales-ops",
        label: "Sales Operations",
        features: [
          { id: "erp-sales-orders", label: "Sales Orders", href: "/dashboard/erp/sales-orders" },
        ],
      },
      {
        id: "erp-inventory",
        label: "Inventory",
        features: [
          { id: "erp-products", label: "Products", href: "/dashboard/erp/products" },
          { id: "erp-warehouses", label: "Warehouses", href: "/dashboard/erp/warehouses" },
          { id: "erp-stock", label: "Stock & Movements", href: "/dashboard/erp/inventory" },
        ],
      },
      {
        id: "erp-procurement",
        label: "Procurement",
        features: [
          { id: "erp-vendors", label: "Vendors", href: "/dashboard/erp/vendors" },
          { id: "erp-purchases", label: "Purchases", href: "/dashboard/erp/purchases" },
        ],
      },
    ],
  },
  {
    id: "ai-autonomous",
    label: "AI Autonomous",
    subModules: [
      {
        id: "ai-overview",
        label: "Overview",
        features: [
          { id: "ai-command-center", label: "AI Command Center", href: "/dashboard/ai-autonomous" },
          { id: "ai-live-activity", label: "Live Activity", href: "/dashboard/ai-autonomous/activity" },
          { id: "ai-missions", label: "Missions & Goals", href: "/dashboard/ai-autonomous/missions" },
        ],
      },
      {
        id: "ai-workforce",
        label: "AI Workforce",
        features: [
          { id: "ai-all-agents", label: "All Agents", href: "/dashboard/ai-autonomous/agents" },
          { id: "ai-agent-teams", label: "Agent Teams", href: "/dashboard/ai-autonomous/teams" },
          { id: "ai-workflows", label: "Workflows", href: "/dashboard/ai-autonomous/workflows" },
          { id: "ai-communication", label: "Agent Communication", href: "/dashboard/ai-autonomous/communication" },
        ],
      },
      {
        id: "ai-execution",
        label: "Execution",
        features: [
          { id: "ai-runs", label: "Tasks & Runs", href: "/dashboard/ai-autonomous/runs" },
          { id: "ai-approvals", label: "Approvals", href: "/dashboard/ai-autonomous/approvals" },
          { id: "ai-schedules", label: "Schedules & Triggers", href: "/dashboard/ai-autonomous/schedules" },
        ],
      },
      {
        id: "ai-intelligence",
        label: "Intelligence",
        features: [
          { id: "ai-analytics", label: "Performance & Analytics", href: "/dashboard/ai-autonomous/analytics" },
          { id: "ai-budget", label: "AI Budget & Usage", href: "/dashboard/ai-autonomous/budget" },
          { id: "ai-history", label: "Execution History", href: "/dashboard/ai-autonomous/history" },
        ],
      },
      {
        id: "ai-configuration",
        label: "Configuration",
        features: [
          { id: "ai-builder", label: "Agent Builder", href: "/dashboard/ai-autonomous/builder" },
          { id: "ai-models", label: "AI Models & Providers", href: "/dashboard/ai-autonomous/models" },
          { id: "ai-tools", label: "Tools & Integrations", href: "/dashboard/ai-autonomous/tools" },
          { id: "ai-policies", label: "Autonomy & Policies", href: "/dashboard/ai-autonomous/policies" },
        ],
      },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    subModules: [
      {
        id: "settings-account",
        label: "Account",
        features: [
          { id: "settings-profile", label: "Business Profile", href: "/dashboard/profile" },
          { id: "settings-appearance", label: "Appearance", href: "/dashboard/settings/appearance" },
          {
            id: "settings-custom-fields",
            label: "Custom Fields",
            href: "/dashboard/settings/custom-fields",
          },
        ],
      },
      {
        id: "settings-security",
        label: "Security",
        features: [{ id: "settings-security-page", label: "Security", href: "/dashboard/security" }],
      },
      {
        id: "settings-org",
        label: "Organization",
        features: [{ id: "settings-team", label: "Team & Roles", href: "/dashboard/team" }],
      },
      {
        id: "settings-commercial",
        label: "Commercial",
        features: [{ id: "settings-billing", label: "Billing", href: "/dashboard/billing" }],
      },
      {
        id: "settings-platform",
        label: "Platform",
        features: [
          { id: "settings-developer", label: "Developer & API", href: "/dashboard/settings/developer" },
          { id: "settings-integrations", label: "Integrations", href: "/dashboard/integrations" },
          { id: "settings-backups", label: "Backups", href: "/dashboard/backups" },
        ],
      },
    ],
  },
];

/** Find which sub-module contains the active pathname (longest href match). */
export function findActiveSubModuleId(pathname: string): string | null {
  const path = (pathname || "").split("?")[0] || "";
  let best: { id: string; len: number } | null = null;
  for (const main of NAV_HIERARCHY) {
    for (const sub of main.subModules) {
      for (const f of sub.features) {
        const href = f.href.split("?")[0];
        if (path === href || (href !== "/dashboard" && path.startsWith(href + "/"))) {
          if (!best || href.length > best.len) best = { id: sub.id, len: href.length };
        }
        // Exact /dashboard only for CRM Dashboard direct link
        if (href === "/dashboard" && (path === "/dashboard" || path === "/dashboard/")) {
          if (!best || href.length >= (best?.len || 0)) best = { id: sub.id, len: href.length };
        }
      }
      if (sub.directHref) {
        const href = sub.directHref.split("?")[0];
        if (path === href || (href !== "/dashboard" && path.startsWith(href + "/"))) {
          if (!best || href.length > best.len) best = { id: sub.id, len: href.length };
        }
        if (href === "/dashboard" && (path === "/dashboard" || path === "/dashboard/")) {
          if (!best || href.length >= (best?.len || 0)) best = { id: sub.id, len: href.length };
        }
      }
    }
  }
  return best?.id || null;
}

export function flattenHierarchyHrefs(): string[] {
  const out: string[] = [];
  for (const main of NAV_HIERARCHY) {
    for (const sub of main.subModules) {
      for (const f of sub.features) out.push(f.href.split("?")[0]);
    }
  }
  return out;
}
