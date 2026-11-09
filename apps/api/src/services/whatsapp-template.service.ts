/**
 * WhatsApp Meta Cloud API Template Service.
 * Defines standard Meta-compliant templates, variable schema, preview rendering,
 * and read-only live WABA template queries.
 *
 * NOTE: Never submits templates to Meta Graph API without explicit approval.
 */

import { getWhatsAppIntegrationForTenant, getIntegration } from "./integration.service.js";
import { normalizeWhatsAppAccessToken } from "./whatsapp-token.util.js";


export type TemplateVariable = {
  param: string;
  name: string;
  sample: string;
};

export type TemplateComponent = {
  type: "HEADER" | "BODY" | "FOOTER" | "BUTTONS";
  format?: "TEXT" | "DOCUMENT" | "IMAGE" | "VIDEO";
  text?: string;
  example?: {
    header_handle?: string[];
    header_text?: string[];
    body_text?: string[][];
  };
  buttons?: Array<{
    type: "QUICK_REPLY" | "URL" | "PHONE_NUMBER";
    text: string;
    url?: string;
    phone_number?: string;
  }>;
};

export type StandardTemplateDefinition = {
  name: string;
  category: "UTILITY" | "MARKETING";
  language: string;
  headerType: "NONE" | "TEXT" | "DOCUMENT" | "IMAGE";
  headerText?: string;
  bodyText: string;
  footerText?: string;
  buttons?: Array<{
    type: "QUICK_REPLY" | "URL" | "PHONE_NUMBER";
    text: string;
    url?: string;
  }>;
  variables: TemplateVariable[];
  components: TemplateComponent[];
  description: string;
};

export const STANDARD_TEMPLATES: StandardTemplateDefinition[] = [
  {
    name: "appointment_confirmation",
    category: "UTILITY",
    language: "en",
    headerType: "TEXT",
    headerText: "Appointment Confirmed",
    bodyText:
      "Hello {{1}}, your appointment with {{2}} has been confirmed for {{3}} at {{4}}. If you need to reschedule, please let us know.",
    footerText: "Massive Mentor CRM",
    description: "Confirms appointment booking with advisor, date, and time.",
    buttons: [
      { type: "QUICK_REPLY", text: "Confirm Attendance" },
      { type: "QUICK_REPLY", text: "Reschedule" },
    ],
    variables: [
      { param: "{{1}}", name: "Customer Name", sample: "Priya Sharma" },
      { param: "{{2}}", name: "Advisor Name", sample: "M Ragapushyami" },
      { param: "{{3}}", name: "Date", sample: "12th November 2026" },
      { param: "{{4}}", name: "Time", sample: "11:00 AM IST" },
    ],
    components: [
      {
        type: "HEADER",
        format: "TEXT",
        text: "Appointment Confirmed",
      },
      {
        type: "BODY",
        text: "Hello {{1}}, your appointment with {{2}} has been confirmed for {{3}} at {{4}}. If you need to reschedule, please let us know.",
        example: {
          body_text: [["Priya Sharma", "M Ragapushyami", "12th November 2026", "11:00 AM IST"]],
        },
      },
      {
        type: "FOOTER",
        text: "Massive Mentor CRM",
      },
      {
        type: "BUTTONS",
        buttons: [
          { type: "QUICK_REPLY", text: "Confirm Attendance" },
          { type: "QUICK_REPLY", text: "Reschedule" },
        ],
      },
    ],
  },
  {
    name: "follow_up_reminder",
    category: "UTILITY",
    language: "en",
    headerType: "TEXT",
    headerText: "Follow-up Reminder",
    bodyText:
      "Hello {{1}}, this is a quick follow-up regarding our discussion about {{2}}. Are you available for a brief call today at {{3}} to discuss the next steps?",
    footerText: "Massive Mentor CRM",
    description: "Follows up on prior conversation or quotation with proposed call time.",
    buttons: [
      { type: "QUICK_REPLY", text: "Yes, available" },
      { type: "QUICK_REPLY", text: "Call me later" },
    ],
    variables: [
      { param: "{{1}}", name: "Customer Name", sample: "Rahul Varma" },
      { param: "{{2}}", name: "Topic / Solution", sample: "Massive Mentor CRM" },
      { param: "{{3}}", name: "Proposed Time", sample: "3:30 PM IST" },
    ],
    components: [
      {
        type: "HEADER",
        format: "TEXT",
        text: "Follow-up Reminder",
      },
      {
        type: "BODY",
        text: "Hello {{1}}, this is a quick follow-up regarding our discussion about {{2}}. Are you available for a brief call today at {{3}} to discuss the next steps?",
        example: {
          body_text: [["Rahul Varma", "Massive Mentor CRM", "3:30 PM IST"]],
        },
      },
      {
        type: "FOOTER",
        text: "Massive Mentor CRM",
      },
      {
        type: "BUTTONS",
        buttons: [
          { type: "QUICK_REPLY", text: "Yes, available" },
          { type: "QUICK_REPLY", text: "Call me later" },
        ],
      },
    ],
  },
  {
    name: "lead_enquiry_ack",
    category: "UTILITY",
    language: "en",
    headerType: "TEXT",
    headerText: "Welcome to Massive Mentor",
    bodyText:
      "Hello {{1}}, thank you for reaching out to us regarding {{2}}. One of our product specialists will connect with you shortly. In the meantime, you can explore our solutions at https://massivementor.in.",
    footerText: "Massive Mentor Support",
    description: "Instant acknowledgement when a lead submits an inquiry.",
    buttons: [
      { type: "URL", text: "Visit Website", url: "https://massivementor.in" },
      { type: "QUICK_REPLY", text: "Talk to an Agent" },
    ],
    variables: [
      { param: "{{1}}", name: "Customer Name", sample: "Suresh Kumar" },
      { param: "{{2}}", name: "Product of Interest", sample: "AI CRM & WhatsApp Cloud API" },
    ],
    components: [
      {
        type: "HEADER",
        format: "TEXT",
        text: "Welcome to Massive Mentor",
      },
      {
        type: "BODY",
        text: "Hello {{1}}, thank you for reaching out to us regarding {{2}}. One of our product specialists will connect with you shortly. In the meantime, you can explore our solutions at https://massivementor.in.",
        example: {
          body_text: [["Suresh Kumar", "AI CRM & WhatsApp Cloud API"]],
        },
      },
      {
        type: "FOOTER",
        text: "Massive Mentor Support",
      },
      {
        type: "BUTTONS",
        buttons: [
          { type: "URL", text: "Visit Website", url: "https://massivementor.in" },
          { type: "QUICK_REPLY", text: "Talk to an Agent" },
        ],
      },
    ],
  },
  {
    name: "brochure_document_share",
    category: "MARKETING",
    language: "en",
    headerType: "DOCUMENT",
    bodyText:
      "Hello {{1}}, please find attached the brochure and product details for {{2}} from Massive Mentor. Feel free to review the document and let us know if you have any questions.",
    footerText: "Massive Mentor CRM",
    description:
      "Sends PDF brochure/catalog with a Meta document header parameter even outside the 24-hour window.",
    buttons: [
      { type: "QUICK_REPLY", text: "Schedule Demo" },
      { type: "QUICK_REPLY", text: "Request Callback" },
    ],
    variables: [
      { param: "{{1}}", name: "Customer Name", sample: "Anitha Reddy" },
      { param: "{{2}}", name: "Document Title", sample: "Massive Mentor CRM & ERP Solutions" },
    ],
    components: [
      {
        type: "HEADER",
        format: "DOCUMENT",
        example: {
          header_handle: ["4-SAMPLE-DOCUMENT-HANDLE"],
        },
      },
      {
        type: "BODY",
        text: "Hello {{1}}, please find attached the brochure and product details for {{2}} from Massive Mentor. Feel free to review the document and let us know if you have any questions.",
        example: {
          body_text: [["Anitha Reddy", "Massive Mentor CRM & ERP Solutions"]],
        },
      },
      {
        type: "FOOTER",
        text: "Massive Mentor CRM",
      },
      {
        type: "BUTTONS",
        buttons: [
          { type: "QUICK_REPLY", text: "Schedule Demo" },
          { type: "QUICK_REPLY", text: "Request Callback" },
        ],
      },
    ],
  },
  {
    name: "payment_reminder",
    category: "UTILITY",
    language: "en",
    headerType: "TEXT",
    headerText: "Payment Reminder",
    bodyText:
      "Hello {{1}}, this is a friendly reminder that invoice {{2}} for ₹{{3}} is due on {{4}}. You can make the payment securely using the link below.",
    footerText: "Massive Mentor Accounts",
    description: "Reminds clients of pending invoice amount and due date with secure pay link.",
    buttons: [
      { type: "URL", text: "Pay Now", url: "https://crm.massivementor.in/dashboard/billing" },
      { type: "QUICK_REPLY", text: "Already Paid" },
    ],
    variables: [
      { param: "{{1}}", name: "Customer Name", sample: "Pathfinder Realty Solutions" },
      { param: "{{2}}", name: "Invoice Number", sample: "INV-2026-0042" },
      { param: "{{3}}", name: "Amount", sample: "35,400" },
      { param: "{{4}}", name: "Due Date", sample: "15th November 2026" },
    ],
    components: [
      {
        type: "HEADER",
        format: "TEXT",
        text: "Payment Reminder",
      },
      {
        type: "BODY",
        text: "Hello {{1}}, this is a friendly reminder that invoice {{2}} for ₹{{3}} is due on {{4}}. You can make the payment securely using the link below.",
        example: {
          body_text: [["Pathfinder Realty Solutions", "INV-2026-0042", "35,400", "15th November 2026"]],
        },
      },
      {
        type: "FOOTER",
        text: "Massive Mentor Accounts",
      },
      {
        type: "BUTTONS",
        buttons: [
          { type: "URL", text: "Pay Now", url: "https://crm.massivementor.in/dashboard/billing" },
          { type: "QUICK_REPLY", text: "Already Paid" },
        ],
      },
    ],
  },
  {
    name: "service_update",
    category: "UTILITY",
    language: "en",
    headerType: "TEXT",
    headerText: "Service Update",
    bodyText:
      "Hello {{1}}, we would like to inform you about an important update regarding {{2}}: {{3}}. If you have any questions or need assistance, our support team is here to help.",
    footerText: "Massive Mentor Support",
    description: "Broadcasts critical service/operational status updates to subscribers.",
    buttons: [{ type: "QUICK_REPLY", text: "Contact Support" }],
    variables: [
      { param: "{{1}}", name: "Customer Name", sample: "Narasimha Rao" },
      { param: "{{2}}", name: "Service Name", sample: "WhatsApp Cloud API Integration" },
      { param: "{{3}}", name: "Update Details", sample: "High-speed template messaging is now active" },
    ],
    components: [
      {
        type: "HEADER",
        format: "TEXT",
        text: "Service Update",
      },
      {
        type: "BODY",
        text: "Hello {{1}}, we would like to inform you about an important update regarding {{2}}: {{3}}. If you have any questions or need assistance, our support team is here to help.",
        example: {
          body_text: [["Narasimha Rao", "WhatsApp Cloud API Integration", "High-speed template messaging is now active"]],
        },
      },
      {
        type: "FOOTER",
        text: "Massive Mentor Support",
      },
      {
        type: "BUTTONS",
        buttons: [{ type: "QUICK_REPLY", text: "Contact Support" }],
      },
    ],
  },
];

/** Return the catalog of standard templates with variable schema and sample values */
export function getCatalogTemplates(): StandardTemplateDefinition[] {
  return STANDARD_TEMPLATES;
}

/**
 * Render a template preview by substituting variable placeholders {{1}}, {{2}} with provided values.
 */
export function renderTemplatePreview(
  templateName: string,
  params: string[] = []
): {
  ok: boolean;
  template?: StandardTemplateDefinition;
  renderedBody?: string;
  renderedHeader?: string;
  footer?: string;
  buttons?: Array<{ type: string; text: string; url?: string }>;
  error?: string;
} {
  const tmpl = STANDARD_TEMPLATES.find((t) => t.name === templateName);
  if (!tmpl) {
    return { ok: false, error: `Template "${templateName}" not found in catalog` };
  }

  let body = tmpl.bodyText;
  tmpl.variables.forEach((v, idx) => {
    const val = params[idx] || v.sample;
    body = body.replace(new RegExp(`\\{\\{${idx + 1}\\}\\}`, "g"), val);
  });

  return {
    ok: true,
    template: tmpl,
    renderedHeader: tmpl.headerText,
    renderedBody: body,
    footer: tmpl.footerText,
    buttons: tmpl.buttons,
  };
}

/**
 * Fetch live WhatsApp Message Templates from Meta Graph API for the active tenant.
 * Read-only: never modifies Meta templates.
 */
export async function listTemplatesFromMeta(userId: string): Promise<{
  ok: boolean;
  metaTemplates: Array<{
    id: string;
    name: string;
    status: string;
    category: string;
    language: string;
    components?: unknown[];
  }>;
  catalogTemplates: StandardTemplateDefinition[];
  error?: string;
}> {
  const integration =
    (await getWhatsAppIntegrationForTenant(userId)) ||
    (await getIntegration(userId, "whatsapp"));

  const cfg = (integration?.config || {}) as Record<string, unknown>;
  const accessToken = normalizeWhatsAppAccessToken(
    String(
      cfg.accessToken ||
        process.env.WHATSAPP_ACCESS_TOKEN ||
        ""
    )
  );
  const wabaId = String(
    cfg.wabaId ||
      process.env.WHATSAPP_BUSINESS_ACCOUNT_ID ||
      ""
  ).trim();
  const apiVersion = String(cfg.apiVersion || process.env.WHATSAPP_API_VERSION || "v19.0")
    .trim()
    .replace(/^\//, "");

  const catalog = getCatalogTemplates();

  if (!accessToken || !wabaId) {
    return {
      ok: true,
      metaTemplates: [],
      catalogTemplates: catalog,
    };
  }

  try {
    const fields = "id,name,status,category,language,components";
    const url = `https://graph.facebook.com/${apiVersion}/${wabaId}/message_templates?fields=${encodeURIComponent(
      fields
    )}&limit=100`;

    const res = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    });

    const json = (await res.json().catch(() => ({}))) as {
      data?: Array<{
        id: string;
        name: string;
        status: string;
        category: string;
        language: string;
        components?: unknown[];
      }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      return {
        ok: false,
        metaTemplates: [],
        catalogTemplates: catalog,
        error: json.error?.message || `Meta API error ${res.status}`,
      };
    }

    return {
      ok: true,
      metaTemplates: json.data || [],
      catalogTemplates: catalog,
    };
  } catch (err) {
    return {
      ok: false,
      metaTemplates: [],
      catalogTemplates: catalog,
      error: err instanceof Error ? err.message : "Failed to query Meta Graph API",
    };
  }
}
