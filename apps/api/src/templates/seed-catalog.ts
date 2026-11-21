import { buildManifest, type SeedTemplateMeta } from "./build-manifest.js";
import type { IndustryTemplateManifest } from "../types/template-manifest.js";

/**
 * Seed catalog definitions — pure data.
 * Engines must never switch on slug; they only read BusinessConfig.
 */
const SEED_DEFS: SeedTemplateMeta[] = [
  {
    slug: "generic",
    name: "Other / Generic",
    description: "Default business template for any industry",
    category: "general",
  },
  {
    slug: "coaching_institute",
    name: "Coaching Institute",
    description: "Admissions, batches, fees, counsellors",
    category: "education",
    // B2C admissions — Company (college) stays in form/import, not list density
    coreFieldOverrides: [
      { key: "company", showInList: false, showInFilter: false, label: "College / Institute" },
    ],
    extraFields: [
      { key: "parent_name", label: "Parent Name", entity: "contact", type: "text", showInForm: true, showInList: true, order: 10 },
      { key: "course", label: "Course", entity: "contact", type: "text", showInForm: true, showInList: true, showInFilter: true, order: 11 },
      { key: "batch", label: "Batch", entity: "contact", type: "text", showInForm: true, showInList: true, showInFilter: true, order: 12 },
      { key: "fee", label: "Fee", entity: "contact", type: "currency", showInForm: true, showInList: true, order: 13 },
      { key: "counsellor", label: "Counsellor", entity: "contact", type: "text", showInForm: true, showInList: true, order: 14 },
      { key: "district", label: "District", entity: "contact", type: "text", showInForm: true, showInList: true, showInFilter: true, order: 15 },
      { key: "group", label: "Group", entity: "contact", type: "text", showInForm: true, showInFilter: true, order: 16 },
    ],
    extraImportMappings: [
      { sourceHeader: "fathername", fieldKey: "parent_name" },
      { sourceHeader: "father_name", fieldKey: "parent_name" },
      { sourceHeader: "parentname", fieldKey: "parent_name" },
      { sourceHeader: "course", fieldKey: "course" },
      { sourceHeader: "batch", fieldKey: "batch" },
      { sourceHeader: "fee", fieldKey: "fee" },
      { sourceHeader: "counsellor", fieldKey: "counsellor" },
      { sourceHeader: "district", fieldKey: "district" },
      { sourceHeader: "group", fieldKey: "group" },
      { sourceHeader: "collegename", fieldKey: "company" },
    ],
    extraWidgets: [
      {
        key: "admissions",
        type: "metric_count",
        title: "Admissions",
        source: { entity: "contact", filters: [{ field: "type", op: "eq", value: "lead" }], aggregate: "count" },
        layout: { w: 3, h: 1, x: 0, y: 1 },
      },
      {
        key: "todays_followups",
        type: "tasks_due",
        title: "Today's Followups",
        source: { entity: "task", filters: [{ field: "status", op: "neq", value: "done" }], aggregate: "count" },
        layout: { w: 3, h: 1, x: 3, y: 1 },
      },
    ],
    extraAiFeatures: [
      {
        key: "fee_reminder",
        label: "Fee Reminder",
        enabled: true,
        output: "text",
        promptTemplate:
          "Write a polite fee reminder WhatsApp for student {{contactName}} at {{businessName}}. Fee/context: {{customFields}}. Output message only.",
      },
      {
        key: "parent_whatsapp",
        label: "Parent WhatsApp",
        enabled: true,
        output: "text",
        promptTemplate:
          "Write a WhatsApp message to the parent of {{contactName}} for {{businessName}}. Context: {{customFields}} {{description}}. Output message only.",
      },
      {
        key: "admission_prediction",
        label: "Admission Prediction",
        enabled: true,
        output: "json",
        promptTemplate:
          "Predict admission likelihood 0-100 for {{contactName}}. Data: {{customFields}} {{description}}. Return JSON { \"score\": number, \"reason\": string }",
      },
    ],
  },
  {
    slug: "real_estate",
    name: "Real Estate",
    description: "Buyers, budgets, properties, site visits",
    category: "real_estate",
    coreFieldOverrides: [
      { key: "company", showInList: false, showInFilter: false, showInForm: false },
      { key: "email", showInList: false, showInFilter: false },
    ],
    extraFields: [
      { key: "budget", label: "Budget", entity: "contact", type: "currency", showInForm: true, showInList: true, order: 10 },
      { key: "location", label: "Location", entity: "contact", type: "text", showInForm: true, showInList: true, showInFilter: true, order: 11 },
      { key: "property", label: "Property", entity: "contact", type: "text", showInForm: true, showInList: true, order: 12 },
      { key: "bhk", label: "BHK", entity: "contact", type: "select", options: ["1", "2", "3", "4", "5+"], showInForm: true, showInFilter: true, order: 13 },
      { key: "loan_status", label: "Loan Status", entity: "contact", type: "select", options: ["not_applied", "in_process", "approved", "rejected"], showInForm: true, showInFilter: true, order: 14 },
      { key: "site_visit", label: "Site Visit", entity: "contact", type: "date", showInForm: true, showInList: true, order: 15 },
    ],
    extraImportMappings: [
      { sourceHeader: "budget", fieldKey: "budget" },
      { sourceHeader: "location", fieldKey: "location" },
      { sourceHeader: "property", fieldKey: "property" },
      { sourceHeader: "bhk", fieldKey: "bhk" },
      { sourceHeader: "loan_status", fieldKey: "loan_status" },
      { sourceHeader: "site_visit", fieldKey: "site_visit" },
    ],
    extraWidgets: [
      {
        key: "bookings",
        type: "metric_count",
        title: "Bookings",
        source: { entity: "contact", filters: [{ field: "status", op: "eq", value: "won" }], aggregate: "count" },
        layout: { w: 3, h: 1, x: 0, y: 1 },
      },
    ],
    extraAiFeatures: [
      {
        key: "property_recommendation",
        label: "Property Recommendation",
        enabled: true,
        output: "text",
        promptTemplate:
          "Recommend properties for {{contactName}} at {{businessName}}. Preferences: {{customFields}}. Write a short recommendation.",
      },
      {
        key: "loan_followup",
        label: "Loan Follow-up",
        enabled: true,
        output: "text",
        promptTemplate: "Write a loan follow-up message for {{contactName}}. Loan context: {{customFields}}.",
      },
      {
        key: "site_visit_suggestion",
        label: "Site Visit Suggestion",
        enabled: true,
        output: "text",
        promptTemplate: "Suggest a site visit message for {{contactName}}. Context: {{customFields}}.",
      },
    ],
  },
  {
    slug: "hospital",
    name: "Hospital",
    description: "Patients, doctors, appointments",
    category: "healthcare",
    coreFieldOverrides: [
      { key: "company", showInList: false, showInFilter: false, showInForm: false },
      { key: "name", label: "Patient Name" },
    ],
    extraFields: [
      { key: "patient", label: "Patient", entity: "contact", type: "text", coreMap: "name", showInForm: true, showInList: true, order: 1 },
      { key: "doctor", label: "Doctor", entity: "contact", type: "text", showInForm: true, showInList: true, showInFilter: true, order: 10 },
      { key: "appointment", label: "Appointment", entity: "contact", type: "datetime", showInForm: true, showInList: true, order: 11 },
      { key: "diagnosis", label: "Diagnosis", entity: "contact", type: "textarea", showInForm: true, order: 12 },
      { key: "prescription", label: "Prescription", entity: "contact", type: "textarea", showInForm: true, order: 13 },
    ],
    extraImportMappings: [
      { sourceHeader: "patient", fieldKey: "name" },
      { sourceHeader: "doctor", fieldKey: "doctor" },
      { sourceHeader: "appointment", fieldKey: "appointment" },
      { sourceHeader: "diagnosis", fieldKey: "diagnosis" },
    ],
    extraAiFeatures: [
      {
        key: "appointment_reminder",
        label: "Appointment Reminder",
        enabled: true,
        output: "text",
        promptTemplate: "Write an appointment reminder for {{contactName}}. Details: {{customFields}}.",
      },
      {
        key: "medicine_reminder",
        label: "Medicine Reminder",
        enabled: true,
        output: "text",
        promptTemplate: "Write a medicine reminder for {{contactName}}. Prescription context: {{customFields}}.",
      },
      {
        key: "patient_followup",
        label: "Patient Follow-up",
        enabled: true,
        output: "text",
        promptTemplate: "Write a patient follow-up message for {{contactName}}. Context: {{customFields}} {{description}}.",
      },
    ],
  },
  {
    slug: "digital_marketing",
    name: "Digital Marketing Agency",
    description: "Clients, campaigns, proposals, ROI",
    category: "marketing",
    extraFields: [
      { key: "service", label: "Service", entity: "contact", type: "text", showInForm: true, showInList: true, order: 10 },
      { key: "channel", label: "Channel", entity: "contact", type: "select", options: ["seo", "ads", "social", "content", "mixed"], showInForm: true, showInFilter: true, order: 11 },
      { key: "campaign_budget", label: "Campaign Budget", entity: "contact", type: "currency", showInForm: true, order: 12 },
    ],
    extraImportMappings: [
      { sourceHeader: "service", fieldKey: "service" },
      { sourceHeader: "channel", fieldKey: "channel" },
      { sourceHeader: "budget", fieldKey: "campaign_budget" },
    ],
    extraAiFeatures: [
      {
        key: "proposal_generator",
        label: "Proposal Generator",
        enabled: true,
        output: "json",
        promptTemplate:
          "Generate a marketing proposal outline for {{contactName}} at {{businessName}}. Needs: {{customFields}}. Return JSON { \"title\": string, \"sections\": string[] }",
      },
      {
        key: "campaign_suggestions",
        label: "Campaign Suggestions",
        enabled: true,
        output: "json",
        promptTemplate:
          "Suggest 3 campaigns for {{contactName}}. Context: {{customFields}}. Return JSON { \"campaigns\": string[] }",
      },
      {
        key: "roi_forecast",
        label: "ROI Forecast",
        enabled: true,
        output: "json",
        promptTemplate:
          "Forecast ROI for {{contactName}} given {{customFields}}. Return JSON { \"forecast\": string, \"confidence\": number }",
      },
    ],
  },
  {
    slug: "interiors",
    name: "Interior Design / Interiors",
    description: "Leads, projects, quotations, invoices, and client follow-ups for interior designers",
    category: "design",
    modulesOverride: [
      { key: "overview", label: "Dashboard", enabled: true, route: "/dashboard", order: 1 },
      { key: "leads", label: "Leads", enabled: true, route: "/dashboard/leads", order: 2 },
      { key: "clients", label: "Clients", enabled: true, route: "/dashboard/clients", order: 3 },
      { key: "deals", label: "Deals / Projects", enabled: true, route: "/dashboard/deals", order: 4 },
      { key: "tasks", label: "Tasks", enabled: true, route: "/dashboard/tasks", order: 5 },
      { key: "meetings", label: "Calendar", enabled: true, route: "/dashboard/meetings", order: 6 },
      { key: "documents", label: "Quotations / Proposals", enabled: true, route: "/dashboard/documents", order: 7 },
      { key: "finance", label: "Finance", enabled: true, route: "/dashboard/finance", order: 8 },
      { key: "reports", label: "Reports", enabled: true, route: "/dashboard/reports", order: 9 },
      { key: "marketing", label: "Marketing", enabled: true, route: "/dashboard/marketing", order: 10 },
      { key: "whatsapp", label: "WhatsApp", enabled: true, route: "/dashboard/whatsapp", order: 11 },
      { key: "mentor", label: "AI Mentor", enabled: true, route: "/dashboard/mentor", order: 12 },
      { key: "team", label: "Team", enabled: true, route: "/dashboard/team", order: 13 },
      { key: "field_sales", label: "Field Sales", enabled: false, route: "/dashboard/field-sales", order: 20 },
      { key: "integrations", label: "Integrations", enabled: false, route: "/dashboard/integrations", order: 21 },
      { key: "feedback", label: "Feedback", enabled: false, route: "/dashboard/feedback", order: 22 },
    ],
    coreFieldOverrides: [
      { key: "company", label: "Project / Site", showInList: true, showInFilter: true },
    ],
    extraFields: [
      {
        key: "project_type",
        label: "Project Type",
        entity: "contact",
        type: "select",
        options: ["Residential", "Commercial", "Office", "Retail", "Hospitality", "Other"],
        showInForm: true,
        showInList: true,
        showInFilter: true,
        order: 20,
      },
      {
        key: "budget_range",
        label: "Budget Range",
        entity: "contact",
        type: "text",
        showInForm: true,
        showInList: true,
        order: 21,
      },
      {
        key: "site_address",
        label: "Site Address",
        entity: "contact",
        type: "textarea",
        showInForm: true,
        showInList: false,
        order: 22,
      },
    ],
  },
  {
    slug: "service_business",
    name: "Service Business",
    description: "Bookings, service requests, tasks, follow-ups",
    category: "services",
    extraFields: [
      { key: "service_type", label: "Service Requested", entity: "contact", type: "text", showInForm: true, showInList: true, order: 10 },
      { key: "preferred_time", label: "Preferred Time", entity: "contact", type: "text", showInForm: true, showInList: true, order: 11 },
      { key: "service_location", label: "Service Address", entity: "contact", type: "text", showInForm: true, showInList: false, order: 12 },
      { key: "technician", label: "Assigned Staff", entity: "contact", type: "text", showInForm: true, showInList: true, order: 13 },
      { key: "estimated_quote", label: "Quote Amount", entity: "contact", type: "currency", showInForm: true, showInList: true, order: 14 },
    ],
    leadStatuses: [
      { key: "request_received", label: "Request Received", color: "#3B82F6", order: 1 },
      { key: "assessment", label: "Assessment / Quote", color: "#F59E0B", order: 2 },
      { key: "scheduled", label: "Scheduled", color: "#8B5CF6", order: 3 },
      { key: "in_progress", label: "In Progress", color: "#EC4899", order: 4 },
      { key: "completed", label: "Completed", color: "#10B981", order: 5 },
      { key: "cancelled", label: "Cancelled", color: "#6B7280", order: 6 },
    ],
  },
  {
    slug: "sales_distribution",
    name: "Sales & Distribution",
    description: "Wholesale accounts, distributor orders, deliveries, invoices",
    category: "sales",
    extraFields: [
      { key: "dealer_code", label: "Dealer / Account Code", entity: "contact", type: "text", showInForm: true, showInList: true, order: 10 },
      { key: "credit_limit", label: "Credit Limit", entity: "contact", type: "currency", showInForm: true, showInList: true, order: 11 },
      { key: "order_frequency", label: "Order Frequency", entity: "contact", type: "select", options: ["weekly", "monthly", "quarterly"], showInForm: true, order: 12 },
      { key: "territory", label: "Sales Territory", entity: "contact", type: "text", showInForm: true, showInList: true, order: 13 },
    ],
    leadStatuses: [
      { key: "new_inquiry", label: "New Inquiry", color: "#3B82F6", order: 1 },
      { key: "credit_verification", label: "Credit Check", color: "#F59E0B", order: 2 },
      { key: "sample_sent", label: "Sample Dispatched", color: "#8B5CF6", order: 3 },
      { key: "order_placed", label: "Purchase Order", color: "#10B981", order: 4 },
      { key: "dispatched", label: "Dispatched", color: "#06B6D4", order: 5 },
      { key: "payment_settled", label: "Payment Settled", color: "#059669", order: 6 },
    ],
  },
  {
    slug: "retail",
    name: "Retail",
    description: "Customers, walk-ins, purchases, orders",
    category: "retail",
    extraFields: [
      { key: "loyalty_tier", label: "Loyalty Tier", entity: "contact", type: "select", options: ["standard", "silver", "gold", "vip"], showInForm: true, showInList: true, order: 10 },
      { key: "preferred_category", label: "Preferred Category", entity: "contact", type: "text", showInForm: true, showInList: true, order: 11 },
      { key: "store_location", label: "Store Branch", entity: "contact", type: "text", showInForm: true, showInList: true, order: 12 },
      { key: "total_spend", label: "Lifetime Spend", entity: "contact", type: "currency", showInForm: true, showInList: true, order: 13 },
    ],
    leadStatuses: [
      { key: "walk_in", label: "Walk-in / Inquiry", color: "#3B82F6", order: 1 },
      { key: "product_selected", label: "Product Selected", color: "#8B5CF6", order: 2 },
      { key: "quote_given", label: "Quote Given", color: "#F59E0B", order: 3 },
      { key: "billed", label: "Billed / Fulfilled", color: "#10B981", order: 4 },
    ],
  },
  {
    slug: "software_company",
    name: "IT & Software",
    description: "Tech leads, project scope, sprints, contracts",
    category: "technology",
    extraFields: [
      { key: "tech_stack", label: "Tech Stack / Platform", entity: "contact", type: "text", showInForm: true, showInList: true, order: 10 },
      { key: "project_scope", label: "Project Scope", entity: "contact", type: "select", options: ["mvp", "dedicated_team", "fixed_scope", "consulting"], showInForm: true, showInList: true, order: 11 },
      { key: "target_launch", label: "Target Launch Date", entity: "contact", type: "date", showInForm: true, showInList: true, order: 12 },
    ],
    leadStatuses: [
      { key: "inbound", label: "Inbound Lead", color: "#3B82F6", order: 1 },
      { key: "discovery", label: "Technical Discovery", color: "#8B5CF6", order: 2 },
      { key: "proposal", label: "Scope & Proposal", color: "#F59E0B", order: 3 },
      { key: "negotiation", label: "Contract Review", color: "#EC4899", order: 4 },
      { key: "won", label: "Contract Signed", color: "#10B981", order: 5 },
      { key: "lost", label: "Lost", color: "#6B7280", order: 6 },
    ],
  },
  {
    slug: "insurance",
    name: "Finance & Insurance",
    description: "Policies, renewals, coverage, claims",
    category: "finance",
    extraFields: [
      { key: "policy_type", label: "Policy Type", entity: "contact", type: "select", options: ["health", "life", "motor", "general", "investment"], showInForm: true, showInList: true, order: 10 },
      { key: "premium_amount", label: "Annual Premium", entity: "contact", type: "currency", showInForm: true, showInList: true, order: 11 },
      { key: "sum_insured", label: "Sum Insured", entity: "contact", type: "currency", showInForm: true, showInList: true, order: 12 },
      { key: "renewal_due", label: "Renewal Due Date", entity: "contact", type: "date", showInForm: true, showInList: true, order: 13 },
    ],
    leadStatuses: [
      { key: "lead", label: "New Lead", color: "#3B82F6", order: 1 },
      { key: "financial_need", label: "Financial Profiling", color: "#8B5CF6", order: 2 },
      { key: "quote_sent", label: "Illustration Sent", color: "#F59E0B", order: 3 },
      { key: "underwriting", label: "Underwriting / Medical", color: "#EC4899", order: 4 },
      { key: "issued", label: "Policy Issued", color: "#10B981", order: 5 },
    ],
  },
  // Thin clones for catalog completeness (registration industry list)
  { slug: "school", name: "School", description: "Students, classes, admissions", category: "education" },
  { slug: "college", name: "College", description: "Students, courses, admissions", category: "education" },
  { slug: "clinic", name: "Clinic", description: "Patients and appointments", category: "healthcare" },
  { slug: "hotel", name: "Hotel", description: "Guests and bookings", category: "hospitality" },
  { slug: "restaurant", name: "Restaurant", description: "Guests and reservations", category: "hospitality" },
  { slug: "gym", name: "Gym", description: "Members and memberships", category: "fitness" },
  { slug: "salon", name: "Salon", description: "Clients and appointments", category: "beauty" },
  { slug: "finance", name: "Finance", description: "Clients and portfolios", category: "finance" },
  { slug: "manufacturing", name: "Manufacturing", description: "Buyers and orders", category: "manufacturing" },
  { slug: "construction", name: "Construction", description: "Projects and clients", category: "construction" },
  { slug: "education", name: "Education", description: "Students and programs", category: "education" },
  { slug: "travel", name: "Travel", description: "Travelers and packages", category: "travel" },
  { slug: "ngo", name: "NGO", description: "Donors, beneficiaries, programs", category: "nonprofit" },
];

export function getAllSeedManifests(): IndustryTemplateManifest[] {
  return SEED_DEFS.map((def) => buildManifest(def));
}

export function getSeedManifestBySlug(slug: string): IndustryTemplateManifest | undefined {
  return getAllSeedManifests().find((m) => m.slug === slug);
}
