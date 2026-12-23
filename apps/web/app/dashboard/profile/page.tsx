"use client";

import { useState, useEffect, useMemo } from "react";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/Skeleton";
import { PageHeader, PageShell } from "@/components/ui/PageShell";
import {
  SUPPORTED_CURRENCIES,
  type CurrencyCode,
  detectDefaultCurrency,
  getRevenueRangesForCurrency,
  migrateRevenueRange,
  isCurrencyCode,
  setAppCurrency,
} from "@/lib/currency";

const STAGES = [
  { value: "idea", label: "Idea Stage" },
  { value: "mvp", label: "MVP / Pre-revenue" },
  { value: "early_revenue", label: "Early Revenue" },
  { value: "growth", label: "Growth Stage" },
  { value: "scaling", label: "Scaling" },
];

const EMPLOYEE_COUNTS = [1, 2, 3, 5, 10, 25, 50, 100];

interface Profile {
  businessName?: string;
  industry?: string;
  description?: string;
  employeeCount?: number | null;
  currency?: string | null;
  annualRevenue?: string;
  stage?: string;
  targetMarket?: string;
  mainProduct?: string;
  location?: string;
}

export default function BusinessProfilePage() {
  const { token } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [formData, setFormData] = useState({
    businessName: "",
    industry: "",
    description: "",
    employeeCount: null as number | null,
    currency: "INR" as CurrencyCode,
    annualRevenue: "",
    stage: "",
    targetMarket: "",
    mainProduct: "",
    location: "",
  });
  /** Industry template catalog (same as admin create / registration) */
  const [industryCatalog, setIndustryCatalog] = useState<
    Array<{ slug: string; name: string; description: string | null; category: string | null }>
  >([]);
  const [templateSlug, setTemplateSlug] = useState("");
  const [initialTemplateSlug, setInitialTemplateSlug] = useState("");
  const [revenueTargetInput, setRevenueTargetInput] = useState("");
  const [savedRevenueTarget, setSavedRevenueTarget] = useState<number | null>(null);
  const [savingRevenueTarget, setSavingRevenueTarget] = useState(false);

  // Load existing profile + industry catalog + current business template
  useEffect(() => {
    async function loadProfile() {
      if (!token) return;

      setIsLoading(true);
      const [response, catalogRes, configRes, targetRes] = await Promise.all([
        api.getProfile(token),
        api.getIndustryCatalog(),
        api.getBusinessConfig(token),
        api.get<{ revenueTargetMonthly: number | null; configured: boolean }>("/business/revenue-target", token),
      ]);

      if (targetRes.success && targetRes.data) {
        const val = targetRes.data.revenueTargetMonthly;
        setSavedRevenueTarget(val);
        setRevenueTargetInput(val !== null && val !== undefined ? String(val) : "");
      }

      if (catalogRes.success && catalogRes.data?.templates) {
        setIndustryCatalog(catalogRes.data.templates);
      }

      const currentSlug = configRes.success
        ? String(configRes.data?.business?.templateSlug || "generic")
        : "generic";
      setTemplateSlug(currentSlug);
      setInitialTemplateSlug(currentSlug);

      if (response.success && response.data?.profile) {
        const p = response.data.profile as Profile;
        const currency: CurrencyCode = isCurrencyCode(p.currency || "")
          ? (p.currency as CurrencyCode)
          : detectDefaultCurrency({
              location: p.location,
              locale: typeof navigator !== "undefined" ? navigator.language : undefined,
            });
        const annualRevenue = migrateRevenueRange(p.annualRevenue || "", currency);
        setAppCurrency(currency);
        const catalogName =
          catalogRes.data?.templates?.find((t) => t.slug === currentSlug)?.name || "";
        setFormData({
          businessName: p.businessName || "",
          industry: p.industry || catalogName || "",
          description: p.description || "",
          employeeCount: p.employeeCount ?? null,
          currency,
          annualRevenue,
          stage: p.stage || "",
          targetMarket: p.targetMarket || "",
          mainProduct: p.mainProduct || "",
          location: p.location || "",
        });
      } else {
        // New profile — default currency from browser / India-first
        const cur = detectDefaultCurrency({
          locale: typeof navigator !== "undefined" ? navigator.language : undefined,
        });
        setAppCurrency(cur);
        setFormData((prev) => ({
          ...prev,
          currency: cur,
        }));
      }
      setIsLoading(false);
    }

    loadProfile();
  }, [token]);

  const revenueRanges = useMemo(
    () => getRevenueRangesForCurrency(formData.currency),
    [formData.currency]
  );

  // Ensure selected revenue is valid for currency (keep legacy string if custom)
  const revenueOptions = useMemo(() => {
    if (formData.annualRevenue && !revenueRanges.includes(formData.annualRevenue)) {
      return [formData.annualRevenue, ...revenueRanges];
    }
    return revenueRanges;
  }, [formData.annualRevenue, revenueRanges]);

  const handleChange = (field: string, value: string | number | null) => {
    setFormData((prev) => {
      if (field === "currency" && typeof value === "string" && isCurrencyCode(value)) {
        const nextCurrency = value as CurrencyCode;
        return {
          ...prev,
          currency: nextCurrency,
          annualRevenue: migrateRevenueRange(prev.annualRevenue, nextCurrency),
        };
      }
      if (field === "location" && typeof value === "string") {
        // Only auto-set currency if user hasn't explicitly chosen something non-default yet
        // and location strongly implies a market — always suggest when location changes from empty
        const inferred = detectDefaultCurrency({ location: value, locale: navigator?.language });
        const shouldUpdateCurrency =
          !prev.location || prev.currency === detectDefaultCurrency({ location: prev.location });
        return {
          ...prev,
          location: value,
          ...(shouldUpdateCurrency
            ? {
                currency: inferred,
                annualRevenue: migrateRevenueRange(prev.annualRevenue, inferred),
              }
            : {}),
        };
      }
      return { ...prev, [field]: value };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (!templateSlug) {
      toast.error("Business type is required");
      return;
    }

    setIsSaving(true);

    const selected = industryCatalog.find((t) => t.slug === templateSlug);
    const industryLabel = selected?.name || formData.industry || "Other / Generic";

    const typeChanged = templateSlug !== initialTemplateSlug;

    // If business type changed, re-provision CRM config (dashboards, menus, modules, fields)
    if (typeChanged) {
      const install = await api.installIndustryTemplate(
        { templateSlug, replaceExisting: true },
        token
      );
      if (!install.success) {
        toast.error(install.error || "Failed to apply business type template");
        setIsSaving(false);
        return;
      }
      setInitialTemplateSlug(templateSlug);
    }

    // Prepare data for API
    const payload = {
      ...formData,
      industry: industryLabel,
      employeeCount: formData.employeeCount ? Number(formData.employeeCount) : null,
    };

    const response = await api.updateProfile(payload, token);

    if (response.success) {
      setAppCurrency(formData.currency);
      setFormData((prev) => ({ ...prev, industry: industryLabel }));
      toast.success(
        typeChanged
          ? "Profile saved · business type template applied"
          : "Profile saved successfully"
      );
    } else {
      toast.error(response.error || "Failed to save. Please try again.");
    }

    setIsSaving(false);
  };

  if (isLoading) {
    return (
      <PageShell>
        <PageHeader
          title="Business Profile"
          description="This information powers your Health Score, SWOT, and AI Mentor."
        />

        <div className="space-y-4 animate-pulse max-w-3xl">
          <div className="mm-card p-4 sm:p-5">
            <Skeleton className="h-5 w-40 mb-4" />
            <div className="space-y-3">
              <div>
                <Skeleton className="h-3 w-24 mb-1.5" />
                <Skeleton className="h-9 w-full rounded-lg" />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <Skeleton className="h-3 w-20 mb-1.5" />
                  <Skeleton className="h-9 w-full rounded-lg" />
                </div>
                <div>
                  <Skeleton className="h-3 w-20 mb-1.5" />
                  <Skeleton className="h-9 w-full rounded-lg" />
                </div>
              </div>
            </div>
          </div>

          <div className="mm-card p-4 sm:p-5">
            <Skeleton className="h-5 w-48 mb-4" />
            <Skeleton className="h-28 w-full rounded-lg" />
          </div>

          <div className="mm-card p-4 sm:p-5">
            <Skeleton className="h-5 w-40 mb-4" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[...Array(4)].map((_, i) => (
                <div key={i}>
                  <Skeleton className="h-3 w-28 mb-1.5" />
                  <Skeleton className="h-9 w-full rounded-lg" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <PageHeader
        title="Business Profile"
        description="This information powers your Health Score, SWOT, and AI Mentor."
      />

      <form onSubmit={handleSubmit} className="space-y-4 max-w-3xl adaptive-form">
        <div className="mm-card p-4 sm:p-5">
          <h2 className="mm-section-title mb-4">Basic Information</h2>

          <div className="space-y-3">
            <div>
              <label className="mm-label">Business Name *</label>
              <input
                type="text"
                value={formData.businessName}
                onChange={(e) => handleChange("businessName", e.target.value)}
                className="mm-input"
                placeholder="Acme Corp"
                required
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="mm-label">Business Type *</label>
                <select
                  value={templateSlug}
                  onChange={(e) => {
                    const slug = e.target.value;
                    setTemplateSlug(slug);
                    const name = industryCatalog.find((t) => t.slug === slug)?.name || "";
                    handleChange("industry", name);
                  }}
                  className="mm-input"
                  required
                >
                  <option value="">Select business type…</option>
                  {industryCatalog.map((t) => (
                    <option key={t.slug} value={t.slug}>
                      {t.name}
                      {t.category ? ` · ${t.category}` : ""}
                    </option>
                  ))}
                </select>
                <p className="mm-field-hint">
                  Changes re-apply CRM menus, dashboards, modules, and forms from the industry
                  template. Unknown types use Generic CRM.
                </p>
              </div>

              <div>
                <label className="mm-label">Current Stage</label>
                <select
                  value={formData.stage}
                  onChange={(e) => handleChange("stage", e.target.value)}
                  className="mm-input"
                >
                  <option value="">Select stage...</option>
                  {STAGES.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        <div className="mm-card p-4 sm:p-5">
          <h2 className="mm-section-title mb-1">About Your Business</h2>
          <p className="mm-secondary mb-3">Help the AI understand what you do (this is very important).</p>

          <textarea
            value={formData.description}
            onChange={(e) => handleChange("description", e.target.value)}
            rows={5}
            className="mm-input resize-y"
            placeholder="We help small e-commerce brands increase customer lifetime value through personalized email marketing automation..."
          />
          <div className="mm-secondary mt-1.5 text-right">{formData.description.length} / 2000</div>
        </div>

        <div className="mm-card p-4 sm:p-5">
          <h2 className="mm-section-title mb-4">Business Details</h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-3 gap-y-3">
            <div>
              <label className="mm-label">Team Size</label>
              <select
                value={formData.employeeCount ?? ""}
                onChange={(e) => handleChange("employeeCount", e.target.value ? parseInt(e.target.value) : null)}
                className="mm-input"
              >
                <option value="">Select team size...</option>
                {EMPLOYEE_COUNTS.map((num) => (
                  <option key={num} value={num}>{num} {num === 1 ? "person" : "people"}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mm-label">Currency</label>
              <select
                value={formData.currency}
                onChange={(e) => handleChange("currency", e.target.value)}
                className="mm-input"
                aria-label="Business currency"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
              <p className="mm-field-hint">
                Default follows your location (India → INR). Used for dashboards, invoices &amp; AI.
              </p>
            </div>

            <div>
              <label className="mm-label">Annual Revenue</label>
              <select
                value={formData.annualRevenue}
                onChange={(e) => handleChange("annualRevenue", e.target.value)}
                className="mm-input"
                aria-label="Annual revenue range"
              >
                <option value="">Select revenue range…</option>
                {revenueOptions.map((range) => (
                  <option key={range} value={range}>
                    {range}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mm-label">Main Product / Service</label>
              <input
                type="text"
                value={formData.mainProduct}
                onChange={(e) => handleChange("mainProduct", e.target.value)}
                className="mm-input"
                placeholder="Email marketing platform"
              />
            </div>

            <div>
              <label className="mm-label">Primary Location</label>
              <input
                type="text"
                value={formData.location}
                onChange={(e) => handleChange("location", e.target.value)}
                className="mm-input"
                placeholder="San Francisco, CA"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mm-label">Target Market / Ideal Customer</label>
              <input
                type="text"
                value={formData.targetMarket}
                onChange={(e) => handleChange("targetMarket", e.target.value)}
                className="mm-input"
                placeholder="Early-stage brands in your market (describe size in your currency)"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={isSaving}
            className={`mm-btn mm-btn-primary focus-ring ${isSaving ? "mm-btn-loading" : ""}`}
          >
            {isSaving ? "Saving..." : "Save Profile"}
          </button>
        </div>

        <p className="mm-secondary">
          This data is used to generate accurate Health Scores, SWOT analyses, and personalized AI advice.
        </p>
      </form>

      <section id="revenue-target" className="mm-card space-y-4 mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-foreground">Monthly Revenue Target</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Set your workspace monthly revenue goal in INR. Used by the Revenue Dashboard, AI Command Center, and AI CRO.
            </p>
          </div>
          {savedRevenueTarget !== null ? (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
              Active: ₹{savedRevenueTarget.toLocaleString("en-IN")} / mo
            </span>
          ) : (
            <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
              Not configured
            </span>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1 max-w-sm">
            <label className="mm-label" htmlFor="monthly-revenue-target-input">
              Monthly Revenue Target (INR ₹)
            </label>
            <input
              id="monthly-revenue-target-input"
              type="number"
              min={1}
              step="any"
              value={revenueTargetInput}
              onChange={(e) => setRevenueTargetInput(e.target.value)}
              placeholder="e.g., 300000"
              className="mm-input"
            />
          </div>
          <button
            type="button"
            disabled={savingRevenueTarget}
            onClick={async () => {
              if (!token) return;
              const num = Number(revenueTargetInput);
              if (!Number.isFinite(num) || num <= 0) {
                toast.error("Enter a valid positive Monthly Revenue Target in INR.");
                return;
              }
              setSavingRevenueTarget(true);
              try {
                const res = await api.put<{ revenueTargetMonthly: number }>(
                  "/business/revenue-target",
                  { revenueTargetMonthly: num },
                  token
                );
                if (res.success && res.data) {
                  setSavedRevenueTarget(res.data.revenueTargetMonthly);
                  setRevenueTargetInput(String(res.data.revenueTargetMonthly));
                  toast.success("Monthly revenue target saved.");
                } else {
                  toast.error(typeof res.error === "string" ? res.error : "Failed to save revenue target.");
                }
              } finally {
                setSavingRevenueTarget(false);
              }
            }}
            className={`mm-btn mm-btn-primary focus-ring ${savingRevenueTarget ? "mm-btn-loading" : ""}`}
          >
            {savingRevenueTarget ? "Saving..." : "Save Revenue Target"}
          </button>
        </div>
      </section>
    </PageShell>
  );
}
