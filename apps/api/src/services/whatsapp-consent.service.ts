/**
 * WhatsApp Consent Capture & Audit Service
 *
 * Provides audited, append-only WhatsApp consent tracking for CRM Leads/Contacts:
 * - Independent general WhatsApp opt-in and marketing consent scopes
 * - Full authenticated agent attribution (capturedByUserId, capturedByName)
 * - Append-only history preserving all previous consent events and evidence notes
 * - Server-side opt-out blocking
 * - Native Activity timeline integration
 * - Strict multi-tenant isolation
 */

import { prisma } from "../lib/prisma.js";
import { getUserBusinessId } from "./field-engine.service.js";
import { logActivity } from "./activity.service.js";
import {
  evaluateWhatsAppConsent,
  normalizeIndianE164Phone,
  type WhatsAppConsentHistoryEntry,
  type WhatsAppConsentStatus,
} from "./lead-template-resolver.service.js";

export interface RecordConsentInput {
  optIn: boolean;
  marketingConsent?: boolean;
  source: string;
  evidence: string;
  timestamp?: string;
  inboundRef?: string;
}

export interface RecordOptOutInput {
  reason: string;
  timestamp?: string;
}

export interface ContactWhatsAppConsentDetails {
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
    status: WhatsAppConsentStatus;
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
  history: WhatsAppConsentHistoryEntry[];
}

/**
 * Retrieves the full WhatsApp consent profile and append-only audit trail for a contact.
 */
export async function getContactWhatsAppConsent(
  userId: string,
  contactId: string
): Promise<ContactWhatsAppConsentDetails> {
  const businessId = await getUserBusinessId(userId);
  if (!businessId) {
    throw Object.assign(new Error("Active business workspace required"), { status: 400 });
  }

  const contact = await prisma.contact.findFirst({
    where: { id: contactId, businessId, deletedAt: null },
  });
  if (!contact) {
    throw Object.assign(new Error("Lead/Contact not found in current workspace"), { status: 404 });
  }

  const phoneInfo = normalizeIndianE164Phone(contact.whatsapp || contact.phone || "");
  const cf = (contact.customFields as Record<string, unknown> | null | undefined) || {};

  const evaluated = evaluateWhatsAppConsent(contact, "lead_enquiry_ack");
  const history = Array.isArray(cf.whatsapp_consent_history)
    ? (cf.whatsapp_consent_history as WhatsAppConsentHistoryEntry[])
    : [];

  const isOptedOut = evaluated.status === "OPTED_OUT";
  const isOptedIn = evaluated.status === "OPTED_IN";

  return {
    contact: {
      id: contact.id,
      name: contact.name,
      phone: contact.phone,
      whatsapp: contact.whatsapp,
      company: contact.company,
      email: contact.email,
      normalizedPhone: phoneInfo.digits,
      e164Phone: phoneInfo.e164,
      isPhoneValid: phoneInfo.isValid,
    },
    consent: {
      status: evaluated.status,
      optIn: isOptedIn,
      marketingConsent: Boolean(
        cf.whatsapp_marketing_opt_in === true ||
        cf.marketing_opt_in === true ||
        cf.whatsappMarketingOptIn === true
      ),
      source: cf.whatsapp_opt_in_source ? String(cf.whatsapp_opt_in_source) : null,
      timestamp: cf.whatsapp_opt_in_at ? String(cf.whatsapp_opt_in_at) : null,
      evidence: cf.whatsapp_opt_in_evidence ? String(cf.whatsapp_opt_in_evidence) : null,
      inboundRef: cf.whatsapp_opt_in_inbound_ref ? String(cf.whatsapp_opt_in_inbound_ref) : null,
      capturedBy: cf.whatsapp_opt_in_captured_by ? String(cf.whatsapp_opt_in_captured_by) : null,
      capturedByUserId: cf.whatsapp_opt_in_captured_by_id ? String(cf.whatsapp_opt_in_captured_by_id) : null,
    },
    optOut: {
      optedOut: isOptedOut,
      timestamp: cf.whatsapp_opt_out_at ? String(cf.whatsapp_opt_out_at) : null,
      reason: cf.whatsapp_opt_out_reason ? String(cf.whatsapp_opt_out_reason) : null,
      capturedBy: cf.whatsapp_opt_out_captured_by ? String(cf.whatsapp_opt_out_captured_by) : null,
      capturedByUserId: cf.whatsapp_opt_out_captured_by_id ? String(cf.whatsapp_opt_out_captured_by_id) : null,
    },
    history,
  };
}

/**
 * Records affirmative WhatsApp consent provided by customer with authenticated agent attribution.
 * Appends to history without mutating previous records.
 */
export async function recordContactWhatsAppConsent(
  userId: string,
  contactId: string,
  input: RecordConsentInput
): Promise<ContactWhatsAppConsentDetails> {
  const businessId = await getUserBusinessId(userId);
  if (!businessId) {
    throw Object.assign(new Error("Active business workspace required"), { status: 400 });
  }

  if (!input.optIn) {
    throw Object.assign(new Error("Explicit affirmative opt-in confirmation required."), { status: 400 });
  }
  if (!input.source || !input.source.trim()) {
    throw Object.assign(new Error("Consent source/method is required."), { status: 400 });
  }
  if (!input.evidence || input.evidence.trim().length < 5) {
    throw Object.assign(new Error("Verifiable consent evidence note is required (minimum 5 characters)."), { status: 400 });
  }

  const contact = await prisma.contact.findFirst({
    where: { id: contactId, businessId, deletedAt: null },
  });
  if (!contact) {
    throw Object.assign(new Error("Lead/Contact not found in current workspace"), { status: 404 });
  }

  const agent = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true },
  });
  const agentName = (agent?.name && agent.name.trim()) || agent?.email || "Agent";

  const cf = (contact.customFields as Record<string, unknown> | null | undefined) || {};
  const existingHistory: WhatsAppConsentHistoryEntry[] = Array.isArray(cf.whatsapp_consent_history)
    ? (cf.whatsapp_consent_history as WhatsAppConsentHistoryEntry[])
    : [];

  const nowIso = input.timestamp && !isNaN(Date.parse(input.timestamp))
    ? new Date(input.timestamp).toISOString()
    : new Date().toISOString();

  const isMarketing = Boolean(input.marketingConsent);
  const inboundRef = input.inboundRef ? input.inboundRef.trim() : undefined;

  const newEntry: WhatsAppConsentHistoryEntry = {
    id: "csh_" + Date.now().toString(36) + "_" + Math.random().toString(36).substring(2, 7),
    timestamp: nowIso,
    action: isMarketing ? "OPT_IN" : "OPT_IN",
    status: "OPTED_IN",
    marketingConsent: isMarketing,
    source: input.source.trim(),
    evidence: input.evidence.trim(),
    inboundMessageRef: inboundRef || null,
    capturedByUserId: userId,
    capturedByName: agentName,
    capturedByEmail: agent?.email,
  };

  // Atomic transaction: Re-read latest customFields inside transaction to prevent concurrent lost updates,
  // update contact consent state, and persist immutable Activity log together.
  await prisma.$transaction(async (tx) => {
    const freshContact = await tx.contact.findUnique({
      where: { id: contact.id },
      select: { customFields: true },
    });
    const freshCf = (freshContact?.customFields as Record<string, unknown> | null | undefined) || {};
    const freshHistory: WhatsAppConsentHistoryEntry[] = Array.isArray(freshCf.whatsapp_consent_history)
      ? (freshCf.whatsapp_consent_history as WhatsAppConsentHistoryEntry[])
      : [];

    const updatedCf: Record<string, unknown> = {
      ...freshCf,
      whatsapp_opt_in: true,
      whatsapp_marketing_opt_in: isMarketing,
      whatsapp_opt_in_source: input.source.trim(),
      whatsapp_opt_in_at: nowIso,
      whatsapp_opt_in_evidence: input.evidence.trim(),
      whatsapp_opt_in_inbound_ref: inboundRef || (freshCf.whatsapp_opt_in_inbound_ref as string || null),
      whatsapp_opt_in_captured_by: agentName,
      whatsapp_opt_in_captured_by_id: userId,
      whatsapp_opted_out: false,
      whatsapp_opt_out_at: null,
      whatsapp_opt_out_reason: null,
      whatsapp_opt_out_captured_by: null,
      whatsapp_opt_out_captured_by_id: null,
      whatsapp_consent_history: [newEntry, ...freshHistory],
    };

    await tx.contact.update({
      where: { id: contact.id },
      data: { customFields: updatedCf as object },
    });

    await tx.activity.create({
      data: {
        userId,
        businessId,
        entityType: "contact",
        entityId: contact.id,
        action: "whatsapp_consent_recorded",
        details: {
          summary: `${agentName} recorded WhatsApp affirmative consent (${isMarketing ? "General + Marketing" : "General Only"}) via ${input.source.trim()}`,
          source: input.source.trim(),
          marketingConsent: isMarketing,
          evidence: input.evidence.trim(),
          capturedAt: nowIso,
        },
      },
    });
  });

  return getContactWhatsAppConsent(userId, contactId);
}

/**
 * Records customer opt-out. Unconditionally revokes sending permissions and appends to history.
 */
export async function recordContactWhatsAppOptOut(
  userId: string,
  contactId: string,
  input: RecordOptOutInput
): Promise<ContactWhatsAppConsentDetails> {
  const businessId = await getUserBusinessId(userId);
  if (!businessId) {
    throw Object.assign(new Error("Active business workspace required"), { status: 400 });
  }

  if (!input.reason || input.reason.trim().length < 3) {
    throw Object.assign(new Error("Opt-out reason is required (minimum 3 characters)."), { status: 400 });
  }

  const contact = await prisma.contact.findFirst({
    where: { id: contactId, businessId, deletedAt: null },
  });
  if (!contact) {
    throw Object.assign(new Error("Lead/Contact not found in current workspace"), { status: 404 });
  }

  const agent = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true },
  });
  const agentName = (agent?.name && agent.name.trim()) || agent?.email || "Agent";

  const cf = (contact.customFields as Record<string, unknown> | null | undefined) || {};
  const existingHistory: WhatsAppConsentHistoryEntry[] = Array.isArray(cf.whatsapp_consent_history)
    ? (cf.whatsapp_consent_history as WhatsAppConsentHistoryEntry[])
    : [];

  const nowIso = input.timestamp && !isNaN(Date.parse(input.timestamp))
    ? new Date(input.timestamp).toISOString()
    : new Date().toISOString();

  const optOutEntry: WhatsAppConsentHistoryEntry = {
    id: "csh_" + Date.now().toString(36) + "_" + Math.random().toString(36).substring(2, 7),
    timestamp: nowIso,
    action: "OPT_OUT",
    status: "OPTED_OUT",
    marketingConsent: false,
    source: "customer_opt_out",
    evidence: input.reason.trim(),
    reason: input.reason.trim(),
    capturedByUserId: userId,
    capturedByName: agentName,
    capturedByEmail: agent?.email,
  };

  // Atomic transaction: Re-read latest customFields inside transaction to prevent concurrent lost updates,
  // update contact consent state to opted-out, and persist immutable Activity log together.
  await prisma.$transaction(async (tx) => {
    const freshContact = await tx.contact.findUnique({
      where: { id: contact.id },
      select: { customFields: true },
    });
    const freshCf = (freshContact?.customFields as Record<string, unknown> | null | undefined) || {};
    const freshHistory: WhatsAppConsentHistoryEntry[] = Array.isArray(freshCf.whatsapp_consent_history)
      ? (freshCf.whatsapp_consent_history as WhatsAppConsentHistoryEntry[])
      : [];

    const updatedCf: Record<string, unknown> = {
      ...freshCf,
      whatsapp_opt_in: false,
      whatsapp_marketing_opt_in: false,
      whatsapp_opted_out: true,
      whatsapp_opt_out_at: nowIso,
      whatsapp_opt_out_reason: input.reason.trim(),
      whatsapp_opt_out_captured_by: agentName,
      whatsapp_opt_out_captured_by_id: userId,
      whatsapp_consent_history: [optOutEntry, ...freshHistory],
    };

    await tx.contact.update({
      where: { id: contact.id },
      data: { customFields: updatedCf as object },
    });

    await tx.activity.create({
      data: {
        userId,
        businessId,
        entityType: "contact",
        entityId: contact.id,
        action: "whatsapp_opt_out",
        details: {
          summary: `${agentName} recorded WhatsApp opt-out for lead. Reason: ${input.reason.trim()}`,
          reason: input.reason.trim(),
          capturedAt: nowIso,
        },
      },
    });
  });

  return getContactWhatsAppConsent(userId, contactId);
}
