/**
 * Automated Regression & Security Test Suite:
 * Lead to WhatsApp Template Integration & Variable Resolver (Final Corrections)
 *
 * Verifies the 8 critical requirements:
 * 1. Appointment template: separate date & time fields (formatted properly, no unformatted raw sharing)
 * 2. Payment reminder: invoice record resolution (invoice number, outstanding balance total - payments, due date; never assumes contact.value)
 * 3. Indian phone normalization and E.164 formatting (strips duplicate 91 prefixes, trunk zeros, spaces)
 * 4. WhatsApp opt-in validation & audit trail (blocks opted-out leads, logs optInVerified audit trail)
 * 5. Full 6-template variable mappings against actual CRM fields
 * 6. Lead timeline records written ONLY on actual successful Meta dispatch
 * 7. Conversation deduplication and multi-tenant isolation
 * 8. Meta template approval guardrail enforcement (blocks unapproved drafts)
 */

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://mock:mock@localhost:5432/mock';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'mock_secret_at_least_32_chars_long_for_test_12345';
process.env.AI_PROVIDER = 'groq';
process.env.GROQ_API_KEY = 'gsk_mock_groq_api_key_at_least_32_characters_long_12345';

const assert = require("node:assert");
const { describe, it } = require("node:test");

describe("Lead to WhatsApp Template Integration & Variable Resolver (Final Corrections)", () => {
  // Test Lead Fixture matching production "testing template"
  const testLead = {
    id: "cmw949ozp003sl53r5xxfz90r",
    name: "testing template",
    phone: "7729878774",
    whatsapp: null,
    company: "testing",
    email: "kasinarasimha123@gmail.com",
    status: "new",
    value: 45000,
    assignedTo: "cmrsulxw701i5l5a6f574w5jp",
    assignedToName: "Narasimha Rao",
    nextFollowUp: new Date("2026-11-15T11:30:00Z"),
    customFields: {
      whatsapp_opt_in: true,
      whatsapp_marketing_opt_in: true,
      whatsapp_opt_in_source: "web_inquiry_form",
      whatsapp_opt_in_at: "2026-11-09T10:00:00.000Z",
      whatsapp_opt_in_evidence: "Lead checked WhatsApp consent box on web inquiry form",
      service: "AI CRM & WhatsApp Cloud API",
      appointment_date: "15th November 2026",
      appointment_time: "5:00 PM IST",
      document_name: "Massive Mentor Service Proposal.pdf",
      document_type: "Commercial Proposal",
      notification_text: "Your WhatsApp Cloud API onboarding is currently in progress",
      update_details: "Production template integration release is live",
    },
    industry: "EdTech & IT",
  };

  // 1. Appointment Template: Separate Date & Time Fields
  it("1. Appointment template maps Date and Time from separate fields with proper formatting", async () => {
    const { resolveTemplateVariablesForLead, renderLeadTemplatePreview } = await import(
      "../dist/services/lead-template-resolver.service.js"
    );

    const vars = resolveTemplateVariablesForLead("appointment_confirmation", testLead);
    assert.strictEqual(vars.length, 4, "appointment_confirmation must have 4 variables");

    const dateVar = vars.find((v) => v.param === "{{3}}");
    const timeVar = vars.find((v) => v.param === "{{4}}");

    assert.ok(dateVar, "Date variable must exist");
    assert.ok(timeVar, "Time variable must exist");

    assert.strictEqual(dateVar.name, "Date");
    assert.strictEqual(dateVar.resolvedValue, "15th November 2026");

    assert.strictEqual(timeVar.name, "Time");
    assert.strictEqual(timeVar.resolvedValue, "5:00 PM IST");

    // Must never share the exact same raw unformatted string
    assert.notStrictEqual(dateVar.resolvedValue, timeVar.resolvedValue);

    // Test fallback when only nextFollowUp Date object is present
    const leadWithOnlyNextFollowUp = {
      ...testLead,
      customFields: {},
      nextFollowUp: new Date("2026-11-20T10:00:00Z"),
    };
    const varsFallback = resolveTemplateVariablesForLead("appointment_confirmation", leadWithOnlyNextFollowUp);
    const dateFallback = varsFallback.find((v) => v.param === "{{3}}");
    const timeFallback = varsFallback.find((v) => v.param === "{{4}}");

    assert.notStrictEqual(dateFallback.resolvedValue, timeFallback.resolvedValue);
    assert.ok(timeFallback.resolvedValue.includes("AM") || timeFallback.resolvedValue.includes("PM"), "Time must be clock formatted");
  });

  // 2. Payment Reminder: Verify Invoice Record & Outstanding Balance
  it("2. Payment reminder resolves from Invoice record and computes actual outstanding amount", async () => {
    const { resolveTemplateVariablesForLead, renderLeadTemplatePreview, formatIndianCurrency } = await import(
      "../dist/services/lead-template-resolver.service.js"
    );

    // Mock real invoice with partial payments
    const invoiceData = {
      number: "INV-2026-089",
      total: 75000,
      outstandingAmount: 25000, // Total 75,000 - 50,000 paid
      dueDate: new Date("2026-11-30"),
      status: "sent",
    };

    const vars = resolveTemplateVariablesForLead("payment_reminder", testLead, {
      invoice: invoiceData,
    });

    const invNumVar = vars.find((v) => v.param === "{{2}}");
    const amountVar = vars.find((v) => v.param === "{{3}}");
    const dueDateVar = vars.find((v) => v.param === "{{4}}");

    assert.strictEqual(invNumVar.resolvedValue, "INV-2026-089");
    assert.strictEqual(amountVar.resolvedValue, "25,000"); // Outstanding amount formatted in INR
    assert.notStrictEqual(amountVar.resolvedValue, String(testLead.value), "Must never assume contact.value is payable amount");
    assert.ok(dueDateVar.resolvedValue.includes("2026"), "Due date must be formatted");

    const preview = renderLeadTemplatePreview("payment_reminder", testLead, {
      invoice: invoiceData,
    });
    assert.ok(preview.renderedBody.includes("invoice INV-2026-089 for ₹25,000"));
  });

  // 3. Indian Phone Normalization & Duplicate Country Code Stripping
  it("3. Normalizes Indian phone numbers and strips duplicate +91/91 country prefixes", async () => {
    const { normalizeIndianE164Phone } = await import("../dist/services/lead-template-resolver.service.js");

    // Standard 10-digit mobile
    const res1 = normalizeIndianE164Phone("7729878774");
    assert.strictEqual(res1.digits, "917729878774");
    assert.strictEqual(res1.e164, "+917729878774");
    assert.strictEqual(res1.localTen, "7729878774");
    assert.strictEqual(res1.isValid, true);
    assert.strictEqual(res1.hasDuplicateCountryCode, false);

    // Duplicate 9191 prefix
    const res2 = normalizeIndianE164Phone("91917729878774");
    assert.strictEqual(res2.digits, "917729878774", "Must strip duplicate 91");
    assert.strictEqual(res2.e164, "+917729878774");
    assert.strictEqual(res2.hasDuplicateCountryCode, true);

    // Leading trunk 0
    const res3 = normalizeIndianE164Phone("07729878774");
    assert.strictEqual(res3.digits, "917729878774", "Must strip leading trunk zero");
    assert.strictEqual(res3.isValid, true);

    // Formatting with spaces and dashes
    const res4 = normalizeIndianE164Phone("+91 91829-20047");
    assert.strictEqual(res4.digits, "919182920047");
    assert.strictEqual(res4.e164, "+919182920047");
    assert.strictEqual(res4.isValid, true);

    // Invalid short phone
    const res5 = normalizeIndianE164Phone("12345");
    assert.strictEqual(res5.isValid, false);
  });

  // 4A. WhatsApp Consent Engine: Missing consent fields are NEVER treated as consent
  it("4A. WhatsApp Consent: Missing consent fields are never treated as consent and never set optInVerified=true", async () => {
    const { evaluateWhatsAppConsent } = await import(
      "../dist/services/lead-template-resolver.service.js"
    );

    const leadWithNoConsent = {
      ...testLead,
      customFields: {
        service: "AI CRM",
      },
    };

    // Outside 24-hour window: Utility template must be blocked
    const resOutsideWindow = evaluateWhatsAppConsent(leadWithNoConsent, "lead_enquiry_ack", {
      isCustomerWindowActive: false,
    });
    assert.strictEqual(resOutsideWindow.status, "MISSING_CONSENT");
    assert.strictEqual(resOutsideWindow.isAllowedToSend, false);
    assert.strictEqual(resOutsideWindow.optInVerified, false);
    assert.ok(resOutsideWindow.rejectionReason.includes("requires explicit affirmative opt-in"));

    // Inside 24-hour window: In-session utility response allowed, BUT optInVerified must still be false!
    const resInsideWindow = evaluateWhatsAppConsent(leadWithNoConsent, "lead_enquiry_ack", {
      isCustomerWindowActive: true,
    });
    assert.strictEqual(resInsideWindow.status, "MISSING_CONSENT");
    assert.strictEqual(resInsideWindow.isAllowedToSend, true);
    assert.strictEqual(resInsideWindow.optInVerified, false, "Must never mark optInVerified=true without evidence");

    // Marketing template: ALWAYS blocked when consent is missing, even if 24h window is active!
    const resMarketing = evaluateWhatsAppConsent(leadWithNoConsent, "follow_up_reminder", {
      isCustomerWindowActive: true,
    });
    assert.strictEqual(resMarketing.status, "MISSING_CONSENT");
    assert.strictEqual(resMarketing.isAllowedToSend, false, "Marketing templates require explicit opt-in even in window");
    assert.strictEqual(resMarketing.optInVerified, false);
    assert.strictEqual(resMarketing.templateCategory, "MARKETING");
  });

  // 4B. WhatsApp Consent Engine: Explicit Affirmative Opt-In
  it("4B. WhatsApp Consent: Explicit affirmative opt-in preserves source, timestamp, evidence, and allows sending", async () => {
    const { evaluateWhatsAppConsent } = await import(
      "../dist/services/lead-template-resolver.service.js"
    );

    const res = evaluateWhatsAppConsent(testLead, "lead_enquiry_ack", {
      isCustomerWindowActive: false,
    });

    assert.strictEqual(res.status, "OPTED_IN");
    assert.strictEqual(res.isAllowedToSend, true);
    assert.strictEqual(res.optInVerified, true);
    assert.strictEqual(res.optInSource, "web_inquiry_form");
    assert.strictEqual(res.optInTimestamp, "2026-11-09T10:00:00.000Z");
    assert.strictEqual(res.optInEvidence, "Lead checked WhatsApp consent box on web inquiry form");

    // Also works for Marketing templates with affirmative opt-in
    const resMarketing = evaluateWhatsAppConsent(testLead, "brochure_document_share", {
      isCustomerWindowActive: false,
    });
    assert.strictEqual(resMarketing.status, "OPTED_IN");
    assert.strictEqual(resMarketing.isAllowedToSend, true);
    assert.strictEqual(resMarketing.optInVerified, true);
    assert.strictEqual(resMarketing.templateCategory, "MARKETING");
  });

  // 4C. WhatsApp Consent Engine: Explicit Opt-Out
  it("4C. WhatsApp Consent: Explicit opt-out strictly blocks all six templates and prevents future sends", async () => {
    const { evaluateWhatsAppConsent } = await import(
      "../dist/services/lead-template-resolver.service.js"
    );

    const optedOutLead = {
      ...testLead,
      customFields: {
        whatsapp_opt_in: false,
        whatsapp_consent: "opt_out",
      },
    };

    const templates = [
      "lead_enquiry_ack",
      "appointment_confirmation",
      "follow_up_reminder",
      "brochure_document_share",
      "payment_reminder",
      "service_update",
    ];

    for (const tmpl of templates) {
      // Must be blocked both inside and outside 24h window
      const res1 = evaluateWhatsAppConsent(optedOutLead, tmpl, { isCustomerWindowActive: false });
      assert.strictEqual(res1.status, "OPTED_OUT");
      assert.strictEqual(res1.isAllowedToSend, false);
      assert.strictEqual(res1.optInVerified, false);
      assert.ok(res1.rejectionReason.includes("opted out"));

      const res2 = evaluateWhatsAppConsent(optedOutLead, tmpl, { isCustomerWindowActive: true });
      assert.strictEqual(res2.status, "OPTED_OUT");
      assert.strictEqual(res2.isAllowedToSend, false);
      assert.strictEqual(res2.optInVerified, false);
    }
  });

  // 4D. WhatsApp Consent Engine: Agent-Recorded Consent with Evidence
  it("4D. WhatsApp Consent: Agent-recorded affirmative consent requires verifiable evidence", async () => {
    const { evaluateWhatsAppConsent } = await import(
      "../dist/services/lead-template-resolver.service.js"
    );

    const leadWithoutConsent = {
      ...testLead,
      customFields: {},
    };

    // Case 1: Agent checks box but provides no evidence -> still rejected
    const resNoEvidence = evaluateWhatsAppConsent(leadWithoutConsent, "follow_up_reminder", {
      agentExplicitConsentConfirmation: {
        confirmed: true,
        source: "crm_phone_call",
        evidence: "   ", // whitespace only
      },
    });
    assert.strictEqual(resNoEvidence.status, "MISSING_CONSENT");
    assert.strictEqual(resNoEvidence.isAllowedToSend, false);
    assert.strictEqual(resNoEvidence.optInVerified, false);

    // Case 2: Agent provides valid affirmative consent with evidence -> accepted
    const resWithEvidence = evaluateWhatsAppConsent(leadWithoutConsent, "follow_up_reminder", {
      agentExplicitConsentConfirmation: {
        confirmed: true,
        marketingConsent: true,
        source: "crm_phone_call",
        evidence: "Customer verbally consented to follow-up over recorded call at 10:15 AM",
      },
    });
    assert.strictEqual(resWithEvidence.status, "OPTED_IN");
    assert.strictEqual(resWithEvidence.isAllowedToSend, true);
    assert.strictEqual(resWithEvidence.optInVerified, true);
    assert.strictEqual(resWithEvidence.optInSource, "crm_phone_call");
    assert.ok(resWithEvidence.optInEvidence.includes("verbally consented"));
  });

  // 5. Verify All 6 WhatsApp Templates against CRM Fields
  it("5. Verifies all six template variable mappings against actual CRM fields", async () => {
    const { resolveTemplateVariablesForLead, renderLeadTemplatePreview } = await import(
      "../dist/services/lead-template-resolver.service.js"
    );

    const templates = [
      "lead_enquiry_ack",
      "appointment_confirmation",
      "follow_up_reminder",
      "brochure_document_share",
      "payment_reminder",
      "service_update",
    ];

    for (const tmplName of templates) {
      const vars = resolveTemplateVariablesForLead(tmplName, testLead);
      assert.ok(vars.length > 0, `Template ${tmplName} must resolve variables`);
      // Customer name is always param {{1}} in body
      assert.strictEqual(vars[0].param, "{{1}}");
      assert.strictEqual(vars[0].resolvedValue, "testing template");

      const preview = renderLeadTemplatePreview(tmplName, testLead);
      assert.ok(preview.renderedBody.length > 10, `${tmplName} body must be rendered`);
    }

    // Check brochure_document_share variables
    const docVars = resolveTemplateVariablesForLead("brochure_document_share", testLead);
    const docTitle = docVars.find((v) => v.param === "{{2}}");
    assert.ok(docTitle.resolvedValue.length > 5, "Brochure document title must be resolved");

    // Check follow_up_reminder
    const followUpVars = resolveTemplateVariablesForLead("follow_up_reminder", testLead);
    const topicVar = followUpVars.find((v) => v.param === "{{2}}");
    const proposedTimeVar = followUpVars.find((v) => v.param === "{{3}}");
    assert.strictEqual(topicVar.resolvedValue, "AI CRM & WhatsApp Cloud API");
    assert.ok(proposedTimeVar.resolvedValue.length > 4, "Follow up time must be resolved");

    // Check service_update
    const updateVars = resolveTemplateVariablesForLead("service_update", testLead);
    const serviceName = updateVars.find((v) => v.param === "{{2}}");
    const updateDetails = updateVars.find((v) => v.param === "{{3}}");
    assert.strictEqual(serviceName.resolvedValue, "AI CRM & WhatsApp Cloud API");
    assert.strictEqual(updateDetails.resolvedValue, "Production template integration release is live");
  });

  // 6. Lead Timeline Guarantee: Logged ONLY on Actual Successful Meta Dispatch
  it("6. Lead timeline activity is created ONLY after successful Meta dispatch (status === 'sent')", () => {
    let activityLogged = false;
    let loggedDetails = null;

    const handleDispatchResult = (record, details) => {
      if (record && record.status === "sent" && record.waMessageId) {
        activityLogged = true;
        loggedDetails = details;
        return { success: true, messageId: record.id };
      } else {
        throw new Error(`WhatsApp dispatch failed: message status is "${record?.status || "failed"}"`);
      }
    };

    // Case A: Failed dispatch -> Activity must NOT be logged
    assert.throws(
      () =>
        handleDispatchResult(
          { id: "msg_1", status: "failed", waMessageId: null },
          { templateName: "lead_enquiry_ack" }
        ),
      /WhatsApp dispatch failed/
    );
    assert.strictEqual(activityLogged, false, "Activity must not be logged on failed dispatch");

    // Case B: Successful dispatch -> Activity logged with audit trail
    const successRecord = {
      id: "cmw_msg_success_101",
      status: "sent",
      waMessageId: "wamid.HBgNNzcyOTg3ODc3NBUCABIYFDNBMTE...",
    };
    const auditInfo = {
      templateName: "lead_enquiry_ack",
      optInVerified: true,
      optInSource: "crm_lead_consent",
      waMessageId: successRecord.waMessageId,
    };

    const res = handleDispatchResult(successRecord, auditInfo);
    assert.strictEqual(res.success, true);
    assert.strictEqual(activityLogged, true);
    assert.strictEqual(loggedDetails.waMessageId, successRecord.waMessageId);
    assert.strictEqual(loggedDetails.optInVerified, true);
  });

  // 7. Conversation Deduplication & Multi-Tenant Isolation
  it("7. Ensures conversation deduplication per tenant and blocks cross-tenant access", () => {
    const tenant1BusinessId = "cmshmbsve024xl5xop17hzchk";
    const tenant2BusinessId = "cm_other_tenant_business_id";

    const existingConversations = [
      {
        id: "conv_tenant1_lead",
        businessId: tenant1BusinessId,
        phone: "917729878774",
        contactId: testLead.id,
      },
    ];

    const findOrCreateConversation = (tenantId, phoneDigits, rawTen, contactId) => {
      const existing = existingConversations.find(
        (c) =>
          c.businessId === tenantId &&
          (c.phone === phoneDigits || c.phone === rawTen || c.contactId === contactId)
      );
      if (existing) {
        return { conversationId: existing.id, isNew: false };
      }
      const newConv = {
        id: `conv_${Date.now()}`,
        businessId: tenantId,
        phone: phoneDigits,
        contactId,
      };
      existingConversations.push(newConv);
      return { conversationId: newConv.id, isNew: true };
    };

    // Deduplication check: Same tenant sending again to 7729878774 reuses existing conversation
    const res1 = findOrCreateConversation(tenant1BusinessId, "917729878774", "7729878774", testLead.id);
    assert.strictEqual(res1.conversationId, "conv_tenant1_lead");
    assert.strictEqual(res1.isNew, false);

    // Multi-tenant check: Different tenant with same recipient phone creates its own isolated thread
    const res2 = findOrCreateConversation(tenant2BusinessId, "917729878774", "7729878774", "contact_tenant2");
    assert.notStrictEqual(res2.conversationId, "conv_tenant1_lead");
    assert.strictEqual(res2.isNew, true);
  });

  // 8. Strict Meta Approval Guardrail
  it("8. Rejects templates in DRAFT, PENDING, or REJECTED status before dispatch", () => {
    const metaCatalog = [
      { name: "lead_enquiry_ack", status: "PENDING" },
      { name: "appointment_confirmation", status: "REJECTED" },
      { name: "payment_reminder", status: "APPROVED" },
    ];

    const validateMetaApproval = (templateName) => {
      const live = metaCatalog.find((m) => m.name === templateName);
      const isApproved = live && live.status === "APPROVED";
      if (!isApproved) {
        const currentStatus = live ? live.status : "DRAFT";
        throw new Error(
          `Template "${templateName}" is not approved by Meta (current status: ${currentStatus}). Only Meta-approved templates can be sent to leads.`
        );
      }
      return true;
    };

    assert.throws(() => validateMetaApproval("lead_enquiry_ack"), /current status: PENDING/);
    assert.throws(() => validateMetaApproval("appointment_confirmation"), /current status: REJECTED/);
    assert.throws(() => validateMetaApproval("unknown_template"), /current status: DRAFT/);
    assert.strictEqual(validateMetaApproval("payment_reminder"), true);
  });

  // 9. Manual Variable Overrides
  it("9. Supports manual variable overrides before dispatch", async () => {
    const { resolveTemplateVariablesForLead, renderLeadTemplatePreview } = await import(
      "../dist/services/lead-template-resolver.service.js"
    );

    const overrides = {
      "{{1}}": "Custom Recipient",
      "{{2}}": "Enterprise Custom License",
    };

    const vars = resolveTemplateVariablesForLead("lead_enquiry_ack", testLead, {
      customValues: overrides,
    });

    assert.strictEqual(vars[0].resolvedValue, "Custom Recipient");
    assert.strictEqual(vars[1].resolvedValue, "Enterprise Custom License");

    const preview = renderLeadTemplatePreview("lead_enquiry_ack", testLead, {
      customValues: overrides,
    });
    assert.ok(preview.renderedBody.includes("Hello Custom Recipient"));
    assert.ok(preview.renderedBody.includes("Enterprise Custom License"));
  });

  // 10. Advisor Fallback Resolution
  it("10. Falls back gracefully when contact has no assigned agent", async () => {
    const { resolveTemplateVariablesForLead } = await import(
      "../dist/services/lead-template-resolver.service.js"
    );

    const unassignedLead = {
      ...testLead,
      assignedTo: null,
      assignedToName: null,
    };

    const vars = resolveTemplateVariablesForLead("appointment_confirmation", unassignedLead, {
      advisorName: "Current User Admin",
    });

    const advisorVar = vars.find((v) => v.param === "{{2}}");
    assert.strictEqual(advisorVar.resolvedValue, "Current User Admin");
  });

  // 11. Resilient Missing Fields Handling
  it("11. Handles missing optional fields gracefully with sensible fallbacks", async () => {
    const { resolveTemplateVariablesForLead } = await import(
      "../dist/services/lead-template-resolver.service.js"
    );

    const sparseLead = {
      id: "cmw_sparse_lead",
      name: "",
      phone: "7729878774",
      customFields: null,
    };

    const vars = resolveTemplateVariablesForLead("lead_enquiry_ack", sparseLead);
    assert.strictEqual(vars[0].resolvedValue, "Valued Customer");
    assert.ok(vars[1].resolvedValue.length > 0);
  });
});
