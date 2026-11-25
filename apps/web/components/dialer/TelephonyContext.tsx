"use client";

import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from "react";
import { useAuth } from "@/lib/auth-context";
import { usePortal } from "@/lib/portal-context";
import {
  initiateCall,
  endCall,
  addCallNote,
  getTelephonyConfig,
  getTelephonyAgents,
  setAgentStatus,
  testTelephonyConnection,
} from "@/lib/telephony-api";
import { TelephonyConfig, TelephonyAgent, TelephonyConnectionTestResult } from "@/types/telephony";

export interface TelephonyContactPayload {
  id?: string;
  name?: string;
  phone?: string | null;
  company?: string | null;
  dealId?: string | null;
}

export interface ActiveCallData {
  callId: string;
  providerRefId: string;
  destinationNumber: string;
  status: "INITIATED" | "RINGING" | "IN_PROGRESS" | "COMPLETED";
  startedAt: Date;
  contact?: {
    id?: string;
    name?: string;
    phone?: string | null;
    company?: string | null;
  };
}

interface TelephonyContextType {
  // State
  isConfigured: boolean;
  config: TelephonyConfig | null;
  agent: TelephonyAgent | null;
  activeCall: ActiveCallData | null;
  isDialerOpen: boolean;
  dialNumber: string;
  callTimerSec: number;
  isMuted: boolean;
  isOnHold: boolean;
  isConnecting: boolean;
  isAgentAvailable: boolean;
  duration: number;
  connectionStatus: string;

  // Actions
  openDialer: (prefillNumber?: string, contact?: TelephonyContactPayload | null) => void;
  closeDialer: () => void;
  setDialNumber: (val: string) => void;
  appendDigit: (digit: string) => void;
  backspaceDigit: () => void;
  startCall: (destinationNumber?: string, contact?: TelephonyContactPayload | null) => Promise<void>;
  terminateCall: () => Promise<void>;
  toggleMute: () => void;
  toggleHold: () => void;
  toggleAgentAvailability: () => Promise<void>;
  submitCallNote: (
    content: string,
    disposition?: string,
    followUp?: { title: string; dueDate?: string; description?: string }
  ) => Promise<void>;
  refreshTelephonyState: () => Promise<void>;
  hangup: () => Promise<void>;
  toggleAgentStatus: () => Promise<void>;
  refreshConfig: () => Promise<void>;
  formatDuration: (sec: number) => string;
  playTone: (digit: string) => void;
  testConnection: (apiKeyOverride?: string) => Promise<TelephonyConnectionTestResult>;
}

const TelephonyContext = createContext<TelephonyContextType | null>(null);

/**
 * Synthesizes standard DTMF dialpad audio tones using Web Audio API
 */
function playDtmfTone(digit: string) {
  if (typeof window === "undefined") return;
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();

    const dtmfFrequencies: Record<string, [number, number]> = {
      "1": [697, 1209],
      "2": [697, 1336],
      "3": [697, 1477],
      "4": [770, 1209],
      "5": [770, 1336],
      "6": [770, 1477],
      "7": [852, 1209],
      "8": [852, 1336],
      "9": [852, 1477],
      "*": [941, 1209],
      "0": [941, 1336],
      "#": [941, 1477],
    };

    const freqs = dtmfFrequencies[digit] || [440, 440];
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc1.frequency.value = freqs[0];
    osc2.frequency.value = freqs[1];

    gainNode.gain.setValueAtTime(0.08, ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);

    osc1.connect(gainNode);
    osc2.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc1.start();
    osc2.start();
    osc1.stop(ctx.currentTime + 0.16);
    osc2.stop(ctx.currentTime + 0.16);
  } catch {
    // Audio tone failure is non-fatal
  }
}

export function TelephonyProvider({ children }: { children: React.ReactNode }) {
  const { user, token } = useAuth();
  const { portal } = usePortal();
  const currentBusinessId = portal?.businessId || user?.businessId || "";

  const [isConfigured, setIsConfigured] = useState(false);
  const [config, setConfig] = useState<TelephonyConfig | null>(null);
  const [agent, setAgent] = useState<TelephonyAgent | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCallData | null>(null);
  const [isDialerOpen, setIsDialerOpen] = useState(false);
  const [dialNumber, setDialNumber] = useState("");
  const [callTimerSec, setCallTimerSec] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isOnHold, setIsOnHold] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [activeContact, setActiveContact] = useState<TelephonyContactPayload | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<string>("Unchecked");

  const timerIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Load configuration & current agent mapping
  const refreshTelephonyState = useCallback(async () => {
    if (!token) return;
    try {
      const cfgRes = await getTelephonyConfig(token, currentBusinessId).catch(() => null);
      if (cfgRes?.configured && cfgRes.config) {
        setIsConfigured(Boolean(cfgRes.config.isActive && cfgRes.config.hasApiKey));
        setConfig(cfgRes.config);
      } else {
        setIsConfigured(false);
        setConfig(null);
      }

      const { agents, currentAgent } = await getTelephonyAgents(token, currentBusinessId).catch(() => ({
        agents: [],
        currentAgent: null,
      }));

      // Find current user's mapped agent
      const matched = currentAgent || (user ? agents.find((a) => a.userId === user.id) : null) || null;
      setAgent(matched);
    } catch {
      setIsConfigured(false);
    }
  }, [token, currentBusinessId, user]);

  useEffect(() => {
    if (token) {
      refreshTelephonyState();
    }
  }, [token, currentBusinessId, refreshTelephonyState]);

  // Duration Timer for active call
  useEffect(() => {
    if (activeCall && activeCall.status !== "COMPLETED") {
      timerIntervalRef.current = setInterval(() => {
        setCallTimerSec((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      if (!activeCall) setCallTimerSec(0);
    }
    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  }, [activeCall]);

  const openDialer = useCallback((prefillNumber?: string, contact?: TelephonyContactPayload | null) => {
    if (prefillNumber) {
      setDialNumber(prefillNumber);
    }
    if (contact) {
      setActiveContact(contact);
    }
    setIsDialerOpen(true);
  }, []);

  const closeDialer = useCallback(() => {
    setIsDialerOpen(false);
  }, []);

  const appendDigit = useCallback((digit: string) => {
    playDtmfTone(digit);
    setDialNumber((prev) => prev + digit);
  }, []);

  const backspaceDigit = useCallback(() => {
    setDialNumber((prev) => prev.slice(0, -1));
  }, []);

  const testConnection = useCallback(
    async (apiKeyOverride?: string) => {
      setConnectionStatus("Checking...");
      try {
        const res = await testTelephonyConnection(
          apiKeyOverride ? { apiKey: apiKeyOverride } : undefined,
          token || undefined,
          currentBusinessId
        );
        setConnectionStatus(res.status);
        return res;
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : "Connection test failed";
        setConnectionStatus("Provider Unavailable");
        return {
          success: false,
          status: "Provider Unavailable" as const,
          message: errMsg,
        };
      }
    },
    [token, currentBusinessId]
  );

  const startCall = useCallback(
    async (destinationNumber?: string, contact?: TelephonyContactPayload | null) => {
      const target = (destinationNumber || dialNumber).trim();
      if (!target) {
        throw new Error("Please enter a valid phone number to call");
      }

      if (!config || !config.hasApiKey) {
        throw new Error("Telephony is not configured for this organization. Please set up API Token and Caller ID in Telephony Settings.");
      }

      if (!config.isActive) {
        throw new Error("Telephony is currently disabled for this organization. Please enable it in Telephony Settings.");
      }

      if (!agent || !agent.agentExtension) {
        throw new Error("Your user account has no assigned telephony extension. Please assign an extension in Telephony Settings.");
      }

      if (config?.provider === "AINVOX") {
        const candidate = agent.agentNumber?.trim() || "";
        const digits = candidate.replace(/\D/g, "");
        if (digits.length < 10) {
          throw new Error("Ainvox requires a valid agent phone number (minimum 10 digits) to bridge calls. Please configure your mobile phone under Telephony Settings -> Agent Management.");
        }
      }

      setIsConnecting(true);
      try {
        const targetContact = contact || activeContact;
        const res = await initiateCall(
          {
            destinationNumber: target,
            contactId: targetContact?.id || undefined,
            dealId: targetContact?.dealId || undefined,
          },
          token || undefined,
          currentBusinessId
        );

        if (!res?.callId) {
          throw new Error(res?.message || "Failed to start call");
        }

        setActiveCall({
          callId: res.callId,
          providerRefId: res.providerRefId,
          destinationNumber: target,
          status: "IN_PROGRESS",
          startedAt: new Date(),
          contact: targetContact
            ? {
                id: targetContact.id,
                name: targetContact.name,
                phone: targetContact.phone,
                company: targetContact.company,
              }
            : undefined,
        });

        setCallTimerSec(0);
        setIsDialerOpen(true);
      } finally {
        setIsConnecting(false);
      }
    },
    [dialNumber, activeContact, config, agent, token, currentBusinessId]
  );

  const terminateCall = useCallback(async () => {
    if (!activeCall?.callId) return;
    try {
      await endCall(activeCall.callId, token || undefined, currentBusinessId);
    } catch (e) {
      console.warn("Call termination error:", e);
    } finally {
      setActiveCall((prev) => (prev ? { ...prev, status: "COMPLETED" } : null));
      setTimeout(() => {
        setActiveCall(null);
        setCallTimerSec(0);
        setIsMuted(false);
        setIsOnHold(false);
      }, 1500);
    }
  }, [activeCall, token, currentBusinessId]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const toggleHold = useCallback(() => {
    setIsOnHold((prev) => !prev);
  }, []);

  const toggleAgentAvailability = useCallback(async () => {
    if (!agent) return;
    const nextVal = !agent.isAvailable;
    await setAgentStatus(nextVal, token || undefined, currentBusinessId);
    setAgent((prev) => (prev ? { ...prev, isAvailable: nextVal } : null));
  }, [agent, token, currentBusinessId]);

  const submitCallNote = useCallback(
    async (
      content: string,
      disposition?: string,
      followUp?: { title: string; dueDate?: string; description?: string }
    ) => {
      if (!activeCall?.callId) return;
      await addCallNote(
        activeCall.callId,
        {
          content,
          disposition,
          followUp,
        },
        token || undefined,
        currentBusinessId
      );
    },
    [activeCall, token, currentBusinessId]
  );

  const isAgentAvailable = agent?.isAvailable ?? false;
  const duration = callTimerSec;
  const hangup = terminateCall;
  const toggleAgentStatus = toggleAgentAvailability;
  const refreshConfig = refreshTelephonyState;
  const formatDuration = useCallback((sec: number) => {
    const mins = Math.floor(sec / 60);
    const secs = sec % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  }, []);
  const playTone = useCallback((digit: string) => {
    playDtmfTone(digit);
  }, []);

  return (
    <TelephonyContext.Provider
      value={{
        isConfigured,
        config,
        agent,
        activeCall,
        isDialerOpen,
        dialNumber,
        callTimerSec,
        isMuted,
        isOnHold,
        isConnecting,
        openDialer,
        closeDialer,
        setDialNumber,
        appendDigit,
        backspaceDigit,
        startCall,
        terminateCall,
        toggleMute,
        toggleHold,
        toggleAgentAvailability,
        submitCallNote,
        refreshTelephonyState,
        isAgentAvailable,
        duration,
        hangup,
        toggleAgentStatus,
        refreshConfig,
        formatDuration,
        playTone,
        connectionStatus,
        testConnection,
      }}
    >
      {children}
    </TelephonyContext.Provider>
  );
}

export function useTelephony() {
  const context = useContext(TelephonyContext);
  if (!context) {
    throw new Error("useTelephony must be used within a TelephonyProvider");
  }
  return context;
}
