/**
 * Telephony Management Service
 * Multi-tenant business logic, calling orchestration, CRM synchronization, and webhook lifecycle
 */

import { prisma } from "../../lib/prisma.js";
import { encryptSecret, decryptSecret } from "../../lib/secret-crypto.js";
import { smartfloService } from "./smartflo.service.js";
import { ainvoxService } from "./ainvox.service.js";
import { logActivity } from "../activity.service.js";
import { log } from "../../lib/logger.js";
import { CallDirection, CallStatus, TelephonyProviderType } from "@prisma/client";
import type { ITelephonyProvider } from "./telephony-provider.interface.js";

const ACTIVE_CALL_STATUSES: CallStatus[] = [
  CallStatus.INITIATED,
  CallStatus.RINGING_AGENT,
  CallStatus.RINGING_CUSTOMER,
  CallStatus.IN_PROGRESS,
];

export type LeadCallAuthorization =
  | { ok: true; code: "AUTHORIZED" }
  | { ok: false; code: "TENANT_FORBIDDEN" | "LEAD_OWNERSHIP_REQUIRED" | "DUPLICATE_ACTIVE_CALL"; message: string };

/**
 * Returns a denial when an active call is already open for the lead.
 * A count of zero allows the ownership check to continue.
 */
export function rejectDuplicateActiveCall(activeCalls: number): LeadCallAuthorization | null {
  if (activeCalls > 0) {
    return {
      ok: false,
      code: "DUPLICATE_ACTIVE_CALL",
      message: "DUPLICATE_ACTIVE_CALL: An active call already exists for this lead.",
    };
  }
  return null;
}

let telephonyCallTableExists: boolean | null = null;

async function countActiveLeadCalls(businessId: string, contactId: string): Promise<number> {
  if (telephonyCallTableExists === null) {
    const rows = await prisma.$queryRaw<Array<{ present: boolean }>>`
      SELECT to_regclass('public."TelephonyCall"') IS NOT NULL AS present
    `;
    telephonyCallTableExists = Boolean(rows[0]?.present);
  }
  if (!telephonyCallTableExists) return 0;
  return prisma.telephonyCall.count({
    where: { businessId, contactId, status: { in: ACTIVE_CALL_STATUSES } },
  });
}

/**
 * Human Call Now gate. AI agents do not call this.
 * A lead call requires tenant membership and assignment to the caller.
 * An active call for the same lead blocks a second start.
 */
export async function authorizeLeadCall(opts: {
  businessId: string;
  userId: string;
  contactId?: string | null;
}): Promise<LeadCallAuthorization> {
  const businessId = String(opts.businessId || "").trim();
  const userId = String(opts.userId || "").trim();
  if (!businessId || !userId) {
    return { ok: false, code: "TENANT_FORBIDDEN", message: "TENANT_FORBIDDEN: Caller is not a member of this workspace." };
  }
  const member = await prisma.businessMember.findFirst({
    where: { businessId, userId },
    select: { userId: true },
  });
  if (!member) {
    return { ok: false, code: "TENANT_FORBIDDEN", message: "TENANT_FORBIDDEN: Caller is not a member of this workspace." };
  }
  const contactId = String(opts.contactId || "").trim();
  if (!contactId) return { ok: true, code: "AUTHORIZED" };

  const contact = await prisma.contact.findFirst({
    where: { id: contactId, businessId, deletedAt: null },
    select: { id: true, type: true, assignedTo: true },
  });
  if (!contact) {
    return { ok: false, code: "TENANT_FORBIDDEN", message: "TENANT_FORBIDDEN: Lead was not found in this workspace." };
  }
  if (contact.type === "lead" && contact.assignedTo !== userId) {
    return {
      ok: false,
      code: "LEAD_OWNERSHIP_REQUIRED",
      message: "LEAD_OWNERSHIP_REQUIRED: Only the assigned sales rep can start Call Now for this lead.",
    };
  }
  const duplicate = rejectDuplicateActiveCall(await countActiveLeadCalls(businessId, contact.id));
  if (duplicate) return duplicate;
  return { ok: true, code: "AUTHORIZED" };
}

export class TelephonyService {
  /**
   * Retrieves decrypted telephony configuration for a business
   */
  async getConfiguration(businessId: string) {
    const config = await prisma.telephonyConfiguration.findUnique({
      where: { businessId },
    });

    if (!config) return null;

    return {
      ...config,
      apiKey: decryptSecret(config.apiKeyEncrypted),
      apiSecret: config.apiSecretEncrypted ? decryptSecret(config.apiSecretEncrypted) : null,
      apiKeyEncrypted: undefined, // Never expose raw encrypted field to callers
      apiSecretEncrypted: undefined,
    };
  }

  /**
   * Saves or updates tenant telephony configuration (encrypting API credentials)
   */
  async saveConfiguration(
    businessId: string,
    data: {
      provider?: TelephonyProviderType;
      apiKey: string;
      apiSecret?: string;
      callerId: string;
      callTimeoutSec?: number;
      recordCalls?: boolean;
      maxChannels?: number;
      isActive?: boolean;
    }
  ) {
    const encryptedKey = encryptSecret(data.apiKey.trim());
    const encryptedSecret = data.apiSecret ? encryptSecret(data.apiSecret.trim()) : null;

    return prisma.telephonyConfiguration.upsert({
      where: { businessId },
      create: {
        businessId,
        provider: data.provider || "SMARTFLO",
        apiKeyEncrypted: encryptedKey,
        apiSecretEncrypted: encryptedSecret,
        callerId: data.callerId.trim(),
        callTimeoutSec: data.callTimeoutSec ?? 120,
        recordCalls: data.recordCalls ?? true,
        maxChannels: data.maxChannels ?? 8,
        isActive: data.isActive ?? true,
      },
      update: {
        provider: data.provider || "SMARTFLO",
        apiKeyEncrypted: encryptedKey,
        apiSecretEncrypted: encryptedSecret,
        callerId: data.callerId.trim(),
        callTimeoutSec: data.callTimeoutSec ?? 120,
        recordCalls: data.recordCalls ?? true,
        maxChannels: data.maxChannels ?? 8,
        isActive: data.isActive ?? true,
      },
    });
  }

  /**
   * Lists telephony agents for a business with active status and assigned extensions
   */
  async getAgents(businessId: string) {
    return prisma.telephonyAgent.findMany({
      where: { businessId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            employeeCode: true,
            role: true,
          },
        },
      },
      orderBy: { agentExtension: "asc" },
    });
  }

  /**
   * Configures or updates an agent's telephony mapping
   */
  async saveAgent(
    businessId: string,
    data: {
      userId: string;
      agentExtension: string;
      agentNumber?: string;
      smartfloAgentId?: string;
      isAvailable?: boolean;
    }
  ) {
    const config = await prisma.telephonyConfiguration.findUnique({
      where: { businessId },
    });

    if (!config) {
      throw new Error("Telephony configuration must be set up before assigning agents.");
    }

    return prisma.telephonyAgent.upsert({
      where: {
        businessId_userId: { businessId, userId: data.userId },
      },
      create: {
        businessId,
        configId: config.id,
        userId: data.userId,
        agentExtension: data.agentExtension.trim(),
        agentNumber: data.agentNumber?.trim() || null,
        smartfloAgentId: data.smartfloAgentId?.trim() || null,
        isAvailable: data.isAvailable ?? true,
      },
      update: {
        agentExtension: data.agentExtension.trim(),
        agentNumber: data.agentNumber?.trim() || null,
        smartfloAgentId: data.smartfloAgentId?.trim() || null,
        isAvailable: data.isAvailable ?? true,
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
    });
  }

  /**
   * Resolves the active provider implementation based on configuration
   */
  getProvider(providerType: TelephonyProviderType = "AINVOX"): ITelephonyProvider {
    if (providerType === "AINVOX") {
      return ainvoxService;
    }
    return smartfloService;
  }

  /**
   * Tests real API authentication with the configured provider (Ainvox or Smartflo)
   */
  async testConnection(
    businessId: string,
    overrideApiKey?: string,
    overrideApiSecret?: string,
    overrideProvider?: TelephonyProviderType
  ) {
    const config = await this.getConfiguration(businessId);
    const providerType = overrideProvider || config?.provider || "AINVOX";

    let apiKey = overrideApiKey?.trim();
    let apiSecret = overrideApiSecret?.trim();

    if (!apiKey) {
      apiKey = config?.apiKey || "";
    }
    if (!apiSecret && config?.apiSecret) {
      apiSecret = config.apiSecret;
    }

    if (!apiKey) {
      return {
        status: "Configuration Incomplete" as const,
        message: `No ${providerType === "AINVOX" ? "Ainvox Public Key" : "Smartflo API Token"} configured. Please configure your credentials.`,
      };
    }

    if (providerType === "AINVOX") {
      return ainvoxService.testConnectivity(apiKey, apiSecret);
    }

    return smartfloService.testConnectivity(apiKey);
  }

  /**
   * Retrieves all CRM members/employees for a business eligible for telephony extension assignment
   */
  async getTeamMembers(businessId: string) {
    const members = await prisma.businessMember.findMany({
      where: { businessId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            role: true,
            employeeCode: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    const assignedAgents = await prisma.telephonyAgent.findMany({
      where: { businessId },
      select: { userId: true, agentExtension: true, id: true },
    });

    const assignedMap = new Map(assignedAgents.map((a) => [a.userId, { agentId: a.id, extension: a.agentExtension }]));

    return members.map((m) => {
      const assignment = assignedMap.get(m.user.id);
      return {
        userId: m.user.id,
        name: m.user.name || m.user.email.split("@")[0],
        email: m.user.email,
        phone: m.user.phone,
        role: m.role,
        assignedAgentId: assignment?.agentId || null,
        assignedExtension: assignment?.extension || null,
      };
    });
  }

  /**
   * Removes an agent extension mapping
   */
  async deleteAgent(businessId: string, agentId: string) {
    return prisma.telephonyAgent.deleteMany({
      where: { id: agentId, businessId },
    });
  }

  /**
   * Toggles an agent's availability state
   */
  async setAgentAvailability(businessId: string, userId: string, isAvailable: boolean) {
    return prisma.telephonyAgent.update({
      where: {
        businessId_userId: { businessId, userId },
      },
      data: { isAvailable },
    });
  }

  /**
   * Initiates an outbound call from CRM
   */
  async initiateCall(opts: {
    businessId: string;
    userId: string;
    destinationNumber: string;
    contactId?: string;
    dealId?: string;
  }) {
    const gate = await authorizeLeadCall({
      businessId: opts.businessId,
      userId: opts.userId,
      contactId: opts.contactId,
    });
    if (!gate.ok) throw new Error(gate.message);

    const config = await this.getConfiguration(opts.businessId);
    if (!config || !config.isActive) {
      throw new Error("Telephony is not configured or is currently disabled for this organization.");
    }

    if (!config.apiKey) {
      throw new Error("Smartflo API token is missing in configuration.");
    }

    // Find agent mapping for the calling user
    const agent = await prisma.telephonyAgent.findUnique({
      where: {
        businessId_userId: { businessId: opts.businessId, userId: opts.userId },
      },
      include: {
        user: {
          select: { id: true, name: true, phone: true },
        },
      },
    });

    if (!agent) {
      throw new Error(
        "You do not have a configured agent profile. Please configure your extension in Telephony Settings."
      );
    }

    const providerType = config.provider || "AINVOX";
    const provider = this.getProvider(providerType);

    // Agent number validation & resolution:
    // For Ainvox: 2-leg calling bridges the agent's real phone (mobile/DID)
    // NEVER dial an extension like 1001 or fallback to the customer's number
    let agentDialTarget = "";
    if (providerType === "AINVOX") {
      const candidate = agent.agentNumber?.trim() || agent.user?.phone?.trim() || "";
      const digits = candidate.replace(/\D/g, "");
      if (digits.length < 10) {
        throw new Error(
          "Ainvox requires a valid agent phone number (minimum 10 digits) to bridge calls. Please set your mobile phone under Telephony Settings -> Agent Management."
        );
      }
      agentDialTarget = candidate;
    } else {
      // Smartflo uses internal SIP extension (e.g. 1001)
      agentDialTarget = agent.agentExtension || agent.agentNumber || "";
      if (!agentDialTarget) {
        throw new Error(
          "Smartflo requires a valid SIP extension. Please configure your extension in Telephony Settings."
        );
      }
    }

    // Concurrency Check
    const activeCallsCount = await prisma.telephonyCall.count({
      where: {
        businessId: opts.businessId,
        status: { in: ["INITIATED", "RINGING_AGENT", "RINGING_CUSTOMER", "IN_PROGRESS"] },
      },
    });

    if (activeCallsCount >= config.maxChannels) {
      throw new Error(
        `Concurrency limit reached (${config.maxChannels} active calls). Please wait for an active call to conclude.`
      );
    }

    // Verify contact if specified
    let contactName = "";
    if (opts.contactId) {
      const contact = await prisma.contact.findFirst({
        where: { id: opts.contactId, businessId: opts.businessId, deletedAt: null },
      });
      if (contact) {
        contactName = contact.name;
      }
    }

    const sessionToken = `mm_${opts.businessId.slice(-6)}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    // Trigger provider Click-to-Call
    const result = await provider.initiateClickToCall(
      config.apiKey,
      {
        agentNumber: agentDialTarget,
        destinationNumber: opts.destinationNumber,
        callerId: config.callerId,
        timeoutSec: config.callTimeoutSec,
        sessionToken,
        record: config.recordCalls,
      },
      config.apiSecret
    );

    if (!result.success || !result.providerRefId) {
      throw new Error(result.message || `${provider.providerName} rejected the outbound call request.`);
    }

    // Persist call record with Ainvox UUID (providerRefId) and session token (providerCallId)
    const call = await prisma.telephonyCall.create({
      data: {
        businessId: opts.businessId,
        configId: config.id,
        userId: opts.userId,
        agentId: agent.id,
        contactId: opts.contactId || null,
        dealId: opts.dealId || null,
        direction: CallDirection.OUTBOUND,
        status: CallStatus.INITIATED,
        callerNumber: config.callerId,
        destinationNumber: opts.destinationNumber,
        providerRefId: result.providerRefId,
        providerCallId: sessionToken,
      },
    });

    // Mark agent active call
    await prisma.telephonyAgent.update({
      where: { id: agent.id },
      data: { currentCallId: call.id },
    });

    // Record initial lifecycle event
    await prisma.telephonyCallEvent.create({
      data: {
        callId: call.id,
        eventType: "initiated",
        payload: {
          refId: result.providerRefId,
          agentExtension: agent.agentExtension,
          destinationNumber: opts.destinationNumber,
        },
      },
    });

    // Update Contact lastContactedAt if linked
    if (opts.contactId) {
      await prisma.contact.update({
        where: { id: opts.contactId },
        data: { lastContactedAt: new Date() },
      });

      // Log to CRM Activity timeline
      await logActivity({
        userId: opts.userId,
        entityType: "contact",
        entityId: opts.contactId,
        action: "call_initiated",
        details: {
          title: `Outbound call to ${contactName || opts.destinationNumber}`,
          summary: `Call initiated via ${provider.providerName} (Ref: ${result.providerRefId})`,
          callId: call.id,
        },
      }).catch((e) => log.warn("activity.log.failed", { error: String(e) }));
    }

    return {
      success: true,
      callId: call.id,
      providerRefId: result.providerRefId,
      status: call.status,
      message: result.message,
    };
  }

  /**
   * Ends an active call via provider API
   */
  async endCall(opts: { businessId: string; userId: string; callId: string }) {
    const call = await prisma.telephonyCall.findFirst({
      where: { id: opts.callId, businessId: opts.businessId },
    });

    if (!call) {
      throw new Error("Call not found.");
    }

    const config = await this.getConfiguration(opts.businessId);
    if (!config?.apiKey) {
      throw new Error("Telephony configuration missing.");
    }

    if (call.providerRefId || call.providerCallId) {
      await smartfloService.hangupCall(
        config.apiKey,
        call.providerRefId || "",
        call.providerCallId || undefined
      );
    }

    const endedAt = new Date();
    const duration = call.answeredAt
      ? Math.max(0, Math.floor((endedAt.getTime() - call.answeredAt.getTime()) / 1000))
      : 0;

    const updated = await prisma.telephonyCall.update({
      where: { id: call.id },
      data: {
        status: CallStatus.COMPLETED,
        endedAt,
        durationSec: duration,
        billableSec: duration,
      },
    });

    // Release agent
    if (call.agentId) {
      await prisma.telephonyAgent.update({
        where: { id: call.agentId },
        data: { currentCallId: null },
      });
    }

    // Record lifecycle event
    await prisma.telephonyCallEvent.create({
      data: {
        callId: call.id,
        eventType: "hangup",
        payload: { endedAt, durationSec: duration },
      },
    });

    return updated;
  }

  /**
   * Adds notes and optional follow-up task to a completed or in-progress call
   */
  async addCallNote(opts: {
    businessId: string;
    userId: string;
    callId: string;
    content: string;
    disposition?: string;
    followUp?: {
      title: string;
      dueDate?: string;
      description?: string;
    };
  }) {
    const call = await prisma.telephonyCall.findFirst({
      where: { id: opts.callId, businessId: opts.businessId },
    });

    if (!call) {
      throw new Error("Call not found.");
    }

    const note = await prisma.telephonyCallNote.create({
      data: {
        callId: call.id,
        userId: opts.userId,
        content: opts.content.trim(),
        disposition: opts.disposition?.trim() || null,
      },
    });

    // Create follow-up task if requested
    let createdTaskId: string | null = null;
    if (opts.followUp?.title) {
      const task = await prisma.task.create({
        data: {
          businessId: opts.businessId,
          userId: opts.userId,
          contactId: call.contactId || null,
          dealId: call.dealId || null,
          title: opts.followUp.title.trim(),
          description: opts.followUp.description?.trim() || `Follow-up from call on ${new Date().toLocaleDateString()}`,
          dueDate: opts.followUp.dueDate ? new Date(opts.followUp.dueDate) : null,
        },
      });
      createdTaskId = task.id;
    }

    // Log to Lead Activity
    if (call.contactId) {
      await logActivity({
        userId: opts.userId,
        entityType: "contact",
        entityId: call.contactId,
        action: "call_note_added",
        details: {
          title: `Call Note: ${opts.disposition || "General Note"}`,
          summary: opts.content.trim(),
          callId: call.id,
          followUpTaskId: createdTaskId,
        },
      }).catch((e) => log.warn("activity.log.failed", { error: String(e) }));
    }

    return { note, createdTaskId };
  }

  /**
   * Queries Call History with pagination and filters
   */
  async getCallHistory(opts: {
    businessId: string;
    userId?: string;
    contactId?: string;
    status?: CallStatus;
    direction?: CallDirection;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, opts.page || 1);
    const limit = Math.min(100, Math.max(1, opts.limit || 20));
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {
      businessId: opts.businessId,
    };

    if (opts.userId) where.userId = opts.userId;
    if (opts.contactId) where.contactId = opts.contactId;
    if (opts.status) where.status = opts.status;
    if (opts.direction) where.direction = opts.direction;

    if (opts.search) {
      const q = opts.search.trim();
      where.OR = [
        { destinationNumber: { contains: q, mode: "insensitive" } },
        { callerNumber: { contains: q, mode: "insensitive" } },
        { contact: { name: { contains: q, mode: "insensitive" } } },
        { user: { name: { contains: q, mode: "insensitive" } } },
      ];
    }

    const [total, calls] = await Promise.all([
      prisma.telephonyCall.count({ where: where as never }),
      prisma.telephonyCall.findMany({
        where: where as never,
        skip,
        take: limit,
        orderBy: { initiatedAt: "desc" },
        include: {
          user: { select: { id: true, name: true, email: true } },
          contact: { select: { id: true, name: true, phone: true, company: true } },
          agent: { select: { id: true, agentExtension: true } },
          notes: {
            include: { user: { select: { id: true, name: true } } },
            orderBy: { createdAt: "desc" },
          },
        },
      }),
    ]);

    return {
      calls,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Calculates Telephony KPI Analytics
   */
  async getAnalytics(businessId: string, days = 30) {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const calls = await prisma.telephonyCall.findMany({
      where: {
        businessId,
        initiatedAt: { gte: since },
      },
      include: {
        user: { select: { id: true, name: true } },
      },
    });

    const totalCalls = calls.length;
    let answeredCalls = 0;
    let missedCalls = 0;
    let totalDurationSec = 0;

    const agentMap: Record<
      string,
      { userId: string; name: string; totalCalls: number; answeredCalls: number; totalDurationSec: number }
    > = {};

    for (const c of calls) {
      const isAnswered = c.status === "COMPLETED" || c.status === "IN_PROGRESS" || Boolean(c.answeredAt);
      if (isAnswered) {
        answeredCalls++;
        totalDurationSec += c.durationSec;
      } else {
        missedCalls++;
      }

      if (!agentMap[c.userId]) {
        agentMap[c.userId] = {
          userId: c.userId,
          name: c.user?.name || "Unknown Agent",
          totalCalls: 0,
          answeredCalls: 0,
          totalDurationSec: 0,
        };
      }

      agentMap[c.userId].totalCalls++;
      if (isAnswered) {
        agentMap[c.userId].answeredCalls++;
        agentMap[c.userId].totalDurationSec += c.durationSec;
      }
    }

    const avgDurationSec = answeredCalls > 0 ? Math.round(totalDurationSec / answeredCalls) : 0;
    const connectRate = totalCalls > 0 ? Math.round((answeredCalls / totalCalls) * 100) : 0;

    return {
      periodDays: days,
      summary: {
        totalCalls,
        answeredCalls,
        missedCalls,
        connectRate,
        totalDurationSec,
        avgDurationSec,
      },
      agentPerformance: Object.values(agentMap).sort((a, b) => b.totalCalls - a.totalCalls),
    };
  }

  /**
   * Processes inbound Smartflo Webhooks
   */
  async processWebhook(payload: Record<string, unknown>) {
    const eventType = String(payload.event || payload.event_type || payload.type || "unknown");
    const eventId = String(
      payload.id ||
      payload.event_id ||
      (payload.ref_id ? `${eventType}_${payload.ref_id}${payload.call_id ? "_" + payload.call_id : ""}` : "") ||
      `${Date.now()}_${Math.random()}`
    );

    // Idempotency check
    const existing = await prisma.telephonyWebhookEvent.findUnique({
      where: {
        provider_eventId: { provider: "SMARTFLO", eventId },
      },
    });

    if (existing) {
      return { status: "already_processed", eventId };
    }

    // Save event record
    await prisma.telephonyWebhookEvent.create({
      data: {
        provider: "SMARTFLO",
        eventId,
        eventType,
        rawPayload: payload as never,
      },
    });

    const refId = String(payload.ref_id || payload.reference_id || "");
    const callId = String(payload.call_id || payload.id || "");

    if (!refId && !callId) {
      return { status: "no_call_reference", payload };
    }

    // Find corresponding call record
    const call = await prisma.telephonyCall.findFirst({
      where: {
        OR: [
          ...(refId ? [{ providerRefId: refId }] : []),
          ...(callId ? [{ providerCallId: callId }] : []),
        ],
      },
    });

    if (!call) {
      log.warn("telephony.webhook.call_not_found", { refId, callId });
      return { status: "call_not_matched", refId, callId };
    }

    // Map status updates
    const updates: Record<string, unknown> = {};
    if (callId && !call.providerCallId) updates.providerCallId = callId;

    const recording = payload.recording_url || payload.recording;
    if (recording && typeof recording === "string") updates.recordingUrl = recording;

    const duration = Number(payload.duration || payload.call_duration || 0);
    if (duration > 0) {
      updates.durationSec = duration;
      updates.billableSec = Number(payload.billable_duration || duration);
    }

    const hangupCause = payload.hangup_cause || payload.cause || payload.disposition;
    if (hangupCause && typeof hangupCause === "string") updates.hangupCause = hangupCause;

    const normalizedEvent = eventType.toLowerCase();
    if (normalizedEvent.includes("answered") || normalizedEvent === "call_answered") {
      updates.status = CallStatus.IN_PROGRESS;
      if (!call.answeredAt) updates.answeredAt = new Date();
    } else if (normalizedEvent.includes("hangup") || normalizedEvent.includes("completed") || normalizedEvent === "call_end") {
      updates.status = CallStatus.COMPLETED;
      updates.endedAt = new Date();
    } else if (normalizedEvent.includes("busy")) {
      updates.status = CallStatus.BUSY;
      updates.endedAt = new Date();
    } else if (normalizedEvent.includes("miss") || normalizedEvent.includes("no_answer")) {
      updates.status = CallStatus.NO_ANSWER;
      updates.endedAt = new Date();
    }

    await prisma.telephonyCall.update({
      where: { id: call.id },
      data: updates,
    });

    // Record lifecycle event
    await prisma.telephonyCallEvent.create({
      data: {
        callId: call.id,
        eventType,
        payload: payload as never,
      },
    });

    // If call ended, release agent
    if (updates.status === CallStatus.COMPLETED || updates.status === CallStatus.BUSY || updates.status === CallStatus.NO_ANSWER) {
      if (call.agentId) {
        await prisma.telephonyAgent.update({
          where: { id: call.agentId },
          data: { currentCallId: null },
        });
      }
    }

    // Mark webhook processed
    await prisma.telephonyWebhookEvent.update({
      where: { provider_eventId: { provider: "SMARTFLO", eventId } },
      data: { processed: true },
    });

    return { status: "processed", callId: call.id, refId };
  }

  /**
   * Ingests Ainvox Call Status Webhook events
   * Handles call states: ringing, answered, completed, failed, busy, no_answer
   */
  async handleAinvoxCallStatusWebhook(payload: Record<string, unknown>) {
    const uuid = String(payload.uuid || payload.call_uuid || "");
    const eventId = `ainvox_status_${uuid}_${Date.now()}`;

    // Record raw webhook for idempotency & audit
    await prisma.telephonyWebhookEvent.create({
      data: {
        provider: "AINVOX",
        eventId,
        eventType: "call_status",
        rawPayload: payload as never,
        processed: true,
      },
    }).catch((e) => log.warn("ainvox.webhook_event.create_failed", { error: String(e) }));

    if (!uuid) {
      return { status: "missing_uuid" };
    }

    // Match by Ainvox UUID or providerCallId
    let call = await prisma.telephonyCall.findFirst({
      where: {
        OR: [
          { providerRefId: uuid },
          { providerCallId: uuid },
        ],
      },
    });

    // In case webhook arrives slightly before call creation commits in database
    if (!call) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      call = await prisma.telephonyCall.findFirst({
        where: {
          OR: [
            { providerRefId: uuid },
            { providerCallId: uuid },
          ],
        },
      });
    }

    if (!call) {
      log.warn("ainvox.status_webhook.call_not_found", { uuid });
      return { status: "call_not_found", uuid };
    }

    const updates: Record<string, unknown> = {};
    const rawStatus = String(payload.status || "").toLowerCase();

    if (rawStatus === "ringing" || rawStatus.includes("ring")) {
      updates.status = CallStatus.RINGING_CUSTOMER;
    } else if (rawStatus.includes("answer") || rawStatus === "in_progress") {
      updates.status = CallStatus.IN_PROGRESS;
      if (!call.answeredAt) updates.answeredAt = new Date();
    } else if (rawStatus.includes("complete") || rawStatus.includes("ended") || rawStatus === "success") {
      updates.status = CallStatus.COMPLETED;
      updates.endedAt = new Date();
    } else if (rawStatus.includes("busy")) {
      updates.status = CallStatus.BUSY;
      updates.endedAt = new Date();
    } else if (
      rawStatus.includes("no_answer") ||
      rawStatus.includes("miss") ||
      rawStatus.includes("unanswered") ||
      rawStatus.includes("unavailable")
    ) {
      updates.status = CallStatus.NO_ANSWER;
      updates.endedAt = new Date();
    } else if (rawStatus.includes("fail") || rawStatus.includes("error")) {
      updates.status = CallStatus.FAILED;
      updates.endedAt = new Date();
    }

    const duration = Number(payload.duration || payload.billsec || 0);
    if (duration > 0) {
      updates.durationSec = duration;
      updates.billableSec = duration;
    }

    const hangupCause = payload.hangup_cause || payload.cause;
    if (hangupCause && typeof hangupCause === "string") {
      updates.hangupCause = hangupCause;
    }

    await prisma.telephonyCall.update({
      where: { id: call.id },
      data: updates,
    });

    // Record lifecycle event
    await prisma.telephonyCallEvent.create({
      data: {
        callId: call.id,
        eventType: `ainvox_${rawStatus || "status"}`,
        payload: payload as never,
      },
    });

    // Release agent if finished
    if (
      updates.status === CallStatus.COMPLETED ||
      updates.status === CallStatus.BUSY ||
      updates.status === CallStatus.NO_ANSWER ||
      updates.status === CallStatus.FAILED
    ) {
      if (call.agentId) {
        await prisma.telephonyAgent.update({
          where: { id: call.agentId },
          data: { currentCallId: null },
        });
      }
    }

    return { status: "processed", callId: call.id, uuid };
  }

  /**
   * Ingests Ainvox Recording Status Webhook events
   */
  async handleAinvoxRecordStatusWebhook(payload: Record<string, unknown>) {
    const uuid = String(payload.uuid || payload.call_uuid || "");
    const recordingUrl = String(payload.recording_url || payload.recordingUrl || payload.path || "");

    const eventId = `ainvox_rec_${uuid}_${Date.now()}`;

    await prisma.telephonyWebhookEvent.create({
      data: {
        provider: "AINVOX",
        eventId,
        eventType: "record_status",
        rawPayload: payload as never,
        processed: true,
      },
    }).catch((e) => log.warn("ainvox.rec_webhook_event.create_failed", { error: String(e) }));

    if (!uuid || !recordingUrl) {
      return { status: "missing_fields", uuid, recordingUrl };
    }

    let call = await prisma.telephonyCall.findFirst({
      where: {
        OR: [
          { providerRefId: uuid },
          { providerCallId: uuid },
        ],
      },
    });

    if (!call) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      call = await prisma.telephonyCall.findFirst({
        where: {
          OR: [
            { providerRefId: uuid },
            { providerCallId: uuid },
          ],
        },
      });
    }

    if (!call) {
      log.warn("ainvox.record_webhook.call_not_found", { uuid });
      return { status: "call_not_found", uuid };
    }

    await prisma.telephonyCall.update({
      where: { id: call.id },
      data: { recordingUrl },
    });

    return { status: "processed", callId: call.id, recordingUrl };
  }
}

export const telephonyService = new TelephonyService();
