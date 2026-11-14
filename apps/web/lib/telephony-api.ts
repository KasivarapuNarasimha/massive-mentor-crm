/**
 * Telephony API Client
 * Wraps backend endpoints at /api/telephony
 */

import { api } from "./api";
import {
  TelephonyConfig,
  TelephonyAgent,
  TelephonyCall,
  TelephonyAnalytics,
  TelephonyCallNote,
  TeamMemberOption,
  TelephonyConnectionTestResult,
} from "@/types/telephony";

function getStoredToken(): string {
  if (typeof window === "undefined") return "";
  return (
    localStorage.getItem("massive_mentor_token") ||
    localStorage.getItem("token") ||
    ""
  );
}

function getStoredBusinessId(): string {
  if (typeof window === "undefined") return "";
  try {
    const raw = localStorage.getItem("massive_mentor_user");
    if (raw) {
      const u = JSON.parse(raw);
      if (u.businessId) return u.businessId;
    }
  } catch {
    // ignore
  }
  return "";
}

function getRequestHeaders(businessId?: string): Record<string, string> {
  const b = businessId || getStoredBusinessId();
  const headers: Record<string, string> = {};
  if (b) headers["x-business-id"] = b;
  return headers;
}

export async function getTelephonyConfig(token?: string, businessId?: string) {
  const t = token || getStoredToken();
  const headers = getRequestHeaders(businessId);
  const res = await api.get<{ configured: boolean; config: TelephonyConfig | null }>(
    "/telephony/config",
    t,
    { headers }
  );
  if (!res.success) throw new Error(res.error || "Failed to fetch telephony configuration");
  return res.data;
}

export async function updateTelephonyConfig(
  payload: {
    provider?: string;
    apiKey?: string;
    apiSecret?: string;
    callerId: string;
    callTimeoutSec?: number;
    recordCalls?: boolean;
    maxChannels?: number;
    isActive?: boolean;
  },
  token?: string,
  businessId?: string
) {
  const t = token || getStoredToken();
  const headers = getRequestHeaders(businessId);
  const res = await api.post<{ success: boolean; config: TelephonyConfig }>(
    "/telephony/config",
    payload,
    t,
    { headers }
  );
  if (!res.success) throw new Error(res.error || "Failed to update configuration");
  return res.data;
}

export async function testTelephonyConnection(
  payload?: { apiKey?: string; apiSecret?: string; provider?: string },
  token?: string,
  businessId?: string
): Promise<TelephonyConnectionTestResult> {
  const t = token || getStoredToken();
  const headers = getRequestHeaders(businessId);
  const res = await api.post<TelephonyConnectionTestResult>(
    "/telephony/test-connection",
    payload || {},
    t,
    { headers }
  );
  const raw = (res.data || res) as (TelephonyConnectionTestResult & { message?: string });
  if (!res.success) {
    return {
      success: false,
      status: raw?.status || "Provider Unavailable",
      message: raw?.message || res.error || "Connectivity test request failed",
      details: raw?.details,
    };
  }
  return {
    success: true,
    status: raw?.status || "Connected",
    message: raw?.message || "Connection test completed",
    details: raw?.details,
  };
}

export async function getTelephonyAgents(token?: string, businessId?: string) {
  const t = token || getStoredToken();
  const headers = getRequestHeaders(businessId);
  const res = await api.get<{ agents: TelephonyAgent[]; currentAgent?: TelephonyAgent | null }>(
    "/telephony/agents",
    t,
    { headers }
  );
  if (!res.success) throw new Error(res.error || "Failed to fetch agents");
  return {
    agents: res.data?.agents || [],
    currentAgent: res.data?.currentAgent || null,
  };
}

export async function getTeamMembers(token?: string, businessId?: string): Promise<TeamMemberOption[]> {
  const t = token || getStoredToken();
  const headers = getRequestHeaders(businessId);
  const res = await api.get<{ teamMembers: TeamMemberOption[] }>(
    "/telephony/team-members",
    t,
    { headers }
  );
  if (!res.success) throw new Error(res.error || "Failed to fetch team members");
  return res.data?.teamMembers || [];
}

export async function updateTelephonyAgent(
  payload: {
    targetUserId: string;
    agentExtension: string;
    agentNumber?: string;
    isAvailable?: boolean;
  },
  token?: string,
  businessId?: string
) {
  const t = token || getStoredToken();
  const headers = getRequestHeaders(businessId);
  const res = await api.post<{ success: boolean; agent: TelephonyAgent }>(
    "/telephony/agents",
    payload,
    t,
    { headers }
  );
  if (!res.success) throw new Error(res.error || "Failed to save agent");
  return res.data;
}

export async function deleteTelephonyAgent(agentId: string, token?: string, businessId?: string) {
  const t = token || getStoredToken();
  const headers = getRequestHeaders(businessId);
  const res = await api.delete<{ success: boolean; message: string }>(
    `/telephony/agents/${agentId}`,
    t,
    { headers }
  );
  if (!res.success) throw new Error(res.error || "Failed to remove agent");
  return res.data;
}

export async function setAgentStatus(isAvailable: boolean, token?: string, businessId?: string) {
  const t = token || getStoredToken();
  const headers = getRequestHeaders(businessId);
  const res = await api.post<{ success: boolean; agent: TelephonyAgent }>(
    "/telephony/agents/status",
    { isAvailable },
    t,
    { headers }
  );
  if (!res.success) throw new Error(res.error || "Failed to update agent status");
  return res.data;
}

export async function initiateCall(
  payload: {
    destinationNumber: string;
    contactId?: string;
    dealId?: string;
  },
  token?: string,
  businessId?: string
) {
  const t = token || getStoredToken();
  const headers = getRequestHeaders(businessId);
  const res = await api.post<{
    success: boolean;
    callId: string;
    providerRefId: string;
    status: string;
    message?: string;
  }>("/telephony/call/initiate", payload, t, { headers });
  if (!res.success) throw new Error(res.error || "Failed to initiate call");
  return res.data;
}

export async function endCall(callId: string, token?: string, businessId?: string) {
  const t = token || getStoredToken();
  const headers = getRequestHeaders(businessId);
  const res = await api.post<{ success: boolean; call: TelephonyCall }>(
    "/telephony/call/end",
    { callId },
    t,
    { headers }
  );
  if (!res.success) throw new Error(res.error || "Failed to end call");
  return res.data;
}

export async function addCallNote(
  callId: string,
  payload: {
    content: string;
    disposition?: string;
    followUp?: {
      title: string;
      dueDate?: string;
      description?: string;
    };
  },
  token?: string,
  businessId?: string
) {
  const t = token || getStoredToken();
  const headers = getRequestHeaders(businessId);
  const res = await api.post<{ success: boolean; note: TelephonyCallNote; createdTaskId?: string }>(
    `/telephony/call/${callId}/note`,
    payload,
    t,
    { headers }
  );
  if (!res.success) throw new Error(res.error || "Failed to add note");
  return res.data;
}

export async function getCallHistory(
  params?: {
    contactId?: string;
    status?: string;
    direction?: string;
    search?: string;
    page?: number;
    limit?: number;
  },
  token?: string,
  businessId?: string
) {
  const t = token || getStoredToken();
  const headers = getRequestHeaders(businessId);
  const q = new URLSearchParams();
  if (params?.contactId) q.set("contactId", params.contactId);
  if (params?.status) q.set("status", params.status);
  if (params?.direction) q.set("direction", params.direction);
  if (params?.search) q.set("search", params.search);
  if (params?.page) q.set("page", String(params.page));
  if (params?.limit) q.set("limit", String(params.limit));

  const endpoint = `/telephony/call/history${q.toString() ? `?${q.toString()}` : ""}`;
  const res = await api.get<{
    calls: TelephonyCall[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }>(endpoint, t, { headers });

  if (!res.success) throw new Error(res.error || "Failed to fetch call history");
  return res.data;
}

export async function getCallById(id: string, token?: string, businessId?: string) {
  const t = token || getStoredToken();
  const headers = getRequestHeaders(businessId);
  const res = await api.get<{ call: TelephonyCall }>(`/telephony/call/${id}`, t, { headers });
  if (!res.success) throw new Error(res.error || "Failed to fetch call details");
  return res.data?.call;
}

export async function getTelephonyAnalytics(days = 30, token?: string, businessId?: string) {
  const t = token || getStoredToken();
  const headers = getRequestHeaders(businessId);
  const res = await api.get<TelephonyAnalytics>(`/telephony/analytics?days=${days}`, t, { headers });
  if (!res.success) throw new Error(res.error || "Failed to fetch telephony analytics");
  return res.data;
}
