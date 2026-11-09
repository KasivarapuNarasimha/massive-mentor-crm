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
  value?: number | string | null;
  assignedTo?: string | null;
  assignedToName?: string | null;
  nextFollowUp?: string | Date | null;
  customFields?: Record<string, unknown> | null;
  industry?: string | null;
}

export interface ResolvedVariable {
  param: string;        // e.g. "{{1}}"
  name: string;         // e.g. "Customer Name"
  leadField: string;    // e.g. "Lead Name (contact.name)"
  resolvedValue: string;
  sample: string;
}

export function extractProductInterest(contact: ContactLeadFields): string {
  const cf = contact.customFields;
  if (cf && typeof cf === "object") {
    for (const key of ["service", "services", "product", "products", "interestedIn", "interested_in", "program", "course", "requirement"]) {
      const val = cf[key];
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
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return "11:00 AM IST";
  return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }) + " IST";
}

export function resolveTemplateVariablesForLead(
  templateName: string,
  variablesSchema: Array<{ param: string; name: string; sample: string }>,
  contact: ContactLeadFields,
  options?: {
    advisorName?: string;
    customValues?: Record<string, string>;
  }
): ResolvedVariable[] {
  const overrides = options?.customValues || {};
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
          leadField = "Next Follow-up Date (contact.nextFollowUp)";
          resolved = formatAppointmentDate(contact.nextFollowUp);
        } else if (v.param === "{{4}}") {
          leadField = "Next Follow-up Time (contact.nextFollowUp)";
          resolved = formatAppointmentTime(contact.nextFollowUp);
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
          resolved = formatAppointmentTime(contact.nextFollowUp);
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
          resolved = `${productInterest} Overview`;
        }
        break;

      case "payment_reminder":
        if (v.param === "{{1}}") {
          leadField = "Lead Name (contact.name)";
          resolved = customerName;
        } else if (v.param === "{{2}}") {
          leadField = "Invoice Reference";
          resolved = "INV-" + (contact.id ? contact.id.slice(-6).toUpperCase() : "2026-0042");
        } else if (v.param === "{{3}}") {
          leadField = "Deal Value / Amount Due";
          resolved = contact.value != null && contact.value !== "" ? String(contact.value) : "35,400";
        } else if (v.param === "{{4}}") {
          leadField = "Due Date (nextFollowUp)";
          resolved = formatAppointmentDate(contact.nextFollowUp);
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
          resolved = String(contact.customFields?.update_details || "High-speed WhatsApp template messaging is active");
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
