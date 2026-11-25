"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useTelephony } from "@/components/dialer/TelephonyContext";
import {
  getCallHistory,
  getTelephonyAnalytics,
  getTelephonyConfig,
  updateTelephonyConfig,
  testTelephonyConnection,
  getTelephonyAgents,
  updateTelephonyAgent,
  deleteTelephonyAgent,
  getTeamMembers,
  addCallNote,
} from "@/lib/telephony-api";
import {
  TelephonyCall,
  TelephonyAnalytics,
  TelephonyAgent,
  TeamMemberOption,
  TelephonyConnectionTestResult,
} from "@/types/telephony";
import { useAuth } from "@/lib/auth-context";

export default function DialerPage() {
  const { user } = useAuth();
  const {
    activeCall,
    isMuted,
    isOnHold,
    isAgentAvailable,
    duration,
    config,
    agent,
    startCall,
    hangup,
    toggleMute,
    toggleHold,
    toggleAgentStatus,
    playTone,
    formatDuration,
    refreshConfig,
  } = useTelephony();

  // Active Tab
  const [activeTab, setActiveTab] = useState<"dialer" | "cdr" | "missed" | "analytics" | "settings">("dialer");

  // In-page dial pad input state
  const [dialNumber, setDialNumber] = useState("");
  const [isDialing, setIsDialing] = useState(false);
  const [callError, setCallError] = useState<string | null>(null);

  // Call history & CDR state
  const [calls, setCalls] = useState<TelephonyCall[]>([]);
  const [callsLoading, setCallsLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [directionFilter, setDirectionFilter] = useState<string>("");

  // Audio player state
  const [playingRecordingUrl, setPlayingRecordingUrl] = useState<string | null>(null);

  // Analytics state
  const [analytics, setAnalytics] = useState<TelephonyAnalytics | null>(null);
  const [analyticsDays, setAnalyticsDays] = useState(30);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  // Settings state
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [providerInput, setProviderInput] = useState<"AINVOX" | "SMARTFLO">("AINVOX");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [apiSecretInput, setApiSecretInput] = useState("");
  const [showApiSecret, setShowApiSecret] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [callerIdInput, setCallerIdInput] = useState("");
  const [callTimeoutInput, setCallTimeoutInput] = useState(60);
  const [maxChannelsInput, setMaxChannelsInput] = useState(8);
  const [recordCallsInput, setRecordCallsInput] = useState(true);
  const [isActiveConfig, setIsActiveConfig] = useState(true);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [webhookCopied, setWebhookCopied] = useState(false);
  const [ainvoxStatusCopied, setAinvoxStatusCopied] = useState(false);
  const [ainvoxRecordCopied, setAinvoxRecordCopied] = useState(false);

  // Connection testing state
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionResult, setConnectionResult] = useState<TelephonyConnectionTestResult | null>(null);

  // Agent extension state
  const [agentsList, setAgentsList] = useState<TelephonyAgent[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMemberOption[]>([]);
  const [agentModalOpen, setAgentModalOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [extensionInput, setExtensionInput] = useState("1001");
  const [agentNumberInput, setAgentNumberInput] = useState("");
  const [agentAvailableInput, setAgentAvailableInput] = useState(true);
  const [agentSaving, setAgentSaving] = useState(false);
  const [agentError, setAgentError] = useState<string | null>(null);

  // Note Modal state
  const [noteModal, setNoteModal] = useState<{
    open: boolean;
    callId: string;
    destinationNumber: string;
    noteText: string;
    disposition: string;
    createTask: boolean;
    taskTitle: string;
    taskDueDate: string;
  }>({
    open: false,
    callId: "",
    destinationNumber: "",
    noteText: "",
    disposition: "INTERESTED",
    createTask: false,
    taskTitle: "",
    taskDueDate: "",
  });
  const [noteSaving, setNoteSaving] = useState(false);

  // Load CDR
  const fetchCalls = useCallback(async () => {
    try {
      setCallsLoading(true);
      const res = await getCallHistory({
        page,
        limit: 15,
        search: searchQuery.trim() || undefined,
        status: activeTab === "missed" ? "MISSED" : statusFilter || undefined,
        direction: directionFilter || undefined,
      });
      if (res) {
        setCalls(res.calls);
        setTotalPages(res.pagination.totalPages);
      }
    } catch (err) {
      console.error("Error fetching call history:", err);
    } finally {
      setCallsLoading(false);
    }
  }, [page, searchQuery, statusFilter, directionFilter, activeTab]);

  // Load Analytics
  const fetchAnalytics = useCallback(async () => {
    try {
      setAnalyticsLoading(true);
      const res = await getTelephonyAnalytics(analyticsDays);
      if (res) setAnalytics(res);
    } catch (err) {
      console.error("Error fetching analytics:", err);
    } finally {
      setAnalyticsLoading(false);
    }
  }, [analyticsDays]);

  // Load Settings, Agents & Team Members
  const fetchSettings = useCallback(async () => {
    try {
      setSettingsLoading(true);
      const [configData, agentsData, membersData] = await Promise.all([
        getTelephonyConfig().catch(() => null),
        getTelephonyAgents().catch(() => ({ agents: [], currentAgent: null })),
        getTeamMembers().catch(() => []),
      ]);

      if (configData?.config) {
        setCallerIdInput(configData.config.callerId || "");
        setCallTimeoutInput(configData.config.callTimeoutSec || 60);
        setMaxChannelsInput(configData.config.maxChannels || 8);
        setRecordCallsInput(configData.config.recordCalls ?? true);
        setIsActiveConfig(configData.config.isActive ?? true);
      }
      setAgentsList(agentsData?.agents || []);
      setTeamMembers(membersData || []);
    } catch (err) {
      console.error("Error fetching settings:", err);
    } finally {
      setSettingsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "cdr" || activeTab === "missed" || activeTab === "dialer") {
      fetchCalls();
    }
    if (activeTab === "analytics") {
      fetchAnalytics();
    }
    if (activeTab === "settings") {
      fetchSettings();
    }
  }, [activeTab, fetchCalls, fetchAnalytics, fetchSettings]);

  // In-page dial action
  const handleDial = async () => {
    if (!dialNumber.trim()) return;
    try {
      setIsDialing(true);
      setCallError(null);
      await startCall(dialNumber.trim());
    } catch (err: unknown) {
      setCallError((err instanceof Error ? err.message : "Error") || "Failed to initiate call");
    } finally {
      setIsDialing(false);
    }
  };

  const handleKeypadPress = (char: string) => {
    playTone(char);
    setDialNumber((prev) => prev + char);
  };

  const handleBackspace = () => {
    setDialNumber((prev) => prev.slice(0, -1));
  };

  // Save Settings
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSettingsLoading(true);
      await updateTelephonyConfig({
        provider: providerInput,
        apiKey: apiKeyInput.trim() || undefined,
        apiSecret: apiSecretInput.trim() || undefined,
        callerId: callerIdInput.trim(),
        callTimeoutSec: Number(callTimeoutInput),
        maxChannels: Number(maxChannelsInput),
        recordCalls: recordCallsInput,
        isActive: isActiveConfig,
      });
      setApiKeyInput("");
      setApiSecretInput("");
      setSettingsSaved(true);
      await refreshConfig();
      setTimeout(() => setSettingsSaved(false), 3000);
    } catch (err: unknown) {
      alert("Error saving settings: " + ((err instanceof Error ? err.message : "Error") || "Unknown error"));
    } finally {
      setSettingsLoading(false);
    }
  };

  // Test Smartflo Connectivity
  const handleTestConnection = async () => {
    setTestingConnection(true);
    setConnectionResult(null);
    try {
      const res = await testTelephonyConnection({
        apiKey: apiKeyInput.trim() || undefined,
        apiSecret: apiSecretInput.trim() || undefined,
        provider: providerInput,
      });
      setConnectionResult(res);
    } catch (err: unknown) {
      setConnectionResult({
        success: false,
        status: "Provider Unavailable",
        message: err instanceof Error ? err.message : "Connection test failed",
      });
    } finally {
      setTestingConnection(false);
    }
  };

  // Save / Update Agent Extension
  const handleSaveAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setAgentError(null);
    if (!selectedUserId) {
      setAgentError("Please select a team member from the list.");
      return;
    }
    if (!extensionInput.trim()) {
      setAgentError("Please enter or pick an extension number (e.g. 1001).");
      return;
    }

    if (providerInput === "AINVOX") {
      const cleanDigits = agentNumberInput.replace(/\D/g, "");
      if (cleanDigits.length < 10) {
        setAgentError("Ainvox requires a valid agent phone number (minimum 10 digits) to bridge calls.");
        return;
      }
    }

    try {
      setAgentSaving(true);
      await updateTelephonyAgent({
        targetUserId: selectedUserId,
        agentExtension: extensionInput.trim(),
        agentNumber: agentNumberInput.trim() || undefined,
        isAvailable: agentAvailableInput,
      });
      setAgentModalOpen(false);
      setSelectedUserId("");
      setExtensionInput("1001");
      setAgentNumberInput("");
      await fetchSettings();
      await refreshConfig();
    } catch (err: unknown) {
      setAgentError((err instanceof Error ? err.message : "Error") || "Failed to save agent extension");
    } finally {
      setAgentSaving(false);
    }
  };

  // Unassign Agent
  const handleUnassignAgent = async (agentId: string, agentName: string) => {
    if (!confirm(`Are you sure you want to unassign the extension for ${agentName}?`)) return;
    try {
      await deleteTelephonyAgent(agentId);
      await fetchSettings();
      await refreshConfig();
    } catch (err: unknown) {
      alert("Failed to unassign agent: " + ((err instanceof Error ? err.message : "Error") || "Unknown error"));
    }
  };

  // Save Note & Follow-up Task
  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteModal.callId || !noteModal.noteText.trim()) return;
    try {
      setNoteSaving(true);
      await addCallNote(noteModal.callId, {
        content: noteModal.noteText.trim(),
        disposition: noteModal.disposition,
        followUp: noteModal.createTask
          ? {
              title: noteModal.taskTitle.trim() || `Follow up call with ${noteModal.destinationNumber}`,
              dueDate: noteModal.taskDueDate || undefined,
            }
          : undefined,
      });
      setNoteModal({
        open: false,
        callId: "",
        destinationNumber: "",
        noteText: "",
        disposition: "INTERESTED",
        createTask: false,
        taskTitle: "",
        taskDueDate: "",
      });
      await fetchCalls();
    } catch (err: unknown) {
      alert("Error saving call note: " + ((err instanceof Error ? err.message : "Error") || "Unknown error"));
    } finally {
      setNoteSaving(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "COMPLETED":
        return <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">Answered</span>;
      case "MISSED":
      case "NO_ANSWER":
        return <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">Missed</span>;
      case "BUSY":
        return <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20">Busy</span>;
      case "FAILED":
        return <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">Failed</span>;
      case "IN_PROGRESS":
        return <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 animate-pulse">In Call</span>;
      case "RINGING":
        return <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 animate-pulse">Ringing</span>;
      default:
        return <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-muted text-muted-foreground">{status}</span>;
    }
  };

  // Readiness evaluation for Dialer Activation
  const hasConfig = Boolean(config?.hasApiKey);
  const isEnabled = Boolean(config?.isActive);
  const hasCallerId = Boolean(config?.callerId);
  const hasAgentExtension = Boolean(agent?.agentExtension);
  const canStartCall = hasConfig && isEnabled && hasCallerId && hasAgentExtension && Boolean(dialNumber.trim()) && !isDialing;

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)] p-4 sm:p-6 max-w-7xl mx-auto w-full gap-6">
      {/* Top Header Card */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-2xl border border-border bg-card/60 backdrop-blur-sm shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
              </svg>
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
                Cloud Telephony & Dialer
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  {config?.provider === "SMARTFLO" ? "Smartflo Powered" : "Ainvox Powered"}
                </span>
              </h1>
              <p className="text-xs text-muted-foreground">
                Enterprise outbound calling, automatic call detail logging, recording playback, and analytics.
              </p>
            </div>
          </div>
        </div>

        {/* Status Pills & Actions */}
        <div className="flex items-center gap-3">
          {/* Agent Availability Switch */}
          {hasAgentExtension && (
            <button
              onClick={toggleAgentStatus}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                isAgentAvailable
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20"
                  : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 hover:bg-amber-500/20"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isAgentAvailable ? "bg-emerald-500 animate-pulse" : "bg-amber-500"
                }`}
              />
              {isAgentAvailable ? "Available (Online)" : "Busy / Break"}
            </button>
          )}

          {/* Extension badge */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-accent text-accent-foreground border border-border">
            <span className="text-muted-foreground">Ext:</span>
            <span className={`font-bold ${hasAgentExtension ? "text-primary" : "text-amber-500"}`}>
              {agent?.agentExtension || "Not Assigned"}
            </span>
          </div>

          {/* Channels info */}
          <div className="text-[11px] text-muted-foreground px-2.5 py-1 rounded bg-muted/50 border border-border">
            Channels: <strong className="text-foreground">{config?.maxChannels || 8} Max</strong>
          </div>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex items-center gap-2 border-b border-border pb-px overflow-x-auto">
        {[
          { key: "dialer", label: "Dial Pad", icon: "📞" },
          { key: "cdr", label: "Call History (CDR)", icon: "📋" },
          { key: "missed", label: "Missed Calls", icon: "⚠️" },
          { key: "analytics", label: "Analytics & Leaderboard", icon: "📊" },
          { key: "settings", label: "Telephony Settings", icon: "⚙️" },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key as "dialer" | "cdr" | "missed" | "analytics" | "settings")}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-all whitespace-nowrap ${
              activeTab === t.key
                ? "border-primary text-primary bg-primary/5 rounded-t-lg"
                : "border-transparent text-muted-foreground hover:text-foreground hover:border-muted-foreground/30"
            }`}
          >
            <span>{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: DIAL PAD & QUICK CALL */}
      {activeTab === "dialer" && (
        <div className="space-y-6">
          {/* Diagnostic Readiness Banner */}
          {!hasConfig ? (
            <div className="w-full p-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
              <div className="flex items-start gap-3">
                <span className="p-2 rounded-xl bg-rose-500/20 text-rose-500 text-base shrink-0">⚠️</span>
                <div>
                  <div className="text-xs font-bold text-rose-600 dark:text-rose-400 uppercase tracking-wider">
                    Telephony Not Configured
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Your organization has not yet configured {config?.provider === "SMARTFLO" ? "Tata Smartflo" : "Ainvox"} API credentials or Caller ID.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setActiveTab("settings")}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold shrink-0 hover:bg-rose-700 transition shadow-sm"
              >
                Configure in Settings →
              </button>
            </div>
          ) : !isEnabled ? (
            <div className="w-full p-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
              <div className="flex items-start gap-3">
                <span className="p-2 rounded-xl bg-amber-500/20 text-amber-500 text-base shrink-0">⏸️</span>
                <div>
                  <div className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                    Telephony Disabled
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {config?.provider === "SMARTFLO" ? "Smartflo" : "Ainvox"} Cloud Telephony is currently disabled in your organization settings.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setActiveTab("settings")}
                className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold shrink-0 hover:bg-amber-700 transition shadow-sm"
              >
                Enable in Settings →
              </button>
            </div>
          ) : !hasAgentExtension ? (
            <div className="w-full p-4 rounded-2xl border border-sky-500/30 bg-sky-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
              <div className="flex items-start gap-3">
                <span className="p-2 rounded-xl bg-sky-500/20 text-sky-500 text-base shrink-0">🎧</span>
                <div>
                  <div className="text-xs font-bold text-sky-600 dark:text-sky-400 uppercase tracking-wider">
                    Agent Extension Not Assigned
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Your account ({user?.email}) has no assigned extension. Assign an extension (1001–1008) in settings to start outbound calling.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setActiveTab("settings")}
                className="px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold shrink-0 hover:bg-sky-700 transition shadow-sm"
              >
                Assign Extension in Settings →
              </button>
            </div>
          ) : (
            <div className="w-full p-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <div className="text-xs">
                  <span className="font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                    {config?.provider === "SMARTFLO" ? "Smartflo" : "Ainvox"} Cloud Dialer Ready
                  </span>
                  <span className="text-muted-foreground ml-2">
                    Caller ID: <strong className="text-foreground">{config?.callerId}</strong> • Your Extension:{" "}
                    <strong className="text-foreground">{agent?.agentExtension}</strong> ({isAgentAvailable ? "Available" : "Busy / Break"})
                  </span>
                </div>
              </div>
              <div className="text-xs text-muted-foreground">
                Clicking call rings your headset/softphone first, then bridges customer.
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: Interactive Dial Pad */}
            <div className="lg:col-span-5 p-6 rounded-2xl border border-border bg-card shadow-sm flex flex-col items-center">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-4 self-start">
                Direct Number Calling
              </h2>

              {/* Display / Input */}
              <div className="w-full relative mb-6">
                <input
                  type="tel"
                  value={dialNumber}
                  onChange={(e) => setDialNumber(e.target.value)}
                  placeholder="Enter 10-digit number"
                  className="w-full text-center text-2xl font-bold tracking-wider py-3.5 px-12 rounded-xl bg-background border border-border focus:outline-none focus:ring-2 focus:ring-primary/40 font-mono"
                />
                {dialNumber && (
                  <button
                    onClick={handleBackspace}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1.5 text-muted-foreground hover:text-foreground"
                    title="Backspace"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2M3 12l6.414 6.414a2 2 0 001.414.586H19a2 2 0 002-2V7a2 2 0 00-2-2h-8.172a2 2 0 00-1.414.586L3 12z" />
                    </svg>
                  </button>
                )}
              </div>

              {callError && (
                <div className="w-full mb-4 p-3 rounded-lg text-xs bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400">
                  {callError}
                </div>
              )}

              {/* In-Call Active HUD if call running */}
              {activeCall ? (
                <div className="w-full p-5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 mb-6 text-center space-y-3">
                  <div className="flex items-center justify-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                    Active Call Connected
                  </div>
                  <div className="text-xl font-bold text-foreground">{activeCall.destinationNumber}</div>
                  <div className="text-2xl font-mono font-bold text-primary">{formatDuration(duration)}</div>

                  <div className="flex items-center justify-center gap-3 pt-2">
                    <button
                      onClick={toggleMute}
                      className={`p-3 rounded-full border text-xs font-semibold transition-all ${
                        isMuted
                          ? "bg-amber-500 text-white border-amber-500"
                          : "bg-accent hover:bg-accent/80 border-border text-foreground"
                      }`}
                    >
                      {isMuted ? "Unmute" : "Mute"}
                    </button>
                    <button
                      onClick={toggleHold}
                      className={`p-3 rounded-full border text-xs font-semibold transition-all ${
                        isOnHold
                          ? "bg-amber-500 text-white border-amber-500"
                          : "bg-accent hover:bg-accent/80 border-border text-foreground"
                      }`}
                    >
                      {isOnHold ? "Resume" : "Hold"}
                    </button>
                    <button
                      onClick={hangup}
                      className="px-5 py-3 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider shadow-md"
                    >
                      End Call
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* 3x4 Keypad Grid */}
                  <div className="grid grid-cols-3 gap-3.5 w-full max-w-[280px] mb-6">
                    {[
                      { num: "1", sub: "" },
                      { num: "2", sub: "ABC" },
                      { num: "3", sub: "DEF" },
                      { num: "4", sub: "GHI" },
                      { num: "5", sub: "JKL" },
                      { num: "6", sub: "MNO" },
                      { num: "7", sub: "PQRS" },
                      { num: "8", sub: "TUV" },
                      { num: "9", sub: "WXYZ" },
                      { num: "*", sub: "" },
                      { num: "0", sub: "+" },
                      { num: "#", sub: "" },
                    ].map((btn) => (
                      <button
                        key={btn.num}
                        type="button"
                        onClick={() => handleKeypadPress(btn.num)}
                        className="flex flex-col items-center justify-center h-14 rounded-2xl bg-accent/40 hover:bg-accent active:scale-95 border border-border/80 transition-all focus:outline-none"
                      >
                        <span className="text-xl font-bold leading-none">{btn.num}</span>
                        {btn.sub && (
                          <span className="text-[9px] font-semibold text-muted-foreground mt-0.5 tracking-widest">
                            {btn.sub}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>

                  {/* Call Button - Strictly Enabled Only When Requirements Met */}
                  <button
                    type="button"
                    onClick={handleDial}
                    disabled={!canStartCall}
                    className="w-full max-w-[280px] py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-98 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-all"
                    title={
                      !hasConfig
                        ? "Telephony not configured - Configure in Settings"
                        : !isEnabled
                        ? "Telephony disabled - Enable in Settings"
                        : !hasAgentExtension
                        ? "Agent extension required - Assign in Settings"
                        : !dialNumber.trim()
                        ? "Enter a phone number"
                        : `Click to start call via ${config?.provider === "SMARTFLO" ? "Smartflo" : "Ainvox"}`
                    }
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                    </svg>
                    {isDialing
                      ? `Connecting ${config?.provider === "SMARTFLO" ? "Smartflo" : "Ainvox"}...`
                      : !hasConfig
                      ? "Setup Required"
                      : !isEnabled
                      ? "Telephony Disabled"
                      : !hasAgentExtension
                      ? "Extension Required"
                      : !dialNumber.trim()
                      ? "Enter Phone Number"
                      : "Start Call"}
                  </button>
                </>
              )}

              <div className="mt-4 text-[11px] text-muted-foreground text-center">
                Agent Extension:{" "}
                <strong className={hasAgentExtension ? "text-foreground" : "text-amber-500 font-bold"}>
                  {agent?.agentExtension || "Not Assigned"}
                </strong>{" "}
                (WebRTC softphone/extension will ring first, then customer connects).
              </div>
            </div>

            {/* Right Column: Recent Calls & Quick Redial */}
            <div className="lg:col-span-7 flex flex-col p-6 rounded-2xl border border-border bg-card shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  Recent Outbound & Inbound Calls
                </h2>
                <button
                  onClick={() => fetchCalls()}
                  className="text-xs text-primary hover:underline flex items-center gap-1 font-medium"
                >
                  ↻ Refresh
                </button>
              </div>

              {callsLoading ? (
                <div className="py-12 text-center text-sm text-muted-foreground">Loading recent calls...</div>
              ) : calls.length === 0 ? (
                <div className="py-12 text-center text-sm text-muted-foreground">
                  No recent calls found. Start a call with the dial pad or click a lead in your CRM!
                </div>
              ) : (
                <div className="divide-y divide-border overflow-hidden">
                  {calls.slice(0, 8).map((c) => (
                    <div key={c.id} className="py-3 flex items-center justify-between gap-3 hover:bg-accent/20 px-2 rounded-lg transition-colors">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-accent flex items-center justify-center shrink-0 text-muted-foreground font-mono text-xs">
                          {c.direction === "OUTBOUND" ? "↗" : "↙"}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-foreground truncate">
                            {c.contact?.name || c.destinationNumber}
                          </div>
                          <div className="text-xs text-muted-foreground flex items-center gap-2">
                            <span>{new Date(c.initiatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                            <span>•</span>
                            <span className="font-mono">{formatDuration(c.durationSec)}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {getStatusBadge(c.status)}
                        <button
                          onClick={() => setDialNumber(c.destinationNumber)}
                          className="px-2.5 py-1 text-xs font-semibold rounded bg-accent hover:bg-accent/80 text-accent-foreground border border-border"
                          title="Copy to Dial Pad"
                        >
                          Redial
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2 & 3: CALL HISTORY (CDR) / MISSED CALLS */}
      {(activeTab === "cdr" || activeTab === "missed") && (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="p-4 rounded-2xl border border-border bg-card shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="w-full sm:w-72 relative">
              <input
                type="text"
                placeholder="Search phone, contact, agent..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full px-3.5 py-2 pl-9 rounded-xl bg-background border border-border text-xs focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">🔍</span>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto overflow-x-auto">
              {activeTab === "cdr" && (
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-background border border-border text-xs focus:outline-none"
                >
                  <option value="">All Statuses</option>
                  <option value="COMPLETED">Answered / Completed</option>
                  <option value="BUSY">Busy</option>
                  <option value="NO_ANSWER">No Answer</option>
                  <option value="FAILED">Failed</option>
                </select>
              )}

              <select
                value={directionFilter}
                onChange={(e) => setDirectionFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-background border border-border text-xs focus:outline-none"
              >
                <option value="">All Directions</option>
                <option value="OUTBOUND">Outbound</option>
                <option value="INBOUND">Inbound</option>
              </select>

              <button
                onClick={() => fetchCalls()}
                className="px-3 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition shrink-0"
              >
                Apply Filters
              </button>
            </div>
          </div>

          {/* Active Audio Player Bar */}
          {playingRecordingUrl && (
            <div className="p-4 rounded-2xl border border-primary/30 bg-primary/5 flex items-center justify-between gap-4 animate-in fade-in">
              <div className="flex items-center gap-3">
                <span className="text-base">🎵</span>
                <span className="text-xs font-semibold text-foreground">Call Audio Recording Playback</span>
              </div>
              <audio controls autoPlay src={playingRecordingUrl} className="h-8 max-w-md w-full" />
              <button
                onClick={() => setPlayingRecordingUrl(null)}
                className="text-xs font-bold text-muted-foreground hover:text-foreground"
              >
                ✕ Close
              </button>
            </div>
          )}

          {/* CDR Table */}
          <div className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/50 border-b border-border text-muted-foreground uppercase font-semibold">
                  <tr>
                    <th className="py-3 px-4">Date & Time</th>
                    <th className="py-3 px-4">Destination</th>
                    <th className="py-3 px-4">Direction</th>
                    <th className="py-3 px-4">Agent / Ext</th>
                    <th className="py-3 px-4">Duration</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Recording</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {callsLoading ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-muted-foreground">
                        Loading Call Detail Records...
                      </td>
                    </tr>
                  ) : calls.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-muted-foreground">
                        No call records match the current filter.
                      </td>
                    </tr>
                  ) : (
                    calls.map((c) => (
                      <tr key={c.id} className="hover:bg-accent/20 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap font-mono text-muted-foreground">
                          {new Date(c.initiatedAt).toLocaleString([], {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground">{c.contact?.name || "Direct Dial"}</div>
                          <div className="font-mono text-muted-foreground">{c.destinationNumber}</div>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              c.direction === "OUTBOUND" ? "text-sky-600 dark:text-sky-400" : "text-indigo-600 dark:text-indigo-400"
                            }`}
                          >
                            {c.direction === "OUTBOUND" ? "↗ Out" : "↙ In"}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-foreground">{c.user?.name || "Agent"}</div>
                          <div className="text-[11px] font-mono text-muted-foreground">
                            Ext: {c.agent?.agentExtension || "—"}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono font-medium">{formatDuration(c.durationSec)}</td>
                        <td className="py-3 px-4">{getStatusBadge(c.status)}</td>
                        <td className="py-3 px-4">
                          {c.recordingUrl ? (
                            <button
                              onClick={() => setPlayingRecordingUrl(c.recordingUrl || null)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-primary/10 text-primary font-semibold hover:bg-primary/20 transition"
                            >
                              ▶ Play
                            </button>
                          ) : (
                            <span className="text-muted-foreground text-[11px]">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() =>
                              setNoteModal({
                                open: true,
                                callId: c.id,
                                destinationNumber: c.destinationNumber,
                                noteText: c.notes?.[0]?.content || "",
                                disposition: c.notes?.[0]?.disposition || "INTERESTED",
                                createTask: false,
                                taskTitle: "",
                                taskDueDate: "",
                              })
                            }
                            className="px-2.5 py-1 rounded bg-accent hover:bg-accent/80 text-foreground font-semibold border border-border"
                          >
                            {c.notes && c.notes.length > 0 ? "View Note" : "+ Add Note"}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="p-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
                <div>Page {page} of {totalPages}</div>
                <div className="flex items-center gap-2">
                  <button
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-accent disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-accent disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: ANALYTICS & LEADERBOARD */}
      {activeTab === "analytics" && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-foreground">
              Call Performance Overview ({analyticsDays} Days)
            </h2>
            <div className="flex items-center gap-2">
              {[7, 30, 90].map((d) => (
                <button
                  key={d}
                  onClick={() => setAnalyticsDays(d)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                    analyticsDays === d
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background text-muted-foreground border-border hover:bg-accent"
                  }`}
                >
                  {d} Days
                </button>
              ))}
            </div>
          </div>

          {analyticsLoading ? (
            <div className="py-12 text-center text-muted-foreground">Loading Analytics...</div>
          ) : analytics ? (
            <>
              {/* Summary Metric Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-5 rounded-2xl border border-border bg-card shadow-sm space-y-1">
                  <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total Calls</div>
                  <div className="text-2xl font-bold text-foreground">{analytics.summary.totalCalls}</div>
                  <div className="text-xs text-muted-foreground">
                    Connected: <strong>{analytics.summary.answeredCalls}</strong>
                  </div>
                </div>

                <div className="p-5 rounded-2xl border border-border bg-card shadow-sm space-y-1">
                  <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Connect Rate</div>
                  <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                    {analytics.summary.connectRate}%
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Missed Calls: {analytics.summary.missedCalls}
                  </div>
                </div>

                <div className="p-5 rounded-2xl border border-border bg-card shadow-sm space-y-1">
                  <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total Talk Time</div>
                  <div className="text-2xl font-bold text-primary">
                    {Math.round(analytics.summary.totalDurationSec / 60)} mins
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Avg Call Duration: <strong>{analytics.summary.avgDurationSec}s</strong>
                  </div>
                </div>

                <div className="p-5 rounded-2xl border border-border bg-card shadow-sm space-y-1">
                  <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Active Concurrency</div>
                  <div className="text-2xl font-bold text-foreground">
                    {config?.maxChannels || 8} <span className="text-xs font-normal text-muted-foreground">Lines Max</span>
                  </div>
                  <div className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                    Channels Enforced
                  </div>
                </div>
              </div>

              {/* Agent Leaderboard Table */}
              <div className="p-6 rounded-2xl border border-border bg-card shadow-sm space-y-4">
                <h3 className="text-sm font-bold text-foreground uppercase tracking-wider">
                  Agent Call Performance Leaderboard
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/50 border-b border-border text-muted-foreground uppercase font-semibold">
                      <tr>
                        <th className="py-2.5 px-3">Agent</th>
                        <th className="py-2.5 px-3 text-center">Total Dials</th>
                        <th className="py-2.5 px-3 text-center">Connected</th>
                        <th className="py-2.5 px-3 text-center">Connect %</th>
                        <th className="py-2.5 px-3 text-right">Talk Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {analytics.agentPerformance.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-muted-foreground">
                            No agent call metrics recorded in this window.
                          </td>
                        </tr>
                      ) : (
                        analytics.agentPerformance.map((ag) => (
                          <tr key={ag.userId} className="hover:bg-accent/20">
                            <td className="py-2.5 px-3 font-semibold text-foreground">{ag.name}</td>
                            <td className="py-2.5 px-3 text-center font-mono">{ag.totalCalls}</td>
                            <td className="py-2.5 px-3 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400">
                              {ag.answeredCalls}
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono">
                              {ag.totalCalls > 0 ? Math.round((ag.answeredCalls / ag.totalCalls) * 100) : 0}%
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-medium">
                              {Math.round(ag.totalDurationSec / 60)}m {ag.totalDurationSec % 60}s
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-muted-foreground">No analytics data available.</div>
          )}
        </div>
      )}

      {/* TAB 5: TELEPHONY SETTINGS & EXTENSIONS */}
      {activeTab === "settings" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Main Credentials Form */}
          <div className="lg:col-span-7 p-6 rounded-2xl border border-border bg-card shadow-sm space-y-6">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-foreground">
                {providerInput === "AINVOX" ? "Ainvox Provider Configuration" : "Smartflo Provider Configuration"}
              </h2>
              <p className="text-xs text-muted-foreground">
                {providerInput === "AINVOX"
                  ? "Configure your Ainvox Virtual Caller ID, encrypted Basic Auth API keys, and channel limits."
                  : "Configure your TTBS Smartflo DID Caller ID, encrypted API token, and channel limits."}
              </p>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-4">
              {/* Provider Selection */}
              <div>
                <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">
                  Telephony Provider
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setProviderInput("AINVOX")}
                    className={`px-4 py-3 rounded-xl border text-left font-semibold text-xs flex flex-col gap-1 transition-all ${
                      providerInput === "AINVOX"
                        ? "border-primary bg-primary/10 text-primary shadow-sm"
                        : "border-border bg-card text-muted-foreground hover:border-primary/50"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm">Ainvox Cloud PBX</span>
                      {providerInput === "AINVOX" && <span className="text-primary font-bold text-xs">Active</span>}
                    </div>
                    <span className="text-[11px] font-normal opacity-80">
                      HTTP Basic Auth, dynamic call flows, automated call recording & browser softphone.
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setProviderInput("SMARTFLO")}
                    className={`px-4 py-3 rounded-xl border text-left font-semibold text-xs flex flex-col gap-1 transition-all ${
                      providerInput === "SMARTFLO"
                        ? "border-primary bg-primary/10 text-primary shadow-sm"
                        : "border-border bg-card text-muted-foreground hover:border-primary/50"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm">Tata Tele Smartflo</span>
                      {providerInput === "SMARTFLO" && <span className="text-primary font-bold text-xs">Active</span>}
                    </div>
                    <span className="text-[11px] font-normal opacity-80">
                      Bearer token authentication, softphone SIP extensions & TTBS portal.
                    </span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">
                  DID / Virtual Caller ID Number *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. +911145678900 or 01145678900"
                  value={callerIdInput}
                  onChange={(e) => setCallerIdInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 font-mono"
                />
                <span className="text-[11px] text-muted-foreground mt-1 block">
                  The primary virtual number subscribed from Tata Tele Business Services.
                </span>
              </div>

              {providerInput === "AINVOX" ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">
                      Ainvox Public Key *
                    </label>
                    <div className="relative">
                      <input
                        type={showApiKey ? "text" : "password"}
                        placeholder={config?.hasApiKey ? "•••••••••••••••••••• (Encrypted at rest)" : "Enter Ainvox Public Key"}
                        value={apiKeyInput}
                        onChange={(e) => setApiKeyInput(e.target.value)}
                        className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-background border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowApiKey(!showApiKey)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground text-xs"
                      >
                        {showApiKey ? "Hide" : "Show"}
                      </button>
                    </div>
                    <span className="text-[11px] text-muted-foreground mt-1 block">
                      Generated from app.ainvox.com → Settings → API keys. Used as HTTP Basic Auth username.
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">
                      Ainvox Secret Key *
                    </label>
                    <div className="relative">
                      <input
                        type={showApiSecret ? "text" : "password"}
                        placeholder={config?.hasApiSecret ? "•••••••••••••••••••• (Encrypted at rest)" : "Enter Ainvox Secret Key"}
                        value={apiSecretInput}
                        onChange={(e) => setApiSecretInput(e.target.value)}
                        className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-background border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowApiSecret(!showApiSecret)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground text-xs"
                      >
                        {showApiSecret ? "Hide" : "Show"}
                      </button>
                    </div>
                    <span className="text-[11px] text-muted-foreground mt-1 block">
                      Generated from app.ainvox.com → Settings → API keys. Used as HTTP Basic Auth password.
                    </span>
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">
                    Smartflo API Bearer Token
                  </label>
                  <div className="relative">
                    <input
                      type={showApiKey ? "text" : "password"}
                      placeholder={config?.hasApiKey ? "•••••••••••••••••••• (Encrypted at rest with AES-256-GCM)" : "Enter Smartflo API Bearer Token"}
                      value={apiKeyInput}
                      onChange={(e) => setApiKeyInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-background border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey(!showApiKey)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground text-xs"
                    >
                      {showApiKey ? "Hide" : "Show"}
                    </button>
                  </div>
                  <span className="text-[11px] text-muted-foreground mt-1 block">
                    Obtained from TTBS Smartflo Portal (Account Settings → API Tokens). Leave blank to keep existing key.
                  </span>
                </div>
              )}

                {/* VISIBLE TEST API CONNECTIVITY SECTION DIRECTLY BELOW TOKEN */}
                <div className="mt-3 p-3.5 rounded-xl bg-muted/40 border border-border space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                        <span>Provider Authentication Verification</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Validate token connectivity against live provider servers.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleTestConnection}
                      disabled={testingConnection}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold text-xs uppercase tracking-wider shadow-sm transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {testingConnection ? (
                        <>
                          <svg className="animate-spin h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                          </svg>
                          <span>Testing API...</span>
                        </>
                      ) : (
                        <>
                          <span>📡</span>
                          <span>Test API Connectivity</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Testing in Progress Notice */}
                  {testingConnection && (
                    <div className="p-2.5 rounded-lg border border-blue-500/20 bg-blue-500/10 text-xs text-blue-700 dark:text-blue-300 flex items-center gap-2 animate-pulse">
                      <span className="w-2 h-2 rounded-full bg-blue-500 animate-ping" />
                      <span>Verifying credentials with provider endpoint...</span>
                    </div>
                  )}

                  {/* Connection Test Result Diagnostic Card */}
                  {connectionResult && !testingConnection && (
                    <div
                      className={`p-3.5 rounded-xl text-xs border space-y-1.5 transition-all ${
                        connectionResult.status === "Connected"
                          ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                          : connectionResult.status === "Invalid Credentials"
                          ? "bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300"
                          : connectionResult.status === "Configuration Incomplete"
                          ? "bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300"
                          : "bg-slate-500/10 border-slate-500/30 text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold uppercase tracking-wider text-[11px]">
                        <div className="flex items-center gap-2">
                          <span>
                            {connectionResult.status === "Connected"
                              ? "🟢"
                              : connectionResult.status === "Invalid Credentials"
                              ? "🔴"
                              : connectionResult.status === "Configuration Incomplete"
                              ? "🟡"
                              : "⚪"}
                          </span>
                          <span>API Status: {connectionResult.status}</span>
                        </div>
                        <span className="text-[10px] opacity-75 font-normal capitalize">Verified</span>
                      </div>
                      <p className="text-xs leading-relaxed font-medium">
                        {connectionResult.message}
                      </p>
                      {connectionResult.status === "Connected" && (
                        <p className="text-[11px] opacity-80">
                          ✅ Authentication verified. Outbound calling and softphone bridge are active for this organization.
                        </p>
                      )}
                      {connectionResult.status === "Invalid Credentials" && (
                        <p className="text-[11px] opacity-80">
                          {providerInput === "AINVOX"
                            ? "⚠️ Authentication Failed: Credentials were rejected by Ainvox. Please verify your Ainvox Public Key and Secret Key."
                            : "⚠️ HTTP 401 Unauthorized: Bearer token was rejected by Tata Smartflo. Please generate or paste a valid API token from your TTBS Smartflo portal."}
                        </p>
                      )}
                    </div>
                  )}
                </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">
                    Max Channels (Concurrency)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={32}
                    value={maxChannelsInput}
                    onChange={(e) => setMaxChannelsInput(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 font-mono"
                  />
                  <span className="text-[11px] text-muted-foreground mt-1 block">
                    Initial capacity: 8 concurrent lines.
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">
                    Call Timeout (Seconds)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={120}
                    value={callTimeoutInput}
                    onChange={(e) => setCallTimeoutInput(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 font-mono"
                  />
                  <span className="text-[11px] text-muted-foreground mt-1 block">
                    Max ring duration before marking unanswered.
                  </span>
                </div>
              </div>

              <div className="pt-2 flex flex-col gap-2.5">
                <label className="flex items-center gap-2.5 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recordCallsInput}
                    onChange={(e) => setRecordCallsInput(e.target.checked)}
                    className="w-4 h-4 rounded border-border text-primary focus:ring-primary"
                  />
                  Enable Automatic Call Recording in {providerInput === "AINVOX" ? "Ainvox" : "Smartflo"}
                </label>

                <label className="flex items-center gap-2.5 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActiveConfig}
                    onChange={(e) => setIsActiveConfig(e.target.checked)}
                    className="w-4 h-4 rounded border-border text-primary focus:ring-primary"
                  />
                  <span>
                    Enable {providerInput === "AINVOX" ? "Ainvox" : "Smartflo"} Cloud Telephony for Organization{" "}
                    <span className="text-muted-foreground font-normal">(Master Switch)</span>
                  </span>
                </label>
              </div>

              {settingsSaved && (
                <div className="p-3 rounded-lg text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  Settings saved and encrypted successfully in PostgreSQL!
                </div>
              )}

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={settingsLoading}
                  className="px-6 py-2.5 rounded-xl bg-primary text-primary-foreground font-bold text-xs uppercase tracking-wider hover:opacity-90 disabled:opacity-50 transition-all shadow-md"
                >
                  {settingsLoading ? "Saving..." : "Save Configuration"}
                </button>

                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={testingConnection}
                  className="px-5 py-2.5 rounded-xl bg-accent hover:bg-accent/80 text-accent-foreground font-bold text-xs uppercase tracking-wider border border-border disabled:opacity-50 transition-all flex items-center gap-2"
                >
                  {testingConnection ? `Testing ${providerInput === "AINVOX" ? "Ainvox" : "Smartflo"} API...` : "📡 Test API Connectivity"}
                </button>
              </div>
            </form>

            {/* Webhook Callback Endpoints */}
            <div className="pt-6 border-t border-border space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  {providerInput === "AINVOX"
                    ? "Ainvox Webhook Endpoints"
                    : "Smartflo Webhook Ingestion URL"}
                </h3>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                  {providerInput === "AINVOX" ? "Ainvox Active" : "Smartflo"}
                </span>
              </div>

              {providerInput === "AINVOX" ? (
                <div className="space-y-3">
                  <p className="text-xs text-muted-foreground">
                    Configure these webhook endpoints in your Ainvox Dashboard under Webhooks to receive real-time call states and recording URLs:
                  </p>

                  {/* Ainvox Call Status Webhook */}
                  <div className="p-3.5 rounded-xl bg-muted/40 border border-border space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                        Call Status Webhook URL:
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText("https://api.massivementor.in/api/telephony/webhooks/ainvox/call-status");
                          setAinvoxStatusCopied(true);
                          setTimeout(() => setAinvoxStatusCopied(false), 2500);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-accent text-accent-foreground border border-border text-[11px] font-semibold hover:bg-accent/80 transition"
                      >
                        {ainvoxStatusCopied ? "✓ Copied!" : "Copy URL"}
                      </button>
                    </div>
                    <code className="block p-2 rounded-lg bg-background text-foreground text-xs font-mono select-all truncate border border-border">
                      https://api.massivementor.in/api/telephony/webhooks/ainvox/call-status
                    </code>
                    <span className="text-[11px] text-muted-foreground block">
                      Receives call answered, duration, and hangup lifecycle events.
                    </span>
                  </div>

                  {/* Ainvox Recording Status Webhook */}
                  <div className="p-3.5 rounded-xl bg-muted/40 border border-border space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-sky-500 inline-block" />
                        Recording Status Webhook URL:
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText("https://api.massivementor.in/api/telephony/webhooks/ainvox/record-status");
                          setAinvoxRecordCopied(true);
                          setTimeout(() => setAinvoxRecordCopied(false), 2500);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-accent text-accent-foreground border border-border text-[11px] font-semibold hover:bg-accent/80 transition"
                      >
                        {ainvoxRecordCopied ? "✓ Copied!" : "Copy URL"}
                      </button>
                    </div>
                    <code className="block p-2 rounded-lg bg-background text-foreground text-xs font-mono select-all truncate border border-border">
                      https://api.massivementor.in/api/telephony/webhooks/ainvox/record-status
                    </code>
                    <span className="text-[11px] text-muted-foreground block">
                      Receives call recording audio file links upon call completion.
                    </span>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">
                    Copy this URL into your Smartflo Admin Console under Webhook / CDR Event notifications:
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 p-2.5 rounded-lg bg-muted text-foreground text-xs font-mono select-all truncate border border-border">
                      https://api.massivementor.in/api/telephony/webhooks/smartflo
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText("https://api.massivementor.in/api/telephony/webhooks/smartflo");
                        setWebhookCopied(true);
                        setTimeout(() => setWebhookCopied(false), 2500);
                      }}
                      className="px-3.5 py-2 rounded-lg bg-accent text-accent-foreground border border-border text-xs font-semibold hover:bg-accent/80 shrink-0"
                    >
                      {webhookCopied ? "✓ Copied!" : "Copy URL"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Agent Extensions Mapping */}
          <div className="lg:col-span-5 p-6 rounded-2xl border border-border bg-card shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-foreground">Agent Extensions (8 Seats)</h2>
                <p className="text-xs text-muted-foreground">
                  Map CRM employees to telephony softphone extensions (1001–1008).
                </p>
              </div>
              <button
                onClick={() => {
                  setAgentError(null);
                  setSelectedUserId(teamMembers.find((m) => !m.assignedExtension)?.userId || teamMembers[0]?.userId || "");
                  setExtensionInput("1001");
                  setAgentNumberInput("");
                  setAgentAvailableInput(true);
                  setAgentModalOpen(true);
                }}
                className="px-3 py-1.5 rounded-xl bg-primary text-primary-foreground font-bold text-xs uppercase hover:opacity-90 transition shadow-sm"
              >
                + Assign
              </button>
            </div>

            <div className="divide-y divide-border overflow-hidden">
              {agentsList.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted-foreground border border-dashed border-border rounded-xl">
                  No extensions configured yet. Click &quot;+ Assign&quot; above to map your first agent.
                </div>
              ) : (
                agentsList.map((ag) => (
                  <div key={ag.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-foreground truncate">
                        {ag.user?.name || ag.user?.email || "Agent"}
                      </div>
                      <div className="text-xs text-muted-foreground flex items-center gap-2">
                        <span className="font-mono font-bold text-primary">Ext: {ag.agentExtension}</span>
                        {ag.agentNumber && <span>• {ag.agentNumber}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${
                          ag.isAvailable
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                            : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                        }`}
                      >
                        {ag.isAvailable ? "Online" : "Busy"}
                      </span>
                      <button
                        onClick={() => {
                          setAgentError(null);
                          setSelectedUserId(ag.userId);
                          setExtensionInput(ag.agentExtension);
                          setAgentNumberInput(ag.agentNumber || "");
                          setAgentAvailableInput(ag.isAvailable);
                          setAgentModalOpen(true);
                        }}
                        className="px-2.5 py-1 rounded bg-accent text-accent-foreground hover:bg-accent/80 border border-border text-xs font-semibold"
                        title="Edit extension"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleUnassignAgent(ag.id, ag.user?.name || ag.agentExtension)}
                        className="px-2 py-1 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 text-xs font-semibold"
                        title="Unassign extension"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="p-3 rounded-xl bg-muted/40 border border-border text-[11px] text-muted-foreground space-y-1">
              <div className="font-semibold text-foreground">How Headset Calling Works:</div>
              <p>
                When an agent triggers click-to-call in the CRM, the telephony provider bridges their softphone or registered phone on their assigned extension.
                Once answered, the provider connects the lead displaying your company Caller ID.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Assign Agent Extension Modal */}
      {agentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md p-6 rounded-2xl border border-border bg-card shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-bold text-foreground">Assign Agent Extension</h3>
              <button
                onClick={() => setAgentModalOpen(false)}
                className="text-muted-foreground hover:text-foreground text-sm font-bold"
              >
                ✕
              </button>
            </div>

            {agentError && (
              <div className="p-3 rounded-xl text-xs bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                {agentError}
              </div>
            )}

            <form onSubmit={handleSaveAgent} className="space-y-4">
              {/* Employee Selection Dropdown */}
              <div>
                <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">
                  Select Employee / Agent *
                </label>
                <select
                  required
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-background border border-border text-sm focus:outline-none"
                >
                  <option value="">-- Choose CRM Team Member --</option>
                  {teamMembers.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name} ({m.email}) {m.assignedExtension ? `[Ext: ${m.assignedExtension}]` : ""}
                    </option>
                  ))}
                </select>
                <span className="text-[11px] text-muted-foreground mt-1 block">
                  Select from existing employees in this organization.
                </span>
              </div>

              {/* Extension Input & Quick Picks */}
              <div>
                <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">
                  Agent Extension (e.g. 1001–1008) *
                </label>
                <input
                  type="text"
                  required
                  value={extensionInput}
                  onChange={(e) => setExtensionInput(e.target.value)}
                  placeholder="1001"
                  className="w-full px-3 py-2 rounded-xl bg-background border border-border text-sm focus:outline-none font-mono"
                />
                {/* Quick Pick Extension Buttons */}
                <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] text-muted-foreground mr-1">Quick pick:</span>
                  {["1001", "1002", "1003", "1004", "1005", "1006", "1007", "1008"].map((ext) => {
                    const isTaken = agentsList.some((a) => a.agentExtension === ext && a.userId !== selectedUserId);
                    return (
                      <button
                        key={ext}
                        type="button"
                        onClick={() => setExtensionInput(ext)}
                        className={`px-2 py-0.5 rounded text-[11px] font-mono border transition ${
                          extensionInput === ext
                            ? "bg-primary text-primary-foreground border-primary"
                            : isTaken
                            ? "bg-muted text-muted-foreground border-border opacity-50"
                            : "bg-accent hover:bg-accent/80 text-foreground border-border"
                        }`}
                        title={isTaken ? `Extension ${ext} already assigned` : `Select extension ${ext}`}
                      >
                        {ext}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1.5">
                  {providerInput === "AINVOX" ? "Agent Phone Number (Required for Ainvox 2-Leg Calling)" : "Fallback PSTN Number (Optional)"}
                </label>
                <input
                  type="tel"
                  value={agentNumberInput}
                  onChange={(e) => setAgentNumberInput(e.target.value)}
                  placeholder={providerInput === "AINVOX" ? "+919876543210 (Agent mobile to receive bridged calls)" : "+919876543210 (Mobile fallback if softphone offline)"}
                  className="w-full px-3 py-2 rounded-xl bg-background border border-border text-sm focus:outline-none font-mono"
                />
                {providerInput === "AINVOX" && (
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Ainvox bridges outbound calls by dialing this agent mobile number first.
                  </p>
                )}
              </div>

              <div>
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={agentAvailableInput}
                    onChange={(e) => setAgentAvailableInput(e.target.checked)}
                    className="w-4 h-4 rounded border-border text-primary focus:ring-primary"
                  />
                  <span>Mark Agent as Available for Outbound & Inbound Calls</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
                <button
                  type="button"
                  onClick={() => setAgentModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-accent"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={agentSaving}
                  className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-bold text-xs uppercase tracking-wider hover:opacity-90 disabled:opacity-50"
                >
                  {agentSaving ? "Saving..." : "Save Extension"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Note & Follow-up Task Modal */}
      {noteModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-lg p-6 rounded-2xl border border-border bg-card shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-bold text-foreground">
                Call Note & Disposition ({noteModal.destinationNumber})
              </h3>
              <button
                onClick={() => setNoteModal({ ...noteModal, open: false })}
                className="text-muted-foreground hover:text-foreground text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveNote} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">
                  Call Disposition *
                </label>
                <select
                  value={noteModal.disposition}
                  onChange={(e) => setNoteModal({ ...noteModal, disposition: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-background border border-border text-sm focus:outline-none"
                >
                  <option value="INTERESTED">Interested / Qualified</option>
                  <option value="CALLBACK_REQUESTED">Callback Requested</option>
                  <option value="PROPOSAL_REQUESTED">Proposal Requested</option>
                  <option value="MEETING_SCHEDULED">Meeting Scheduled</option>
                  <option value="NOT_INTERESTED">Not Interested</option>
                  <option value="WRONG_NUMBER">Wrong Number</option>
                  <option value="NO_ANSWER">No Answer</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">
                  Discussion Notes *
                </label>
                <textarea
                  required
                  rows={3}
                  value={noteModal.noteText}
                  onChange={(e) => setNoteModal({ ...noteModal, noteText: e.target.value })}
                  placeholder="Summarize the client discussion, requirements, budget, timeline..."
                  className="w-full px-3 py-2 rounded-xl bg-background border border-border text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              <div className="pt-2 border-t border-border space-y-3">
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={noteModal.createTask}
                    onChange={(e) => setNoteModal({ ...noteModal, createTask: e.target.checked })}
                    className="rounded border-border text-primary focus:ring-primary"
                  />
                  Schedule Follow-up Task in CRM
                </label>

                {noteModal.createTask && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-5">
                    <div>
                      <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                        Task Title
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Follow-up demo call"
                        value={noteModal.taskTitle}
                        onChange={(e) => setNoteModal({ ...noteModal, taskTitle: e.target.value })}
                        className="w-full px-3 py-1.5 rounded-lg bg-background border border-border text-xs focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                        Due Date
                      </label>
                      <input
                        type="date"
                        value={noteModal.taskDueDate}
                        onChange={(e) => setNoteModal({ ...noteModal, taskDueDate: e.target.value })}
                        className="w-full px-3 py-1.5 rounded-lg bg-background border border-border text-xs focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
                <button
                  type="button"
                  onClick={() => setNoteModal({ ...noteModal, open: false })}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-accent"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={noteSaving || !noteModal.noteText.trim()}
                  className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-bold text-xs uppercase tracking-wider hover:opacity-90 disabled:opacity-50"
                >
                  {noteSaving ? "Saving..." : "Save Note"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
