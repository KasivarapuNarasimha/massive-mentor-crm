/**
 * Telephony Types & Interfaces
 */

export type CallDirection = "OUTBOUND" | "INBOUND";

export type CallStatus =
  | "INITIATED"
  | "RINGING_AGENT"
  | "RINGING_CUSTOMER"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "BUSY"
  | "NO_ANSWER"
  | "FAILED"
  | "CANCELED";

export interface TelephonyCallNote {
  id: string;
  callId: string;
  userId: string;
  content: string;
  disposition?: string | null;
  createdAt: string;
  user?: {
    id: string;
    name: string | null;
  };
}

export interface TelephonyCall {
  id: string;
  businessId: string;
  userId: string;
  agentId?: string | null;
  contactId?: string | null;
  dealId?: string | null;
  direction: CallDirection;
  status: CallStatus;
  callerNumber: string;
  destinationNumber: string;
  providerRefId?: string | null;
  providerCallId?: string | null;
  initiatedAt: string;
  answeredAt?: string | null;
  endedAt?: string | null;
  durationSec: number;
  billableSec: number;
  hangupCause?: string | null;
  recordingUrl?: string | null;
  contact?: {
    id: string;
    name: string;
    phone: string | null;
    company: string | null;
  } | null;
  user?: {
    id: string;
    name: string | null;
    email: string;
  };
  agent?: {
    id: string;
    agentExtension: string;
  } | null;
  notes?: TelephonyCallNote[];
}

export type TelephonyProviderName = "SMARTFLO" | "AINVOX" | "EXOTEL" | "TWILIO" | "CUSTOM_SIP";

export interface TelephonyConfig {
  id?: string;
  provider: TelephonyProviderName;
  callerId: string;
  callTimeoutSec: number;
  recordCalls: boolean;
  maxChannels: number;
  isActive: boolean;
  hasApiKey: boolean;
  hasApiSecret?: boolean;
}

export interface TelephonyAgent {
  id: string;
  businessId: string;
  userId: string;
  agentExtension: string;
  agentNumber?: string | null;
  smartfloAgentId?: string | null;
  isAvailable: boolean;
  currentCallId?: string | null;
  user: {
    id: string;
    name: string | null;
    email: string;
    phone: string | null;
    employeeCode: string | null;
    role: string;
  };
}

export interface TeamMemberOption {
  userId: string;
  name: string;
  email: string;
  phone?: string | null;
  role: string;
  assignedAgentId?: string | null;
  assignedExtension?: string | null;
}

export type TelephonyConnectionStatus =
  | "Connected"
  | "Invalid Credentials"
  | "Configuration Incomplete"
  | "Provider Unavailable"
  | "Unchecked";

export interface TelephonyConnectionTestResult {
  success: boolean;
  status: TelephonyConnectionStatus;
  message: string;
  details?: unknown;
}

export interface TelephonyAnalytics {
  periodDays: number;
  summary: {
    totalCalls: number;
    answeredCalls: number;
    missedCalls: number;
    connectRate: number;
    totalDurationSec: number;
    avgDurationSec: number;
  };
  agentPerformance: Array<{
    userId: string;
    name: string;
    totalCalls: number;
    answeredCalls: number;
    totalDurationSec: number;
  }>;
}
