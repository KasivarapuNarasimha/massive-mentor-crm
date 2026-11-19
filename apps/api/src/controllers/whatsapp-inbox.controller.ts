import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import * as inbox from "../services/whatsapp-inbox.service.js";
import { messageToHttpStatus as errStatus } from "../utils/http-status.js";
import { prisma } from "../lib/prisma.js";
import { getUserBusinessId } from "../services/field-engine.service.js";
import { isCustomerWindowOpen } from "../services/whatsapp.service.js";
import { normalizeWaPhone } from "../services/whatsapp-inbox.service.js";
import type { InvoiceLookupData } from "../services/lead-template-resolver.service.js";

export async function listConversations(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const data = await inbox.listConversations(req.user.id, {
      search: req.query.search ? String(req.query.search) : undefined,
      status: req.query.status ? String(req.query.status) : undefined,
      assignedTo: req.query.assignedTo ? String(req.query.assignedTo) : undefined,
      unreadOnly: req.query.unreadOnly === "1" || req.query.unreadOnly === "true",
      label: req.query.label ? String(req.query.label) : undefined,
      includeSnoozed:
        req.query.includeSnoozed === "1" || req.query.includeSnoozed === "true",
      includeSpam: req.query.includeSpam === "1" || req.query.includeSpam === "true",
      page: req.query.page ? Number(req.query.page) : 1,
      pageSize: req.query.pageSize ? Number(req.query.pageSize) : 30,
    });
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function getConversation(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const data = await inbox.getConversation(req.user.id, id);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function listMessages(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const data = await inbox.listMessages(req.user.id, id, {
      page: req.query.page ? Number(req.query.page) : 1,
      pageSize: req.query.pageSize ? Number(req.query.pageSize) : 80,
    });
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function sendMessage(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const input = req.body?.templateName
      ? {
          body: req.body.body,
          templateName: req.body.templateName,
          templateLanguage: req.body.templateLanguage,
          templateParams: req.body.templateParams,
          templateHeader: req.body.templateHeader,
        }
      : String(req.body?.body || req.body?.text || "");
    const data = await inbox.sendConversationMessage(req.user.id, id, input);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function addNote(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const data = await inbox.addInternalNote(
      req.user.id,
      id,
      String(req.body?.body || req.body?.note || "")
    );
    res.status(201).json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function assignConversation(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const data = await inbox.assignConversation(
      req.user.id,
      id,
      String(req.body?.assignedToUserId || req.body?.userId || "")
    );
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function setStatus(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const data = await inbox.setConversationStatus(
      req.user.id,
      id,
      String(req.body?.status || "")
    );
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function followUp(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const data = await inbox.createFollowUpReminder(req.user.id, id, {
      dueAt: String(req.body?.dueAt || ""),
      title: req.body?.title ? String(req.body.title) : undefined,
    });
    res.status(201).json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function aiReplies(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const data = await inbox.suggestAiReplies(req.user.id, id);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function summarize(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const data = await inbox.summarizeConversation(req.user.id, id);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function mediaTab(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const data = await inbox.getConversationMedia(req.user.id, id);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function timeline(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const data = await inbox.getConversationTimeline(req.user.id, id);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function dashboard(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const data = await inbox.getInboxDashboard(req.user.id);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function agents(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const data = await inbox.listAssignableAgents(req.user.id);
    res.json({ success: true, data: { agents: data } });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function openForContact(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const contactId = String(req.body?.contactId || req.params.contactId || "");
    const data = await inbox.openConversationForContact(req.user.id, contactId);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function setLabels(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const ent = await import("../services/whatsapp-enterprise.service.js");
    const labels = Array.isArray(req.body?.labels) ? (req.body.labels as string[]) : [];
    const data = await ent.setConversationLabels(req.user.id, id, labels);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function togglePin(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const ent = await import("../services/whatsapp-enterprise.service.js");
    const data = await ent.togglePin(req.user.id, id);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function snooze(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const ent = await import("../services/whatsapp-enterprise.service.js");
    let until = req.body?.until ? String(req.body.until) : "";
    const preset = String(req.body?.preset || "");
    if (!until && preset) {
      const d = new Date();
      if (preset === "1h") d.setHours(d.getHours() + 1);
      else if (preset === "tomorrow") {
        d.setDate(d.getDate() + 1);
        d.setHours(9, 0, 0, 0);
      } else if (preset === "next_week") {
        d.setDate(d.getDate() + 7);
        d.setHours(9, 0, 0, 0);
      } else d.setHours(d.getHours() + 1);
      until = d.toISOString();
    }
    const data = await ent.snoozeConversation(req.user.id, id, until);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function react(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const messageId = Array.isArray(req.params.messageId)
      ? req.params.messageId[0]
      : req.params.messageId;
    const ent = await import("../services/whatsapp-enterprise.service.js");
    const data = await ent.toggleReaction(
      req.user.id,
      messageId,
      String(req.body?.emoji || "")
    );
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function typing(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const ent = await import("../services/whatsapp-enterprise.service.js");
    if (req.method === "GET") {
      const data = await ent.getTyping(id);
      return res.json({ success: true, data });
    }
    const data = await ent.setTyping(req.user.id, id, req.body?.isTyping !== false);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function merge(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const ent = await import("../services/whatsapp-enterprise.service.js");
    const data = await ent.mergeConversations(
      req.user.id,
      id,
      String(req.body?.secondaryId || "")
    );
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function exportConv(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const format = String(req.query.format || "txt") as "pdf" | "xlsx" | "txt" | "csv";
    const ent = await import("../services/whatsapp-enterprise.service.js");
    const file = await ent.exportConversation(req.user.id, id, format);
    res.setHeader("Content-Type", file.contentType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${file.filename}"`
    );
    res.send(file.body);
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function markSpam(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const ent = await import("../services/whatsapp-enterprise.service.js");
    const data = await ent.markSpam(req.user.id, id, {
      block: !!req.body?.block,
    });
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function transcribe(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const messageId = Array.isArray(req.params.messageId)
      ? req.params.messageId[0]
      : req.params.messageId;
    const ent = await import("../services/whatsapp-enterprise.service.js");
    const data = await ent.transcribeVoiceMessage(req.user.id, messageId);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function listRules(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const ent = await import("../services/whatsapp-enterprise.service.js");
    const data = await ent.listAssignRules(req.user.id);
    res.json({ success: true, data: { rules: data } });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function saveRule(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const ent = await import("../services/whatsapp-enterprise.service.js");
    const data = await ent.saveAssignRule(req.user.id, {
      id: req.body?.id ? String(req.body.id) : undefined,
      name: String(req.body?.name || ""),
      priority: req.body?.priority != null ? Number(req.body.priority) : undefined,
      isActive: req.body?.isActive,
      conditions: req.body?.conditions || {},
      assignToUserId: req.body?.assignToUserId || null,
      assignToUserIds: Array.isArray(req.body?.assignToUserIds)
        ? req.body.assignToUserIds
        : undefined,
    });
    res.json({ success: true, data: { rule: data } });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function deleteRule(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const ent = await import("../services/whatsapp-enterprise.service.js");
    const data = await ent.deleteAssignRule(req.user.id, id);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function slaGet(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const ent = await import("../services/whatsapp-enterprise.service.js");
    const data = await ent.getSlaPolicy(req.user.id);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function slaUpdate(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const ent = await import("../services/whatsapp-enterprise.service.js");
    const data = await ent.updateSlaPolicy(req.user.id, {
      isActive: req.body?.isActive,
      escalateManagerMinutes: req.body?.escalateManagerMinutes,
      escalateAdminMinutes: req.body?.escalateAdminMinutes,
    });
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function listBroadcasts(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const ent = await import("../services/whatsapp-enterprise.service.js");
    const data = await ent.listBroadcasts(req.user.id);
    res.json({ success: true, data: { broadcasts: data } });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function createBroadcast(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const ent = await import("../services/whatsapp-enterprise.service.js");
    const data = await ent.createBroadcast(req.user.id, {
      name: String(req.body?.name || "Broadcast"),
      body: String(req.body?.body || ""),
      templateName: req.body?.templateName ? String(req.body.templateName) : undefined,
      audienceFilter: req.body?.audienceFilter || { type: "lead" },
      sendNow: req.body?.sendNow !== false,
    });
    res.status(201).json({ success: true, data: { broadcast: data } });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function enterpriseAnalytics(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const ent = await import("../services/whatsapp-enterprise.service.js");
    const data = await ent.getEnterpriseAnalytics(req.user.id);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function listTemplates(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const { listTemplatesFromMeta } = await import("../services/whatsapp-template.service.js");
    const data = await listTemplatesFromMeta(req.user.id);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed to list templates";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function getCatalogTemplates(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const { getCatalogTemplates: getCatalog } = await import("../services/whatsapp-template.service.js");
    const data = getCatalog();
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed to get template catalog";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function previewTemplate(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const { renderTemplatePreview } = await import("../services/whatsapp-template.service.js");
    const name = String(req.body?.name || req.body?.templateName || "");
    const params = Array.isArray(req.body?.params) ? req.body.params.map(String) : [];
    const data = renderTemplatePreview(name, params);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed to preview template";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function submitTemplate(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const { submitTemplateToMeta } = await import("../services/whatsapp-template.service.js");
    const name = String(req.body?.name || req.body?.templateName || "");
    const confirmed = req.body?.confirmed === true;
    const customHeaderHandle = req.body?.customHeaderHandle ? String(req.body.customHeaderHandle) : undefined;
    const data = await submitTemplateToMeta(req.user.id, name, confirmed, customHeaderHandle);
    if (!data.ok) {
      return res.status(400).json({ success: false, error: data.error, data });
    }
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed to submit template to Meta";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function previewLeadTemplate(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const contactId = String(req.params.contactId || "");
    const templateName = req.query.templateName ? String(req.query.templateName) : "lead_enquiry_ack";

    const businessId = await getUserBusinessId(req.user.id);
    if (!businessId) {
      return res.status(400).json({ success: false, error: "Workspace required for WhatsApp" });
    }

    const contact = await prisma.contact.findFirst({
      where: { id: contactId, businessId, deletedAt: null },
      include: {
        business: { select: { id: true, name: true } },
      },
    });
    if (!contact) {
      return res.status(404).json({ success: false, error: "Lead/Contact not found" });
    }

    let assignedAdvisorName = "";
    if (contact.assignedTo) {
      const assigned = await prisma.user.findUnique({
        where: { id: contact.assignedTo },
        select: { name: true, email: true },
      });
      assignedAdvisorName = assigned?.name || assigned?.email || "";
    }
    if (!assignedAdvisorName) {
      const currentUser = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { name: true, email: true },
      });
      assignedAdvisorName = currentUser?.name || "Massive Mentor Advisor";
    }

    // Query live Meta templates
    const { listTemplatesFromMeta, STANDARD_TEMPLATES } = await import("../services/whatsapp-template.service.js");
    let metaTemplates: Array<{ name: string; status: string }> = [];
    try {
      const metaRes = await listTemplatesFromMeta(req.user.id);
      metaTemplates = metaRes.metaTemplates || [];
    } catch {
      // Best effort fallback
    }

    const {
      renderLeadTemplatePreview,
      normalizeIndianE164Phone,
      evaluateWhatsAppConsent,
    } = await import("../services/lead-template-resolver.service.js");

    const phoneInfo = normalizeIndianE164Phone(contact.whatsapp || contact.phone || "");

    const conv = await prisma.whatsAppConversation.findFirst({
      where: {
        businessId,
        OR: [
          { phone: phoneInfo.digits },
          { phone: phoneInfo.localTen },
          { contactId: contact.id },
        ],
      },
      select: { id: true, lastInboundAt: true },
    });
    const isWindowOpen = isCustomerWindowOpen(conv?.lastInboundAt);

    // Query actual invoice record if any for payment reminder
    const invoice = await prisma.invoice.findFirst({
      where: {
        businessId,
        OR: [
          { contactId: contact.id },
          { sourceId: contact.id },
        ],
        status: { in: ["sent", "overdue", "draft"] },
      },
      orderBy: { createdAt: "desc" },
      include: {
        payments: true,
      },
    });

    let invoiceLookup: InvoiceLookupData | undefined;
    if (invoice) {
      const totalNum = Number(invoice.total);
      const paidSum = ((invoice as unknown as { payments?: Array<{ amount: unknown }> }).payments || []).reduce(
        (acc: number, p: { amount: unknown }) => acc + Number(p.amount),
        0
      );
      const outstanding = Math.max(0, totalNum - paidSum);
      invoiceLookup = {
        number: invoice.number,
        total: totalNum,
        outstandingAmount: outstanding,
        dueDate: invoice.dueDate,
        status: invoice.status,
      };
    }

    // Customer WhatsApp affirmative consent evaluation
    const consent = evaluateWhatsAppConsent(contact, templateName, {
      isCustomerWindowActive: isWindowOpen,
    });

    const hasLiveMeta = metaTemplates.length > 0;
    const enrichedCatalog = STANDARD_TEMPLATES.map((t) => {
      const live = metaTemplates.find((m) => m.name.toLowerCase() === t.name.toLowerCase());
      if (live) {
        const status = live.status.toUpperCase();
        return {
          ...t,
          metaStatus: status,
          isApproved: status === "APPROVED",
        };
      }
      return {
        ...t,
        metaStatus: hasLiveMeta ? "DRAFT" : "APPROVED",
        isApproved: !hasLiveMeta,
      };
    });

    const currentLive = metaTemplates.find((m) => m.name.toLowerCase() === templateName.toLowerCase());
    const currentStatus = currentLive ? currentLive.status.toUpperCase() : "DRAFT";

    const resolved = renderLeadTemplatePreview(templateName, {
      ...contact,
      assignedToName: assignedAdvisorName,
    }, {
      advisorName: assignedAdvisorName,
      invoice: invoiceLookup,
      metaStatus: currentStatus,
    });

    res.json({
      success: true,
      data: {
        contact: {
          id: contact.id,
          name: contact.name,
          phone: contact.phone,
          whatsapp: contact.whatsapp,
          company: contact.company,
          email: contact.email,
          status: contact.status,
          assignedAdvisor: assignedAdvisorName,
          normalizedPhone: phoneInfo.digits,
          e164Phone: phoneInfo.e164,
          isPhoneValid: phoneInfo.isValid,
          optInStatus: consent.status,
          optInVerified: consent.optInVerified,
          optInMarketing: consent.marketingConsent ?? false,
          optInSource: consent.optInSource || null,
          optInTimestamp: consent.optInTimestamp || null,
          optInEvidence: consent.optInEvidence || null,
          optInCapturedBy: consent.capturedBy || null,
          optInCapturedByUserId: consent.capturedByUserId || null,
          consentHistory: consent.consentHistory || [],
        },
        consentRecord: consent,
        hasOutstandingInvoice: !!invoiceLookup,
        invoiceDetails: invoiceLookup || null,
        isWindowOpen,
        lastInboundAt: conv?.lastInboundAt ? conv.lastInboundAt.toISOString() : null,
        availableTemplates: enrichedCatalog,
        resolvedTemplate: resolved,
      },
    });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed to generate lead template preview";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function sendLeadTemplate(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const { contactId, templateName, templateLanguage, variables, confirmed, templateHeader } = req.body || {};

    if (!confirmed) {
      return res.status(400).json({
        success: false,
        error: "Explicit confirmation required. Please confirm sending this template.",
      });
    }

    if (!contactId || !templateName) {
      return res.status(400).json({ success: false, error: "contactId and templateName are required" });
    }

    const businessId = await getUserBusinessId(req.user.id);
    if (!businessId) {
      return res.status(400).json({ success: false, error: "Workspace required for WhatsApp" });
    }

    const contact = await prisma.contact.findFirst({
      where: { id: String(contactId), businessId, deletedAt: null },
    });
    if (!contact) {
      return res.status(404).json({ success: false, error: "Lead/Contact not found" });
    }

    // 1) Phone normalization (avoid duplicate 91 country codes, standard E.164 digits)
    const {
      normalizeIndianE164Phone,
      resolveTemplateVariablesForLead,
      evaluateWhatsAppConsent,
    } = await import("../services/lead-template-resolver.service.js");

    const phoneInfo = normalizeIndianE164Phone(contact.whatsapp || contact.phone || "");
    if (!phoneInfo.isValid) {
      return res.status(400).json({
        success: false,
        error: "Lead does not have a valid WhatsApp phone number (minimum 10 digits required).",
      });
    }

    // Check 24-hour customer service window status
    const convForWindow = await prisma.whatsAppConversation.findFirst({
      where: {
        businessId,
        OR: [
          { phone: phoneInfo.digits },
          { phone: phoneInfo.localTen },
          { contactId: contact.id },
        ],
      },
      select: { id: true, lastInboundAt: true },
    });
    const isWindowOpen = isCustomerWindowOpen(convForWindow?.lastInboundAt);

    // 2) Strict Affirmative WhatsApp Opt-In Verification
    const agentConsentInput = req.body?.consentEvidence
      ? {
          confirmed: Boolean(req.body.consentEvidence.confirmed),
          marketingConsent: Boolean(req.body.consentEvidence.marketingConsent),
          source: req.body.consentEvidence.source ? String(req.body.consentEvidence.source) : undefined,
          evidence: req.body.consentEvidence.evidence ? String(req.body.consentEvidence.evidence) : undefined,
        }
      : undefined;

    const consent = evaluateWhatsAppConsent(contact, String(templateName), {
      isCustomerWindowActive: isWindowOpen,
      agentExplicitConsentConfirmation: agentConsentInput,
    });

    if (!consent.isAllowedToSend) {
      return res.status(400).json({
        success: false,
        error: consent.rejectionReason || "Cannot send WhatsApp message: Recipient consent requirement not met.",
        consentStatus: consent.status,
      });
    }

    // If agent recorded affirmative consent evidence during dispatch, persist to lead customFields & append-only history
    if (agentConsentInput?.confirmed && consent.optInVerified && consent.optInEvidence) {
      const currentCf = (contact.customFields || {}) as Record<string, unknown>;
      const existingHistory = Array.isArray(currentCf.whatsapp_consent_history)
        ? (currentCf.whatsapp_consent_history as Array<Record<string, unknown>>)
        : [];
      const agentUser = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { id: true, name: true, email: true },
      });
      const agentName = (agentUser?.name && agentUser.name.trim()) || agentUser?.email || "Agent";
      const nowIso = consent.optInTimestamp || new Date().toISOString();
      const isMarketingGranted = Boolean(agentConsentInput.marketingConsent);

      // Preserve inbound WhatsApp message reference and timestamp if available
      let inboundRef: string | null = null;
      let effectiveTimestamp = nowIso;
      if (agentConsentInput.source === "inbound_whatsapp" && convForWindow) {
        if (convForWindow.lastInboundAt) {
          effectiveTimestamp = new Date(convForWindow.lastInboundAt).toISOString();
        }
        const lastInboundMsg = await prisma.whatsAppMessage.findFirst({
          where: {
            conversationId: convForWindow.id,
            direction: "inbound",
          },
          orderBy: { createdAt: "desc" },
          select: { id: true, waMessageId: true },
        });
        if (lastInboundMsg) {
          inboundRef = lastInboundMsg.waMessageId || lastInboundMsg.id;
        }
      }

      const historyEntry = {
        id: "csh_" + Date.now().toString(36) + "_" + Math.random().toString(36).substring(2, 7),
        timestamp: effectiveTimestamp,
        action: "OPT_IN",
        status: "OPTED_IN",
        marketingConsent: isMarketingGranted,
        source: consent.optInSource || agentConsentInput.source || "inbound_whatsapp",
        evidence: consent.optInEvidence,
        inboundMessageRef: inboundRef || null,
        capturedByUserId: req.user.id,
        capturedByName: agentName,
        capturedByEmail: agentUser?.email,
      };

      await prisma.contact.update({
        where: { id: contact.id },
        data: {
          customFields: {
            ...currentCf,
            whatsapp_opt_in: true,
            whatsapp_marketing_opt_in: isMarketingGranted,
            whatsapp_opt_in_source: consent.optInSource || agentConsentInput.source || "inbound_whatsapp",
            whatsapp_opt_in_at: effectiveTimestamp,
            whatsapp_opt_in_evidence: consent.optInEvidence,
            whatsapp_opt_in_inbound_ref: inboundRef || null,
            whatsapp_opt_in_captured_by: agentName,
            whatsapp_opt_in_captured_by_id: req.user.id,
            whatsapp_opted_out: false,
            whatsapp_opt_out_at: null,
            whatsapp_opt_out_reason: null,
            whatsapp_consent_history: [historyEntry, ...existingHistory],
          } as object,
        },
      });

      // Log to Lead Activity Timeline
      const { logActivity } = await import("../services/activity.service.js");
      void logActivity({
        userId: req.user.id,
        businessId,
        entityType: "contact",
        entityId: contact.id,
        action: "whatsapp_consent_recorded",
        details: {
          summary: `${agentName} recorded WhatsApp affirmative consent (${isMarketingGranted ? "General + Marketing" : "General Only"}) via ${consent.optInSource}`,
          source: consent.optInSource,
          marketingConsent: isMarketingGranted,
          evidence: consent.optInEvidence,
          capturedAt: nowIso,
        },
      }).catch(() => undefined);
    }

    // 3) Strict Meta Approval Enforcement
    const { listTemplatesFromMeta } = await import("../services/whatsapp-template.service.js");
    const metaRes = await listTemplatesFromMeta(req.user.id);
    const metaTemplates = metaRes.metaTemplates || [];
    const liveTemplate = metaTemplates.find((m) => m.name.toLowerCase() === String(templateName).toLowerCase());

    const isApproved = liveTemplate && liveTemplate.status?.toUpperCase() === "APPROVED";
    if (!isApproved) {
      const currentStatus = liveTemplate ? liveTemplate.status.toUpperCase() : "DRAFT";
      return res.status(400).json({
        success: false,
        error: `Template "${templateName}" is not approved by Meta (current status: ${currentStatus}). Only Meta-approved templates can be sent to leads.`,
        currentStatus,
      });
    }

    // 4) Query actual invoice if payment reminder template
    let invoiceLookup: InvoiceLookupData | undefined;
    if (String(templateName) === "payment_reminder") {
      const invoice = await prisma.invoice.findFirst({
        where: {
          businessId,
          OR: [{ contactId: contact.id }, { sourceId: contact.id }],
          status: { in: ["sent", "overdue", "draft"] },
        },
        orderBy: { createdAt: "desc" },
        include: {
          payments: true,
        },
      });
      if (invoice) {
        const totalNum = Number(invoice.total);
        const paidSum = ((invoice as unknown as { payments?: Array<{ amount: unknown }> }).payments || []).reduce(
          (acc: number, p: { amount: unknown }) => acc + Number(p.amount),
          0
        );
        const outstanding = Math.max(0, totalNum - paidSum);
        invoiceLookup = {
          number: invoice.number,
          total: totalNum,
          outstandingAmount: outstanding,
          dueDate: invoice.dueDate,
          status: invoice.status,
        };
      }
    }

    // 5) Resolve template variables
    const resolvedVars = resolveTemplateVariablesForLead(String(templateName), contact, {
      invoice: invoiceLookup,
      customValues: variables || {},
    });
    const templateParams = resolvedVars.map((v) => v.resolvedValue);

    // 6) Conversation Linking & Deduplication (guarantees existing thread reuse)
    const { openConversationForContact } = await import("../services/whatsapp-inbox.service.js");
    const { conversationId } = await openConversationForContact(req.user.id, contact.id);

    // 7) Dispatch via Meta Cloud API
    const { sendWhatsAppCloudMessage } = await import("../services/whatsapp.service.js");
    const record = await sendWhatsAppCloudMessage({
      userId: req.user.id,
      to: phoneInfo.digits,
      contactId: contact.id,
      templateName: String(templateName),
      templateLanguage: templateLanguage || "en_US",
      templateParams,
      templateHeader,
    });

    // 8) Crucial: Write timeline record ONLY AFTER actual successful Meta dispatch
    if (record && record.status === "sent" && record.waMessageId) {
      const { logActivity } = await import("../services/activity.service.js");
      await logActivity({
        userId: req.user.id,
        businessId,
        entityType: "contact",
        entityId: contact.id,
        action: "whatsapp_template_sent",
        details: {
          templateName: String(templateName),
          templateCategory: consent.templateCategory,
          language: templateLanguage || "en_US",
          to: phoneInfo.digits,
          e164: phoneInfo.e164,
          waMessageId: record.waMessageId,
          messageId: record.id,
          status: record.status,
          optInStatus: consent.status,
          optInVerified: consent.optInVerified,
          optInSource: consent.optInSource || null,
          optInTimestamp: consent.optInTimestamp || null,
          optInEvidence: consent.optInEvidence || null,
          variables: resolvedVars.map((v) => ({ param: v.param, value: v.resolvedValue })),
        },
      });
    } else {
      throw new Error(`WhatsApp dispatch failed: message status is "${record?.status || "failed"}"`);
    }

    res.json({
      success: true,
      data: {
        messageId: record.id,
        waMessageId: record.waMessageId,
        conversationId,
        status: record.status,
        to: phoneInfo.digits,
        templateName,
      },
    });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed to send WhatsApp template";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function updateContactDetails(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const data = await inbox.updateConversationContactDetails(req.user.id, id, {
      name: req.body?.name != null ? String(req.body.name) : undefined,
      phone: req.body?.phone != null ? String(req.body.phone) : undefined,
      email: req.body?.email !== undefined ? req.body.email : undefined,
      company: req.body?.company !== undefined ? req.body.company : undefined,
      status: req.body?.status != null ? String(req.body.status) : undefined,
      temperature: req.body?.temperature != null ? req.body.temperature : undefined,
      assignedTo: req.body?.assignedTo !== undefined ? req.body.assignedTo : undefined,
      source: req.body?.source !== undefined ? req.body.source : undefined,
      industry: req.body?.industry !== undefined ? req.body.industry : undefined,
      description: req.body?.description !== undefined ? req.body.description : req.body?.notes,
      customFields: req.body?.customFields || undefined,
    });
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function saveContact(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const data = await inbox.saveAsContact(req.user.id, id, {
      name: String(req.body?.name || ""),
      phone: req.body?.phone != null ? String(req.body.phone) : undefined,
      email: req.body?.email ? String(req.body.email) : null,
      company: req.body?.company ? String(req.body.company) : null,
      type: req.body?.type === "lead" ? "lead" : "client",
      status: req.body?.status ? String(req.body.status) : undefined,
      temperature: req.body?.temperature || null,
      notes: req.body?.notes ? String(req.body.notes) : null,
    });
    res.status(201).json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function convertLead(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const data = await inbox.convertLeadToContact(req.user.id, id);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function setTemperature(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const temperature = String(req.body?.temperature || "").toUpperCase() as "HOT" | "WARM" | "COLD" | "NONE";
    const data = await inbox.setConversationTemperature(req.user.id, id, temperature);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function archive(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const archiveFlag = req.body?.archive !== false;
    const data = await inbox.archiveConversation(req.user.id, id, archiveFlag);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function clearHistory(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const data = await inbox.clearChatHistory(req.user.id, id);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function setReadState(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const unread = Boolean(req.body?.unread);
    const data = await inbox.setConversationReadState(req.user.id, id, unread);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function block(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const blockFlag = req.body?.block !== false;
    const data = await inbox.blockContact(req.user.id, id, blockFlag);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function deleteContact(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const data = await inbox.deleteLinkedContact(req.user.id, id);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function restoreContact(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const data = await inbox.restoreLinkedContact(req.user.id, id);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}

export async function deleteConversation(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const data = await inbox.deleteConversation(req.user.id, id);
    res.json({ success: true, data });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Failed";
    res.status(errStatus(message)).json({ success: false, error: message });
  }
}



