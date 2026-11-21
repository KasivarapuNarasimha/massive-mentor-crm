"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { toast } from "sonner";

export interface BusinessCategoryDef {
  key: string;
  name: string;
  icon: string;
  tagline: string;
  description: string;
  modules: string[];
  pipelineStages: string[];
  fields: string[];
}

export const BUSINESS_CATEGORIES: BusinessCategoryDef[] = [
  {
    key: "real_estate",
    name: "Real Estate",
    icon: "🏢",
    tagline: "Properties, buyers, budgets & site visits",
    description: "Tailored for property developers, brokers, and real estate consultants.",
    modules: ["Dashboard", "Leads", "Buyers", "Properties", "Site Visits", "Deals", "Follow-ups", "Tasks", "Team", "Reports"],
    pipelineStages: ["New Enquiry", "Follow-up", "Site Visit Scheduled", "Site Visit Completed", "Negotiation", "Token Paid", "Deal Closed"],
    fields: ["Budget Range", "Preferred Location", "Property Type", "BHK", "Loan Status", "Site Visit Date"],
  },
  {
    key: "digital_marketing",
    name: "Digital Marketing Agency",
    icon: "🚀",
    tagline: "Clients, campaigns, projects & content",
    description: "Designed for performance agencies, SEO shops, and creative studios.",
    modules: ["Dashboard", "Leads", "Clients", "Deals", "Campaigns", "Projects", "Tasks", "Content Planner", "Reports"],
    pipelineStages: ["Discovery Call", "Audit & Proposal", "Pitch Presentation", "Negotiation", "Retainer Signed", "Onboarding"],
    fields: ["Monthly Ad Budget", "Target Channels", "Primary Goal", "Target CPA", "Deliverables"],
  },
  {
    key: "sales_distribution",
    name: "Sales & Distribution",
    icon: "📦",
    tagline: "Wholesale accounts, orders, invoices & deliveries",
    description: "Built for distributors, FMCG traders, and B2B manufacturers.",
    modules: ["Dashboard", "Leads", "Accounts", "Orders", "Invoices", "Deliveries", "Tasks", "Reports"],
    pipelineStages: ["New Inquiry", "Credit Verification", "Sample Sent", "Purchase Order", "Dispatched", "Payment Cleared"],
    fields: ["Dealer Code", "Credit Limit", "Order Frequency", "Sales Territory", "Payment Terms"],
  },
  {
    key: "retail",
    name: "Retail",
    icon: "🛍️",
    tagline: "Customers, walk-ins, purchases & inventory",
    description: "Perfect for showrooms, retail stores, and multi-branch outlets.",
    modules: ["Dashboard", "Customers", "Products", "Sales", "Orders", "Inventory", "Tasks", "Reports"],
    pipelineStages: ["Walk-in / Inquiry", "Product Selected", "Quotation Sent", "Billed / Fulfilled"],
    fields: ["Loyalty Tier", "Preferred Category", "Store Location", "Lifetime Spend"],
  },
  {
    key: "education_coaching",
    name: "Education & Coaching",
    icon: "🎓",
    tagline: "Students, admissions, courses & fee tracking",
    description: "Created for institutes, training academies, and coaching centers.",
    modules: ["Dashboard", "Students", "Admissions", "Courses", "Batches", "Fees", "Follow-ups", "Reports"],
    pipelineStages: ["Inquiry", "Counseling Done", "Demo Class", "Application Submitted", "Fees Pending", "Enrolled"],
    fields: ["Course Interested", "Preferred Batch", "Parent Name", "Academic Background", "Admission Status"],
  },
  {
    key: "finance_insurance",
    name: "Finance & Insurance",
    icon: "🛡️",
    tagline: "Policies, claims, renewals & portfolios",
    description: "Built for insurance advisors, wealth managers, and financial planners.",
    modules: ["Dashboard", "Clients", "Policies", "Claims", "Renewals", "Documents", "Tasks", "Reports"],
    pipelineStages: ["New Lead", "Financial Profiling", "Illustration Sent", "Underwriting / Medical", "Policy Issued", "Renewal Due"],
    fields: ["Policy Type", "Annual Premium", "Sum Insured", "Renewal Date", "Nominee Details"],
  },
  {
    key: "service_business",
    name: "Service Business",
    icon: "🔧",
    tagline: "Bookings, service requests, tasks & technician dispatch",
    description: "For repair agencies, home services, maintenance, and field operations.",
    modules: ["Dashboard", "Leads", "Clients", "Bookings", "Service Requests", "Tasks", "Follow-ups", "Reports"],
    pipelineStages: ["Request Received", "Assessment / Quote", "Scheduled", "In Progress", "Completed", "Invoiced"],
    fields: ["Service Requested", "Preferred Time", "Service Location", "Assigned Staff", "Quote Amount"],
  },
  {
    key: "it_software",
    name: "IT & Software",
    icon: "💻",
    tagline: "Tech leads, sprints, projects & contracts",
    description: "For dev shops, SaaS startups, and IT consulting organizations.",
    modules: ["Dashboard", "Leads", "Clients", "Projects", "Sprints", "Issues", "Contracts", "Reports"],
    pipelineStages: ["Inbound Lead", "Technical Discovery", "Scope & Estimate", "PoC / Demo", "Contract Negotiation", "Closed Won"],
    fields: ["Tech Stack", "Project Scope", "Target Launch Date", "Billing Model", "Contract Term"],
  },
  {
    key: "healthcare",
    name: "Healthcare",
    icon: "🏥",
    tagline: "Patients, appointments, consultations & treatments",
    description: "For clinics, diagnostic centers, and healthcare practitioners.",
    modules: ["Dashboard", "Patients", "Appointments", "Prescriptions", "Treatments", "Billing", "Reports"],
    pipelineStages: ["Appointment Requested", "Confirmed", "Consultation", "Treatment Plan", "Follow-up Scheduled"],
    fields: ["Department", "Doctor Assigned", "Visit Type", "Symptoms", "Next Appointment"],
  },
  {
    key: "generic",
    name: "Other / Generic CRM",
    icon: "⚡",
    tagline: "All-purpose flexible sales pipeline & productivity",
    description: "Standard CRM suitable for any general trade, consulting, or commerce.",
    modules: ["Dashboard", "Leads", "Clients", "Deals", "Tasks", "Meetings", "Notes", "Reports", "Settings"],
    pipelineStages: ["New", "Contacted", "Qualified", "Proposal Sent", "Negotiation", "Won", "Lost"],
    fields: ["Lead Source", "Estimated Value", "Industry", "Priority", "Next Action"],
  },
];

const ONBOARDING_DRAFT_KEY = "massive_mentor_onboarding_draft_v1";

export function BusinessOnboardingWizard() {
  const { user, token } = useAuth();
  const router = useRouter();

  const [step, setStep] = useState<number>(1);
  const [businessName, setBusinessName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [country, setCountry] = useState("IN");
  const [website, setWebsite] = useState("");
  const [businessSize, setBusinessSize] = useState("1-5");
  const [teamSize, setTeamSize] = useState("1-2");
  const [selectedCategoryKey, setSelectedCategoryKey] = useState("real_estate");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Restore draft on mount if user refreshed or resumed
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(ONBOARDING_DRAFT_KEY);
      if (raw) {
        const draft = JSON.parse(raw);
        if (typeof draft.step === "number" && draft.step >= 1 && draft.step <= 5) setStep(draft.step);
        if (draft.businessName) setBusinessName(draft.businessName);
        if (draft.ownerName) setOwnerName(draft.ownerName);
        if (draft.ownerPhone) setOwnerPhone(draft.ownerPhone);
        if (draft.country) setCountry(draft.country);
        if (draft.website) setWebsite(draft.website);
        if (draft.businessSize) setBusinessSize(draft.businessSize);
        if (draft.teamSize) setTeamSize(draft.teamSize);
        if (draft.selectedCategoryKey) setSelectedCategoryKey(draft.selectedCategoryKey);
      }
    } catch {}
  }, []);

  // Persist draft on changes
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(
        ONBOARDING_DRAFT_KEY,
        JSON.stringify({
          step,
          businessName,
          ownerName,
          ownerPhone,
          country,
          website,
          businessSize,
          teamSize,
          selectedCategoryKey,
        })
      );
    } catch {}
  }, [step, businessName, ownerName, ownerPhone, country, website, businessSize, teamSize, selectedCategoryKey]);

  useEffect(() => {
    if (user?.name && !ownerName) setOwnerName(user.name);
    // Fetch current business if exists to pre-populate
    if (token) {
      api.getCurrentBusiness(token).then((res) => {
        if (res.success && res.data?.business?.name) {
          if (res.data.business.name !== "My Business" && !businessName) {
            setBusinessName(res.data.business.name);
          }
        }
      });
    }
  }, [user, token, ownerName, businessName]);

  const selectedCategory =
    BUSINESS_CATEGORIES.find((c) => c.key === selectedCategoryKey) || BUSINESS_CATEGORIES[0];

  const handleFinish = async () => {
    if (!token) {
      toast.error("Please sign in to complete workspace setup");
      router.push("/login");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await api.completeOnboarding(
        {
          businessName: businessName.trim() || `${ownerName || "My"} Business`,
          businessType: selectedCategoryKey,
          ownerName: ownerName.trim() || undefined,
          ownerPhone: ownerPhone.trim() || undefined,
          country,
          website: website.trim() || undefined,
          businessSize,
          teamSize,
        },
        token
      );

      if (res.success) {
        if (typeof window !== "undefined") {
          localStorage.removeItem(ONBOARDING_DRAFT_KEY);
        }
        toast.success("Workspace configured successfully! Welcome aboard.");
        // Redirect to dashboard with tour trigger
        router.push("/dashboard?tour=start");
      } else {
        toast.error(res.error || "Failed to configure workspace");
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Error saving workspace setup");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto bg-card border border-border/80 shadow-2xl shadow-black/5 dark:shadow-none rounded-3xl overflow-hidden transition-all">
      {/* Progress Header */}
      <div className="px-6 sm:px-10 pt-8 pb-6 border-b border-border/60 bg-gradient-to-b from-violet-50/40 dark:from-violet-950/20 to-transparent">
        <div className="flex items-center justify-between text-xs text-muted-foreground font-medium mb-3">
          <span>Step {step} of 5</span>
          <span className="font-semibold text-violet-600 dark:text-violet-400">
            {step === 1 && "Welcome"}
            {step === 2 && "Business Profile"}
            {step === 3 && "Select Business Type"}
            {step === 4 && "Configuration Preview"}
            {step === 5 && "Launch Workspace"}
          </span>
        </div>
        <div className="h-2 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-violet-600 to-indigo-600 transition-all duration-500 ease-out"
            style={{ width: `${(step / 5) * 100}%` }}
          />
        </div>
      </div>

      {/* Step Content */}
      <div className="p-6 sm:p-10">
        {/* STEP 1: Welcome */}
        {step === 1 && (
          <div className="space-y-6 text-center sm:text-left">
            <div className="inline-flex p-3 rounded-2xl bg-violet-100 dark:bg-violet-950/60 text-violet-600 dark:text-violet-300 mb-2">
              <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
              </svg>
            </div>
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                Welcome to Massive Mentor CRM
              </h2>
              <p className="mt-2 text-sm sm:text-base text-muted-foreground leading-relaxed">
                You&apos;ve unlocked the <strong>Free Plan</strong> with full core CRM features, 2 team seats, and 500 leads quota.
                In the next few quick steps, we&apos;ll tailor your navigation, pipeline stages, custom fields, and terminology to match your exact industry.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 text-left">
              <div className="p-4 rounded-2xl border border-border bg-slate-50/50 dark:bg-accent/20">
                <div className="text-lg mb-1">🎯</div>
                <div className="font-semibold text-sm text-foreground">Industry-Specific</div>
                <div className="text-xs text-muted-foreground mt-1">Pre-built pipeline stages and terminology tailored to your operations.</div>
              </div>
              <div className="p-4 rounded-2xl border border-border bg-slate-50/50 dark:bg-accent/20">
                <div className="text-lg mb-1">⚡</div>
                <div className="font-semibold text-sm text-foreground">Zero Code Setup</div>
                <div className="text-xs text-muted-foreground mt-1">Ready out of the box with custom fields and dashboard widgets.</div>
              </div>
              <div className="p-4 rounded-2xl border border-border bg-slate-50/50 dark:bg-accent/20">
                <div className="text-lg mb-1">🔄</div>
                <div className="font-semibold text-sm text-foreground">Fully Flexible</div>
                <div className="text-xs text-muted-foreground mt-1">Adjust modules and stages anytime in your workspace settings.</div>
              </div>
            </div>

            <div className="pt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold text-sm shadow-md shadow-violet-500/20 active:scale-95 transition-all"
              >
                Let&apos;s Get Started →
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: Business Profile */}
        {step === 2 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                Tell us about your business
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                These details will be used for your customer quotations, invoices, and CRM branding.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-foreground mb-1.5">
                  Business / Company Name *
                </label>
                <input
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g. Apex Realty, Horizon Digital, Metro Clinic"
                  className="w-full min-h-11 px-3.5 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground mb-1.5">
                  Owner / Administrator Name
                </label>
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="e.g. Aditya Sharma"
                  className="w-full min-h-11 px-3.5 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground mb-1.5">
                  WhatsApp / Phone Number
                </label>
                <input
                  type="tel"
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full min-h-11 px-3.5 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground mb-1.5">
                  Country
                </label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full min-h-11 px-3 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                >
                  <option value="IN">India (₹ INR)</option>
                  <option value="US">United States ($ USD)</option>
                  <option value="AE">United Arab Emirates (AED)</option>
                  <option value="GB">United Kingdom (£ GBP)</option>
                  <option value="SG">Singapore (SGD)</option>
                  <option value="CA">Canada (CAD)</option>
                  <option value="AU">Australia (AUD)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground mb-1.5">
                  Website (Optional)
                </label>
                <input
                  type="url"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://yourcompany.com"
                  className="w-full min-h-11 px-3.5 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground mb-1.5">
                  Company Size
                </label>
                <select
                  value={businessSize}
                  onChange={(e) => setBusinessSize(e.target.value)}
                  className="w-full min-h-11 px-3 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                >
                  <option value="1-5">1 – 5 Employees</option>
                  <option value="6-20">6 – 20 Employees</option>
                  <option value="21-50">21 – 50 Employees</option>
                  <option value="50+">50+ Employees</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground mb-1.5">
                  Current Sales Team Size
                </label>
                <select
                  value={teamSize}
                  onChange={(e) => setTeamSize(e.target.value)}
                  className="w-full min-h-11 px-3 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                >
                  <option value="1">Just Me (1 user)</option>
                  <option value="2">2 Users (Included in Free Plan)</option>
                  <option value="3-5">3 – 5 Users (Starter Plan)</option>
                  <option value="6-10">6 – 10 Users (Professional Plan)</option>
                  <option value="10+">10+ Users (Enterprise Plan)</option>
                </select>
              </div>
            </div>

            <div className="pt-4 flex justify-between">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-5 py-2.5 rounded-xl border border-border text-foreground font-medium text-sm hover:bg-slate-50 dark:hover:bg-accent/40"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!businessName.trim()) {
                    toast.error("Please enter your business or company name");
                    return;
                  }
                  setStep(3);
                }}
                className="px-6 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold text-sm shadow-md shadow-violet-500/20 active:scale-95 transition-all"
              >
                Next: Select Business Type →
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Select Business Type */}
        {step === 3 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                Select your business type
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Choose the category closest to your business operations. This configures your modules, default pipeline, and custom fields.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[440px] overflow-y-auto pr-1">
              {BUSINESS_CATEGORIES.map((cat) => {
                const isSelected = selectedCategoryKey === cat.key;
                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => setSelectedCategoryKey(cat.key)}
                    className={`p-4 rounded-2xl border text-left transition-all relative ${
                      isSelected
                        ? "border-violet-600 bg-violet-50/70 dark:bg-violet-950/40 shadow-sm ring-1 ring-violet-500"
                        : "border-border hover:border-violet-300 dark:hover:border-violet-800 bg-card hover:bg-slate-50/50 dark:hover:bg-accent/10"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span className="text-2xl shrink-0 p-2 rounded-xl bg-white dark:bg-card border border-border/60 shadow-xs">
                        {cat.icon}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between">
                          <h3 className="font-semibold text-sm text-foreground truncate">
                            {cat.name}
                          </h3>
                          {isSelected && (
                            <span className="w-4 h-4 rounded-full bg-violet-600 text-white flex items-center justify-center text-[10px] shrink-0">
                              ✓
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                          {cat.tagline}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-4 flex justify-between">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-5 py-2.5 rounded-xl border border-border text-foreground font-medium text-sm hover:bg-slate-50 dark:hover:bg-accent/40"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => setStep(4)}
                className="px-6 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold text-sm shadow-md shadow-violet-500/20 active:scale-95 transition-all"
              >
                Review Configuration →
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: Configuration Review */}
        {step === 4 && (
          <div className="space-y-6">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-100 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 text-xs font-semibold mb-2">
                <span>{selectedCategory.icon}</span>
                <span>Configured for: {selectedCategory.name}</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                Here is your customized CRM blueprint
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                We have tailored your modules, pipelines, and terminology based on your industry.
              </p>
            </div>

            {/* Modules summary */}
            <div className="p-4 rounded-2xl border border-border bg-slate-50/50 dark:bg-accent/20 space-y-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Enabled Navigation Modules
              </span>
              <div className="flex flex-wrap gap-1.5">
                {selectedCategory.modules.map((m) => (
                  <span
                    key={m}
                    className="px-2.5 py-1 rounded-lg border border-border/80 bg-white dark:bg-card text-foreground text-xs font-medium"
                  >
                    {m}
                  </span>
                ))}
              </div>
            </div>

            {/* Pipeline stages */}
            <div className="p-4 rounded-2xl border border-border bg-slate-50/50 dark:bg-accent/20 space-y-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Pre-configured Sales Pipeline Stages
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {selectedCategory.pipelineStages.map((stage, idx) => (
                  <div
                    key={stage}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-card border border-border/60 text-xs flex items-center gap-2"
                  >
                    <span className="w-4 h-4 rounded-full bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300 font-bold text-[10px] flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="font-medium text-foreground truncate">{stage}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Custom fields preview */}
            <div className="p-4 rounded-2xl border border-border bg-slate-50/50 dark:bg-accent/20 space-y-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Industry Custom Fields
              </span>
              <p className="text-xs text-muted-foreground">
                Includes specialized tracking for:{" "}
                <span className="text-foreground font-medium">
                  {selectedCategory.fields.join(", ")}
                </span>
              </p>
            </div>

            <div className="p-3 rounded-xl border border-amber-500/20 bg-amber-50/40 dark:bg-amber-950/20 text-xs text-amber-800 dark:text-amber-200">
              💡 <strong>Note:</strong> You can change your business type, add custom fields, or modify pipeline stages anytime in <em>Settings → Modules & Pipelines</em>.
            </div>

            <div className="pt-4 flex justify-between">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="px-5 py-2.5 rounded-xl border border-border text-foreground font-medium text-sm hover:bg-slate-50 dark:hover:bg-accent/40"
              >
                Change Type
              </button>
              <button
                type="button"
                onClick={() => setStep(5)}
                className="px-6 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold text-sm shadow-md shadow-violet-500/20 active:scale-95 transition-all"
              >
                Continue to Final Step →
              </button>
            </div>
          </div>
        )}

        {/* STEP 5: Workspace Creation */}
        {step === 5 && (
          <div className="space-y-6 text-center sm:text-left">
            <div className="p-6 rounded-3xl border border-violet-500/30 bg-gradient-to-br from-violet-50 via-white to-indigo-50 dark:from-violet-950/30 dark:via-card dark:to-indigo-950/20 text-left space-y-4">
              <div className="flex items-center gap-3">
                <span className="text-3xl">{selectedCategory.icon}</span>
                <div>
                  <h3 className="text-lg font-bold text-foreground">
                    {businessName || "My Business"}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {selectedCategory.name} · Free Plan (2 Seats, 500 Leads)
                  </p>
                </div>
              </div>

              <div className="border-t border-border/60 pt-4 space-y-2 text-xs">
                <div className="flex justify-between py-1">
                  <span className="text-muted-foreground">Assigned Plan:</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">Free Forever</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-muted-foreground">Max Team Users:</span>
                  <span className="font-medium text-foreground">2 Users</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-muted-foreground">Max Leads:</span>
                  <span className="font-medium text-foreground">500 Leads</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-muted-foreground">Product Tour:</span>
                  <span className="font-medium text-foreground">Interactive Spotlight Tour ready</span>
                </div>
              </div>
            </div>

            <p className="text-xs text-muted-foreground text-center">
              Click below to finalize setup and launch your customized dashboard.
            </p>

            <div className="pt-2 flex flex-col sm:flex-row justify-between gap-3">
              <button
                type="button"
                onClick={() => setStep(4)}
                disabled={isSubmitting}
                className="px-5 py-2.5 rounded-xl border border-border text-foreground font-medium text-sm hover:bg-slate-50 dark:hover:bg-accent/40"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleFinish}
                disabled={isSubmitting}
                className="min-h-12 px-8 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold text-sm shadow-lg shadow-violet-500/25 active:scale-95 transition-all flex items-center justify-center gap-2"
              >
                {isSubmitting ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Provisioning Workspace…</span>
                  </>
                ) : (
                  <span>Launch My CRM Dashboard 🚀</span>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
