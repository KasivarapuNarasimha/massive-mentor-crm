"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { toast } from "sonner";
import {
  resolveTemplateVariablesForLead,
  normalizeIndianE164Phone,
  evaluateWhatsAppConsent,
  type InvoiceLookupData,
  type WhatsAppConsentRecord,
} from "@/lib/lead-template-resolver";

// Zero-dependency SVG Icons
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

function IconX({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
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

export type LeadContactProps = {
  id: string;
  name: string;
  phone?: string | null;
  whatsapp?: string | null;
  company?: string | null;
  email?: string | null;
  status?: string | null;
  value?: number | string | null;
  assignedTo?: string | null;
  assignedToName?: string | null;
  nextFollowUp?: string | Date | null;
  customFields?: Record<string, unknown> | null;
};

type Props = {
  open: boolean;
  onClose: () => void;
  token: string;
  contact: LeadContactProps;
  conversationId?: string;
  onSent?: (data: { conversationId: string; messageId: string; waMessageId?: string }) => void;
};

type CatalogItem = {
  name: string;
  category: "UTILITY" | "MARKETING";
  language: string;
  headerType: "NONE" | "TEXT" | "DOCUMENT" | "IMAGE";
  headerText?: string;
  bodyText: string;
  footerText?: string;
  buttons?: Array<{ type: string; text: string; url?: string }>;
  variables: Array<{ param: string; name: string; sample: string }>;
  description: string;
  metaStatus: string;
  isApproved: boolean;
};

export function SendWhatsAppTemplateModal({
  open,
  onClose,
  token,
  contact,
  conversationId,
  onSent,
}: Props) {
  const [loading, setLoading] = useState(true);
  const [availableTemplates, setAvailableTemplates] = useState<CatalogItem[]>([]);
  const [selectedTemplateName, setSelectedTemplateName] = useState<string>("lead_enquiry_ack");
  const [variableValues, setVariableValues] = useState<Record<string, string>>({});
  const [isWindowOpen, setIsWindowOpen] = useState(false);
  const [lastInboundAt, setLastInboundAt] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [sending, setSending] = useState(false);
  const [optInStatus, setOptInStatus] = useState<"OPTED_IN" | "OPTED_OUT" | "MISSING_CONSENT">("MISSING_CONSENT");
  const [consentRecord, setConsentRecord] = useState<WhatsAppConsentRecord | null>(null);
  const [manualConsentConfirmed, setManualConsentConfirmed] = useState(false);
  const [manualConsentSource, setManualConsentSource] = useState("inbound_whatsapp");
  const [manualMarketingConsent, setManualMarketingConsent] = useState(false);
  const [manualConsentEvidence, setManualConsentEvidence] = useState("");
  const [invoiceDetails, setInvoiceDetails] = useState<InvoiceLookupData | null>(null);
  const [hasOutstandingInvoice, setHasOutstandingInvoice] = useState(false);

  // Load template catalog and lead variable preview from server
  const loadPreview = useCallback(
    async (templateName?: string) => {
      if (!token) return;
      setLoading(true);
      try {
        let loaded = false;
        if (contact?.id) {
          try {
            const res = await api.waGetLeadTemplatePreview(contact.id, templateName, token);
            if (res.success && res.data) {
              setAvailableTemplates(res.data.availableTemplates || []);
              setIsWindowOpen(Boolean(res.data.isWindowOpen));
              setLastInboundAt(res.data.lastInboundAt);

              if (res.data.consentRecord) {
                setConsentRecord(res.data.consentRecord);
                setOptInStatus(res.data.consentRecord.status);
              } else {
                const evaluated = evaluateWhatsAppConsent(contact, templateName || "lead_enquiry_ack", {
                  isCustomerWindowActive: Boolean(res.data.isWindowOpen),
                });
                setConsentRecord(evaluated);
                setOptInStatus(evaluated.status);
              }

              setInvoiceDetails(res.data.invoiceDetails || null);
              setHasOutstandingInvoice(Boolean(res.data.hasOutstandingInvoice));

              const tmpl = res.data.resolvedTemplate;
              if (tmpl?.template) {
                setSelectedTemplateName(tmpl.template.name);
                const initialVars: Record<string, string> = {};
                tmpl.variables.forEach((v) => {
                  initialVars[v.param] = v.resolvedValue;
                });
                setVariableValues(initialVars);
              }
              loaded = true;
            }
          } catch {
            // Best effort fallback to catalog below
          }
        }

        if (!loaded) {
          // Direct catalog load for conversations without linked CRM contact or when preview endpoint fails
          const catRes = await api.waGetCatalogTemplates(token);
          const rawCatalog = (catRes.success && Array.isArray(catRes.data) ? catRes.data : []) as Array<Record<string, unknown>>;
          if (rawCatalog.length > 0) {
            const mapped: CatalogItem[] = rawCatalog.map((t) => ({
              name: String(t.name),
              category: (t.category as "UTILITY" | "MARKETING") || "UTILITY",
              language: String(t.language || "en_US"),
              headerType: (t.headerType as "NONE" | "TEXT" | "DOCUMENT" | "IMAGE") || "NONE",
              headerText: t.headerText ? String(t.headerText) : undefined,
              bodyText: String(t.bodyText || ""),
              footerText: t.footerText ? String(t.footerText) : undefined,
              buttons: Array.isArray(t.buttons) ? (t.buttons as Array<{ type: string; text: string; url?: string }>) : undefined,
              variables: Array.isArray(t.variables) ? (t.variables as Array<{ param: string; name: string; sample: string }>) : [],
              description: String(t.description || ""),
              metaStatus: "APPROVED",
              isApproved: true,
            }));
            setAvailableTemplates(mapped);
            const defaultTmpl = mapped.find((m) => m.name === (templateName || "lead_enquiry_ack")) || mapped[0];
            if (defaultTmpl) {
              setSelectedTemplateName(defaultTmpl.name);
              const initialVars: Record<string, string> = {};
              defaultTmpl.variables.forEach((v) => {
                if (v.param === "{{1}}") initialVars[v.param] = contact?.name || "Customer";
                else if (v.param === "{{2}}") initialVars[v.param] = contact?.assignedToName || "Massive Mentor";
                else initialVars[v.param] = v.sample;
              });
              setVariableValues(initialVars);
            }
          }
        }
      } catch (err) {
        console.error("Preview load error:", err);
        toast.error("Could not load WhatsApp template details");
      } finally {
        setLoading(false);
      }
    },
    [contact, token]
  );

  useEffect(() => {
    if (open) {
      setConfirmed(false);
      setManualConsentConfirmed(false);
      setManualConsentEvidence("");
      loadPreview("lead_enquiry_ack");
    }
  }, [open, loadPreview]);

  // Selected template definition
  const selectedTemplate = useMemo(() => {
    return (
      availableTemplates.find((t) => t.name === selectedTemplateName) ||
      availableTemplates[0] ||
      null
    );
  }, [availableTemplates, selectedTemplateName]);

  // Handle template selection change
  const handleTemplateChange = (name: string) => {
    setSelectedTemplateName(name);
    setConfirmed(false);

    // Re-evaluate consent for newly selected template (accounting for marketing vs utility rules)
    const evaluated = evaluateWhatsAppConsent(contact, name, {
      isCustomerWindowActive: isWindowOpen,
      agentExplicitConsentConfirmation: manualConsentConfirmed && manualConsentEvidence
        ? {
            confirmed: true,
            marketingConsent: manualMarketingConsent,
            source: manualConsentSource,
            evidence: manualConsentEvidence,
          }
        : undefined,
    });
    setConsentRecord(evaluated);
    setOptInStatus(evaluated.status);

    const tmpl = availableTemplates.find((t) => t.name === name);
    if (tmpl) {
      // Re-resolve variables for this specific template using client resolver
      const resolved = resolveTemplateVariablesForLead(name, tmpl.variables, contact, {
        invoice: invoiceDetails || undefined,
      });
      const initial: Record<string, string> = {};
      resolved.forEach((v) => {
        initial[v.param] = v.resolvedValue;
      });
      setVariableValues(initial);
    }
  };

  // Reset variables back to lead defaults
  const handleResetVariables = () => {
    if (selectedTemplate) {
      const resolved = resolveTemplateVariablesForLead(
        selectedTemplate.name,
        selectedTemplate.variables,
        contact,
        {
          invoice: invoiceDetails || undefined,
        }
      );
      const initial: Record<string, string> = {};
      resolved.forEach((v) => {
        initial[v.param] = v.resolvedValue;
      });
      setVariableValues(initial);
      toast.info("Reset variables to Lead CRM fields");
    }
  };

  // Live rendered body text
  const renderedBody = useMemo(() => {
    if (!selectedTemplate) return "";
    let text = selectedTemplate.bodyText;
    selectedTemplate.variables.forEach((v) => {
      const val = variableValues[v.param] !== undefined ? variableValues[v.param] : v.sample;
      text = text.replace(new RegExp(v.param.replace(/[{()}]/g, "\\$&"), "g"), val || v.sample);
    });
    return text;
  }, [selectedTemplate, variableValues]);

  // Normalized Phone & Validation
  const phoneInfo = useMemo(
    () => normalizeIndianE164Phone(contact.whatsapp || contact.phone || ""),
    [contact.whatsapp, contact.phone]
  );

  // Dynamic re-evaluation of consent when agent toggles manual certification or marketing consent
  useEffect(() => {
    if (selectedTemplateName && contact.id) {
      const evaluated = evaluateWhatsAppConsent(contact, selectedTemplateName, {
        isCustomerWindowActive: isWindowOpen,
        agentExplicitConsentConfirmation:
          manualConsentConfirmed && manualConsentEvidence.trim().length > 3
            ? {
                confirmed: true,
                marketingConsent: manualMarketingConsent,
                source: manualConsentSource,
                evidence: manualConsentEvidence.trim(),
              }
            : undefined,
      });
      setConsentRecord(evaluated);
      setOptInStatus(evaluated.status);
    }
  }, [
    contact,
    selectedTemplateName,
    isWindowOpen,
    manualConsentConfirmed,
    manualConsentSource,
    manualConsentEvidence,
    manualMarketingConsent,
  ]);

  // Consent & Compliance Resolution
  const isConsentAllowed = Boolean(
    !contact?.id ||
    consentRecord?.isAllowedToSend ||
    (manualConsentConfirmed &&
      manualConsentEvidence.trim().length > 3 &&
      (selectedTemplate?.category !== "MARKETING" || manualMarketingConsent))
  );
  const isOptedOut = optInStatus === "OPTED_OUT" || consentRecord?.status === "OPTED_OUT";
  const isPhoneValid = phoneInfo.isValid;
  const isTemplateApproved = selectedTemplate?.isApproved === true || selectedTemplate?.metaStatus === "APPROVED" || selectedTemplate?.metaStatus === "CATALOG_DEFAULT";
  const areAllVariablesFilled = selectedTemplate
    ? selectedTemplate.variables.every((v) => (variableValues[v.param] || "").trim().length > 0)
    : false;

  const canSend =
    isPhoneValid &&
    isConsentAllowed &&
    !isOptedOut &&
    isTemplateApproved &&
    confirmed &&
    areAllVariablesFilled &&
    !sending;

  // Send action
  const handleSend = async () => {
    if (sending) return;
    if (isOptedOut) {
      toast.error("Cannot send: Contact has explicitly opted out of WhatsApp messages.");
      return;
    }
    if (!isConsentAllowed) {
      toast.error(
        consentRecord?.rejectionReason ||
          "Explicit affirmative WhatsApp opt-in is required before sending."
      );
      return;
    }
    if (!canSend || !selectedTemplate) {
      if (!isTemplateApproved) {
        toast.error(`Cannot send: Template "${selectedTemplate?.name}" is not approved by Meta yet.`);
        return;
      }
      if (!confirmed) {
        toast.error("Please confirm sending by checking the confirmation box.");
        return;
      }
      return;
    }

    setSending(true);
    try {
      let resData: { conversationId: string; messageId: string; waMessageId?: string } | null = null;
      if (contact?.id) {
        const res = await api.waSendLeadTemplate(
          {
            contactId: contact.id,
            templateName: selectedTemplate.name,
            templateLanguage: selectedTemplate.language || "en_US",
            variables: variableValues,
            confirmed: true,
            consentEvidence:
              manualConsentConfirmed && manualConsentEvidence.trim()
                ? {
                    confirmed: true,
                    marketingConsent: manualMarketingConsent,
                    source: manualConsentSource || "inbound_whatsapp",
                    evidence: manualConsentEvidence.trim(),
                  }
                : undefined,
          },
          token
        );

        if (res.success && res.data) {
          resData = {
            conversationId: res.data.conversationId,
            messageId: res.data.messageId,
            waMessageId: res.data.waMessageId || undefined,
          };
        } else {
          throw new Error(res.error || "Failed to send WhatsApp template");
        }
      } else if (conversationId) {
        // Direct conversation dispatch when conversation has no linked CRM Contact
        const templateParams = selectedTemplate.variables.map((v) => variableValues[v.param] || v.sample);
        const res = await api.sendWaMessage(
          conversationId,
          {
            templateName: selectedTemplate.name,
            templateLanguage: selectedTemplate.language || "en_US",
            templateParams,
          },
          token
        );
        if (res.success && res.data) {
          const rec = res.data as Record<string, unknown>;
          resData = {
            conversationId: String(rec.conversationId || conversationId),
            messageId: String(rec.id || ""),
            waMessageId: rec.waMessageId ? String(rec.waMessageId) : undefined,
          };
        } else {
          throw new Error(res.error || "Failed to send WhatsApp template to conversation");
        }
      } else {
        throw new Error("Missing recipient contact or conversation identifier");
      }

      if (resData) {
        const msgId = resData.waMessageId || resData.messageId || "dispatched";
        toast.success(
          `Template "${selectedTemplate.name}" dispatched to ${contact.name}! (Message ID: ${msgId})`
        );
        onSent?.(resData);
        onClose();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error sending WhatsApp template");
    } finally {
      setSending(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-950/30">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Send WhatsApp Template
              </h2>
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                +91 91829 20047
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              Recipient: <strong className="text-slate-800 dark:text-slate-200">{contact.name}</strong>{" "}
              {phoneInfo.isValid ? (
                <span className="font-mono text-slate-700 dark:text-slate-300">({phoneInfo.e164})</span>
              ) : contact.phone ? (
                `(${contact.phone})`
              ) : (
                ""
              )}{" "}
              {contact.company ? `· ${contact.company}` : ""}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <IconX className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Status Alert Grid: 24h Window, Meta Status, Opt-In Status */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 flex items-center gap-2.5">
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                  isWindowOpen
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                    : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                }`}
              >
                <IconClock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 dark:text-white">
                  {isWindowOpen ? "24-Hour Active" : "Outside 24-Hour"}
                </p>
                <p className="text-[11px] text-slate-500">
                  {isWindowOpen && lastInboundAt
                    ? `Session open (${new Date(lastInboundAt).toLocaleTimeString()})`
                    : isWindowOpen
                    ? "Active session"
                    : "Approved template required."}
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 flex items-center gap-2.5">
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                  isTemplateApproved
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                    : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                }`}
              >
                {isTemplateApproved ? <IconCheckCircle className="w-4 h-4" /> : <IconAlertCircle className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Meta Status:{" "}
                  <span
                    className={
                      isTemplateApproved
                        ? "text-emerald-600 dark:text-emerald-400 font-bold"
                        : "text-amber-600 dark:text-amber-400 font-bold"
                    }
                  >
                    {selectedTemplate?.metaStatus || "DRAFT"}
                  </span>
                </p>
                <p className="text-[11px] text-slate-500">
                  {isTemplateApproved ? "Verified & Approved" : "Submission required"}
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 flex items-center gap-2.5">
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                  isOptedOut
                    ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                    : consentRecord?.status === "OPTED_IN" || (manualConsentConfirmed && manualConsentEvidence)
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                    : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                }`}
              >
                <IconShieldCheck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Opt-In:{" "}
                  <span
                    className={
                      isOptedOut
                        ? "text-rose-600 dark:text-rose-400 font-bold"
                        : consentRecord?.status === "OPTED_IN" || (manualConsentConfirmed && manualConsentEvidence)
                        ? "text-emerald-600 dark:text-emerald-400 font-bold"
                        : "text-amber-600 dark:text-amber-400 font-bold"
                    }
                  >
                    {isOptedOut
                      ? "OPTED OUT"
                      : consentRecord?.status === "OPTED_IN" || (manualConsentConfirmed && manualConsentEvidence)
                      ? "AFFIRMATIVE OPT-IN"
                      : "MISSING OPT-IN"}
                  </span>
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {isOptedOut
                    ? "Messages blocked by policy"
                    : consentRecord?.status === "OPTED_IN"
                    ? `${consentRecord.optInSource || "Lead Consent"} · Verified`
                    : manualConsentConfirmed && manualConsentEvidence
                    ? "Agent-verified affirmative consent"
                    : "Consent evidence required"}
                </p>
              </div>
            </div>
          </div>

          {/* Opt-Out Warning Banner */}
          {isOptedOut && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 flex items-start gap-2.5">
              <IconAlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0" />
              <div className="text-xs text-rose-800 dark:text-rose-200">
                <p className="font-semibold">Recipient Has Opted Out of WhatsApp</p>
                <p className="mt-0.5 leading-relaxed">
                  This lead has explicitly opted out of WhatsApp messages or has revoked consent. Sending is blocked server-side and cannot be overridden.
                </p>
              </div>
            </div>
          )}

          {/* Marketing Consent Warning Banner */}
          {selectedTemplate?.category === "MARKETING" && consentRecord?.status === "OPTED_IN" && !consentRecord?.marketingConsent && !isOptedOut && (
            <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-300 dark:border-amber-800/60 flex items-start gap-2.5">
              <IconAlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
              <div className="text-xs text-amber-900 dark:text-amber-200">
                <p className="font-semibold">Independent Marketing Consent Required</p>
                <p className="mt-0.5 leading-relaxed">
                  This contact has opted in to transactional WhatsApp messages, but affirmative marketing consent is strictly required before sending promotional templates (&quot;{selectedTemplate.name}&quot;).
                </p>
              </div>
            </div>
          )}

          {/* Missing Consent & Affirmative Opt-In Capture Card */}
          {consentRecord?.status === "MISSING_CONSENT" && !isOptedOut && (
            <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-300 dark:border-amber-800/60 text-xs space-y-2.5">
              <div className="flex items-start gap-2">
                <IconShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold text-amber-900 dark:text-amber-200">
                    WhatsApp Affirmative Opt-In Required
                  </p>
                  <p className="text-[11.5px] text-amber-800 dark:text-amber-300 mt-0.5 leading-relaxed">
                    Meta Cloud API policies strictly require explicit affirmative opt-in before sending business-initiated messages and all MARKETING templates. Missing consent fields cannot be treated as opt-in.
                  </p>
                </div>
              </div>

              <label className="flex items-start gap-2 cursor-pointer bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-amber-200 dark:border-amber-900/60">
                <input
                  type="checkbox"
                  checked={manualConsentConfirmed}
                  onChange={(e) => setManualConsentConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-amber-400 text-emerald-600 focus:ring-emerald-500"
                />
                <div className="text-[11px] text-slate-700 dark:text-slate-300">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    I certify that this recipient provided verifiable affirmative WhatsApp opt-in.
                  </span>
                  <p className="text-[10.5px] text-slate-500 mt-0.5">
                    Consent timestamp, source, and evidence will be recorded and audited on the Lead timeline.
                  </p>
                </div>
              </label>

              {manualConsentConfirmed && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                      Consent Source
                    </label>
                    <select
                      value={manualConsentSource}
                      onChange={(e) => {
                        const src = e.target.value;
                        setManualConsentSource(src);
                        if (src === "inbound_whatsapp" && !manualConsentEvidence.trim()) {
                          setManualConsentEvidence(
                            lastInboundAt
                              ? `Customer initiated WhatsApp enquiry on ${new Date(lastInboundAt).toLocaleString()}`
                              : "Customer initiated WhatsApp message requesting information"
                          );
                        }
                      }}
                      className="w-full text-xs px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                    >
                      <option value="inbound_whatsapp">Inbound WhatsApp Message</option>
                      <option value="web_inquiry_form">Web Inquiry Form Checkbox</option>
                      <option value="lead_capture_form">Lead Capture / Registration</option>
                      <option value="direct_phone_consent">Direct Phone / Verbal Opt-In</option>
                      <option value="contract_agreement">Commercial Contract / Agreement</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                      Consent Evidence Note
                    </label>
                    <input
                      type="text"
                      value={manualConsentEvidence}
                      onChange={(e) => setManualConsentEvidence(e.target.value)}
                      placeholder={
                        manualConsentSource === "inbound_whatsapp"
                          ? (lastInboundAt
                              ? `Inbound WhatsApp msg on ${new Date(lastInboundAt).toLocaleDateString()}: 'Customer requested details'`
                              : "e.g. Inbound message received: 'Please send course brochure'")
                          : "e.g. Lead signed opt-in form on 2026-11-09"
                      }
                      className="w-full text-xs px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>

                  {/* Independent Marketing Consent Checkbox */}
                  <div className="sm:col-span-2 pt-1">
                    <label className="flex items-start gap-2 cursor-pointer bg-white dark:bg-slate-900 p-2 rounded-md border border-slate-200 dark:border-slate-700 text-xs">
                      <input
                        type="checkbox"
                        checked={manualMarketingConsent}
                        onChange={(e) => setManualMarketingConsent(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-emerald-600 focus:ring-emerald-500"
                      />
                      <div className="text-slate-700 dark:text-slate-300 text-[11px] leading-tight">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          Grant Promotional / Marketing WhatsApp Consent
                        </span>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          Customer explicitly agreed to receive marketing broadcasts, special offers, and promotional brochures in addition to transactional updates.
                        </p>
                      </div>
                    </label>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Payment Reminder Invoice Status Banner */}
          {selectedTemplateName === "payment_reminder" && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                hasOutstandingInvoice && invoiceDetails
                  ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200"
                  : "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200"
              }`}
            >
              <IconFileText className="w-4 h-4 mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">
                  {hasOutstandingInvoice && invoiceDetails
                    ? `Linked Invoice Found: ${invoiceDetails.number}`
                    : "No Outstanding Invoice Record Linked"}
                </p>
                <p className="mt-0.5 leading-relaxed">
                  {hasOutstandingInvoice && invoiceDetails
                    ? `Total: ₹${invoiceDetails.total} · Outstanding: ₹${invoiceDetails.outstandingAmount} · Due: ${
                        invoiceDetails.dueDate
                          ? new Date(invoiceDetails.dueDate).toLocaleDateString("en-IN")
                          : "Immediate"
                      }. Outstanding balance automatically resolved.`
                    : "No unpaid invoice is associated with this lead. Please enter the invoice reference and payable amount manually below."}
                </p>
              </div>
            </div>
          )}

          {/* Warning Banner when current WABA has 0 approved templates */}
          {!isTemplateApproved && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex items-start gap-2.5">
              <IconAlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
              <div className="text-xs text-amber-800 dark:text-amber-200">
                <p className="font-semibold">Meta Approval Required Before Sending</p>
                <p className="mt-0.5 leading-relaxed">
                  Meta Cloud API requires templates to be reviewed and approved by Meta before they can be sent to recipients.
                  You can inspect the <strong>lead field resolution</strong> and <strong>WhatsApp bubble preview</strong> below.
                  To submit templates to Meta for approval, visit the{" "}
                  <span className="font-semibold underline">Templates & Approvals</span> tab in WhatsApp Dashboard.
                </p>
              </div>
            </div>
          )}

          {/* Main 2-Column Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Column: Template Picker & Variable Form (6 cols) */}
            <div className="lg:col-span-6 space-y-4">
              {/* Template Picker */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Select WhatsApp Template
                </label>
                <select
                  value={selectedTemplateName}
                  onChange={(e) => handleTemplateChange(e.target.value)}
                  disabled={loading}
                  className="w-full text-xs px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {availableTemplates.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.name} ({t.category} · {t.metaStatus})
                    </option>
                  ))}
                </select>
                {selectedTemplate && (
                  <p className="text-[11px] text-slate-500 mt-1">{selectedTemplate.description}</p>
                )}
              </div>

              {/* Dynamic Variable Resolver Fields */}
              <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                      Dynamic Variable Mapping
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Auto-resolved from Lead fields with template-specific mapping.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetVariables}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
                    title="Restore auto-mapped lead values"
                  >
                    <IconRefresh className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                </div>

                {loading ? (
                  <div className="p-4 text-center text-xs text-slate-400">Loading lead variables...</div>
                ) : !selectedTemplate || selectedTemplate.variables.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No variables in this template.</p>
                ) : (
                  <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
                    {selectedTemplate.variables.map((v) => (
                      <div
                        key={v.param}
                        className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/20"
                      >
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold mr-1">
                              {v.param}
                            </span>
                            {v.name}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {v.param === "{{1}}"
                              ? "contact.name"
                              : v.param === "{{2}}"
                              ? "product / interest"
                              : "lead follow-up"}
                          </span>
                        </div>
                        <input
                          type="text"
                          value={variableValues[v.param] || ""}
                          onChange={(e) =>
                            setVariableValues((prev) => ({ ...prev, [v.param]: e.target.value }))
                          }
                          className="w-full text-xs px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                          placeholder={v.sample}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: WhatsApp Simulator Preview (6 cols) */}
            <div className="lg:col-span-6 flex flex-col items-center">
              <label className="block w-full text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5 text-left">
                WhatsApp Message Preview
              </label>

              {/* Chat Canvas Device Container */}
              <div className="w-full max-w-sm rounded-2xl border-4 border-slate-800 bg-[#E5DDD5] dark:bg-slate-950 shadow-lg overflow-hidden flex flex-col">
                {/* Simulator Header */}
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
                <div className="p-3 flex-1 flex flex-col justify-end min-h-[280px] bg-[radial-gradient(#cfd8dc_1px,transparent_1px)] dark:bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:14px_14px]">
                  {/* WhatsApp Message Bubble */}
                  <div className="bg-white dark:bg-slate-900 rounded-lg rounded-tr-none shadow p-3 max-w-[92%] ml-auto text-slate-900 dark:text-white space-y-2 text-xs border border-slate-100 dark:border-slate-800">
                    {/* Header Component */}
                    {selectedTemplate?.headerType === "TEXT" && selectedTemplate.headerText && (
                      <div className="font-bold text-xs text-slate-900 dark:text-white pb-1 border-b border-slate-100 dark:border-slate-800">
                        {selectedTemplate.headerText}
                      </div>
                    )}

                    {selectedTemplate?.headerType === "DOCUMENT" && (
                      <div className="rounded-md bg-slate-50 dark:bg-slate-800/80 p-2 flex items-center gap-2 border border-slate-200 dark:border-slate-700">
                        <div className="w-7 h-7 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center shrink-0">
                          <IconFileText className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[11px] truncate">
                            {variableValues["{{2}}"] || "Document.pdf"}
                          </p>
                          <p className="text-[9px] text-slate-400">PDF Document Attachment</p>
                        </div>
                      </div>
                    )}

                    {/* Body Component */}
                    <div className="whitespace-pre-wrap leading-relaxed text-[11.5px] text-slate-800 dark:text-slate-200">
                      {renderedBody}
                    </div>

                    {/* Footer Component */}
                    {selectedTemplate?.footerText && (
                      <p className="text-[10px] text-slate-400 pt-1">{selectedTemplate.footerText}</p>
                    )}

                    {/* Interactive Action Buttons */}
                    {selectedTemplate?.buttons && selectedTemplate.buttons.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                        {selectedTemplate.buttons.map((b, i) => (
                          <div
                            key={i}
                            className="w-full text-center py-1.5 px-2 rounded bg-slate-50 dark:bg-slate-800 text-[#00A884] dark:text-emerald-400 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                          >
                            {b.text}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer & Confirmation Controls */}
        <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <label className="flex items-start gap-2.5 cursor-pointer max-w-lg">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              disabled={!isTemplateApproved || isOptedOut || !isPhoneValid || !isConsentAllowed}
              className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 disabled:opacity-50"
            />
            <span className="text-xs text-slate-600 dark:text-slate-400">
              I explicitly confirm dispatching this approved template to{" "}
              <strong className="text-slate-800 dark:text-slate-200">{contact.name}</strong> at{" "}
              <strong className="font-mono text-slate-800 dark:text-slate-200">
                {phoneInfo.isValid ? phoneInfo.e164 : contact.phone || "unknown"}
              </strong>.
            </span>
          </label>

          <div className="flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={sending}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl border border-slate-200 dark:border-slate-700 transition"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleSend}
              disabled={!canSend}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl text-white shadow-sm transition ${
                canSend
                  ? "bg-emerald-600 hover:bg-emerald-700 active:scale-95 cursor-pointer"
                  : "bg-slate-400 dark:bg-slate-700 cursor-not-allowed opacity-60"
              }`}
              title={
                !isTemplateApproved
                  ? "Template must be APPROVED by Meta before sending"
                  : !confirmed
                  ? "Please check the confirmation box"
                  : !areAllVariablesFilled
                  ? "All variables must be filled"
                  : "Send template via Meta Cloud API"
              }
            >
              <IconSend className={`w-3.5 h-3.5 ${sending ? "animate-pulse" : ""}`} />
              <span>{sending ? "Sending..." : "Send Template"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
