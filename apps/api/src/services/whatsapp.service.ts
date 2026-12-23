import { prisma } from "../lib/prisma.js";
import { getUserBusinessId } from "./field-engine.service.js";
import { getIntegration } from "./integration.service.js";
import { recordAudit } from "./audit.service.js";
import { notifyUser } from "./notification.service.js";
import { env } from "../config/env.js";
import {
  normalizePhoneNumberId,
  normalizeWhatsAppAccessToken,
} from "./whatsapp-token.util.js";

type WaConfig = {
  accessToken?: string;
  phoneNumberId?: string;
  apiVersion?: string;
  /** Optional default template name for marketing/follow-up */
  defaultTemplate?: string;
};

function getWaConfig(raw: unknown): WaConfig {
  if (!raw || typeof raw !== "object") return {};
  return raw as WaConfig;
}

/** Check whether the Meta 24-hour customer service window is open */
export function isCustomerWindowOpen(
  lastInboundAt: Date | string | null | undefined,
  now = Date.now()
): boolean {
  if (!lastInboundAt) return false;
  const t = new Date(lastInboundAt).getTime();
  if (isNaN(t)) return false;
  return now - t <= 24 * 60 * 60 * 1000;
}

/** Sanitize file names for WhatsApp Cloud API upload */
export function sanitizeFileName(name: string, fallback = "document.pdf"): string {
  if (!name || typeof name !== "string") return fallback;
  const noCtrl = Array.from(name, (ch) => {
    const code = ch.charCodeAt(0);
    return code <= 0x1f || code === 0x7f ? "_" : ch;
  }).join("");
  const cleaned = noCtrl.replace(/[<>:"/\\|?*]/g, "_").trim();
  return cleaned.slice(0, 100) || fallback;
}

/** Supported Meta media MIME types */
const SUPPORTED_MEDIA_MIMES = new Set([
  "application/pdf",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "image/jpeg",
  "image/png",
  "image/webp",
  "audio/aac",
  "audio/mp4",
  "audio/mpeg",
  "audio/amr",
  "audio/ogg",
  "video/mp4",
  "video/3gp",
]);

/** Format Meta Cloud API webhook error details */
export function formatMetaStatusError(
  errors?: Array<{
    code?: number;
    title?: string;
    message?: string;
    error_data?: { details?: string };
  }>
): string | null {
  if (!errors || errors.length === 0) return null;
  const err = errors[0];
  const parts: string[] = [];
  if (err.code) parts.push(`[${err.code}]`);
  if (err.title) parts.push(err.title);
  if (err.message && err.message !== err.title) parts.push(err.message);
  if (err.error_data?.details) parts.push(err.error_data.details);
  return parts.join(": ") || err.message || "Delivery failed";
}

/**
 * Send a WhatsApp text or template message via Meta Cloud API.
 * Requires Integration provider=whatsapp with { accessToken, phoneNumberId }.
 * Supports body text, template messages with header/body parameters, and 24h window enforcement.
 */
export async function sendWhatsAppCloudMessage(opts: {
  userId: string;
  to: string;
  body?: string;
  contactId?: string;
  templateName?: string;
  templateLanguage?: string;
  templateParams?: string[];
  templateHeader?: {
    type: "document" | "image" | "text";
    document?: { id?: string; link?: string; filename?: string };
    image?: { id?: string; link?: string };
    text?: string;
  };
  lastInboundAt?: Date | string | null;
}) {
  // Early check: if caller provided explicit lastInboundAt and customer window is closed, reject immediately
  if (!opts.templateName && opts.lastInboundAt !== undefined && !isCustomerWindowOpen(opts.lastInboundAt)) {
    throw new Error(
      "Customer service window expired (more than 24 hours since last customer reply). An approved Meta template is required to initiate contact."
    );
  }

  const businessId = await getUserBusinessId(opts.userId);
  // Tenant credentials only — never fall back to another client's tokens
  const { getWhatsAppIntegrationForTenant } = await import("./integration.service.js");
  const integration =
    (await getWhatsAppIntegrationForTenant(opts.userId)) ||
    (await getIntegration(opts.userId, "whatsapp"));
  const cfg = getWaConfig(integration?.config);

  // Optional env fallback is platform-level only for emergency/dev — not used when tenant configured
  const accessToken = normalizeWhatsAppAccessToken(
    cfg.accessToken ||
      (!integration
        ? (env as { WHATSAPP_ACCESS_TOKEN?: string }).WHATSAPP_ACCESS_TOKEN ||
          process.env.WHATSAPP_ACCESS_TOKEN ||
          ""
        : "")
  );
  const phoneNumberId = normalizePhoneNumberId(
    cfg.phoneNumberId ||
      (!integration ? process.env.WHATSAPP_PHONE_NUMBER_ID || "" : "")
  );
  const apiVersion = (
    cfg.apiVersion ||
    process.env.WHATSAPP_API_VERSION ||
    "v19.0"
  )
    .trim()
    .replace(/^\//, "");

  if (!accessToken || !phoneNumberId) {
    throw new Error(
      "WhatsApp Cloud API not configured. Set Integration config (accessToken, phoneNumberId) or WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID env vars. If the token was saved before a key rotation, re-enter it."
    );
  }

  if (!integration?.isActive && integration) {
    throw new Error("WhatsApp integration is inactive");
  }

  const to = opts.to.replace(/[^\d+]/g, "").replace(/^\+/, "");
  if (to.length < 8) throw new Error("Invalid recipient phone number");

  // Defense-in-depth: Unconditional opt-out & marketing consent enforcement across all routes & background handlers
  if (opts.contactId) {
    const contactRec = await prisma.contact.findFirst({
      where: { id: opts.contactId, ...(businessId ? { businessId } : {}) },
      select: { id: true, customFields: true },
    });
    if (contactRec) {
      const { evaluateWhatsAppConsent } = await import("./lead-template-resolver.service.js");
      const consent = evaluateWhatsAppConsent(
        contactRec,
        opts.templateName || "lead_enquiry_ack",
        {
          isCustomerWindowActive: isCustomerWindowOpen(opts.lastInboundAt),
        }
      );
      if (!consent.isAllowedToSend) {
        throw new Error(
          consent.rejectionReason || "Cannot send WhatsApp message: Recipient consent requirement not met."
        );
      }
    }
  }

  // Enforce 24-hour Customer Service Window for free-form messages
  if (!opts.templateName) {
    let effectiveLastInboundAt = opts.lastInboundAt;
    if (effectiveLastInboundAt === undefined) {
      // Look up conversation in database by businessId & destination phone to prevent silent bypass
      const digits = String(opts.to || "").replace(/\D/g, "");
      const last10 = digits.slice(-10);
      const businessId = integration?.businessId;
      const conv = await prisma.whatsAppConversation.findFirst({
        where: {
          ...(businessId ? { businessId } : {}),
          OR: [{ phone: digits }, { phone: { endsWith: last10 } }],
        },
        select: { lastInboundAt: true },
      });
      effectiveLastInboundAt = conv?.lastInboundAt ?? null;
    }

    if (!isCustomerWindowOpen(effectiveLastInboundAt)) {
      throw new Error(
        "Customer service window expired (more than 24 hours since last customer reply). An approved Meta template is required to initiate contact."
      );
    }
  }

  let payload: Record<string, unknown>;
  if (opts.templateName) {
    const components: Array<Record<string, unknown>> = [];

    // Header parameters (e.g. document header or image header)
    if (opts.templateHeader) {
      if (opts.templateHeader.type === "document" && opts.templateHeader.document) {
        components.push({
          type: "header",
          parameters: [
            {
              type: "document",
              document: opts.templateHeader.document,
            },
          ],
        });
      } else if (opts.templateHeader.type === "image" && opts.templateHeader.image) {
        components.push({
          type: "header",
          parameters: [
            {
              type: "image",
              image: opts.templateHeader.image,
            },
          ],
        });
      } else if (opts.templateHeader.type === "text" && opts.templateHeader.text) {
        components.push({
          type: "header",
          parameters: [
            {
              type: "text",
              text: opts.templateHeader.text,
            },
          ],
        });
      }
    }

    // Body parameters
    if (opts.templateParams?.length) {
      components.push({
        type: "body",
        parameters: opts.templateParams.map((t) => ({ type: "text", text: t })),
      });
    }

    payload = {
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: opts.templateName,
        language: { code: opts.templateLanguage || "en" },
        components: components.length ? components : undefined,
      },
    };
  } else {
    if (!opts.body?.trim()) throw new Error("Message body is required");
    payload = {
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body: opts.body.trim(), preview_url: false },
    };
  }

  // Meta Graph API: exactly one Bearer prefix + raw system-user token (EAA…)
  const url = `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
  });

  const json = (await res.json().catch(() => ({}))) as {
    messages?: Array<{ id: string }>;
    error?: { message?: string; code?: number };
  };

  if (!res.ok) {
    let errMsg = json.error?.message || `WhatsApp API error ${res.status}`;
    if (/application has been deleted/i.test(errMsg)) {
      errMsg = "Meta WhatsApp Cloud API Error: The Meta Application associated with your token has been deleted or deactivated in Meta Business Suite. Please create a permanent System User Token under an active Meta App and update CRM Settings -> Integrations -> WhatsApp.";
    } else if (/cannot parse access token|invalid oauth/i.test(errMsg)) {
      errMsg +=
        " — Re-save a permanent System User token from Meta (raw EAA… only, no “Bearer ” prefix).";
    } else if (json.error?.code === 131047 || /customer service window/i.test(errMsg)) {
      errMsg = "24-Hour Customer Service Window expired. Meta policy requires an approved template message to initiate contact.";
    } else if (json.error?.code === 132001 || /template.*does not exist/i.test(errMsg)) {
      errMsg = `Meta Template Error: The template "${opts.templateName}" does not exist or is not approved in your Meta WhatsApp Business Account (WABA).`;
    }
    const failed = await prisma.whatsAppMessage.create({
      data: {
        businessId,
        userId: opts.userId,
        contactId: opts.contactId || null,
        to,
        body: opts.body || opts.templateName || "",
        direction: "outbound",
        status: "failed",
        templateName: opts.templateName || null,
        error: errMsg,
        metadata: json as object,
      },
    });
    throw new Error(errMsg + ` (message ${failed.id})`);
  }

  const waMessageId = json.messages?.[0]?.id || null;
  const record = await prisma.whatsAppMessage.create({
    data: {
      businessId,
      userId: opts.userId,
      contactId: opts.contactId || null,
      to,
      body: opts.body || `[template:${opts.templateName}]`,
      direction: "outbound",
      status: "sent",
      messageType: opts.templateHeader?.type || "text",
      waMessageId,
      templateName: opts.templateName || null,
      metadata: json as object,
    },
  });

  // Link to Conversation Center thread
  try {
    const { upsertConversationForMessage } = await import(
      "./whatsapp-inbox.service.js"
    );
    await upsertConversationForMessage({
      businessId,
      userId: opts.userId,
      phone: to,
      contactId: opts.contactId,
      direction: "outbound",
      body: record.body,
      messageId: record.id,
    });
  } catch (e) {
    console.warn("[whatsapp] conversation link failed", e);
  }

  await recordAudit({
    businessId,
    actorUserId: opts.userId,
    action: "ai",
    entityType: "whatsapp_message",
    entityId: record.id,
    metadata: { to, waMessageId, templateName: opts.templateName },
  });

  return record;
}

/**
 * Upload a local file buffer to Meta Cloud API media endpoint, then send as
 * image / document / video to the recipient.
 *
 * Supports both:
 * 1) Standard free-form media (when customer window is open)
 * 2) Approved template with document header (when window is closed or templateName specified)
 */
export async function sendWhatsAppMediaFile(opts: {
  userId: string;
  to: string;
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  caption?: string;
  contactId?: string;
  /** image | video | document (pdf/docs) */
  mediaType: "image" | "video" | "document";
  templateName?: string;
  templateLanguage?: string;
  templateParams?: string[];
  lastInboundAt?: Date | string | null;
}) {
  // Early check: if caller provided explicit lastInboundAt and customer window is closed, reject immediately
  if (!opts.templateName && opts.lastInboundAt !== undefined && !isCustomerWindowOpen(opts.lastInboundAt)) {
    throw new Error(
      "Cannot send free-form media outside the 24-hour customer service window. Use an approved document/media template to initiate contact."
    );
  }

  const businessId = await getUserBusinessId(opts.userId);
  const { getWhatsAppIntegrationForTenant } = await import("./integration.service.js");
  const integration =
    (await getWhatsAppIntegrationForTenant(opts.userId)) ||
    (await getIntegration(opts.userId, "whatsapp"));
  const cfg = getWaConfig(integration?.config);

  const accessToken = normalizeWhatsAppAccessToken(
    cfg.accessToken ||
      (!integration
        ? (env as { WHATSAPP_ACCESS_TOKEN?: string }).WHATSAPP_ACCESS_TOKEN ||
          process.env.WHATSAPP_ACCESS_TOKEN ||
          ""
        : "")
  );
  const phoneNumberId = normalizePhoneNumberId(
    cfg.phoneNumberId ||
      (!integration ? process.env.WHATSAPP_PHONE_NUMBER_ID || "" : "")
  );
  const apiVersion = (
    cfg.apiVersion ||
    process.env.WHATSAPP_API_VERSION ||
    "v19.0"
  )
    .trim()
    .replace(/^\//, "");

  if (!accessToken || !phoneNumberId) {
    throw new Error(
      "WhatsApp Cloud API not configured. Set Integration config (accessToken, phoneNumberId)."
    );
  }
  if (integration && !integration.isActive) {
    throw new Error("WhatsApp integration is inactive");
  }

  const to = opts.to.replace(/[^\d+]/g, "").replace(/^\+/, "");
  if (to.length < 8) throw new Error("Invalid recipient phone number");

  // Validate MIME type
  const normalizedMime = (opts.mimeType || "application/octet-stream").toLowerCase().trim();
  if (normalizedMime !== "application/octet-stream" && !SUPPORTED_MEDIA_MIMES.has(normalizedMime)) {
    throw new Error(`Unsupported media MIME type: "${opts.mimeType}". Allowed types include PDF, JPEG, PNG, MP4.`);
  }

  const sanitizedName = sanitizeFileName(opts.fileName, opts.mediaType === "document" ? "document.pdf" : "file");

  // Enforce 24-hour Customer Service Window for free-form media
  if (!opts.templateName) {
    let effectiveLastInboundAt = opts.lastInboundAt;
    if (effectiveLastInboundAt === undefined) {
      const digits = String(opts.to || "").replace(/\D/g, "");
      const last10 = digits.slice(-10);
      const businessId = integration?.businessId;
      const conv = await prisma.whatsAppConversation.findFirst({
        where: {
          ...(businessId ? { businessId } : {}),
          OR: [{ phone: digits }, { phone: { endsWith: last10 } }],
        },
        select: { lastInboundAt: true },
      });
      effectiveLastInboundAt = conv?.lastInboundAt ?? null;
    }

    if (!isCustomerWindowOpen(effectiveLastInboundAt)) {
      throw new Error(
        "Cannot send free-form media outside the 24-hour customer service window. Use an approved document/media template to initiate contact."
      );
    }
  }

  // 1) Upload media to Meta
  const form = new FormData();
  const bytes = new Uint8Array(opts.buffer);
  const blob = new Blob([bytes], { type: normalizedMime });
  form.append("messaging_product", "whatsapp");
  form.append("type", normalizedMime);
  form.append("file", blob, sanitizedName);

  const uploadUrl = `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/media`;
  const uploadRes = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
    body: form,
  });
  const uploadJson = (await uploadRes.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };
  if (!uploadRes.ok || !uploadJson.id) {
    throw new Error(
      uploadJson.error?.message || `WhatsApp media upload failed (${uploadRes.status})`
    );
  }

  // 2) Construct send payload: template with media header OR standard session media
  let payload: Record<string, unknown>;
  const mediaType = opts.mediaType;

  if (opts.templateName) {
    payload = {
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: opts.templateName,
        language: { code: opts.templateLanguage || "en" },
        components: [
          {
            type: "header",
            parameters: [
              {
                type: mediaType,
                [mediaType]: {
                  id: uploadJson.id,
                  filename: sanitizedName,
                },
              },
            ],
          },
          ...(opts.templateParams?.length
            ? [
                {
                  type: "body",
                  parameters: opts.templateParams.map((t) => ({ type: "text", text: t })),
                },
              ]
            : []),
        ],
      },
    };
  } else {
    const mediaBody: Record<string, unknown> = { id: uploadJson.id };
    if (opts.caption?.trim()) mediaBody.caption = opts.caption.trim().slice(0, 1024);
    if (mediaType === "document") mediaBody.filename = sanitizedName;

    payload = {
      messaging_product: "whatsapp",
      to,
      type: mediaType,
      [mediaType]: mediaBody,
    };
  }

  const url = `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
  });

  const json = (await res.json().catch(() => ({}))) as {
    messages?: Array<{ id: string }>;
    error?: { message?: string };
  };

  const captionOrName = opts.caption?.trim() || `[media:${sanitizedName}]`;

  if (!res.ok) {
    const errMsg = json.error?.message || `WhatsApp API error ${res.status}`;
    const failed = await prisma.whatsAppMessage.create({
      data: {
        businessId,
        userId: opts.userId,
        contactId: opts.contactId || null,
        to,
        body: captionOrName,
        direction: "outbound",
        status: "failed",
        error: errMsg,
        templateName: opts.templateName || null,
        metadata: { ...json, mediaId: uploadJson.id, fileName: sanitizedName } as object,
      },
    });
    throw new Error(errMsg + ` (message ${failed.id})`);
  }

  const waMessageId = json.messages?.[0]?.id || null;
  const record = await prisma.whatsAppMessage.create({
    data: {
      businessId,
      userId: opts.userId,
      contactId: opts.contactId || null,
      to,
      body: captionOrName,
      direction: "outbound",
      status: "sent",
      messageType: mediaType,
      mediaName: sanitizedName,
      mediaMime: normalizedMime,
      waMessageId,
      templateName: opts.templateName || null,
      metadata: {
        mediaId: uploadJson.id,
        fileName: sanitizedName,
        mimeType: normalizedMime,
        mediaType,
        templateName: opts.templateName || null,
      } as object,
    },
  });

  try {
    const { upsertConversationForMessage } = await import(
      "./whatsapp-inbox.service.js"
    );
    await upsertConversationForMessage({
      businessId,
      userId: opts.userId,
      phone: to,
      contactId: opts.contactId,
      direction: "outbound",
      body: captionOrName,
      messageId: record.id,
    });
  } catch (e) {
    console.warn("[whatsapp] conversation link failed", e);
  }

  await recordAudit({
    businessId,
    actorUserId: opts.userId,
    action: "whatsapp_media_sent",
    entityType: "whatsapp_message",
    entityId: record.id,
    metadata: { to, waMessageId, fileName: sanitizedName, mediaType, templateName: opts.templateName },
  });

  return record;
}

export async function listWhatsAppHistory(
  userId: string,
  opts?: { contactId?: string; to?: string; page?: number; pageSize?: number }
) {
  const page = opts?.page && opts.page > 0 ? opts.page : 1;
  const pageSize = opts?.pageSize ? Math.min(100, opts.pageSize) : 50;
  const where: Record<string, unknown> = { userId };
  if (opts?.contactId) where.contactId = opts.contactId;
  if (opts?.to) where.to = opts.to.replace(/[^\d]/g, "");

  const [total, items] = await Promise.all([
    prisma.whatsAppMessage.count({ where: where as never }),
    prisma.whatsAppMessage.findMany({
      where: where as never,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

const STATUS_RANKS: Record<string, number> = {
  queued: 0,
  sent: 1,
  delivered: 2,
  read: 3,
};

/**
 * Update delivery/read status from webhook payload (Cloud API statuses array).
 * Idempotent and guarded against out-of-order regressions (read -> delivered).
 */
export async function applyWhatsAppStatusUpdate(payload: {
  id?: string;
  status?: string;
  errors?: Array<{
    code?: number;
    title?: string;
    message?: string;
    error_data?: { details?: string };
  }>;
}) {
  if (!payload.id || !payload.status) return null;
  const statusMap: Record<string, string> = {
    sent: "sent",
    delivered: "delivered",
    read: "read",
    failed: "failed",
  };
  const targetStatus = statusMap[payload.status] || payload.status;
  const errorText = formatMetaStatusError(payload.errors);

  // Status regression guard: do not downgrade 'read' to 'delivered' or 'sent'
  const existing = await prisma.whatsAppMessage.findFirst({
    where: { waMessageId: payload.id },
    select: { id: true, status: true },
  });

  let effectiveStatus = targetStatus;
  if (existing && targetStatus !== "failed") {
    const currentRank = STATUS_RANKS[existing.status] ?? 0;
    const targetRank = STATUS_RANKS[targetStatus] ?? 0;
    if (targetRank < currentRank) {
      effectiveStatus = existing.status; // Keep higher status
    }
  }

  const updated = await prisma.whatsAppMessage.updateMany({
    where: { waMessageId: payload.id },
    data: {
      status: effectiveStatus,
      error: errorText,
      updatedAt: new Date(),
    },
  });

  // Keep Media Library send history in sync with delivery receipts
  await prisma.mediaSendLog
    .updateMany({
      where: { waMessageId: payload.id },
      data: {
        status: effectiveStatus,
        error: errorText,
        updatedAt: new Date(),
      },
    })
    .catch(() => undefined);

  return updated;
}

/**
 * Record an inbound message from Meta Cloud API webhook.
 * Idempotent: duplicates matching waMessageId are ignored cleanly.
 */
export async function recordInboundWhatsApp(opts: {
  userId: string;
  from: string;
  body: string;
  waMessageId?: string;
  contactId?: string;
  messageType?: string;
  mediaUrl?: string;
  mediaMime?: string;
  mediaName?: string;
  businessId?: string | null;
}) {
  const businessId =
    opts.businessId || (await getUserBusinessId(opts.userId));

  // Deduplication check for webhook retries
  if (opts.waMessageId) {
    const existing = await prisma.whatsAppMessage.findFirst({
      where: { waMessageId: opts.waMessageId },
    });
    if (existing) {
      return existing; // idempotent return, do not duplicate or re-notify
    }
  }

  const msg = await prisma.whatsAppMessage.create({
    data: {
      businessId,
      userId: opts.userId,
      contactId: opts.contactId || null,
      to: opts.from,
      from: opts.from,
      body: opts.body,
      direction: "inbound",
      status: "delivered",
      messageType: opts.messageType || "text",
      mediaUrl: opts.mediaUrl || null,
      mediaMime: opts.mediaMime || null,
      mediaName: opts.mediaName || null,
      waMessageId: opts.waMessageId || null,
    },
  });

  let conversationId = "";
  try {
    const { upsertConversationForMessage } = await import(
      "./whatsapp-inbox.service.js"
    );
    const linked = await upsertConversationForMessage({
      businessId,
      userId: opts.userId,
      phone: opts.from,
      contactId: opts.contactId,
      direction: "inbound",
      body: opts.body,
      messageId: msg.id,
    });
    conversationId = linked.conversationId;
  } catch (e) {
    console.warn("[whatsapp] inbound conversation link failed", e);
  }

  // Notify assigned agent when known
  let notifyTarget = opts.userId;
  if (conversationId) {
    const conv = await prisma.whatsAppConversation.findUnique({
      where: { id: conversationId },
      select: { assignedToUserId: true },
    });
    if (conv?.assignedToUserId) notifyTarget = conv.assignedToUserId;
  }

  await notifyUser(notifyTarget, {
    type: "integration",
    title: "WhatsApp message received",
    message: opts.body.slice(0, 120),
    entityType: "whatsapp_conversation",
    entityId: conversationId || msg.id,
  });
  return msg;
}


export const APPROVED_WHATSAPP_TARGET_NORMALIZED = "9182920047";

export function assertApprovedWhatsAppTarget(phone: string): void {
  if (process.env.WHATSAPP_ENFORCE_SOLE_TARGET !== "true") return;
  const digits = String(phone || "").replace(/\D/g, "");
  const normalized = digits.startsWith("91") && digits.length === 12 ? digits.slice(2) : digits;
  if (normalized !== APPROVED_WHATSAPP_TARGET_NORMALIZED) {
    throw new Error(
      `SECURITY_VIOLATION: Recipient ${phone} is not the approved target number (+91 91829 20047). unapproved target blocked.`
    );
  }
}
