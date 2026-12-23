/**
 * Navigation hierarchy:
 * MAIN MODULE → SUB-MODULE → FEATURE (existing routes only).
 * Organized into 6 clear collapsible groups:
 * CRM, ERP, Marketing, AI & Automations, Reports, Settings.
 */

export type NavMainKey = "crm" | "erp" | "marketing" | "ai-autonomous" | "reports" | "settings";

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
          { id: "crm-clients", label: "Clients", href: "/dashboard/clients" },
          { id: "crm-field-sales", label: "Field Sales", href: "/dashboard/field-sales" },
        ],
      },
      {
        id: "crm-productivity",
        label: "Tasks & Follow-ups",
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
          { id: "crm-team-chat", label: "Team Chat", href: "/dashboard/communication/chat" },
          { id: "crm-dialer", label: "Dialer", href: "/dashboard/dialer" },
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
        label: "ERP Overview",
        directHref: "/dashboard/erp",
        features: [{ id: "erp-dashboard", label: "ERP Dashboard", href: "/dashboard/erp" }],
      },
      {
        id: "erp-sales-ops",
        label: "Quotes & Orders",
        features: [
          { id: "erp-quotations", label: "Quotations", href: "/dashboard/quotations" },
          { id: "erp-sales-orders", label: "Sales Orders", href: "/dashboard/erp/sales-orders" },
          { id: "erp-purchases", label: "Purchase Orders", href: "/dashboard/erp/purchases" },
        ],
      },
      {
        id: "erp-inventory",
        label: "Products & Inventory",
        features: [
          { id: "erp-products", label: "Products & Services", href: "/dashboard/erp/products" },
          { id: "erp-stock", label: "Inventory & Stock", href: "/dashboard/erp/inventory" },
          { id: "erp-warehouses", label: "Warehouses", href: "/dashboard/erp/warehouses" },
        ],
      },
      {
        id: "erp-procurement",
        label: "Suppliers",
        features: [
          { id: "erp-vendors", label: "Vendors", href: "/dashboard/erp/vendors" },
        ],
      },
      {
        id: "erp-finance",
        label: "Finance & Accounting",
        features: [
          { id: "erp-finance-hub", label: "Finance & Accounting", href: "/dashboard/finance" },
          { id: "erp-invoices", label: "Invoices", href: "/dashboard/finance?tab=invoices" },
          { id: "erp-payments", label: "Payments", href: "/dashboard/finance?tab=payments" },
          { id: "erp-expenses", label: "Expenses", href: "/dashboard/finance?tab=expenses" },
          { id: "erp-approvals", label: "Approvals", href: "/dashboard/approvals" },
        ],
      },
    ],
  },
  {
    id: "marketing",
    label: "Marketing",
    subModules: [
      {
        id: "mkt-campaigns",
        label: "Campaigns & Outreach",
        features: [
          { id: "crm-marketing-ai", label: "Marketing AI", href: "/dashboard/marketing" },
          { id: "crm-whatsapp", label: "WhatsApp", href: "/dashboard/whatsapp" },
          { id: "crm-media", label: "Media Library", href: "/dashboard/media" },
        ],
      },
    ],
  },
  {
    id: "ai-autonomous",
    label: "AI & Automations",
    subModules: [
      {
        id: "ai-overview",
        label: "Assistant & Goals",
        features: [
          { id: "ai-command-center", label: "AI Assistant", href: "/dashboard/ai-autonomous" },
          { id: "ai-workflows", label: "Automations", href: "/dashboard/ai-autonomous/workflows" },
          { id: "ai-schedules", label: "Schedules & Reminders", href: "/dashboard/ai-autonomous/schedules" },
          { id: "ai-approvals", label: "Approvals", href: "/dashboard/ai-autonomous/approvals" },
          { id: "ai-live-activity", label: "Live Activity", href: "/dashboard/ai-autonomous/activity" },
          { id: "ai-missions", label: "Goals & Missions", href: "/dashboard/ai-autonomous/missions" },
        ],
      },
      {
        id: "ai-workforce",
        label: "AI Team",
        features: [
          { id: "ai-all-agents", label: "All AI Assistants", href: "/dashboard/ai-autonomous/agents" },
          { id: "ai-agent-teams", label: "AI Teams", href: "/dashboard/ai-autonomous/teams" },
          { id: "ai-communication", label: "Team Updates", href: "/dashboard/ai-autonomous/communication" },
        ],
      },
      {
        id: "ai-execution",
        label: "Run History",
        features: [
          { id: "ai-runs", label: "Active Tasks", href: "/dashboard/ai-autonomous/runs" },
          { id: "ai-history", label: "Execution History", href: "/dashboard/ai-autonomous/history" },
        ],
      },
      {
        id: "ai-configuration",
        label: "Setup & Budget",
        features: [
          { id: "ai-budget", label: "AI Budget & Usage", href: "/dashboard/ai-autonomous/budget" },
          { id: "ai-builder", label: "Assistant Builder", href: "/dashboard/ai-autonomous/builder" },
          { id: "ai-models", label: "AI Models", href: "/dashboard/ai-autonomous/models" },
          { id: "ai-tools", label: "Connected Tools", href: "/dashboard/ai-autonomous/tools" },
          { id: "ai-policies", label: "Safety & Rules", href: "/dashboard/ai-autonomous/policies" },
        ],
      },
    ],
  },
  {
    id: "reports",
    label: "Reports",
    subModules: [
      {
        id: "reports-core",
        label: "Business Reports",
        features: [
          { id: "crm-reports", label: "Reports", href: "/dashboard/reports" },
          { id: "crm-revenue", label: "Revenue", href: "/dashboard/revenue" },
          { id: "ai-analytics", label: "AI Performance", href: "/dashboard/ai-autonomous/analytics" },
          { id: "crm-swot", label: "SWOT Analysis", href: "/dashboard/swot" },
          { id: "crm-roadmap", label: "Growth Roadmap", href: "/dashboard/roadmap" },
          { id: "crm-health", label: "Health Score", href: "/dashboard/health" },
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
        label: "Billing & Plans",
        features: [{ id: "settings-billing", label: "Billing", href: "/dashboard/billing" }],
      },
      {
        id: "settings-platform",
        label: "Integrations & Data",
        features: [
          { id: "settings-integrations", label: "Integrations", href: "/dashboard/integrations" },
          { id: "settings-backups", label: "Backups", href: "/dashboard/backups" },
          { id: "settings-developer", label: "API Access", href: "/dashboard/settings/developer" },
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
