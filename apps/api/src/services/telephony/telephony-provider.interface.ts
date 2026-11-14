/**
 * Telephony Provider Interface
 * Clean abstraction layer allowing provider interchangeability (Smartflo, Ainvox, Exotel, Twilio, etc.)
 */

import type { TelephonyProviderType } from "@prisma/client";

export interface InitiateCallParams {
  agentNumber: string;         // Agent phone number or softphone extension (e.g. "1001")
  destinationNumber: string;   // Lead / customer phone number
  callerId: string;            // DID / Virtual number
  timeoutSec?: number;
  sessionToken?: string;       // Signed token for dynamic Call Flow webhooks
  record?: boolean;            // Whether to record the call
  customData?: Record<string, string>;
}

export interface InitiateCallResult {
  success: boolean;
  providerRefId: string;       // Unique call reference ID (Ainvox uuid / Smartflo ref_id)
  message?: string;
  rawResponse?: unknown;
}

export interface HangupCallResult {
  success: boolean;
  message?: string;
  rawResponse?: unknown;
}

export interface CdrRecord {
  providerCallId: string;
  providerRefId?: string;
  status: string;
  direction: "OUTBOUND" | "INBOUND";
  callerNumber: string;
  destinationNumber: string;
  agentNumber?: string;
  durationSec: number;
  billableSec: number;
  startedAt?: Date;
  answeredAt?: Date;
  endedAt?: Date;
  hangupCause?: string;
  recordingUrl?: string;
}

export interface ConnectionTestResult {
  status: "Connected" | "Invalid Credentials" | "Provider Unavailable" | "Configuration Incomplete";
  message: string;
  details?: unknown;
}

export interface ITelephonyProvider {
  readonly providerName: string;
  readonly providerType: TelephonyProviderType;
  
  testConnectivity(apiKey: string, apiSecret?: string | null): Promise<ConnectionTestResult>;
  
  initiateClickToCall(
    apiKey: string,
    params: InitiateCallParams,
    apiSecret?: string | null
  ): Promise<InitiateCallResult>;
  
  hangupCall?(
    apiKey: string,
    providerRefId: string,
    providerCallId?: string,
    apiSecret?: string | null
  ): Promise<HangupCallResult>;
  
  fetchCallRecords?(
    apiKey: string,
    fromDate: string,
    toDate: string,
    options?: Record<string, unknown>,
    apiSecret?: string | null
  ): Promise<CdrRecord[]>;
}
