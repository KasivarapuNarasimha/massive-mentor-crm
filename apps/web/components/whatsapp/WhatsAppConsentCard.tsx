"use client";

import { useState, useEffect, useCallback } from "react";
import { api } from "@/lib/api";

export interface WhatsAppConsentHistoryItem {
  id: string;
  timestamp: string;
  action: string;
  status: string;
  marketingConsent: boolean;
  source: string;
  evidence: string;
  reason?: string;
  capturedByUserId: string;
  capturedByName: string;
  capturedByEmail?: string;
}

export interface WhatsAppConsentData {
  contact: {
    id: string;
    name: string;
    phone: string | null;
    whatsapp: string | null;
    company: string | null;
    email: string | null;
    normalizedPhone: string | null;
    e164Phone: string | null;
    isPhoneValid: boolean;
  };
  consent: {
    status: "OPTED_IN" | "OPTED_OUT" | "MISSING_CONSENT";
    optIn: boolean;
    marketingConsent: boolean;
    source: string | null;
    timestamp: string | null;
    evidence: string | null;
    inboundRef?: string | null;
    capturedBy: string | null;
    capturedByUserId: string | null;
  };
  optOut: {
    optedOut: boolean;
    timestamp: string | null;
    reason: string | null;
    capturedBy: string | null;
    capturedByUserId: string | null;
  };
  history: WhatsAppConsentHistoryItem[];
}

const SOURCE_LABELS: Record<string, string> = {
  phone_call: "Inbound Phone Call / Verbal Confirmation",
  website_form: "Website Enquiry Form (Checkbox Checked)",
  inbound_whatsapp: "Inbound WhatsApp Request from Customer",
  in_person: "In-Person Meeting / Walk-in",
  email: "Email Request from Customer",
  signed_contract: "Signed Proposal / Agreement",
};

export function WhatsAppConsentCard({
  contactId,
  contactName,
  token,
  onConsentChange,
}: {
  contactId: string;
  contactName?: string;
  token?: string | null;
  onConsentChange?: (updated: WhatsAppConsentData) => void;
}) {
  const [data, setData] = useState<WhatsAppConsentData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modals state
  const [showOptInModal, setShowOptInModal] = useState(false);
  const [showOptOutModal, setShowOptOutModal] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  // Form states
  const [formAffirmativeCheck, setFormAffirmativeCheck] = useState(false);
  const [formSource, setFormSource] = useState("phone_call");
  const [formMarketingCheck, setFormMarketingCheck] = useState(false);
  const [formEvidence, setFormEvidence] = useState("");
  const [optOutReason, setOptOutReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchConsent = useCallback(async () => {
    if (!token || !contactId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getContactWhatsAppConsent(contactId, token);
      if (res.success && res.data) {
        setData(res.data);
      } else {
        setError(res.error || "Failed to load WhatsApp consent");
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error fetching consent");
    } finally {
      setLoading(false);
    }
  }, [contactId, token]);

  useEffect(() => {
    void fetchConsent();
  }, [fetchConsent]);

  const handleRecordConsent = async () => {
    if (!formAffirmativeCheck) {
      setActionError("Please confirm customer provided explicit affirmative consent.");
      return;
    }
    if (!formEvidence.trim() || formEvidence.trim().length < 5) {
      setActionError("Please provide verifiable consent evidence or notes (min 5 characters).");
      return;
    }

    setSubmitting(true);
    setActionError(null);
    try {
      const res = await api.recordContactWhatsAppConsent(
        contactId,
        {
          optIn: true,
          marketingConsent: formMarketingCheck,
          source: formSource,
          evidence: formEvidence.trim(),
        },
        token
      );
      if (res.success && res.data) {
        const updated = res.data as unknown as WhatsAppConsentData;
        setData(updated);
        setShowOptInModal(false);
        setFormEvidence("");
        setFormAffirmativeCheck(false);
        setFormMarketingCheck(false);
        onConsentChange?.(updated);
      } else {
        setActionError(res.error || "Failed to record consent.");
      }
    } catch (e: unknown) {
      setActionError(e instanceof Error ? e.message : "Error recording consent.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordOptOut = async () => {
    if (!optOutReason.trim() || optOutReason.trim().length < 3) {
      setActionError("Please provide a reason for opt-out (min 3 characters).");
      return;
    }

    setSubmitting(true);
    setActionError(null);
    try {
      const res = await api.recordContactWhatsAppOptOut(
        contactId,
        {
          reason: optOutReason.trim(),
        },
        token
      );
      if (res.success && res.data) {
        const updated = res.data as unknown as WhatsAppConsentData;
        setData(updated);
        setShowOptOutModal(false);
        setOptOutReason("");
        onConsentChange?.(updated);
      } else {
        setActionError(res.error || "Failed to record opt-out.");
      }
    } catch (e: unknown) {
      setActionError(e instanceof Error ? e.message : "Error recording opt-out.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mt-4 p-4 border border-border rounded-lg bg-card/60 animate-pulse text-xs text-muted-foreground flex items-center gap-2">
        <span className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        Loading WhatsApp consent profile...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mt-4 p-3 border border-red-500/30 rounded-lg bg-red-500/10 text-xs text-red-500 flex justify-between items-center">
        <span>{error || "WhatsApp consent unavailable"}</span>
        <button
          type="button"
          onClick={() => void fetchConsent()}
          className="underline hover:text-red-400 font-medium ml-2"
        >
          Retry
        </button>
      </div>
    );
  }

  const status = data.consent.status;
  const isOptedIn = status === "OPTED_IN";
  const isOptedOut = status === "OPTED_OUT";
  const isMissing = status === "MISSING_CONSENT";

  return (
    <div className="mt-4 border border-border rounded-lg bg-card shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-border bg-muted/40 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center font-bold text-xs shrink-0">
            WA
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              WhatsApp Consent & Compliance
            </h3>
            <p className="text-[11px] text-muted-foreground">
              Affirmative opt-in status, marketing permissions, and audit trail
            </p>
          </div>
        </div>

        {/* Status Badge */}
        <div>
          {isOptedIn && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Opted In
            </span>
          )}
          {isOptedOut && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
              Opted Out
            </span>
          )}
          {isMissing && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              Not Recorded
            </span>
          )}
        </div>
      </div>

      {/* Body Content */}
      <div className="p-4 space-y-3.5 text-xs">
        {/* Opted-Out Banner */}
        {isOptedOut && (
          <div className="p-3 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300">
            <div className="font-semibold flex items-center gap-1.5">
              <span>⛔</span> WhatsApp Communication Prohibited
            </div>
            <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
              Contact opted out of WhatsApp messages on{" "}
              {data.optOut.timestamp ? new Date(data.optOut.timestamp).toLocaleString() : "record"}. All template dispatches are blocked.
            </p>
            {data.optOut.reason && (
              <div className="mt-2 text-[11px] bg-background/80 p-2 rounded border border-rose-500/20">
                <span className="font-medium text-foreground">Reason: </span>
                <span>{data.optOut.reason}</span>
              </div>
            )}
            {data.optOut.capturedBy && (
              <div className="mt-1 text-[10px] text-muted-foreground">
                Recorded by: <span className="font-medium text-foreground">{data.optOut.capturedBy}</span>
              </div>
            )}
          </div>
        )}

        {/* Missing Consent Banner */}
        {isMissing && (
          <div className="p-3 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200">
            <div className="font-semibold flex items-center gap-1.5">
              <span>⚠️</span> No Affirmative Opt-In Recorded
            </div>
            <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
              Business-initiated templates outside the 24-hour service window and all marketing templates will be strictly blocked until explicit consent is recorded.
            </p>
          </div>
        )}

        {/* Active Opt-In Metadata */}
        {isOptedIn && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="p-2.5 rounded bg-muted/40 border border-border">
                <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground block">
                  Transactional / Utility
                </span>
                <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5 inline-flex items-center gap-1">
                  ✓ Permitted
                </span>
                <span className="text-[10px] text-muted-foreground block mt-0.5">
                  Order updates, appointments, acknowledgements
                </span>
              </div>

              <div className="p-2.5 rounded bg-muted/40 border border-border">
                <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground block">
                  Promotional / Marketing
                </span>
                {data.consent.marketingConsent ? (
                  <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5 inline-flex items-center gap-1">
                    ✓ Permitted (Explicit Marketing Opt-In)
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 mt-0.5 inline-flex items-center gap-1">
                    ✕ Restricted (General Only)
                  </span>
                )}
                <span className="text-[10px] text-muted-foreground block mt-0.5">
                  Offers, brochures, re-engagement messages
                </span>
              </div>
            </div>

            {/* Evidence & Provenance */}
            <div className="p-3 rounded bg-muted/30 border border-border space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                <div>
                  <span className="text-muted-foreground">Source: </span>
                  <span className="font-medium text-foreground">
                    {SOURCE_LABELS[data.consent.source || ""] || data.consent.source || "Direct Lead Confirmation"}
                  </span>
                </div>
                {data.consent.timestamp && (
                  <div className="text-muted-foreground text-[10px]">
                    Captured: {new Date(data.consent.timestamp).toLocaleString()}
                  </div>
                )}
              </div>

              {data.consent.evidence && (
                <div className="text-[11px] text-foreground bg-background p-2 rounded border border-border/80">
                  <span className="text-muted-foreground font-medium">Evidence / Note: </span>
                  {data.consent.evidence}
                </div>
              )}

              {data.consent.inboundRef && (
                <div className="text-[10.5px] text-muted-foreground flex items-center gap-1 font-mono pt-0.5">
                  <span>Inbound Message Ref:</span>
                  <span className="text-foreground bg-muted/60 px-1.5 py-0.5 rounded text-[10px]">
                    {data.consent.inboundRef}
                  </span>
                </div>
              )}

              {data.consent.capturedBy && (
                <div className="text-[10px] text-muted-foreground pt-0.5">
                  Captured by: <span className="font-medium text-foreground">{data.consent.capturedBy}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActionError(null);
                setFormAffirmativeCheck(false);
                setFormMarketingCheck(data.consent.marketingConsent);
                setFormEvidence("");
                setShowOptInModal(true);
              }}
              className="px-3 py-1.5 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition shadow-sm"
            >
              {isOptedIn ? "Update Consent / Scopes" : "Record WhatsApp Consent"}
            </button>

            {!isOptedOut && (
              <button
                type="button"
                onClick={() => {
                  setActionError(null);
                  setOptOutReason("");
                  setShowOptOutModal(true);
                }}
                className="px-3 py-1.5 rounded-md text-xs font-medium bg-destructive/10 text-destructive border border-destructive/30 hover:bg-destructive/20 transition"
              >
                Record Opt-Out
              </button>
            )}
          </div>

          {data.history && data.history.length > 0 && (
            <button
              type="button"
              onClick={() => setShowHistory((h) => !h)}
              className="text-xs text-muted-foreground hover:text-foreground underline"
            >
              {showHistory ? "Hide Audit History" : `View Consent History (${data.history.length})`}
            </button>
          )}
        </div>

        {/* Append-Only Consent History Audit Trail */}
        {showHistory && data.history && data.history.length > 0 && (
          <div className="mt-3 pt-3 border-t border-border space-y-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Append-Only Consent Audit History
            </h4>
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {data.history.map((entry, idx) => (
                <div
                  key={entry.id || idx}
                  className="p-2.5 rounded bg-muted/30 border border-border text-[11px] space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        entry.status === "OPTED_IN"
                          ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                          : "bg-rose-500/20 text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {entry.action === "OPT_OUT" ? "OPT-OUT" : "OPT-IN"}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {new Date(entry.timestamp).toLocaleString()}
                    </span>
                  </div>

                  <div className="text-foreground">
                    {entry.status === "OPTED_IN" ? (
                      <span>
                        Scope: {entry.marketingConsent ? "General + Marketing" : "General Only"} (via{" "}
                        {SOURCE_LABELS[entry.source] || entry.source})
                      </span>
                    ) : (
                      <span>Reason: {entry.reason || entry.evidence || "Opt-out requested"}</span>
                    )}
                  </div>

                  {entry.evidence && entry.status === "OPTED_IN" && (
                    <div className="text-[10px] text-muted-foreground italic">
                      &ldquo;{entry.evidence}&rdquo;
                    </div>
                  )}

                  <div className="text-[9px] text-muted-foreground">
                    Agent: <span className="font-medium text-foreground">{entry.capturedByName}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Record / Update Consent Modal */}
      {showOptInModal && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/60">
          <div className="bg-card border border-border shadow-xl rounded-lg max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="font-semibold text-foreground text-sm flex items-center gap-2">
                <span>🛡️</span> Record WhatsApp Affirmative Consent
              </h3>
              <button
                type="button"
                onClick={() => setShowOptInModal(false)}
                className="text-muted-foreground hover:text-foreground text-lg leading-none"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-muted-foreground">
              Record affirmative consent provided by <span className="font-semibold text-foreground">{contactName || data.contact.name}</span>. This creates a permanent, immutable audit entry.
            </p>

            {actionError && (
              <div className="p-2.5 rounded bg-red-500/10 border border-red-500/30 text-red-500 text-xs">
                {actionError}
              </div>
            )}

            <div className="space-y-3 text-xs">
              {/* Affirmative Check */}
              <label className="flex items-start gap-2.5 p-2.5 rounded bg-muted/40 border border-border cursor-pointer">
                <input
                  type="checkbox"
                  checked={formAffirmativeCheck}
                  onChange={(e) => setFormAffirmativeCheck(e.target.checked)}
                  className="mt-0.5 rounded border-border text-primary focus:ring-primary"
                />
                <span className="text-foreground leading-tight">
                  <strong className="block text-xs font-semibold">Affirmative Consent Provided</strong>
                  The customer explicitly and affirmatively opted in to receive WhatsApp business communications.
                </span>
              </label>

              {/* Source Select */}
              <div>
                <label className="block text-muted-foreground font-medium mb-1">
                  Consent Source / Channel <span className="text-red-500">*</span>
                </label>
                <select
                  value={formSource}
                  onChange={(e) => setFormSource(e.target.value)}
                  className="w-full px-3 py-1.5 rounded border border-border bg-background text-foreground text-xs"
                >
                  <option value="phone_call">Inbound Phone Call / Verbal Confirmation</option>
                  <option value="website_form">Website Enquiry Form (Checkbox Checked)</option>
                  <option value="inbound_whatsapp">Inbound WhatsApp Request from Customer</option>
                  <option value="in_person">In-Person Meeting / Walk-in</option>
                  <option value="email">Email Request from Customer</option>
                  <option value="signed_contract">Signed Proposal / Contract / Agreement</option>
                </select>
              </div>

              {/* Marketing Consent Independent Checkbox */}
              <label className="flex items-start gap-2.5 p-2.5 rounded bg-muted/40 border border-border cursor-pointer">
                <input
                  type="checkbox"
                  checked={formMarketingCheck}
                  onChange={(e) => setFormMarketingCheck(e.target.checked)}
                  className="mt-0.5 rounded border-border text-primary focus:ring-primary"
                />
                <span className="text-foreground leading-tight">
                  <strong className="block text-xs font-semibold">Grant Promotional / Marketing Consent</strong>
                  Customer agreed to receive marketing broadcasts, special offers, and promotional brochures in addition to transactional updates.
                </span>
              </label>

              {/* Evidence Textarea */}
              <div>
                <label className="block text-muted-foreground font-medium mb-1">
                  Verifiable Evidence / Reference Note <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={formEvidence}
                  onChange={(e) => setFormEvidence(e.target.value)}
                  placeholder="e.g., Confirmed verbally during follow-up call #402 at 11:30 AM; customer requested proposal on WhatsApp."
                  rows={3}
                  className="w-full px-3 py-2 rounded border border-border bg-background text-foreground text-xs placeholder:text-muted-foreground/60 resize-none"
                />
                <span className="text-[10px] text-muted-foreground">
                  Provide call ticket ID, form ID, or detailed context. Never fabricate evidence.
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setShowOptInModal(false)}
                disabled={submitting}
                className="px-3 py-1.5 rounded text-xs border border-border hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleRecordConsent()}
                disabled={submitting}
                className="px-4 py-1.5 rounded text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 flex items-center gap-1.5"
              >
                {submitting && (
                  <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                )}
                Save Affirmative Consent
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Record Opt-Out Modal */}
      {showOptOutModal && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/60">
          <div className="bg-card border border-border shadow-xl rounded-lg max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="font-semibold text-destructive text-sm flex items-center gap-2">
                <span>⛔</span> Record WhatsApp Opt-Out
              </h3>
              <button
                type="button"
                onClick={() => setShowOptOutModal(false)}
                className="text-muted-foreground hover:text-foreground text-lg leading-none"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-muted-foreground">
              Recording an opt-out will <strong className="text-destructive font-semibold">immediately block all WhatsApp template sends</strong> to {contactName || data.contact.name}.
            </p>

            {actionError && (
              <div className="p-2.5 rounded bg-red-500/10 border border-red-500/30 text-red-500 text-xs">
                {actionError}
              </div>
            )}

            <div className="space-y-2 text-xs">
              <label className="block text-muted-foreground font-medium">
                Reason for Opt-Out <span className="text-red-500">*</span>
              </label>
              <textarea
                value={optOutReason}
                onChange={(e) => setOptOutReason(e.target.value)}
                placeholder="e.g., Customer sent STOP or verbally requested to be removed from WhatsApp messaging."
                rows={3}
                className="w-full px-3 py-2 rounded border border-border bg-background text-foreground text-xs placeholder:text-muted-foreground/60 resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setShowOptOutModal(false)}
                disabled={submitting}
                className="px-3 py-1.5 rounded text-xs border border-border hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleRecordOptOut()}
                disabled={submitting}
                className="px-4 py-1.5 rounded text-xs font-medium bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50 flex items-center gap-1.5"
              >
                {submitting && (
                  <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                )}
                Confirm Opt-Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
