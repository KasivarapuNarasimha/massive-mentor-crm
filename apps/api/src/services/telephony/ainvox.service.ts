/**
 * Ainvox Cloud Telephony Provider Implementation
 * Official REST API & Call Control JSON Engine
 * Docs: https://app.ainvox.com/api
 */

import { log } from "../../lib/logger.js";
import type {
  ITelephonyProvider,
  InitiateCallParams,
  InitiateCallResult,
  ConnectionTestResult,
  CdrRecord,
} from "./telephony-provider.interface.js";
import type { TelephonyProviderType } from "@prisma/client";

const AINVOX_API_BASE = (process.env.AINVOX_API_BASE || "https://app.ainvox.com/api").replace(/\/$/, "");
const CRM_API_PUBLIC_URL = (process.env.API_PUBLIC_URL || process.env.API_URL || "https://api.massivementor.in").replace(/\/$/, "");
const CRM_PUBLIC_URL = CRM_API_PUBLIC_URL;

export interface AinvoxCallFlowDialInstruction {
  action: "Dial";
  callerId: string;
  numbers: string[];
  timeout?: number;
  callStatusUrl?: string;
  record?: "true" | "false";
  recordStatusUrl?: string;
  flowUrl?: string;
}

export interface AinvoxCallStatusPayload {
  uuid?: string;
  call_uuid?: string;
  status?: string;
  duration?: number | string;
  billsec?: number | string;
  direction?: string;
  caller_id?: string;
  phone_number?: string;
  hangup_cause?: string;
  timestamp?: string;
}

export interface AinvoxRecordStatusPayload {
  uuid?: string;
  call_uuid?: string;
  recording_url?: string;
  recordingUrl?: string;
  path?: string;
  duration?: number | string;
}

export class AinvoxService implements ITelephonyProvider {
  readonly providerName = "Ainvox";
  readonly providerType: TelephonyProviderType = "AINVOX";

  /**
   * Helper to build HTTP Basic Auth header: Basic base64(publicKey:secretKey)
   */
  private getAuthHeader(publicKey: string, secretKey?: string | null): string {
    const creds = `${publicKey.trim()}:${(secretKey || "").trim()}`;
    return `Basic ${Buffer.from(creds).toString("base64")}`;
  }

  /**
   * Formats numbers to E.164 with +91 default for India
   * Returns empty string if number does not have at least 10 valid digits (e.g. extensions like 1001)
   */
  formatPhoneNumber(num?: string | null): string {
    if (!num) return "";
    const clean = num.replace(/[\s\-()]/g, "");
    const digits = clean.replace(/\D/g, "");
    if (digits.length < 10) {
      return "";
    }
    if (clean.startsWith("+")) return clean;
    if (clean.length === 10) return `+91${clean}`;
    if (clean.startsWith("91") && clean.length === 12) return `+${clean}`;
    if (clean.startsWith("0") && clean.length === 11) return `+91${clean.substring(1)}`;
    return `+${clean}`;
  }

  /**
   * Tests real API authentication against Ainvox
   * Hits GET /api/phone-numbers?pageNumber=1&perPage=1
   */
  async testConnectivity(
    publicKey: string,
    secretKey?: string | null
  ): Promise<ConnectionTestResult> {
    if (!publicKey || !publicKey.trim()) {
      return {
        status: "Configuration Incomplete",
        message: "Ainvox Public Key is missing. Please provide your Ainvox Public Key.",
      };
    }

    if (!secretKey || !secretKey.trim()) {
      return {
        status: "Configuration Incomplete",
        message: "Ainvox Secret Key is missing. Both Public Key and Secret Key are required for Basic Auth.",
      };
    }

    try {
      const url = `${AINVOX_API_BASE}/phone-numbers?pageNumber=1&perPage=1`;
      const response = await fetch(url, {
        method: "GET",
        headers: {
          accept: "application/json",
          Authorization: this.getAuthHeader(publicKey, secretKey),
        },
      });

      if (response.ok) {
        const body = (await response.json().catch(() => null)) as {
          data?: Array<{ phoneNumber?: string; status?: string }>;
        } | null;

        const count = body?.data?.length || 0;
        const sampleNumber = body?.data?.[0]?.phoneNumber;

        return {
          status: "Connected",
          message: `Successfully authenticated with Ainvox Cloud PBX.${
            sampleNumber ? ` Found virtual number: ${sampleNumber}` : ""
          }`,
          details: { numberCount: count, sampleNumber },
        };
      }

      const text = await response.text().catch(() => "");
      const isAuthError =
        response.status === 401 ||
        response.status === 403 ||
        /verifying the account|invalid.*key|unauthorized|bad.*credentials/i.test(text);

      if (isAuthError) {
        return {
          status: "Invalid Credentials",
          message: `Ainvox authentication rejected: ${
            text ? text.slice(0, 160) : `HTTP ${response.status} Unauthorized`
          }. Please verify your Public Key and Secret Key in app.ainvox.com.`,
        };
      }

      return {
        status: "Provider Unavailable",
        message: `Ainvox API responded with HTTP ${response.status}: ${text.slice(0, 150)}`,
      };
    } catch (err) {
      log.error("ainvox.service.testConnectivity.error", { error: String(err) });
      return {
        status: "Provider Unavailable",
        message: `Unable to reach Ainvox server: ${err instanceof Error ? err.message : "Network error"}`,
      };
    }
  }

  /**
   * Initiates outbound call via POST /api/calls
   * Required fields: phoneNumber, callerId, flowUrl
   * Optional: callStatusUrl
   */
  async initiateClickToCall(
    publicKey: string,
    params: InitiateCallParams,
    secretKey?: string | null
  ): Promise<InitiateCallResult> {
    if (!publicKey || !secretKey) {
      throw new Error("Ainvox Public Key and Secret Key must both be configured.");
    }

    const recipient = this.formatPhoneNumber(params.destinationNumber);
    if (!recipient) {
      throw new Error("Invalid destination phone number. Must contain at least 10 digits.");
    }

    const callerId = this.formatPhoneNumber(params.callerId);
    if (!callerId) {
      throw new Error("Invalid virtual caller ID. Must contain at least 10 digits.");
    }

    const sessionToken = params.sessionToken || `mm_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

    // Secure flow URL hosted on our production server
    const flowUrl = `${CRM_PUBLIC_URL}/api/telephony/ainvox/flow/${sessionToken}`;
    const callStatusUrl = `${CRM_PUBLIC_URL}/api/telephony/webhooks/ainvox/call-status`;

    const payload = {
      phoneNumber: recipient,
      callerId,
      flowUrl,
      callStatusUrl,
    };

    log.info("ainvox.service.initiateCall.request", {
      destination: recipient.replace(/\d(?=\d{4})/g, "*"),
      callerId: callerId.replace(/\d(?=\d{4})/g, "*"),
      sessionToken,
    });

    try {
      const response = await fetch(`${AINVOX_API_BASE}/calls`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: this.getAuthHeader(publicKey, secretKey),
        },
        body: JSON.stringify(payload),
      });

      const responseData = (await response.json().catch(() => null)) as {
        status?: string;
        uuid?: string;
        call_uuid?: string;
        message?: string;
      } | null;

      const callUuid = responseData?.uuid || responseData?.call_uuid;
      const isSuccess =
        (response.status === 200 || response.status === 201) &&
        Boolean(responseData) &&
        Boolean(callUuid);

      if (!isSuccess || !callUuid) {
        const errorMsg =
          responseData?.message ||
          `Ainvox API call initiation failed with HTTP ${response.status}`;
        log.warn("ainvox.service.initiateCall.rejected", {
          status: response.status,
          response: responseData,
        });
        return {
          success: false,
          providerRefId: "",
          message: errorMsg,
          rawResponse: responseData,
        };
      }

      log.info("ainvox.service.initiateCall.accepted", {
        uuid: callUuid,
        message: responseData?.message,
      });

      return {
        success: true,
        providerRefId: String(callUuid),
        message: responseData?.message || "Call initiated successfully via Ainvox",
        rawResponse: responseData,
      };
    } catch (err) {
      log.error("ainvox.service.initiateCall.network_error", { error: String(err) });
      return {
        success: false,
        providerRefId: "",
        message: err instanceof Error ? err.message : "Failed to connect to Ainvox API",
      };
    }
  }

  /**
   * Generates dynamic Ainvox Call Control JSON for the flowUrl callback
   * Returns Dial action connecting the agent with recording enabled
   */
  generateCallFlow(
    agentNumber: string,
    callerId: string,
    options?: {
      timeout?: number;
      record?: boolean;
      sessionToken?: string;
    }
  ): AinvoxCallFlowDialInstruction {
    const formattedAgent = this.formatPhoneNumber(agentNumber);
    if (!formattedAgent) {
      throw new Error(`Invalid agent phone number for Ainvox Dial flow: "${agentNumber}"`);
    }

    const formattedCallerId = this.formatPhoneNumber(callerId);
    if (!formattedCallerId) {
      throw new Error(`Invalid callerId for Ainvox Dial flow: "${callerId}"`);
    }

    const shouldRecord = options?.record !== false;

    return {
      action: "Dial",
      callerId: formattedCallerId,
      numbers: [formattedAgent],
      timeout: options?.timeout || 30,
      callStatusUrl: `${CRM_PUBLIC_URL}/api/telephony/webhooks/ainvox/call-status`,
      record: shouldRecord ? "true" : "false",
      recordStatusUrl: `${CRM_PUBLIC_URL}/api/telephony/webhooks/ainvox/record-status`,
      flowUrl: `${CRM_PUBLIC_URL}/api/telephony/ainvox/flow/hangup`,
    };
  }

  /**
   * Generates hangup instruction when call flow completes
   */
  generateHangupFlow(): { action: "hangup" } {
    return { action: "hangup" };
  }

  /**
   * Retrieves single call detail record via GET /api/calls/log/:uuid
   */
  async getCallDetails(
    uuid: string,
    publicKey: string,
    secretKey?: string | null
  ): Promise<any> {
    try {
      const response = await fetch(`${AINVOX_API_BASE}/calls/log/${uuid}`, {
        method: "GET",
        headers: {
          accept: "application/json",
          Authorization: this.getAuthHeader(publicKey, secretKey),
        },
      });

      if (!response.ok) return null;
      return response.json().catch(() => null);
    } catch (err) {
      log.error("ainvox.service.getCallDetails.error", { uuid, error: String(err) });
      return null;
    }
  }

  /**
   * Constructs stream/download URL for call recording
   * Endpoint: GET /api/media/file?path={recordingUrl}
   */
  getRecordingStreamUrl(recordingPath: string): string {
    const encoded = encodeURIComponent(recordingPath);
    return `${AINVOX_API_BASE}/media/file?path=${encoded}`;
  }
}

export const ainvoxService = new AinvoxService();
