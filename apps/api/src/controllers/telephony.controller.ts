import { ainvoxService } from "../services/telephony/ainvox.service.js";
/**
 * Telephony Controller
 * HTTP request handlers for Smartflo dialing, call management, configuration, and webhooks
 */

import { Request, Response } from "express";
import { telephonyService } from "../services/telephony/telephony.service.js";
import { getUserBusinessId as resolveStrictBusinessId } from "../services/field-engine.service.js";
import { log } from "../lib/logger.js";
import { prisma } from "../lib/prisma.js";
import type { AuthenticatedRequest } from "../middleware/auth.js";

function isMissingTelephonyTableError(err: unknown): boolean {
  return Boolean(err && typeof err === "object" && (err as { code?: string }).code === "P2021");
}

async function resolveEffectiveBusinessId(req: AuthenticatedRequest, userId: string): Promise<string | null> {
  const headerBizId = (req.headers["x-business-id"] as string)?.trim();
  if (headerBizId) {
    const isMember = await prisma.businessMember.findFirst({
      where: { businessId: headerBizId, userId },
      select: { businessId: true },
    });
    if (isMember) return headerBizId;
  }
  return resolveStrictBusinessId(userId);
}


export async function getConfig(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const businessId = await resolveEffectiveBusinessId(req, userId);
    if (!businessId) return res.status(400).json({ error: "No active organization found" });

    const config = await telephonyService.getConfiguration(businessId);
    if (!config) {
      return res.json({ configured: false, config: null });
    }

    return res.json({
      configured: true,
      config: {
        id: config.id,
        provider: config.provider,
        callerId: config.callerId,
        callTimeoutSec: config.callTimeoutSec,
        recordCalls: config.recordCalls,
        maxChannels: config.maxChannels,
        isActive: config.isActive,
        hasApiKey: Boolean(config.apiKey),
        hasApiSecret: Boolean(config.apiSecret),
      },
    });
  } catch (err) {
    if (isMissingTelephonyTableError(err)) {
      log.warn("telephony.controller.getConfig: telephony tables missing; database migration pending", {
        code: "P2021",
      });
      return res.json({ configured: false, config: null });
    }
    log.error("telephony.controller.getConfig", { error: String(err) });
    return res.status(500).json({ error: "Failed to retrieve telephony configuration" });
  }
}

export async function updateConfig(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const businessId = await resolveEffectiveBusinessId(req, userId);
    if (!businessId) return res.status(400).json({ error: "No active organization found" });

    const { provider, apiKey, apiSecret, callerId, callTimeoutSec, recordCalls, maxChannels, isActive } = req.body;

    if (!callerId || typeof callerId !== "string") {
      return res.status(400).json({ error: "Caller ID (DID/Virtual number) is required" });
    }

    const providerType = (provider || "AINVOX") as "SMARTFLO" | "AINVOX";

    // Check if updating without providing new credentials
    let finalApiKey = apiKey ? String(apiKey).trim() : "";
    let finalApiSecret = apiSecret ? String(apiSecret).trim() : undefined;

    if (!finalApiKey || (providerType === "AINVOX" && !finalApiSecret)) {
      const existing = await telephonyService.getConfiguration(businessId);
      if (!finalApiKey) finalApiKey = existing?.apiKey || "";
      if (!finalApiSecret && existing?.apiSecret) finalApiSecret = existing.apiSecret;
    }

    if (!finalApiKey) {
      return res.status(400).json({
        error: providerType === "AINVOX" ? "Ainvox Public Key is required" : "Smartflo API Token is required",
      });
    }

    const config = await telephonyService.saveConfiguration(businessId, {
      provider: providerType,
      apiKey: finalApiKey,
      apiSecret: finalApiSecret,
      callerId,
      callTimeoutSec: callTimeoutSec ? Number(callTimeoutSec) : undefined,
      recordCalls: typeof recordCalls === "boolean" ? recordCalls : undefined,
      maxChannels: maxChannels ? Number(maxChannels) : undefined,
      isActive: typeof isActive === "boolean" ? isActive : undefined,
    });

    return res.json({
      success: true,
      message: "Telephony configuration updated successfully",
      config: {
        id: config.id,
        callerId: config.callerId,
        maxChannels: config.maxChannels,
        isActive: config.isActive,
      },
    });
  } catch (err) {
    log.error("telephony.controller.updateConfig", { error: String(err) });
    return res.status(500).json({ error: err instanceof Error ? err.message : "Failed to update configuration" });
  }
}

export async function testConnection(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const businessId = await resolveEffectiveBusinessId(req, userId);
    if (!businessId) return res.status(400).json({ error: "No active organization found" });

    const overrideApiKey = req.body?.apiKey ? String(req.body.apiKey) : undefined;
    const overrideApiSecret = req.body?.apiSecret ? String(req.body.apiSecret) : undefined;
    const overrideProvider = req.body?.provider ? (String(req.body.provider) as any) : undefined;

    const result = await telephonyService.testConnection(
      businessId,
      overrideApiKey,
      overrideApiSecret,
      overrideProvider
    );

    const isConnected = result.status === "Connected";
    return res.json({
      success: isConnected,
      ...result,
      provider: overrideProvider || (result as any).provider || "AINVOX",
    });
  } catch (err) {
    log.error("telephony.controller.testConnection", { error: String(err) });
    return res.status(500).json({
      success: false,
      status: "Provider Unavailable",
      message: err instanceof Error ? err.message : "Connectivity test failed",
    });
  }
}

export async function getTeamMembers(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const businessId = await resolveEffectiveBusinessId(req, userId);
    if (!businessId) return res.status(400).json({ error: "No active organization found" });

    const teamMembers = await telephonyService.getTeamMembers(businessId);
    return res.json({ teamMembers });
  } catch (err) {
    log.error("telephony.controller.getTeamMembers", { error: String(err) });
    return res.status(500).json({ error: "Failed to retrieve team members" });
  }
}

export async function getAgents(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const businessId = await resolveEffectiveBusinessId(req, userId);
    if (!businessId) return res.status(400).json({ error: "No active organization found" });

    const agents = await telephonyService.getAgents(businessId);
    const currentAgent = agents.find((a) => a.userId === userId) || null;
    return res.json({ agents, currentAgent });
  } catch (err) {
    if (isMissingTelephonyTableError(err)) {
      log.warn("telephony.controller.getAgents: telephony tables missing; database migration pending", {
        code: "P2021",
      });
      return res.json({ agents: [], currentAgent: null });
    }
    log.error("telephony.controller.getAgents", { error: String(err) });
    return res.status(500).json({ error: "Failed to retrieve agents" });
  }
}

export async function deleteAgent(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const businessId = await resolveEffectiveBusinessId(req, userId);
    if (!businessId) return res.status(400).json({ error: "No active organization found" });

    const agentId = req.params.agentId ? String(req.params.agentId) : "";
    if (!agentId) return res.status(400).json({ error: "Agent ID is required" });

    await telephonyService.deleteAgent(businessId, agentId);
    return res.json({ success: true, message: "Agent extension unassigned successfully" });
  } catch (err) {
    log.error("telephony.controller.deleteAgent", { error: String(err) });
    return res.status(500).json({ error: "Failed to unassign agent" });
  }
}

export async function updateAgent(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const businessId = await resolveEffectiveBusinessId(req, userId);
    if (!businessId) return res.status(400).json({ error: "No active organization found" });

    const { targetUserId, agentExtension, agentNumber, isAvailable } = req.body;

    if (!targetUserId || !agentExtension) {
      return res.status(400).json({ error: "Target User ID and Agent Extension are required" });
    }

    const agent = await telephonyService.saveAgent(businessId, {
      userId: targetUserId,
      agentExtension,
      agentNumber,
      isAvailable,
    });

    return res.json({ success: true, agent });
  } catch (err) {
    log.error("telephony.controller.updateAgent", { error: String(err) });
    return res.status(500).json({ error: err instanceof Error ? err.message : "Failed to save agent" });
  }
}

export async function setAgentStatus(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const businessId = await resolveEffectiveBusinessId(req, userId);
    if (!businessId) return res.status(400).json({ error: "No active organization found" });

    const { isAvailable } = req.body;
    if (typeof isAvailable !== "boolean") {
      return res.status(400).json({ error: "isAvailable boolean flag is required" });
    }

    const agent = await telephonyService.setAgentAvailability(businessId, userId, isAvailable);
    return res.json({ success: true, agent });
  } catch (err) {
    log.error("telephony.controller.setAgentStatus", { error: String(err) });
    return res.status(500).json({ error: "Failed to update agent availability" });
  }
}

export async function initiateCall(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const businessId = await resolveEffectiveBusinessId(req, userId);
    if (!businessId) return res.status(400).json({ error: "No active organization found" });

    const { destinationNumber, contactId, dealId } = req.body;

    if (!destinationNumber || typeof destinationNumber !== "string") {
      return res.status(400).json({ error: "Valid destination phone number is required" });
    }

    const result = await telephonyService.initiateCall({
      businessId,
      userId,
      destinationNumber,
      contactId,
      dealId,
    });

    return res.json(result);
  } catch (err) {
    log.error("telephony.controller.initiateCall", { error: String(err) });
    return res.status(400).json({ error: err instanceof Error ? err.message : "Call initiation failed" });
  }
}

export async function endCall(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const businessId = await resolveEffectiveBusinessId(req, userId);
    if (!businessId) return res.status(400).json({ error: "No active organization found" });

    const { callId } = req.body;
    if (!callId) {
      return res.status(400).json({ error: "callId is required" });
    }

    const result = await telephonyService.endCall({
      businessId,
      userId,
      callId,
    });

    return res.json({ success: true, call: result });
  } catch (err) {
    log.error("telephony.controller.endCall", { error: String(err) });
    return res.status(400).json({ error: err instanceof Error ? err.message : "Failed to end call" });
  }
}

export async function addCallNote(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const businessId = await resolveEffectiveBusinessId(req, userId);
    if (!businessId) return res.status(400).json({ error: "No active organization found" });

    const callId = req.params.callId ? String(req.params.callId) : "";
    const { content, disposition, followUp } = req.body;

    if (!callId || !content) {
      return res.status(400).json({ error: "callId and content are required" });
    }

    const result = await telephonyService.addCallNote({
      businessId,
      userId,
      callId,
      content,
      disposition,
      followUp,
    });

    return res.json({ success: true, ...result });
  } catch (err) {
    log.error("telephony.controller.addCallNote", { error: String(err) });
    return res.status(400).json({ error: err instanceof Error ? err.message : "Failed to add call note" });
  }
}

export async function getCallHistory(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const businessId = await resolveEffectiveBusinessId(req, userId);
    if (!businessId) return res.status(400).json({ error: "No active organization found" });

    const { contactId, status, direction, search, page, limit } = req.query;

    const history = await telephonyService.getCallHistory({
      businessId,
      contactId: contactId ? String(contactId) : undefined,
      status: status ? (String(status) as never) : undefined,
      direction: direction ? (String(direction) as never) : undefined,
      search: search ? String(search) : undefined,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });

    return res.json(history);
  } catch (err) {
    log.error("telephony.controller.getCallHistory", { error: String(err) });
    return res.status(500).json({ error: "Failed to retrieve call history" });
  }
}

export async function getCallById(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const businessId = await resolveEffectiveBusinessId(req, userId);
    if (!businessId) return res.status(400).json({ error: "No active organization found" });

    const id = req.params.id ? String(req.params.id) : "";

    const call = await prisma.telephonyCall.findFirst({
      where: { id, businessId },
      include: {
        contact: true,
        user: { select: { id: true, name: true, email: true } },
        agent: true,
        notes: {
          include: { user: { select: { id: true, name: true } } },
          orderBy: { createdAt: "desc" },
        },
        events: { orderBy: { createdAt: "asc" } },
      },
    });

    if (!call) {
      return res.status(404).json({ error: "Call not found" });
    }

    return res.json({ call });
  } catch (err) {
    log.error("telephony.controller.getCallById", { error: String(err) });
    return res.status(500).json({ error: "Failed to retrieve call" });
  }
}

export async function getAnalytics(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const businessId = await resolveEffectiveBusinessId(req, userId);
    if (!businessId) return res.status(400).json({ error: "No active organization found" });

    const days = req.query.days ? Number(req.query.days) : 30;
    const analytics = await telephonyService.getAnalytics(businessId, days);

    return res.json(analytics);
  } catch (err) {
    log.error("telephony.controller.getAnalytics", { error: String(err) });
    return res.status(500).json({ error: "Failed to retrieve telephony analytics" });
  }
}

/**
 * Public Webhook endpoint for Smartflo callback events
 */
export async function handleSmartfloWebhook(req: Request, res: Response) {
  try {
    const payload = req.body || {};
    log.info("telephony.webhook.received", { payload });

    const result = await telephonyService.processWebhook(payload);
    return res.status(200).json({ success: true, result });
  } catch (err) {
    log.error("telephony.webhook.error", { error: String(err) });
    // Always respond 200 to Smartflo to prevent infinite retry storms, but record failure
    return res.status(200).json({ success: false, error: String(err) });
  }
}



/**
 * Dynamic Ainvox Call Flow Handler
 * Responds with Call Control JSON instruction (e.g. Dial agent)
 * URL: POST /api/telephony/ainvox/flow/:sessionToken
 */
export async function handleAinvoxFlow(req: Request, res: Response) {
  try {
    const sessionToken = Array.isArray(req.params.sessionToken)
      ? req.params.sessionToken[0]
      : req.params.sessionToken;
    const body = req.body || {};
    log.info("ainvox.flow.requested", {
      sessionToken,
      hasUuid: Boolean(body.uuid || body.call_uuid),
    });

    if (sessionToken === "hangup") {
      return res.json(ainvoxService.generateHangupFlow());
    }

    const uuid = String(body.uuid || body.call_uuid || "");
    const callerId = String(body.callerId || body.caller_id || "");
    const destination = String(body.phoneNumber || body.phone_number || "");

    const whereClauses: Array<
      { providerRefId: string } |
      { providerCallId: string } |
      { destinationNumber: { contains: string } }
    > = [];

    if (sessionToken && typeof sessionToken === "string" && sessionToken !== "default") {
      whereClauses.push({ providerCallId: sessionToken });
      whereClauses.push({ providerRefId: sessionToken });
    }
    if (uuid) {
      whereClauses.push({ providerRefId: uuid });
      whereClauses.push({ providerCallId: uuid });
    }
    const cleanDest = destination.replace(/\D/g, "");
    if (cleanDest.length >= 10) {
      whereClauses.push({ destinationNumber: { contains: cleanDest.slice(-10) } });
    }

    if (whereClauses.length === 0) {
      log.warn("ainvox.flow.no_identifiers_provided", { sessionToken });
      return res.json(ainvoxService.generateHangupFlow());
    }

    const call = await prisma.telephonyCall.findFirst({
      where: { OR: whereClauses },
      include: {
        agent: {
          include: {
            user: true,
          },
        },
        config: true,
      },
      orderBy: { initiatedAt: "desc" },
    });

    if (!call) {
      log.warn("ainvox.flow.call_not_found", { sessionToken, hasUuid: Boolean(uuid) });
      return res.json(ainvoxService.generateHangupFlow());
    }

    // Agent destination must be a genuine phone number, NEVER an extension like 1001
    const candidatePhone = call.agent?.agentNumber?.trim() || call.agent?.user?.phone?.trim() || "";
    const cleanAgentDigits = candidatePhone.replace(/\D/g, "");

    if (cleanAgentDigits.length < 10) {
      log.error("ainvox.flow.missing_agent_phone", {
        callId: call.id,
        agentId: call.agentId,
        agentExtension: call.agent?.agentExtension,
      });
      // Graceful hangup rather than dialing an invalid target or bridging the customer to themselves
      return res.json(ainvoxService.generateHangupFlow());
    }

    const effectiveCallerId = call.callerNumber || call.config?.callerId || callerId;
    const shouldRecord = call.config?.recordCalls ?? true;

    const flowInstruction = ainvoxService.generateCallFlow(candidatePhone, effectiveCallerId, {
      record: shouldRecord,
      sessionToken: typeof sessionToken === "string" ? sessionToken : undefined,
    });

    log.info("ainvox.flow.generated", {
      callId: call.id,
      timeout: flowInstruction.timeout,
      record: flowInstruction.record,
    });

    return res.json(flowInstruction);
  } catch (err) {
    log.error("ainvox.flow.error", { error: String(err) });
    return res.json(ainvoxService.generateHangupFlow());
  }
}

/**
 * Public Webhook endpoint for Ainvox Call Status updates
 * URL: POST /api/telephony/webhooks/ainvox/call-status
 */
export async function handleAinvoxCallStatusWebhook(req: Request, res: Response) {
  try {
    const payload = req.body || {};
    log.info("ainvox.call_status.received", { payload });

    const result = await telephonyService.handleAinvoxCallStatusWebhook(payload);
    return res.status(200).json({ success: true, result });
  } catch (err) {
    log.error("ainvox.call_status.error", { error: String(err) });
    return res.status(200).json({ success: false, error: String(err) });
  }
}

/**
 * Public Webhook endpoint for Ainvox Recording Status updates
 * URL: POST /api/telephony/webhooks/ainvox/record-status
 */
export async function handleAinvoxRecordStatusWebhook(req: Request, res: Response) {
  try {
    const payload = req.body || {};
    log.info("ainvox.record_status.received", { payload });

    const result = await telephonyService.handleAinvoxRecordStatusWebhook(payload);
    return res.status(200).json({ success: true, result });
  } catch (err) {
    log.error("ainvox.record_status.error", { error: String(err) });
    return res.status(200).json({ success: false, error: String(err) });
  }
}
