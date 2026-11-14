/**
 * Tata Tele Business Services (TTBS) Smartflo Cloud Telephony Service
 * Official API Docs: https://docs.smartflo.tatatelebusiness.com/reference/introduction-to-apis-1
 */

import {
  ITelephonyProvider,
  InitiateCallParams,
  InitiateCallResult,
  HangupCallResult,
  CdrRecord,
} from "./telephony-provider.interface.js";
import { log } from "../../lib/logger.js";

const SMARTFLO_BASE_URL = "https://api-smartflo.tatateleservices.com/v1";

/**
 * Normalizes Indian and international phone numbers for Smartflo API
 */
export function normalizePhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  // If 11 digits and starts with 0 (STD leading zero), strip leading 0
  if (digits.length === 11 && digits.startsWith("0")) {
    return digits.slice(1);
  }
  // If 10 digits (India domestic), keep as 10 digits or prefix with 91
  if (digits.length === 10) {
    return digits;
  }
  // If starts with 91 and 12 digits, can be passed as is or 10 digits
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2);
  }
  return digits;
}

export class SmartfloService implements ITelephonyProvider {
  readonly providerName = "SMARTFLO";
  readonly providerType = "SMARTFLO" as const;

  /**
   * Initiates an outbound Click-to-Call via Smartflo
   * Endpoint: POST /v1/click_to_call
   */
  async initiateClickToCall(
    apiKey: string,
    params: InitiateCallParams
  ): Promise<InitiateCallResult> {
    const destinationNumber = normalizePhoneNumber(params.destinationNumber);
    const agentNumber = params.agentNumber.trim();
    const callerId = params.callerId.trim();

    const payload = {
      agent_number: agentNumber,
      destination_number: destinationNumber,
      caller_id: callerId,
      async: 1,
      call_timeout: params.timeoutSec || 120,
    };

    log.info("smartflo.click_to_call.initiate", {
      agentNumber,
      destinationNumber: destinationNumber ? `***${destinationNumber.slice(-4)}` : "",
      callerId,
    });

    try {
      const response = await fetch(`${SMARTFLO_BASE_URL}/click_to_call`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => null) as {
        success?: boolean;
        message?: string;
        ref_id?: string;
        error?: string;
      } | null;

      if (!response.ok || !data) {
        const errorMsg = data?.message || data?.error || `HTTP ${response.status} ${response.statusText}`;
        log.error("smartflo.click_to_call.failed", { status: response.status, errorMsg });
        return {
          success: false,
          providerRefId: "",
          message: errorMsg,
          rawResponse: data,
        };
      }

      const refId = data.ref_id || "";
      const success = Boolean(data.success && refId);

      return {
        success,
        providerRefId: refId,
        message: data.message || (success ? "Call initiated" : "Failed to initiate call"),
        rawResponse: data,
      };
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      log.error("smartflo.click_to_call.exception", { error: errorMsg });
      return {
        success: false,
        providerRefId: "",
        message: `Network connection to Smartflo failed: ${errorMsg}`,
      };
    }
  }

  /**
   * Programmatically hangs up an active call on Smartflo
   * Endpoint: POST /v1/call/hangup
   */
  async hangupCall(
    apiKey: string,
    providerRefId: string,
    providerCallId?: string
  ): Promise<HangupCallResult> {
    const payload: Record<string, string> = {};
    if (providerCallId) {
      payload.call_id = providerCallId;
    } else if (providerRefId) {
      payload.ref_id = providerRefId;
    } else {
      return { success: false, message: "Missing provider call reference ID" };
    }

    try {
      const response = await fetch(`${SMARTFLO_BASE_URL}/call/hangup`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => null) as {
        success?: boolean;
        message?: string;
        error?: string;
      } | null;

      if (!response.ok || !data) {
        return {
          success: false,
          message: data?.message || data?.error || `HTTP ${response.status}`,
          rawResponse: data,
        };
      }

      return {
        success: Boolean(data.success),
        message: data.message || "Hangup command executed",
        rawResponse: data,
      };
    } catch (err) {
      return {
        success: false,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * Fetches Call Detail Records (CDR) from Smartflo
   * Endpoint: GET /v1/call/records
   */
  async fetchCallRecords(
    apiKey: string,
    fromDate: string,
    toDate: string,
    options?: Record<string, unknown>
  ): Promise<CdrRecord[]> {
    const query = new URLSearchParams({
      from_date: fromDate,
      to_date: toDate,
      page: String(options?.page || 1),
      limit: String(options?.limit || 50),
    });

    if (options?.call_type) query.set("call_type", String(options.call_type));
    if (options?.direction) query.set("direction", String(options.direction));
    if (options?.callerid) query.set("callerid", String(options.callerid));
    if (options?.agents) query.set("agents", String(options.agents));

    try {
      const response = await fetch(`${SMARTFLO_BASE_URL}/call/records?${query.toString()}`, {
        method: "GET",
        headers: {
          accept: "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
      });

      if (!response.ok) {
        log.error("smartflo.cdr.failed", { status: response.status });
        return [];
      }

      const json = await response.json() as {
        data?: Array<Record<string, unknown>>;
        results?: Array<Record<string, unknown>>;
      };

      const rows = Array.isArray(json.data) ? json.data : Array.isArray(json.results) ? json.results : [];

      return rows.map((r): CdrRecord => {
        const duration = Number(r.duration || r.call_duration || 0);
        const billable = Number(r.billable_duration || r.talk_time || duration);
        const dir = String(r.direction || "outbound").toLowerCase() === "inbound" ? "INBOUND" : "OUTBOUND";
        const st = String(r.status || r.call_type || "completed").toLowerCase();

        return {
          providerCallId: String(r.call_id || r.id || r.uuid || ""),
          providerRefId: r.ref_id ? String(r.ref_id) : undefined,
          status: st.includes("miss") ? "NO_ANSWER" : st.includes("busy") ? "BUSY" : "COMPLETED",
          direction: dir,
          callerNumber: String(r.caller_id || r.did || ""),
          destinationNumber: String(r.destination_number || r.customer_number || r.callerid || ""),
          agentNumber: r.agent_number || r.agent ? String(r.agent_number || r.agent) : undefined,
          durationSec: duration,
          billableSec: billable,
          startedAt: r.start_time ? new Date(String(r.start_time)) : undefined,
          endedAt: r.end_time ? new Date(String(r.end_time)) : undefined,
          hangupCause: r.hangup_cause ? String(r.hangup_cause) : undefined,
          recordingUrl: r.recording_url ? String(r.recording_url) : undefined,
        };
      });
    } catch (err) {
      log.error("smartflo.cdr.exception", { error: String(err) });
      return [];
    }
  }

  /**
   * Tests real API authentication against Tata Smartflo Cloud PBX
   * Endpoint: GET /v1/call/records?limit=1
   */
  async testConnectivity(apiKey: string): Promise<{
    status: "Connected" | "Invalid Credentials" | "Provider Unavailable";
    message: string;
    details?: unknown;
  }> {
    if (!apiKey || !apiKey.trim()) {
      return {
        status: "Invalid Credentials",
        message: "API token is missing.",
      };
    }

    const today = new Date().toISOString().split("T")[0];
    const query = new URLSearchParams({
      from_date: today,
      to_date: today,
      limit: "1",
    });

    try {
      const response = await fetch(`${SMARTFLO_BASE_URL}/call/records?${query.toString()}`, {
        method: "GET",
        headers: {
          accept: "application/json",
          Authorization: `Bearer ${apiKey.trim()}`,
        },
      });

      if (response.status === 401 || response.status === 403) {
        return {
          status: "Invalid Credentials",
          message: `Smartflo rejected API Token (HTTP ${response.status} Unauthorized). Please verify your Smartflo API Token in TTBS portal.`,
        };
      }

      if (response.ok) {
        const data = await response.json().catch(() => null);
        return {
          status: "Connected",
          message: "Successfully authenticated with Tata Smartflo Cloud PBX.",
          details: data,
        };
      }

      const errText = await response.text().catch(() => "");
      if (response.status >= 500) {
        return {
          status: "Provider Unavailable",
          message: `Tata Smartflo API server returned HTTP ${response.status}: ${errText.slice(0, 100)}`,
        };
      }

      return {
        status: "Invalid Credentials",
        message: `Smartflo authentication failed (HTTP ${response.status}): ${errText.slice(0, 100)}`,
      };
    } catch (err) {
      return {
        status: "Provider Unavailable",
        message: `Network connection to Smartflo failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }
}

export const smartfloService = new SmartfloService();
