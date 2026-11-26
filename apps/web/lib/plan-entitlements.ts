/**
 * Plan tiers, feature catalogs, and client-side entitlement checks.
 * Mirrors product packaging — does not change Razorpay / subscription backend.
 */

export type PlanTier = "free" | "trial" | "starter" | "professional" | "enterprise";

export const FREE_TIER_LIMITS = {
  maxUsers: 1,
  maxLeads: 100,
  maxContacts: 100,
  maxPipelines: 1,
  maxPipelineStages: 3,
  maxTasksPerMonth: 50,
  maxProducts: 25,
  storageGb: 1,
  aiCredits: 0,
};

export const STARTER_TIER_LIMITS = {
  maxUsers: 50,
  maxLeads: 1000,
  maxContacts: 1000,
  maxPipelines: 3,
  maxProducts: 500,
  storageGb: 5,
};

export const PROFESSIONAL_TIER_LIMITS = {
  maxUsers: 500,
  maxLeads: 10000,
  maxContacts: -1, // Unlimited
  maxPipelines: -1,
  maxProducts: 10000,
  storageGb: 25,
};

export type FeatureKey =
  | "leads"
  | "clients"
  | "deals"
  | "tasks"
  | "meetings"
  | "dashboard"
  | "reports"
  | "notes"
  | "documents"
  | "media"
  | "team"
  | "profile"
  | "billing"
  | "mentor"
  | "ai_sales"
  | "swot"
  | "marketing"
  | "finance"
  | "integrations"
  | "field_sales"
  | "approvals"
  | "roadmap"
  | "health"
  | "activity"
  | "backups"
  | "white_label"
  | "automation"
  | "security"
  | "dialer"
  | "team_chat"
  | "whatsapp"
  | "erp";

export type BillingCycleFilter = "monthly" | "annual";

/** Marketing feature lists for pricing cards */
export const PLAN_FEATURE_LISTS: Record<
  "starter" | "professional" | "enterprise",
  { label: string; included: boolean }[]
> = {
  starter: [
    { label: "1,000 Leads & 1,000 Contacts", included: true },
    { label: "3 Custom Pipelines", included: true },
    { label: "Tasks, Meetings & Documents", included: true },
    { label: "Basic Dashboard & Reports", included: true },
    { label: "500 Products & 5 GB Storage", included: true },
    { label: "50 Daily AI Actions", included: true },
    { label: "Basic Reminders & Notifications", included: true },
    { label: "Email Support", included: true },
  ],
  professional: [
    { label: "Everything in Starter", included: true },
    { label: "10,000 Leads & Unlimited Contacts", included: true },
    { label: "Unlimited Pipelines & Custom Stages", included: true },
    { label: "Full AI Intelligence Suite (300 Daily AI)", included: true },
    { label: "AI Sales Assistant & Lead Scoring", included: true },
    { label: "AI Proposal & Quotation Generator", included: true },
    { label: "Visual Workflow Automation Engine", included: true },
    { label: "Trigger & Event-based Rules Engine", included: true },
    { label: "WhatsApp Business API & Broadcasts", included: true },
    { label: "Automated WhatsApp Sequences", included: true },
    { label: "Marketing Campaigns & Lead Nurturing", included: true },
    { label: "Finance Dashboard & Profitability", included: true },
    { label: "ERP System (10,000 Inventory Products)", included: true },
    { label: "Custom Reports & Team Analytics", included: true },
    { label: "Field Sales & Location Tracking", included: true },
    { label: "Multi-level Approvals & Workflows", included: true },
    { label: "25 GB Cloud Storage", included: true },
    { label: "Dynamic Team Seats (Up to 500)", included: true },
    { label: "Priority Support", included: true },
  ],
  enterprise: [
    { label: "Everything in Professional", included: true },
    { label: "Custom / Unlimited Leads & Contacts", included: true },
    { label: "White Label CRM & Custom Domain", included: true },
    { label: "Custom Company Branding", included: true },
    { label: "Developer API & Custom Integrations", included: true },
    { label: "Custom Webhooks & Automation", included: true },
    { label: "High Volume AI (5,000+ Daily Actions)", included: true },
    { label: "Enterprise Backup & Restore", included: true },
    { label: "Dedicated Account Manager & 24/7 Support", included: true },
    { label: "Advanced Security & SLA Guarantees", included: true },
  ],
};

/**
 * Display rate card for new subscriptions. Annual is 12 × monthly with no
 * extra discount. Must stay aligned with apps/api/src/services/saas-pricing.ts.
 * Existing subscriptions are not repriced here.
 */
export const GST_RATE = 0.18;
export const SETUP_FEE_INR = 30000;
export const ANNUAL_MONTHS = 12;
export const PER_USER_MONTHLY_INR = { starter: 300, professional: 600 } as const;

export type PlanPricingMeta = {
  defaultUsers: number;
  includedUsers?: number;
  annualListPrice?: number;
  additionalUserMonthly?: number;
  perUserMonthly: number | null;
  badge: string;
};

export const PLAN_PRICING_META: Record<"starter" | "professional" | "enterprise", PlanPricingMeta> =
  {
    starter: {
      defaultUsers: 3,
      perUserMonthly: PER_USER_MONTHLY_INR.starter,
      badge: "Best for Small Teams",
    },
    professional: {
      defaultUsers: 10,
      perUserMonthly: PER_USER_MONTHLY_INR.professional,
      badge: "⭐ Most Popular",
    },
    enterprise: {
      defaultUsers: 0,
      perUserMonthly: null,
      badge: "Best for Large Organizations",
    },
  };

export function perUserUnit(
  tier: "starter" | "professional",
  cycle: "monthly" | "annual"
): number {
  const monthly = PER_USER_MONTHLY_INR[tier];
  return cycle === "annual" ? monthly * ANNUAL_MONTHS : monthly;
}

/** Pre-tax quote for a new subscription. Renewal is priced on the server. */
export function quotePlanDisplay(input: {
  tier: "starter" | "professional";
  cycle: "monthly" | "annual";
  userCount: number;
  setupFeePaid: boolean;
  purpose: string;
  existingPaidSubscription?: boolean;
}): {
  unitPrice: number;
  subscriptionBase: number;
  setupFee: number;
  taxable: number;
  gst: number;
  total: number;
} {
  const users = Math.max(1, Math.floor(input.userCount));
  const unitPrice = perUserUnit(input.tier, input.cycle);
  const subscriptionBase = Math.round(users * unitPrice * 100) / 100;
  const isFirstPurchase =
    !input.setupFeePaid &&
    !input.existingPaidSubscription &&
    (input.purpose === "checkout" || input.purpose === "retry");
  const setupFee = isFirstPurchase ? SETUP_FEE_INR : 0;
  // 18% GST applies ONLY to the subscription amount. Setup fee is added without GST.
  const taxable = subscriptionBase;
  const gst = Math.round(taxable * GST_RATE * 100) / 100;
  const total = Math.round((subscriptionBase + setupFee + gst) * 100) / 100;
  return { unitPrice, subscriptionBase, setupFee, taxable, gst, total };
}

const STARTER_FEATURES: FeatureKey[] = [
  "leads",
  "clients",
  "deals",
  "tasks",
  "meetings",
  "dashboard",
  "reports",
  "notes",
  "documents",
  "media",
  "team",
  "security",
  "profile",
  "billing",
  "health",
  "activity",
  "dialer",
  "team_chat",
  "integrations",
];

const PROFESSIONAL_FEATURES: FeatureKey[] = [
  ...STARTER_FEATURES,
  "mentor",
  "ai_sales",
  "swot",
  "marketing",
  "finance",
  "integrations",
  "field_sales",
  "approvals",
  "roadmap",
  "automation",
  "whatsapp",
  "erp",
];

const ENTERPRISE_FEATURES: FeatureKey[] = [
  ...PROFESSIONAL_FEATURES,
  "backups",
  "white_label",
];

export const FREE_FEATURES: FeatureKey[] = [
  "leads",
  "clients",
  "deals",
  "tasks",
  "meetings",
  "dashboard",
  "reports",
  "notes",
  "team",
  "profile",
  "billing",
  "integrations",
];

/** Trial evaluates Professional-tier product capabilities */
const TIER_FEATURES: Record<PlanTier, FeatureKey[]> = {
  free: FREE_FEATURES,
  trial: PROFESSIONAL_FEATURES,
  starter: STARTER_FEATURES,
  professional: PROFESSIONAL_FEATURES,
  enterprise: ENTERPRISE_FEATURES,
};

/** Human labels for lock modal */
export const FEATURE_LABELS: Record<FeatureKey, string> = {
  leads: "Lead Management",
  clients: "Client & Contact Management",
  deals: "Deal Pipeline",
  tasks: "Tasks & Reminders",
  meetings: "Meetings & Calendaring",
  dashboard: "Executive Dashboard",
  reports: "Advanced Reports & BI",
  notes: "Timeline & Activity Notes",
  documents: "Document Management Hub",
  media: "Media Library (DAM)",
  team: "Team Management",
  security: "Security & Sessions",
  profile: "Business Profile",
  billing: "Billing & Subscriptions",
  mentor: "AI Business Assistant & Mentor",
  ai_sales: "AI Sales Intelligence & Proposal AI",
  swot: "AI SWOT Analysis & Strategy",
  marketing: "Marketing Automation & Lead Nurturing",
  finance: "Finance Dashboard & Profitability",
  integrations: "Integrations & Webhooks",
  field_sales: "Field Sales & Location Tracking",
  approvals: "Multi-level Approvals",
  roadmap: "Growth Roadmap & Targets",
  health: "Business Health Score",
  activity: "Activity Audit Stream",
  backups: "Enterprise Backups & Restore",
  white_label: "White Label CRM & Custom Branding",
  automation: "Visual Workflow Automation Engine",
  dialer: "Cloud Telephony Dialer",
  team_chat: "Internal Team Chat",
  whatsapp: "WhatsApp Business & Communication Automation",
  erp: "ERP System & Inventory Operations",
};

/** Minimum tier required for a feature */
export const FEATURE_MIN_TIER: Partial<Record<FeatureKey, PlanTier>> = {
  mentor: "professional",
  ai_sales: "professional",
  swot: "professional",
  marketing: "professional",
  finance: "professional",
  field_sales: "professional",
  approvals: "professional",
  roadmap: "professional",
  automation: "professional",
  whatsapp: "professional",
  erp: "professional",
  backups: "enterprise",
  white_label: "enterprise",
};

export interface FeatureContextDetail {
  title: string;
  category: "ai" | "automation" | "sales" | "whatsapp" | "marketing" | "erp" | "reports" | "general";
  categoryLabel: string;
  shortDesc: string;
  highlights: string[];
}

export const FEATURE_CONTEXT_DETAILS: Record<FeatureKey, FeatureContextDetail> = {
  mentor: {
    title: "AI Business Assistant & Executive Mentor",
    category: "ai",
    categoryLabel: "AI Intelligence Suite",
    shortDesc: "Strategic guidance, business advisory, and real-time operational insights powered by Massive Mentor AI.",
    highlights: [
      "AI Business Assistant & 24/7 Strategic Advisor",
      "Executive meeting summarizer & action item extraction",
      "Business risk detection and revenue growth recommendations",
      "Configurable AI credits with full usage tracking",
    ],
  },
  ai_sales: {
    title: "AI Sales Intelligence & Deal Assistant",
    category: "ai",
    categoryLabel: "AI Intelligence Suite",
    shortDesc: "End-to-end sales acceleration with predictive lead scoring, AI proposal generation, and objection handling.",
    highlights: [
      "AI Lead Scoring & Predictive Purchase Intent",
      "AI Proposal & Commercial Quotation Generator",
      "AI Sales Call Script & Objection Handling Assistant",
      "AI Next Best Action & Sales Forecast Assistant",
    ],
  },
  automation: {
    title: "Visual Workflow Automation Engine",
    category: "automation",
    categoryLabel: "Automation Engine",
    shortDesc: "Build trigger-based, conditional, and multi-step workflows that run your business operations on autopilot.",
    highlights: [
      "Visual Workflow Builder with If/Else conditional logic",
      "Automatic lead distribution & smart sales rep assignment",
      "Deal stage transition automations & task escalation",
      "Execution audit logs, retry monitoring, and webhook triggers",
    ],
  },
  whatsapp: {
    title: "WhatsApp Business & Communication Automation",
    category: "whatsapp",
    categoryLabel: "WhatsApp Automation",
    shortDesc: "Connect official WhatsApp Business API, launch automated broadcast campaigns, and nurture leads automatically.",
    highlights: [
      "WhatsApp Business API integration with multi-agent inbox",
      "Bulk broadcast campaigns with template management",
      "Automated follow-up messaging triggered by CRM events",
      "Delivery tracking, open rates, and customer consent management",
    ],
  },
  marketing: {
    title: "Marketing Automation & Lead Nurturing",
    category: "marketing",
    categoryLabel: "Marketing Automation",
    shortDesc: "Manage full-funnel marketing campaigns, automated drip sequences, and track real conversion ROI.",
    highlights: [
      "Multi-channel campaign management & segmentation",
      "Automated lead nurturing sequences and email automation",
      "Campaign performance dashboard & conversion tracking",
      "AI Marketing Assistant & creative content generator",
    ],
  },
  finance: {
    title: "Advanced Finance & Profitability Analytics",
    category: "erp",
    categoryLabel: "ERP & Operations",
    shortDesc: "Complete visibility into business revenue, cash flow, expenses, profit margins, and financial reports.",
    highlights: [
      "Real-time revenue, expense, and transaction tracking",
      "Profitability insights by customer, deal, and product",
      "Automated invoice generation and payment status monitoring",
      "Multi-currency support and financial health analytics",
    ],
  },
  erp: {
    title: "ERP & Inventory Operations",
    category: "erp",
    categoryLabel: "ERP & Operations",
    shortDesc: "Track up to 10,000 inventory items, multi-warehouse stock movements, purchase orders, and vendors.",
    highlights: [
      "Catalog management for up to 10,000 inventory products",
      "Multi-warehouse stock tracking & automated low-stock alerts",
      "Purchase orders, goods receipts, and vendor management",
      "Sales orders processing linked directly to CRM deals",
    ],
  },
  reports: {
    title: "Advanced Reports & Business Intelligence",
    category: "reports",
    categoryLabel: "Advanced Reports",
    shortDesc: "Deep sales analytics, team performance dashboards, deal pipeline reports, and AI report summaries.",
    highlights: [
      "Custom drag-and-drop report builder with CSV/Excel exports",
      "Sales rep conversion rates, lost deal analysis & quota tracking",
      "AI-powered report summaries and executive trend analysis",
      "Custom KPIs and business performance insights",
    ],
  },
  swot: {
    title: "AI SWOT Analysis & Strategic Planning",
    category: "ai",
    categoryLabel: "AI Intelligence Suite",
    shortDesc: "Automated analysis of Strengths, Weaknesses, Opportunities, and Threats for deals and business strategy.",
    highlights: [
      "AI-generated SWOT matrices for major deals and competitors",
      "Actionable strategic risk mitigation recommendations",
      "Exportable strategic dossiers for leadership review",
    ],
  },
  roadmap: {
    title: "Growth Roadmap & Goal Tracking",
    category: "reports",
    categoryLabel: "Advanced Reports",
    shortDesc: "Set quarterly sales targets, track expansion milestones, and align team efforts toward business goals.",
    highlights: [
      "Quarterly & annual revenue target tracking",
      "Milestone progress monitoring across teams",
      "AI recommendations for closing pipeline gaps",
    ],
  },
  field_sales: {
    title: "Field Sales & Mobile Geo-Tracking",
    category: "sales",
    categoryLabel: "Advanced Sales",
    shortDesc: "Manage on-ground sales teams with GPS check-ins, route planning, and verified client meeting logs.",
    highlights: [
      "GPS location check-in/check-out at client sites",
      "Route optimization and travel expense logging",
      "Live manager visibility into field rep activity",
    ],
  },
  approvals: {
    title: "Multi-Level Approval Workflows",
    category: "automation",
    categoryLabel: "Automation Engine",
    shortDesc: "Ensure governance with automated multi-tier approval chains for discounts, proposals, and expenses.",
    highlights: [
      "Automated routing based on deal size and discount thresholds",
      "Manager email/WhatsApp approval notifications",
      "Full audit trail of approval and rejection decisions",
    ],
  },
  integrations: {
    title: "Integrations & Developer APIs",
    category: "automation",
    categoryLabel: "Automation Engine",
    shortDesc: "Connect external tools via webhooks, REST APIs, and third-party communication channels.",
    highlights: [
      "WhatsApp Business, Cloud Telephony, and Email integrations",
      "Custom webhooks for trigger and action synchronization",
      "Secure API key management and event delivery logs",
    ],
  },
  backups: {
    title: "Enterprise Backups & Restore",
    category: "general",
    categoryLabel: "Enterprise Exclusives",
    shortDesc: "Automated hourly database backups, one-click point-in-time restore, and off-site cloud replication.",
    highlights: [
      "Automated snapshots with cryptographic verification",
      "Point-in-time recovery and emergency sandbox restore",
      "Air-gapped backup storage for compliance",
    ],
  },
  white_label: {
    title: "White Label CRM & Custom Domain",
    category: "general",
    categoryLabel: "Enterprise Exclusives",
    shortDesc: "Deliver Massive Mentor CRM under your own brand, logo, custom domain, and customized theme.",
    highlights: [
      "Custom domain (e.g. crm.yourcompany.com) with automatic SSL",
      "Custom logos, color schemes, and email/WhatsApp sender branding",
      "Zero Massive Mentor branding in user-facing portals",
    ],
  },
  leads: {
    title: "Lead Management & Capture",
    category: "sales",
    categoryLabel: "Sales & CRM",
    shortDesc: "Capture, qualify, and distribute leads across all inbound channels with zero leakage.",
    highlights: [
      "Up to 10,000 leads on Professional (100 on Free, 1,000 on Starter)",
      "Smart lead distribution and round-robin assignment",
      "Activity timeline with notes, calls, and email history",
    ],
  },
  clients: {
    title: "Client & Contact Management",
    category: "sales",
    categoryLabel: "Sales & CRM",
    shortDesc: "360° client directory with unlimited contacts on the Professional plan.",
    highlights: [
      "Unlimited contacts on Professional (100 on Free, 1,000 on Starter)",
      "Complete customer communication and purchase history",
      "Custom contact fields and tagging",
    ],
  },
  deals: {
    title: "Deal Pipeline Management",
    category: "sales",
    categoryLabel: "Sales & CRM",
    shortDesc: "Visual Kanban pipelines with unlimited stages and revenue forecasting.",
    highlights: [
      "Unlimited pipelines and custom stages on Professional (1 on Free, 3 on Starter)",
      "Weighted pipeline values and win/loss probability",
      "Deal stage transition automations",
    ],
  },
  tasks: {
    title: "Tasks & Productivity",
    category: "sales",
    categoryLabel: "Sales & CRM",
    shortDesc: "Collaborative task management with automated due-date reminders.",
    highlights: [
      "Unlimited tasks on Professional (50/mo on Free)",
      "Task assignment with manager escalation for overdue items",
    ],
  },
  meetings: {
    title: "Meetings & Calendaring",
    category: "sales",
    categoryLabel: "Sales & CRM",
    shortDesc: "Schedule client meetings, log meeting notes, and sync with calendar.",
    highlights: ["Integrated scheduler", "Automated client reminders"],
  },
  dashboard: {
    title: "Executive CRM Dashboard",
    category: "sales",
    categoryLabel: "Sales & CRM",
    shortDesc: "Centralized overview of key sales metrics, recent leads, and pending tasks.",
    highlights: ["Real-time revenue metrics", "Quick-action bar for rapid data entry"],
  },
  notes: {
    title: "Activity Notes & History",
    category: "sales",
    categoryLabel: "Sales & CRM",
    shortDesc: "Rich-text notes and interaction timestamps on every lead and deal.",
    highlights: ["Searchable interaction history", "Mention team members"],
  },
  documents: {
    title: "Document Hub & Proposals",
    category: "sales",
    categoryLabel: "Sales & CRM",
    shortDesc: "Store and generate proposals, contracts, invoices, and client files.",
    highlights: ["Cloud document storage", "PDF export with digital signatures"],
  },
  media: {
    title: "Media Library & Digital Assets",
    category: "sales",
    categoryLabel: "Sales & CRM",
    shortDesc: "Centralized repository for product brochures, media assets, and sales collateral.",
    highlights: ["Shared asset library", "25 GB storage on Professional"],
  },
  team: {
    title: "Team Management & Roles",
    category: "general",
    categoryLabel: "Team Management",
    shortDesc: "Add user seats, assign roles (CEO, Manager, Sales Rep), and enforce permissions.",
    highlights: [
      "Up to 500 team seats on Professional (1 on Free, 50 on Starter)",
      "Granular module and record-level permissions",
      "Manager visibility into rep pipelines and tasks",
    ],
  },
  security: {
    title: "Security & Sessions",
    category: "general",
    categoryLabel: "Security",
    shortDesc: "Enterprise-grade authentication, active session monitoring, and audit trails.",
    highlights: ["Session tracking and remote logout", "Role-based access control"],
  },
  profile: {
    title: "Business Profile & Settings",
    category: "general",
    categoryLabel: "Settings",
    shortDesc: "Manage business information, GST details, branding, and timezone.",
    highlights: ["Business profile management", "Tax & invoice configuration"],
  },
  billing: {
    title: "Billing & Subscriptions",
    category: "general",
    categoryLabel: "Billing",
    shortDesc: "Manage subscription plans, user seat counts, GST invoices, and payment receipts.",
    highlights: ["Dynamic seat calculator (₹600/user/mo + 18% GST)", "Instant GST invoice downloads"],
  },
  health: {
    title: "Business Health Score",
    category: "reports",
    categoryLabel: "Advanced Reports",
    shortDesc: "Holistic evaluation of business performance across sales velocity, deal conversion, and team activity.",
    highlights: ["Algorithmic operational score", "Targeted recommendations to improve weak areas"],
  },
  activity: {
    title: "Activity Audit Stream",
    category: "reports",
    categoryLabel: "Advanced Reports",
    shortDesc: "Immutable audit log of all CRM operations, edits, status transitions, and user actions.",
    highlights: ["Real-time team activity feed", "Compliance audit trail"],
  },
  dialer: {
    title: "Cloud Telephony Dialer",
    category: "sales",
    categoryLabel: "Sales & CRM",
    shortDesc: "Click-to-call directly from lead and contact profiles with automated call logging.",
    highlights: ["One-click dialing from CRM", "Call duration & notes logging"],
  },
  team_chat: {
    title: "Internal Team Chat",
    category: "general",
    categoryLabel: "Collaboration",
    shortDesc: "Real-time communication channels for sales teams to collaborate on active deals.",
    highlights: ["Deal-specific discussion channels", "Direct messaging between reps"],
  },
};

/** Route → feature key for nav / page guards */
export const ROUTE_FEATURE: Record<string, FeatureKey> = {
  "/dashboard": "dashboard",
  "/dashboard/leads": "leads",
  "/dashboard/clients": "clients",
  "/dashboard/deals": "deals",
  "/dashboard/tasks": "tasks",
  "/dashboard/meetings": "meetings",
  "/dashboard/notes": "notes",
  "/dashboard/documents": "documents",
  "/dashboard/reports": "reports",
  "/dashboard/team": "team",
  "/dashboard/assignments": "leads",
  "/dashboard/media": "media",
  "/dashboard/security": "security",
  "/dashboard/profile": "profile",
  "/dashboard/billing": "billing",
  "/dashboard/health": "health",
  "/dashboard/activity": "activity",
  "/dashboard/mentor": "mentor",
  "/dashboard/ai-sales": "ai_sales",
  "/dashboard/swot": "swot",
  "/dashboard/marketing": "marketing",
  "/dashboard/finance": "finance",
  "/dashboard/integrations": "integrations",
  "/dashboard/field-sales": "field_sales",
  "/dashboard/approvals": "approvals",
  "/dashboard/roadmap": "roadmap",
  "/dashboard/backups": "backups",
  "/dashboard/dialer": "dialer",
  "/dashboard/team-chat": "team_chat",
  "/dashboard/whatsapp": "whatsapp",
  "/dashboard/erp": "erp",
  "/dashboard/erp/products": "erp",
  "/dashboard/erp/inventory": "erp",
  "/dashboard/erp/warehouses": "erp",
  "/dashboard/erp/vendors": "erp",
  "/dashboard/erp/purchases": "erp",
  "/dashboard/erp/sales-orders": "erp",
  "/dashboard/settings/appearance": "profile",
  "/dashboard/settings/custom-fields": "security",
  "/dashboard/settings/developer": "integrations",
  "/dashboard/settings/telephony/browser-dialer-poc": "dialer",
};

const TIER_RANK: Record<PlanTier, number> = {
  free: 0,
  starter: 1,
  trial: 2, // same rank as professional for entitlement
  professional: 2,
  enterprise: 3,
};

export function resolvePlanTier(
  plan: string | null | undefined,
  isTrial?: boolean
): PlanTier {
  if (plan) {
    const p = plan.toLowerCase();
    if (p === "free" || p === "trial") return "free";
    if (p.includes("enterprise")) return "enterprise";
    if (p.includes("professional") || p.includes("pro_")) return "professional";
    if (p.includes("starter")) return "starter";
  }
  return "free";
}

export function tierMeetsMinimum(current: PlanTier, minimum: PlanTier): boolean {
  // trial ranks as professional for access
  const cur = current === "trial" ? "professional" : current;
  const min = minimum === "trial" ? "professional" : minimum;
  return TIER_RANK[cur] >= TIER_RANK[min];
}

export function canAccessFeature(tier: PlanTier, feature: FeatureKey): boolean {
  const allowed = TIER_FEATURES[tier] || STARTER_FEATURES;
  return allowed.includes(feature);
}

export function minTierForFeature(feature: FeatureKey): PlanTier {
  return FEATURE_MIN_TIER[feature] || "starter";
}

export function requiredPlanName(feature: FeatureKey): string {
  const min = minTierForFeature(feature);
  if (min === "enterprise") return "Enterprise";
  if (min === "professional") return "Professional";
  return "Starter";
}

/** Package family from plan code/name for card matching */
export function planFamily(
  plan: string | null | undefined
): "starter" | "professional" | "enterprise" | "trial" | "unknown" {
  if (!plan) return "unknown";
  const p = plan.toLowerCase();
  if (p === "trial") return "trial";
  if (p.includes("enterprise")) return "enterprise";
  if (p.includes("professional")) return "professional";
  if (p.includes("starter")) return "starter";
  return "unknown";
}

export function planCycle(
  plan: string | null | undefined,
  billingCycle?: string | null
): BillingCycleFilter | null {
  if (billingCycle === "monthly" || billingCycle === "annual") return billingCycle;
  if (!plan) return null;
  const p = plan.toLowerCase();
  if (p.includes("annual") || p.includes("yearly")) return "annual";
  if (p.includes("monthly")) return "monthly";
  return null;
}

export function sortPlanFamilies<T extends { code: string; name: string }>(
  plans: T[]
): T[] {
  const rank = (code: string, name: string) => {
    const s = `${code} ${name}`.toLowerCase();
    if (s.includes("starter")) return 1;
    if (s.includes("professional")) return 2;
    if (s.includes("enterprise")) return 3;
    return 9;
  };
  return [...plans].sort(
    (a, b) => rank(a.code, a.name) - rank(b.code, b.name) || a.code.localeCompare(b.code)
  );
}

export function displayPlanName(code: string, name: string): string {
  const s = `${code} ${name}`.toLowerCase();
  if (s.includes("enterprise")) return "Enterprise";
  if (s.includes("professional")) return "Professional";
  if (s.includes("starter")) return "Starter";
  return name.replace(/\s*(Monthly|Annual|Yearly)\s*/gi, " ").trim() || name;
}

export function isEnterprisePlan(code: string, name: string): boolean {
  return `${code} ${name}`.toLowerCase().includes("enterprise");
}

export function isProfessionalPlan(code: string, name: string): boolean {
  return `${code} ${name}`.toLowerCase().includes("professional");
}

export function isStarterPlan(code: string, name: string): boolean {
  return `${code} ${name}`.toLowerCase().includes("starter");
}

export const SALES_EMAIL = "team@massivementor.in";
export const SALES_MAILTO = `mailto:${SALES_EMAIL}?subject=${encodeURIComponent(
  "Enterprise CRM inquiry"
)}`;
export const DEMO_MAILTO = `mailto:${SALES_EMAIL}?subject=${encodeURIComponent(
  "Schedule Enterprise Demo — Massive Mentor CRM"
)}&body=${encodeURIComponent(
  "Hi Massive Mentor team,\n\nI'd like to schedule a demo for the Enterprise plan.\n\nCompany:\nUsers needed:\nWhite label: Yes/No\nCustom AI needs:\n\nThanks"
)}`;

/** Feature comparison matrix for pricing table */
export const COMPARISON_ROWS: {
  label: string;
  starter: boolean;
  professional: boolean;
  enterprise: boolean;
}[] = [
  { label: "Leads Management (10k on Pro)", starter: true, professional: true, enterprise: true },
  { label: "Client Directory (Unlimited on Pro)", starter: true, professional: true, enterprise: true },
  { label: "Deal Pipelines (Unlimited on Pro)", starter: true, professional: true, enterprise: true },
  { label: "Tasks, Meetings & Documents", starter: true, professional: true, enterprise: true },
  { label: "Basic Reports & Dashboards", starter: true, professional: true, enterprise: true },
  { label: "Full AI Intelligence Suite (300/day)", starter: false, professional: true, enterprise: true },
  { label: "AI Lead Scoring & Intent Analysis", starter: false, professional: true, enterprise: true },
  { label: "AI Proposal & Quotation Generator", starter: false, professional: true, enterprise: true },
  { label: "Visual Workflow Automation Engine", starter: false, professional: true, enterprise: true },
  { label: "Trigger & Event-based Rules Engine", starter: false, professional: true, enterprise: true },
  { label: "WhatsApp Business API & Broadcasts", starter: false, professional: true, enterprise: true },
  { label: "Automated WhatsApp & Email Follow-ups", starter: false, professional: true, enterprise: true },
  { label: "Marketing Campaigns & Lead Nurturing", starter: false, professional: true, enterprise: true },
  { label: "Finance Dashboard & Profitability", starter: false, professional: true, enterprise: true },
  { label: "ERP Operations (10,000 Products)", starter: false, professional: true, enterprise: true },
  { label: "Custom Reports & BI Analytics", starter: false, professional: true, enterprise: true },
  { label: "Team Sales Performance Dashboard", starter: false, professional: true, enterprise: true },
  { label: "Field Sales & Mobile Geo-Tracking", starter: false, professional: true, enterprise: true },
  { label: "Multi-Level Approval Workflows", starter: false, professional: true, enterprise: true },
  { label: "Cloud Storage (25 GB on Pro)", starter: true, professional: true, enterprise: true },
  { label: "Team Seats (Up to 500 on Pro)", starter: true, professional: true, enterprise: true },
  { label: "Priority Customer Support", starter: false, professional: true, enterprise: true },
  { label: "Developer API & Custom Webhooks", starter: false, professional: false, enterprise: true },
  { label: "White Label CRM & Custom Branding", starter: false, professional: false, enterprise: true },
  { label: "Enterprise Backups & Restore", starter: false, professional: false, enterprise: true },
];
