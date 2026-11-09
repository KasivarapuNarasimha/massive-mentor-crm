"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { toast } from "sonner";
import {
  resolveTemplateVariablesForLead,
  type ContactLeadFields,
} from "@/lib/lead-template-resolver";

// High-performance zero-dependency SVG Icons
function IconFileText({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.75}
        d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
      />
    </svg>
  );
}

function IconCheckCircle({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

function IconClock({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

function IconAlertCircle({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

function IconRefresh({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
      />
    </svg>
  );
}

function IconSend({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
      />
    </svg>
  );
}

function IconExternalLink({ className = "w-3 h-3" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
      />
    </svg>
  );
}

function IconChevronRight({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
    </svg>
  );
}

function IconSparkles({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.75}
        d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z"
      />
    </svg>
  );
}

function IconShieldCheck({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
      />
    </svg>
  );
}

function IconInfo({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

function IconX({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
    </svg>
  );
}

function IconSearch({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
    </svg>
  );
}

function IconUser({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
    </svg>
  );
}

type TemplateVariable = {
  param: string;
  name: string;
  sample: string;
};

type CatalogTemplate = {
  name: string;
  category: "UTILITY" | "MARKETING";
  language: string;
  headerType: "NONE" | "TEXT" | "DOCUMENT" | "IMAGE";
  headerText?: string;
  bodyText: string;
  footerText?: string;
  buttons?: Array<{ type: string; text: string; url?: string }>;
  variables: TemplateVariable[];
  description: string;
};

type MetaTemplate = {
  id: string;
  name: string;
  status: string; // "APPROVED" | "PENDING" | "REJECTED" | "PAUSED"
  category: string;
  language: string;
  rejected_reason?: string;
  quality_score?: { score: string };
  components?: unknown[];
};

export function WhatsAppTemplateCenter() {
  const { token } = useAuth();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [catalogTemplates, setCatalogTemplates] = useState<CatalogTemplate[]>([]);
  const [metaTemplates, setMetaTemplates] = useState<MetaTemplate[]>([]);
  const [selectedTemplateName, setSelectedTemplateName] = useState<string>("appointment_confirmation");
  const [variableValues, setVariableValues] = useState<Record<string, string>>({});
  const [variableSource, setVariableSource] = useState<Record<string, string>>({});
  const [variableIsSample, setVariableIsSample] = useState<Record<string, boolean>>({});
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | "UTILITY" | "MARKETING">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "APPROVED" | "PENDING" | "REJECTED" | "DRAFT">("ALL");

  // Lead Preview State (Optional Lead Selector)
  const [selectedLead, setSelectedLead] = useState<ContactLeadFields | null>(null);
  const [leadSearchQuery, setLeadSearchQuery] = useState("");
  const [leadSearchResults, setLeadSearchResults] = useState<ContactLeadFields[]>([]);
  const [isSearchingLeads, setIsSearchingLeads] = useState(false);
  const [isLeadDropdownOpen, setIsLeadDropdownOpen] = useState(false);
  const leadDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (leadDropdownRef.current && !leadDropdownRef.current.contains(e.target as Node)) {
        setIsLeadDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const searchLeads = useCallback(
    async (query: string) => {
      if (!token) return;
      setIsSearchingLeads(true);
      try {
        const params = new URLSearchParams();
        params.set("type", "lead");
        params.set("pageSize", "15");
        params.set("sortBy", "updatedAt");
        params.set("sortDir", "desc");
        if (query.trim()) {
          params.set("search", query.trim());
        }
        const res = await api.getCrmContacts(`?${params.toString()}`, token);
        const data = (res.data || {}) as { contacts?: ContactLeadFields[] };
        const list = Array.isArray(data.contacts) ? data.contacts : [];
        setLeadSearchResults(list);
      } catch (err) {
        console.error("Lead search failed:", err);
      } finally {
        setIsSearchingLeads(false);
      }
    },
    [token]
  );

  // Submission Modal State
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [customHandle, setCustomHandle] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchTemplates = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        const res = await api.waListTemplates(token);
        if (res.success && res.data) {
          setCatalogTemplates(res.data.catalogTemplates || []);
          setMetaTemplates(res.data.metaTemplates || []);
        } else if (res.error) {
          // If live Meta fetch had an issue, fallback to static catalog
          const catRes = await api.waGetCatalogTemplates(token);
          if (catRes.success && catRes.data) {
            setCatalogTemplates(catRes.data);
          }
        }
      } catch (err) {
        console.error("Failed to load templates:", err);
        toast.error("Could not load WhatsApp templates");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token]
  );

  useEffect(() => {
    fetchTemplates();
  }, [fetchTemplates]);

  const selectedTemplate = catalogTemplates.find((t) => t.name === selectedTemplateName) || catalogTemplates[0];

  // Initialize variable values when selected template or selected lead changes
  useEffect(() => {
    if (selectedTemplate) {
      if (selectedLead) {
        const resolved = resolveTemplateVariablesForLead(
          selectedTemplate.name,
          selectedTemplate.variables,
          selectedLead
        );
        const values: Record<string, string> = {};
        const sources: Record<string, string> = {};
        const isSamples: Record<string, boolean> = {};
        resolved.forEach((r) => {
          values[r.param] = r.resolvedValue;
          sources[r.param] = r.leadField;
          isSamples[r.param] = false;
        });
        setVariableValues(values);
        setVariableSource(sources);
        setVariableIsSample(isSamples);
      } else {
        const initial: Record<string, string> = {};
        const sources: Record<string, string> = {};
        const isSamples: Record<string, boolean> = {};
        selectedTemplate.variables.forEach((v) => {
          initial[v.param] = v.sample;
          sources[v.param] = "Catalog Sample";
          isSamples[v.param] = true;
        });
        setVariableValues(initial);
        setVariableSource(sources);
        setVariableIsSample(isSamples);
      }
    }
  }, [selectedTemplate, selectedLead]);

  const handleSelectLead = (lead: ContactLeadFields) => {
    setSelectedLead(lead);
    setIsLeadDropdownOpen(false);
    setLeadSearchQuery(lead.name || "");
    if (selectedTemplate) {
      const resolved = resolveTemplateVariablesForLead(
        selectedTemplate.name,
        selectedTemplate.variables,
        lead
      );
      const values: Record<string, string> = {};
      const sources: Record<string, string> = {};
      const isSamples: Record<string, boolean> = {};
      resolved.forEach((r) => {
        values[r.param] = r.resolvedValue;
        sources[r.param] = r.leadField;
        isSamples[r.param] = false;
      });
      setVariableValues(values);
      setVariableSource(sources);
      setVariableIsSample(isSamples);
    }
    toast.success(`Preview updated with lead: ${lead.name || "Lead"}`);
  };

  const handleClearLead = () => {
    setSelectedLead(null);
    setLeadSearchQuery("");
    if (selectedTemplate) {
      const initial: Record<string, string> = {};
      const sources: Record<string, string> = {};
      const isSamples: Record<string, boolean> = {};
      selectedTemplate.variables.forEach((v) => {
        initial[v.param] = v.sample;
        sources[v.param] = "Catalog Sample";
        isSamples[v.param] = true;
      });
      setVariableValues(initial);
      setVariableSource(sources);
      setVariableIsSample(isSamples);
    }
    toast.info("Reverted preview to catalog sample values");
  };

  const handleLeadSearchChange = (q: string) => {
    setLeadSearchQuery(q);
    setIsLeadDropdownOpen(true);
    searchLeads(q);
  };

  // Find corresponding Meta live template status
  const getMetaStatus = (name: string): { status: string; rejectedReason?: string } => {
    const live = metaTemplates.find((m) => m.name.toLowerCase() === name.toLowerCase());
    if (live) {
      return {
        status: live.status.toUpperCase(),
        rejectedReason: live.rejected_reason,
      };
    }
    return { status: "DRAFT" };
  };

  const selectedMetaInfo = selectedTemplate ? getMetaStatus(selectedTemplate.name) : { status: "DRAFT" };

  // Compute stats
  const totalCount = catalogTemplates.length;
  const approvedCount = metaTemplates.filter((m) => m.status.toUpperCase() === "APPROVED").length;
  const pendingCount = metaTemplates.filter((m) => m.status.toUpperCase() === "PENDING").length;
  const rejectedCount = metaTemplates.filter((m) => m.status.toUpperCase() === "REJECTED").length;
  const draftCount = totalCount - (approvedCount + pendingCount + rejectedCount);

  // Render live body with substituted variables
  const renderLiveBody = () => {
    if (!selectedTemplate) return "";
    let text = selectedTemplate.bodyText;
    selectedTemplate.variables.forEach((v) => {
      const val = variableValues[v.param] !== undefined ? variableValues[v.param] : v.sample;
      text = text.replace(new RegExp(v.param.replace(/[{()}]/g, "\\$&"), "g"), val || v.sample);
    });
    return text;
  };

  const handleVariableChange = (param: string, value: string) => {
    setVariableValues((prev) => ({ ...prev, [param]: value }));
    setVariableSource((prev) => ({ ...prev, [param]: "Manual Override" }));
    setVariableIsSample((prev) => ({ ...prev, [param]: false }));
  };

  const resetVariables = () => {
    if (selectedLead && selectedTemplate) {
      const resolved = resolveTemplateVariablesForLead(
        selectedTemplate.name,
        selectedTemplate.variables,
        selectedLead
      );
      const values: Record<string, string> = {};
      const sources: Record<string, string> = {};
      const isSamples: Record<string, boolean> = {};
      resolved.forEach((r) => {
        values[r.param] = r.resolvedValue;
        sources[r.param] = r.leadField;
        isSamples[r.param] = false;
      });
      setVariableValues(values);
      setVariableSource(sources);
      setVariableIsSample(isSamples);
      toast.info(`Reset variable preview to lead "${selectedLead.name || "Lead"}" values`);
    } else if (selectedTemplate) {
      const initial: Record<string, string> = {};
      const sources: Record<string, string> = {};
      const isSamples: Record<string, boolean> = {};
      selectedTemplate.variables.forEach((v) => {
        initial[v.param] = v.sample;
        sources[v.param] = "Catalog Sample";
        isSamples[v.param] = true;
      });
      setVariableValues(initial);
      setVariableSource(sources);
      setVariableIsSample(isSamples);
      toast.info("Reset variable preview to sample values");
    }
  };

  const openSubmitModal = () => {
    setConfirmChecked(false);
    setCustomHandle("");
    setIsSubmitModalOpen(true);
  };

  const handleConfirmSubmit = async () => {
    if (!selectedTemplate || !confirmChecked) {
      toast.error("Please confirm submission by checking the box.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await api.waSubmitTemplate(
        {
          name: selectedTemplate.name,
          confirmed: true,
          customHeaderHandle: customHandle.trim() || undefined,
        },
        token
      );

      if (res.success && res.data?.ok) {
        toast.success(`Template "${selectedTemplate.name}" submitted to Meta! Status: ${res.data.status || "PENDING"}`);
        setIsSubmitModalOpen(false);
        fetchTemplates(true);
      } else {
        toast.error(res.data?.error || res.error || "Meta rejected template submission");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to connect to Meta API");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filter templates
  const filteredTemplates = catalogTemplates.filter((t) => {
    if (categoryFilter !== "ALL" && t.category !== categoryFilter) return false;
    const meta = getMetaStatus(t.name);
    if (statusFilter !== "ALL") {
      if (statusFilter === "DRAFT" && meta.status !== "DRAFT") return false;
      if (statusFilter !== "DRAFT" && meta.status !== statusFilter) return false;
    }
    return true;
  });

  return (
    <div className="flex flex-col h-full space-y-4">
      {/* Top Banner & Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 shrink-0">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500 font-medium">Standard Catalog</p>
            <p className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">{totalCount} Templates</p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <IconFileText className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">Meta Approved</p>
            <p className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">{approvedCount}</p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <IconCheckCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">Under Review</p>
            <p className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">{pendingCount}</p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <IconClock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">Rejected / Action Req.</p>
            <p className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">{rejectedCount}</p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center">
            <IconAlertCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500 font-medium">Ready for Submission</p>
            <p className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">{draftCount}</p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center">
            <IconSparkles className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Main Container */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Column: Template List (5 cols) */}
        <div className="lg:col-span-5 flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden">
          {/* Header & Refresh */}
          <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">WhatsApp Templates</h2>
              <p className="text-xs text-slate-500">WABA: 504485812741065 · +91 91829 20047</p>
            </div>
            <button
              onClick={() => fetchTemplates(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition disabled:opacity-50"
              title="Sync status from Meta Cloud API"
            >
              <IconRefresh className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
              <span>{refreshing ? "Syncing..." : "Sync Meta"}</span>
            </button>
          </div>

          {/* Filters Bar */}
          <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 flex flex-wrap gap-2 text-xs">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as "ALL" | "UTILITY" | "MARKETING")}
              className="px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              <option value="ALL">All Categories</option>
              <option value="UTILITY">Utility</option>
              <option value="MARKETING">Marketing</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "ALL" | "APPROVED" | "PENDING" | "REJECTED" | "DRAFT")}
              className="px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              <option value="ALL">All Statuses</option>
              <option value="APPROVED">Approved</option>
              <option value="PENDING">Under Review</option>
              <option value="REJECTED">Rejected</option>
              <option value="DRAFT">Ready to Submit</option>
            </select>
          </div>

          {/* List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-400">Loading template catalog...</div>
            ) : filteredTemplates.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">No templates match selected filters</div>
            ) : (
              filteredTemplates.map((t) => {
                const meta = getMetaStatus(t.name);
                const isSelected = selectedTemplate?.name === t.name;

                return (
                  <button
                    key={t.name}
                    onClick={() => setSelectedTemplateName(t.name)}
                    className={`w-full text-left p-3.5 transition flex items-start justify-between gap-3 ${
                      isSelected
                        ? "bg-indigo-50/70 dark:bg-indigo-950/30 border-l-4 border-indigo-600 dark:border-indigo-500"
                        : "hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-xs text-slate-900 dark:text-white truncate">{t.name}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold tracking-wide uppercase ${
                            t.category === "UTILITY"
                              ? "bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300"
                              : "bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                          }`}
                        >
                          {t.category}
                        </span>

                        {t.headerType !== "NONE" && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {t.headerType}
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-500 mt-1 line-clamp-1">{t.description}</p>

                      <div className="flex items-center gap-2 mt-2">
                        {meta.status === "APPROVED" && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                            <IconCheckCircle className="w-3.5 h-3.5" />
                            Approved
                          </span>
                        )}
                        {meta.status === "PENDING" && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                            <IconClock className="w-3.5 h-3.5" />
                            Meta Reviewing
                          </span>
                        )}
                        {meta.status === "REJECTED" && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                            <IconAlertCircle className="w-3.5 h-3.5" />
                            Rejected
                          </span>
                        )}
                        {meta.status === "DRAFT" && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            <IconSparkles className="w-3.5 h-3.5" />
                            Ready to Submit
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400">· {t.variables.length} vars · en_US</span>
                      </div>
                    </div>
                    <IconChevronRight
                      className={`w-4 h-4 shrink-0 transition ${isSelected ? "text-indigo-600 translate-x-0.5" : "text-slate-300"}`}
                    />
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Template Detail & WhatsApp Simulator (7 cols) */}
        <div className="lg:col-span-7 flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden">
          {selectedTemplate ? (
            <div className="flex-1 flex flex-col min-h-0">
              {/* Detail Header */}
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">{selectedTemplate.name}</h3>
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-semibold ${
                        selectedTemplate.category === "UTILITY"
                          ? "bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300"
                          : "bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                      }`}
                    >
                      {selectedTemplate.category}
                    </span>
                    <span className="px-2 py-0.5 rounded text-xs bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      en_US
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{selectedTemplate.description}</p>
                </div>

                {/* Submission CTA */}
                <div className="flex items-center gap-2">
                  {selectedMetaInfo.status === "APPROVED" ? (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold border border-emerald-200 dark:border-emerald-800">
                      <IconCheckCircle className="w-4 h-4 text-emerald-600" />
                      Approved by Meta
                    </div>
                  ) : selectedMetaInfo.status === "PENDING" ? (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-xs font-semibold border border-amber-200 dark:border-amber-800">
                      <IconClock className="w-4 h-4 text-amber-600" />
                      Review in Progress
                    </div>
                  ) : (
                    <button
                      onClick={openSubmitModal}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition active:scale-95"
                    >
                      <IconSend className="w-3.5 h-3.5" />
                      {selectedMetaInfo.status === "REJECTED" ? "Resubmit to Meta" : "Submit to Meta"}
                    </button>
                  )}
                </div>
              </div>

              {/* Rejection Alert if Applicable */}
              {selectedMetaInfo.status === "REJECTED" && (
                <div className="p-3.5 bg-rose-50 dark:bg-rose-950/30 border-b border-rose-200 dark:border-rose-800/50 flex items-start gap-2.5">
                  <IconAlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0" />
                  <div className="text-xs text-rose-800 dark:text-rose-200">
                    <p className="font-semibold">Meta Template Rejection Notice</p>
                    <p className="mt-0.5">
                      {selectedMetaInfo.rejectedReason ||
                        "Meta rejected this template. Please verify variable samples and ensure buttons comply with Meta's single-type rule."}
                    </p>
                  </div>
                </div>
              )}

              {/* Requirement 1: Preview Mode Banner */}
              {!selectedLead ? (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 flex items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
                  <div className="flex items-center gap-2.5">
                    <IconAlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">
                        Previewing with Sample Data – No Lead Selected
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        Template variables are populated with standard preview samples. Select a lead to test preview with real CRM data.
                      </p>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold tracking-wider bg-amber-200 dark:bg-amber-900 text-amber-800 dark:text-amber-200 uppercase shrink-0">
                    PREVIEW SAMPLE
                  </span>
                </div>
              ) : (
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-800/60 flex items-center justify-between gap-3 text-xs text-emerald-900 dark:text-emerald-200">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <IconCheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">
                        Previewing with Lead: {selectedLead.name || "Unnamed Contact"}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                        {selectedLead.company ? `${selectedLead.company} · ` : ""}{selectedLead.phone || selectedLead.email || "CRM Record"} · Variables resolved from lead fields
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold tracking-wider bg-emerald-200 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200 uppercase">
                      LEAD DATA ACTIVE
                    </span>
                    <button
                      type="button"
                      onClick={handleClearLead}
                      className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300 hover:underline bg-emerald-100 dark:bg-emerald-900/60 px-2 py-0.5 rounded"
                    >
                      Reset to Sample
                    </button>
                  </div>
                </div>
              )}

              {/* Simulator & Variable Inputs */}
              <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-12 gap-6">
                {/* Variable inputs tester (5 cols) */}
                <div className="md:col-span-5 space-y-3.5">
                  {/* Lead Selector Card */}
                  <div className="p-3 bg-slate-50 dark:bg-slate-950/50 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 uppercase tracking-wider">
                        <IconUser className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        Preview with Lead (Optional)
                      </label>
                      {selectedLead && (
                        <button
                          type="button"
                          onClick={handleClearLead}
                          className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          Clear Lead
                        </button>
                      )}
                    </div>

                    <div className="relative" ref={leadDropdownRef}>
                      <div className="relative">
                        <IconSearch className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={leadSearchQuery}
                          onChange={(e) => handleLeadSearchChange(e.target.value)}
                          onFocus={() => {
                            setIsLeadDropdownOpen(true);
                            if (leadSearchResults.length === 0) searchLeads("");
                          }}
                          placeholder={selectedLead ? `${selectedLead.name || "Lead"} (Selected)` : "Search lead by name, phone, email..."}
                          className="w-full text-xs pl-8 pr-8 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                        {selectedLead && (
                          <button
                            type="button"
                            onClick={handleClearLead}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                            title="Clear selected lead"
                          >
                            <IconX className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {isLeadDropdownOpen && (
                        <div className="absolute top-full left-0 right-0 mt-1 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                          {isSearchingLeads ? (
                            <div className="p-3 text-center text-xs text-slate-400">Searching CRM leads...</div>
                          ) : leadSearchResults.length === 0 ? (
                            <div className="p-3 text-center text-xs text-slate-400">
                              No leads found {leadSearchQuery ? `matching "${leadSearchQuery}"` : "in CRM"}
                            </div>
                          ) : (
                            leadSearchResults.map((l) => (
                              <button
                                key={l.id || l.phone || l.name}
                                type="button"
                                onClick={() => handleSelectLead(l)}
                                className={`w-full text-left p-2.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 transition ${
                                  selectedLead?.id === l.id ? "bg-indigo-50/60 dark:bg-indigo-950/30" : ""
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-900 dark:text-white truncate">
                                    {l.name || "Unnamed Contact"}
                                  </p>
                                  <p className="text-[11px] text-slate-500 truncate">
                                    {l.company ? `${l.company} · ` : ""}{l.phone || l.email || "No contact info"}
                                  </p>
                                </div>
                                {l.status && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                                    {l.status}
                                  </span>
                                )}
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                      Variable Values
                    </h4>
                    <button
                      onClick={resetVariables}
                      className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      {selectedLead ? "Reset to Lead" : "Reset Samples"}
                    </button>
                  </div>

                  {selectedTemplate.variables.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">No variables in this template.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {selectedTemplate.variables.map((v) => {
                        const isSample = !selectedLead || variableIsSample[v.param];
                        const source = variableSource[v.param];
                        return (
                          <div key={v.param} className="space-y-1">
                            <div className="flex items-center justify-between">
                              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                                <span className="font-mono text-indigo-600 dark:text-indigo-400 font-bold">
                                  {v.param}
                                </span>
                                <span>{v.name}</span>
                              </label>
                              {isSample ? (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-200 dark:border-amber-800 uppercase tracking-wider">
                                  PREVIEW SAMPLE
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 uppercase tracking-wider">
                                  LEAD FIELD
                                </span>
                              )}
                            </div>
                            <input
                              type="text"
                              value={variableValues[v.param] || ""}
                              onChange={(e) => handleVariableChange(v.param, e.target.value)}
                              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500 font-medium"
                              placeholder={v.sample}
                            />
                            <div className="flex items-center justify-between text-[10px] text-slate-400">
                              <span className="truncate">
                                {selectedLead && source
                                  ? `Source: ${source}`
                                  : `Catalog Sample: "${v.sample}"`}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Template Meta Info Card */}
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-[11px] text-slate-500">
                    <div className="flex justify-between">
                      <span>Header Format:</span>
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {selectedTemplate.headerType}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Category:</span>
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {selectedTemplate.category}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Language Locale:</span>
                      <span className="font-medium text-slate-700 dark:text-slate-300">en_US</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Button Type:</span>
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {selectedTemplate.buttons?.[0]?.type || "None"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* WhatsApp Chat Simulator (7 cols) */}
                <div className="md:col-span-7 flex flex-col items-center">
                  <div className="w-full max-w-sm rounded-2xl border-4 border-slate-800 bg-[#E5DDD5] dark:bg-slate-950 shadow-lg overflow-hidden flex flex-col">
                    {/* Simulator Topbar */}
                    <div className="bg-[#075E54] text-white px-3 py-2 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-emerald-700 flex items-center justify-center font-bold text-[10px]">
                          MM
                        </div>
                        <div>
                          <p className="font-semibold text-[11px] leading-tight">Massive Mentor CRM</p>
                          <p className="text-[9px] text-emerald-200 leading-tight">+91 91829 20047</p>
                        </div>
                      </div>
                      <IconShieldCheck className="w-4 h-4 text-emerald-300" />
                    </div>

                    {/* Chat Canvas */}
                    <div className="p-3 flex-1 flex flex-col justify-end min-h-[320px] bg-[radial-gradient(#cfd8dc_1px,transparent_1px)] dark:bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:14px_14px]">
                      {/* Preview Pill on Chat Canvas */}
                      <div className="mb-2 flex justify-center">
                        {!selectedLead ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-100/95 dark:bg-amber-950/95 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 shadow-xs">
                            <IconAlertCircle className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                            PREVIEW SAMPLE · NO LEAD SELECTED
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-100/95 dark:bg-emerald-950/95 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shadow-xs">
                            <IconCheckCircle className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                            LEAD PREVIEW · {selectedLead.name || "Lead"}
                          </span>
                        )}
                      </div>

                      {/* WhatsApp Outbound Message Bubble */}
                      <div className="bg-white dark:bg-slate-900 rounded-lg rounded-tr-none shadow p-3 max-w-[92%] ml-auto text-slate-900 dark:text-white space-y-2 text-xs border border-slate-100 dark:border-slate-800">
                        {/* Header Component */}
                        {selectedTemplate.headerType === "TEXT" && selectedTemplate.headerText && (
                          <div className="font-bold text-xs text-slate-900 dark:text-white pb-1 border-b border-slate-100 dark:border-slate-800">
                            {selectedTemplate.headerText}
                          </div>
                        )}

                        {selectedTemplate.headerType === "DOCUMENT" && (
                          <div className="rounded-md bg-slate-50 dark:bg-slate-800/80 p-2.5 flex items-center gap-2 border border-slate-200 dark:border-slate-700">
                            <div className="w-8 h-8 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center shrink-0">
                              <IconFileText className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-[11px] truncate">
                                {variableValues["{{2}}"] || "Document.pdf"}
                              </p>
                              <p className="text-[10px] text-slate-400">PDF Document · Meta Cloud Header</p>
                            </div>
                          </div>
                        )}

                        {/* Body Component */}
                        <div className="whitespace-pre-wrap leading-relaxed text-[11.5px] text-slate-800 dark:text-slate-200">
                          {renderLiveBody()}
                        </div>

                        {/* Footer & Timestamp */}
                        <div className="flex items-center justify-between pt-1 text-[10px] text-slate-400">
                          <span>{selectedTemplate.footerText || "Massive Mentor"}</span>
                          <span>11:45 AM ✓✓</span>
                        </div>
                      </div>

                      {/* Buttons (rendered directly below bubble in WA style) */}
                      {selectedTemplate.buttons && selectedTemplate.buttons.length > 0 && (
                        <div className="mt-1.5 space-y-1 max-w-[92%] ml-auto w-full">
                          {selectedTemplate.buttons.map((b, idx) => (
                            <div
                              key={idx}
                              className="w-full bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-indigo-600 dark:text-indigo-400 text-center py-1.5 px-3 rounded-lg shadow-sm text-xs font-semibold flex items-center justify-center gap-1.5 border border-slate-100 dark:border-slate-800 cursor-pointer"
                            >
                              {b.type === "URL" && <IconExternalLink className="w-3 h-3" />}
                              <span>{b.text}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-slate-400">Select a template to view details</div>
          )}
        </div>
      </div>

      {/* Explicit Confirmation Modal for Meta Submission */}
      {isSubmitModalOpen && selectedTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full shadow-2xl p-6 relative">
            <button
              onClick={() => setIsSubmitModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <IconX className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <IconSend className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Confirm Meta Submission</h3>
                <p className="text-xs text-slate-500">Official WhatsApp Cloud API Template Submission</p>
              </div>
            </div>

            <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-xl text-xs text-amber-800 dark:text-amber-200 mb-4 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <IconInfo className="w-4 h-4 text-amber-600" />
                Human Review & Meta Approval Notice
              </p>
              <p>
                Submitting this template will create an official template review request on WhatsApp Business Account ID{" "}
                <strong>504485812741065</strong> for phone <strong>+91 91829 20047</strong>.
              </p>
            </div>

            <div className="space-y-2 text-xs text-slate-600 dark:text-slate-400 mb-5 bg-slate-50 dark:bg-slate-800/40 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="flex justify-between">
                <span>Template Name:</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{selectedTemplate.name}</span>
              </div>
              <div className="flex justify-between">
                <span>Category:</span>
                <span className="font-bold text-slate-900 dark:text-white">{selectedTemplate.category}</span>
              </div>
              <div className="flex justify-between">
                <span>Language:</span>
                <span className="font-bold text-slate-900 dark:text-white">en_US</span>
              </div>
              <div className="flex justify-between">
                <span>Header:</span>
                <span className="font-bold text-slate-900 dark:text-white">{selectedTemplate.headerType}</span>
              </div>
              <div className="flex justify-between">
                <span>Variables:</span>
                <span className="font-bold text-slate-900 dark:text-white">{selectedTemplate.variables.length}</span>
              </div>
            </div>

            {selectedTemplate.headerType === "DOCUMENT" && (
              <div className="mb-4">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Custom Sample Document Handle (Optional)
                </label>
                <input
                  type="text"
                  value={customHandle}
                  onChange={(e) => setCustomHandle(e.target.value)}
                  placeholder="e.g. 4-SAMPLE-DOCUMENT-HANDLE or upload session"
                  className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Leave blank to use the standard default sample handle for initial draft review.
                </p>
              </div>
            )}

            <div className="flex items-start gap-2.5 mb-6">
              <input
                type="checkbox"
                id="meta_confirm_checkbox"
                checked={confirmChecked}
                onChange={(e) => setConfirmChecked(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <label htmlFor="meta_confirm_checkbox" className="text-xs text-slate-700 dark:text-slate-300 leading-snug">
                I explicitly confirm submitting this template to Meta for official review on WABA 504485812741065.
              </label>
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsSubmitModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSubmit}
                disabled={!confirmChecked || isSubmitting}
                className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow transition flex items-center gap-1.5"
              >
                {isSubmitting ? (
                  <>
                    <IconRefresh className="w-3.5 h-3.5 animate-spin" />
                    Submitting to Meta...
                  </>
                ) : (
                  <>
                    <IconSend className="w-3.5 h-3.5" />
                    Confirm & Submit to Meta
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
