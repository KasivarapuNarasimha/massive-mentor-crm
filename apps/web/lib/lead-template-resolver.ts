/**
 * Client-Side Lead to WhatsApp Template Variable Resolver
 *
 * Deterministic mapping of lead fields to Meta template placeholders.
 */

export interface ContactLeadFields {
  id?: string;
  name?: string | null;
  company?: string | null;
  email?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  status?: string | null;
  value?: number | string | { toString(): string } | null;
  assignedTo?: string | null;
  assignedToName?: string | null;
  nextFollowUp?: string | Date | null;
  customFields?: Record<string, unknown> | null | unknown;
  industry?: string | null;
}

export interface InvoiceLookupData {
  number: string;
  total: number | string | { toString(): string };
  outstandingAmount?: number | string | null;
  dueDate?: string | Date | null;
  status?: string;
}

export interface ResolvedVariable {
  param: string;        // e.g. "{{1}}"
  name: string;         // e.g. "Customer Name"
  leadField: string;    // e.g. "Lead Name (contact.name)"
  resolvedValue: string;
  sample: string;
}

export function normalizeIndianE164Phone(rawPhone: string | null | undefined): {
  digits: string;
  e164: string;
  localTen: string;
  isValid: boolean;
  hasDuplicateCountryCode: boolean;
} {
  if (!rawPhone) {
    return { digits: "", e164: "", localTen: "", isValid: false, hasDuplicateCountryCode: false };
  }

  let digits = String(rawPhone).replace(/\D/g, "");

  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0") && digits.length === 11) digits = digits.slice(1);

  let hasDuplicateCountryCode = false;
  if (digits.length === 14 && digits.startsWith("9191") && /^[6-9]/.test(digits.slice(4))) {
    hasDuplicateCountryCode = true;
    digits = digits.slice(2);
  } else if (digits.length === 12 && digits.startsWith("91") && digits.slice(2).startsWith("91") && /^[6-9]/.test(digits.slice(4))) {
    hasDuplicateCountryCode = true;
    digits = digits.slice(2);
  }

  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return {
      digits: `91${digits}`,
      e164: `+91${digits}`,
      localTen: digits,
      isValid: true,
      hasDuplicateCountryCode,
    };
  }

  if (digits.length === 12 && digits.startsWith("91") && /^[6-9]/.test(digits.slice(2))) {
    return {
      digits,
      e164: `+${digits}`,
      localTen: digits.slice(2),
      isValid: true,
      hasDuplicateCountryCode,
    };
  }

  if (digits.length >= 10 && digits.length <= 15) {
    const local = digits.length > 10 ? digits.slice(-10) : digits;
    return {
      digits,
      e164: `+${digits}`,
      localTen: local,
      isValid: true,
      hasDuplicateCountryCode,
    };
  }

  return { digits, e164: digits ? `+${digits}` : "", localTen: digits, isValid: false, hasDuplicateCountryCode };
}

export function extractProductInterest(contact: ContactLeadFields): string {
  const cf = contact.customFields as Record<string, unknown> | null | undefined;
  if (cf && typeof cf === "object") {
    for (const key of ["service", "services", "product", "products", "interestedIn", "interested_in", "program", "course", "requirement"]) {
      const val = (cf as Record<string, unknown>)[key];
      if (typeof val === "string" && val.trim()) return val.trim();
      if (Array.isArray(val) && val.length > 0) {
        const parts = val.filter((v) => typeof v === "string" && v.trim()) as string[];
        if (parts.length) return parts.join(", ");
      }
    }
  }
  if (contact.industry && contact.industry.trim()) return `${contact.industry.trim()} Solutions`;
  if (contact.company && contact.company.trim()) return contact.company.trim();
  return "AI CRM & WhatsApp Cloud API Solutions";
}

export function formatIndianCurrency(amount: number | string | { toString(): string } | null | undefined): string {
  if (amount == null || amount === "") return "0";
  const num = typeof amount === "number" ? amount : parseFloat(String(amount).replace(/[^\d.]/g, ""));
  if (isNaN(num)) return String(amount);
  return num.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

export function formatAppointmentDate(dateInput?: string | Date | null): string {
  if (!dateInput) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return formatDateWithSuffix(tomorrow);
  }
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return String(dateInput);
  return formatDateWithSuffix(d);
}

function formatDateWithSuffix(d: Date): string {
  const day = d.getDate();
  const suffix = (day >= 11 && day <= 13) ? "th" : ["th", "st", "nd", "rd", "th", "th", "th", "th", "th", "th"][day % 10] || "th";
  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  return `${day}${suffix} ${monthNames[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatAppointmentTime(dateInput?: string | Date | null): string {
  if (!dateInput) return "11:00 AM IST";
  if (typeof dateInput === "string" && /^\d{1,2}:\d{2}\s*(am|pm)?/i.test(dateInput.trim())) {
    const str = dateInput.trim();
    return str.toUpperCase().includes("IST") ? str : `${str} IST`;
  }
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return String(dateInput);
  const timeStr = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
  return `${timeStr} IST`;
}

export function resolveTemplateVariablesForLead(
  templateName: string,
  variablesSchema: Array<{ param: string; name: string; sample: string }>,
  contact: ContactLeadFields,
  options?: {
    advisorName?: string;
    invoice?: InvoiceLookupData;
    customValues?: Record<string, string>;
  }
): ResolvedVariable[] {
  const overrides = options?.customValues || {};
  const cf = (contact.customFields as Record<string, unknown> | null | undefined) || {};
  const customerName = (contact.name || "").trim() || "Valued Customer";
  const productInterest = extractProductInterest(contact);
  const advisor = options?.advisorName || contact.assignedToName || "Massive Mentor Advisor";

  return variablesSchema.map((v) => {
    let resolved = "";
    let leadField = "";

    switch (templateName) {
      case "appointment_confirmation":
        if (v.param === "{{1}}") {
          leadField = "Lead Name (contact.name)";
          resolved = customerName;
        } else if (v.param === "{{2}}") {
          leadField = "Assigned Advisor (assignedToName)";
          resolved = advisor;
        } else if (v.param === "{{3}}") {
          leadField = "Appointment Date";
          if (cf.appointment_date || cf.appointmentDate || cf.date) {
            resolved = formatAppointmentDate(String(cf.appointment_date || cf.appointmentDate || cf.date));
          } else if (contact.nextFollowUp) {
            resolved = formatAppointmentDate(contact.nextFollowUp);
          } else {
            resolved = formatAppointmentDate(null);
          }
        } else if (v.param === "{{4}}") {
          leadField = "Appointment Time";
          if (cf.appointment_time || cf.appointmentTime || cf.time) {
            resolved = formatAppointmentTime(String(cf.appointment_time || cf.appointmentTime || cf.time));
          } else if (contact.nextFollowUp) {
            resolved = formatAppointmentTime(contact.nextFollowUp);
          } else {
            resolved = "11:00 AM IST";
          }
        }
        break;

      case "follow_up_reminder":
        if (v.param === "{{1}}") {
          leadField = "Lead Name (contact.name)";
          resolved = customerName;
        } else if (v.param === "{{2}}") {
          leadField = "Product / Service Interest";
          resolved = productInterest;
        } else if (v.param === "{{3}}") {
          leadField = "Proposed Time";
          if (cf.follow_up_time || cf.followUpTime) {
            resolved = formatAppointmentTime(String(cf.follow_up_time || cf.followUpTime));
          } else if (contact.nextFollowUp) {
            resolved = formatAppointmentTime(contact.nextFollowUp);
          } else {
            resolved = "3:30 PM IST";
          }
        }
        break;

      case "lead_enquiry_ack":
        if (v.param === "{{1}}") {
          leadField = "Lead Name (contact.name)";
          resolved = customerName;
        } else if (v.param === "{{2}}") {
          leadField = "Product / Service Interest";
          resolved = productInterest;
        }
        break;

      case "brochure_document_share":
        if (v.param === "{{1}}") {
          leadField = "Lead Name (contact.name)";
          resolved = customerName;
        } else if (v.param === "{{2}}") {
          leadField = "Brochure Title / Solution";
          resolved = String(cf.brochure_title || cf.brochureTitle || `${productInterest} Overview`);
        }
        break;

      case "payment_reminder":
        if (v.param === "{{1}}") {
          leadField = "Lead Name (contact.name)";
          resolved = customerName;
        } else if (v.param === "{{2}}") {
          leadField = "Invoice Reference (from Finance Invoice records)";
          if (options?.invoice?.number) {
            resolved = options.invoice.number;
          } else if (cf.invoice_number || cf.invoiceNumber) {
            resolved = String(cf.invoice_number || cf.invoiceNumber);
          } else {
            leadField = "Invoice Reference (No invoice found - manual entry required)";
            resolved = "";
          }
        } else if (v.param === "{{3}}") {
          leadField = "Actual Outstanding Amount Due (from Finance Invoice records)";
          if (options?.invoice?.outstandingAmount != null) {
            resolved = formatIndianCurrency(options.invoice.outstandingAmount);
          } else if (options?.invoice?.total != null) {
            resolved = formatIndianCurrency(options.invoice.total);
          } else if (cf.amount_due || cf.amountDue) {
            resolved = formatIndianCurrency(cf.amount_due as string | number);
          } else {
            leadField = "Actual Outstanding Amount (No invoice found - manual entry required)";
            resolved = "";
          }
        } else if (v.param === "{{4}}") {
          leadField = "Due Date (from Invoice dueDate)";
          if (options?.invoice?.dueDate) {
            resolved = formatAppointmentDate(options.invoice.dueDate);
          } else if (cf.due_date || cf.dueDate) {
            resolved = formatAppointmentDate(String(cf.due_date || cf.dueDate));
          } else if (contact.nextFollowUp) {
            resolved = formatAppointmentDate(contact.nextFollowUp);
          } else {
            leadField = "Due Date (No invoice found - manual entry required)";
            resolved = "";
          }
        }
        break;

      case "service_update":
        if (v.param === "{{1}}") {
          leadField = "Lead Name (contact.name)";
          resolved = customerName;
        } else if (v.param === "{{2}}") {
          leadField = "Service Name";
          resolved = productInterest;
        } else if (v.param === "{{3}}") {
          leadField = "Update Details";
          resolved = String(cf.update_details || cf.updateDetails || "High-speed WhatsApp template messaging is active");
        }
        break;

      default:
        if (v.param === "{{1}}") {
          leadField = "Lead Name (contact.name)";
          resolved = customerName;
        } else {
          leadField = v.name;
          resolved = v.sample;
        }
        break;
    }

    if (overrides[v.param] !== undefined && overrides[v.param].trim() !== "") {
      resolved = overrides[v.param].trim();
    }

    return {
      param: v.param,
      name: v.name,
      leadField,
      resolvedValue: resolved || v.sample,
      sample: v.sample,
    };
  });
}

export type WhatsAppConsentStatus = "OPTED_IN" | "OPTED_OUT" | "MISSING_CONSENT";

export interface WhatsAppConsentHistoryEntry {
  id: string;
  timestamp: string;
  action: "OPT_IN" | "OPT_OUT" | "CONSENT_UPDATED";
  status: "OPTED_IN" | "OPTED_OUT";
  marketingConsent: boolean;
  source: string;
  evidence: string;
  inboundMessageRef?: string | null;
  reason?: string;
  capturedByUserId: string;
  capturedByName: string;
  capturedByEmail?: string;
}

export interface WhatsAppConsentRecord {
  status: WhatsAppConsentStatus;
  isAllowedToSend: boolean;
  optInVerified: boolean;
  marketingConsent?: boolean;
  optInSource?: string | null;
  optInTimestamp?: string | null;
  optInEvidence?: string | null;
  capturedBy?: string | null;
  capturedByUserId?: string | null;
  rejectionReason?: string | null;
  templateCategory: "UTILITY" | "MARKETING";
  consentHistory?: WhatsAppConsentHistoryEntry[];
}

const TEMPLATE_CATEGORIES: Record<string, "UTILITY" | "MARKETING"> = {
  appointment_confirmation: "UTILITY",
  follow_up_reminder: "MARKETING",
  lead_enquiry_ack: "UTILITY",
  brochure_document_share: "MARKETING",
  payment_reminder: "UTILITY",
  service_update: "UTILITY",
};

export function evaluateWhatsAppConsent(
  contact: ContactLeadFields,
  templateName: string,
  options?: {
    isCustomerWindowActive?: boolean;
    agentExplicitConsentConfirmation?: {
      confirmed: boolean;
      marketingConsent?: boolean;
      source?: string;
      evidence?: string;
    };
  }
): WhatsAppConsentRecord {
  const category: "UTILITY" | "MARKETING" = TEMPLATE_CATEGORIES[templateName] || "UTILITY";
  const cf = (contact.customFields as Record<string, unknown> | null | undefined) || {};
  const history = Array.isArray(cf.whatsapp_consent_history)
    ? (cf.whatsapp_consent_history as WhatsAppConsentHistoryEntry[])
    : [];

  // 1. Check for Opt-Out
  const isOptedOut =
    cf.whatsapp_opted_out === true ||
    cf.whatsapp_opt_in === false ||
    cf.whatsappOptIn === false ||
    cf.opt_in === "no" ||
    cf.opt_in === false ||
    String(cf.whatsapp_consent || "").toLowerCase() === "opt_out" ||
    String(cf.whatsapp_consent || "").toLowerCase() === "revoked";

  if (isOptedOut) {
    return {
      status: "OPTED_OUT",
      isAllowedToSend: false,
      optInVerified: false,
      marketingConsent: false,
      templateCategory: category,
      rejectionReason: "Contact has explicitly opted out of WhatsApp messages. Further communications are prohibited.",
      consentHistory: history,
    };
  }

  // 2. Check for Stored Affirmative Consent on Contact
  const hasAffirmativeField =
    cf.whatsapp_opt_in === true ||
    cf.whatsappOptIn === true ||
    cf.opt_in === "yes" ||
    cf.opt_in === true ||
    String(cf.whatsapp_consent || "").toLowerCase() === "opt_in" ||
    String(cf.whatsapp_consent || "").toLowerCase() === "explicit_consent" ||
    String(cf.whatsapp_consent || "").toLowerCase() === "granted";

  if (hasAffirmativeField) {
    const source = String(
      cf.whatsapp_opt_in_source ||
      cf.consent_source ||
      cf.opt_in_source ||
      "crm_lead_consent_capture"
    );
    const timestamp = String(
      cf.whatsapp_opt_in_at ||
      cf.consent_timestamp ||
      cf.opt_in_timestamp ||
      (contact.nextFollowUp ? new Date(contact.nextFollowUp).toISOString() : new Date().toISOString())
    );
    const evidence = String(
      cf.whatsapp_opt_in_evidence ||
      cf.consent_evidence ||
      cf.opt_in_evidence ||
      "Explicit affirmative WhatsApp opt-in recorded on lead profile"
    );
    const capturedBy = cf.whatsapp_opt_in_captured_by ? String(cf.whatsapp_opt_in_captured_by) : null;
    const capturedByUserId = cf.whatsapp_opt_in_captured_by_id ? String(cf.whatsapp_opt_in_captured_by_id) : null;

    const hasMarketingConsent =
      cf.whatsapp_marketing_opt_in === true ||
      cf.marketing_opt_in === true ||
      cf.whatsappMarketingOptIn === true;

    if (category === "MARKETING" && !hasMarketingConsent) {
      return {
        status: "OPTED_IN",
        isAllowedToSend: false,
        optInVerified: true,
        marketingConsent: false,
        optInSource: source,
        optInTimestamp: timestamp,
        optInEvidence: evidence,
        capturedBy,
        capturedByUserId,
        templateCategory: "MARKETING",
        rejectionReason: `Recipient has general WhatsApp opt-in, but affirmative marketing consent is strictly required for marketing template "${templateName}".`,
        consentHistory: history,
      };
    }

    return {
      status: "OPTED_IN",
      isAllowedToSend: true,
      optInVerified: true,
      marketingConsent: Boolean(hasMarketingConsent),
      optInSource: source,
      optInTimestamp: timestamp,
      optInEvidence: evidence,
      capturedBy,
      capturedByUserId,
      templateCategory: category,
      consentHistory: history,
    };
  }

  // 3. Check for Agent-Supplied Affirmative Consent in Current Dispatch Request
  if (
    options?.agentExplicitConsentConfirmation?.confirmed &&
    Boolean(options.agentExplicitConsentConfirmation.evidence?.trim())
  ) {
    const agentMarketing = Boolean(options.agentExplicitConsentConfirmation.marketingConsent);

    if (category === "MARKETING" && !agentMarketing) {
      return {
        status: "OPTED_IN",
        isAllowedToSend: false,
        optInVerified: true,
        marketingConsent: false,
        optInSource: options.agentExplicitConsentConfirmation.source || "agent_recorded_consent",
        optInTimestamp: new Date().toISOString(),
        optInEvidence: options.agentExplicitConsentConfirmation.evidence,
        templateCategory: "MARKETING",
        rejectionReason: `Marketing template "${templateName}" requires explicit affirmative marketing consent. General opt-in alone is not sufficient.`,
        consentHistory: history,
      };
    }

    return {
      status: "OPTED_IN",
      isAllowedToSend: true,
      optInVerified: true,
      marketingConsent: agentMarketing,
      optInSource: options.agentExplicitConsentConfirmation.source || "agent_recorded_consent",
      optInTimestamp: new Date().toISOString(),
      optInEvidence: options.agentExplicitConsentConfirmation.evidence,
      templateCategory: category,
      consentHistory: history,
    };
  }

  // 4. Missing Consent Case
  const isMarketing = category === "MARKETING";
  const isWindowActive = Boolean(options?.isCustomerWindowActive);

  if (isMarketing) {
    return {
      status: "MISSING_CONSENT",
      isAllowedToSend: false,
      optInVerified: false,
      marketingConsent: false,
      templateCategory: "MARKETING",
      rejectionReason: `Marketing template "${templateName}" requires explicit affirmative WhatsApp opt-in. Missing consent cannot be treated as opt-in.`,
      consentHistory: history,
    };
  }

  if (!isWindowActive) {
    return {
      status: "MISSING_CONSENT",
      isAllowedToSend: false,
      optInVerified: false,
      marketingConsent: false,
      templateCategory: "UTILITY",
      rejectionReason: `Business-initiated WhatsApp template outside 24-hour service window requires explicit affirmative opt-in. Missing consent cannot be treated as opt-in.`,
      consentHistory: history,
    };
  }

  return {
    status: "MISSING_CONSENT",
    isAllowedToSend: true,
    optInVerified: false,
    marketingConsent: false,
    templateCategory: "UTILITY",
    consentHistory: history,
  };
}
