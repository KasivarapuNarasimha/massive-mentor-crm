"use client";

/**
 * Enterprise WhatsApp Conversation Center
 * Inspired by Intercom, modern WhatsApp Business, and Zendesk.
 * Responsive Three-Panel Layout:
 * - Panel A (Conversation Sidebar: 280-320px)
 * - Panel B (Main Chat Area: Flexible maximum available width)
 * - Panel C (Contact Information: 300-340px collapsible right sidebar)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { Conv, Msg, DEFAULT_LABELS } from "./whatsapp-types";
import { WhatsAppConversationList } from "./WhatsAppConversationList";
import { WhatsAppChatArea } from "./WhatsAppChatArea";
import { WhatsAppContactPanel } from "./WhatsAppContactPanel";
import { WhatsAppModals } from "./WhatsAppModals";
import { SendWhatsAppTemplateModal } from "./SendWhatsAppTemplateModal";

export function WhatsAppConversationCenter() {
  const { token, role, user } = useAuth();
  const canAssign = ["ceo", "owner", "business_admin", "admin", "sales_manager", "manager", "super_admin"].includes(
    (role || "").toLowerCase()
  );

  // Conversation list & filter state
  const [conversations, setConversations] = useState<Conv[]>([]);
  const [presetLabels, setPresetLabels] = useState<string[]>(DEFAULT_LABELS);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [labelFilter, setLabelFilter] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loadingList, setLoadingList] = useState(true);

  // Thread & message state
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [detail, setDetail] = useState<{
    conversation: Record<string, unknown>;
    contact: Record<string, unknown> | null;
  } | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [composer, setComposer] = useState("");
  const [noteMode, setNoteMode] = useState(false);
  const [sending, setSending] = useState(false);
  const [typingAgents, setTypingAgents] = useState<string[]>([]);
  const [aiSuggestions, setAiSuggestions] = useState<string[]>([]);

  // Right panel & tabs state
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [rightTab, setRightTab] = useState<"profile" | "media" | "timeline" | "summary">("profile");
  const [mediaData, setMediaData] = useState<Record<string, unknown> | null>(null);
  const [timeline, setTimeline] = useState<Array<Record<string, unknown>>>([]);
  const [aiSummary, setAiSummary] = useState<Record<string, unknown> | null>(null);

  // Enterprise & Agents state
  const [agents, setAgents] = useState<Array<{ id: string; name?: string; email?: string }>>([]);
  const [dash, setDash] = useState<Record<string, unknown> | null>(null);
  const [showDash, setShowDash] = useState(false);

  // Modal dialog states
  const [automationOpen, setAutomationOpen] = useState(false);
  const [slaManagerMin, setSlaManagerMin] = useState(15);
  const [slaAdminMin, setSlaAdminMin] = useState(30);
  const [ruleName, setRuleName] = useState("Sales Team");
  const [ruleIndustry, setRuleIndustry] = useState("");
  const [ruleLocation, setRuleLocation] = useState("");
  const [ruleAssignee, setRuleAssignee] = useState("");

  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastBody, setBroadcastBody] = useState("");
  const [broadcastName, setBroadcastName] = useState("Festival Wishes");

  const [mergeTargetId, setMergeTargetId] = useState<string | null>(null);
  const [customSnoozeOpen, setCustomSnoozeOpen] = useState(false);

  // Modals & Chat Management state
  const [editContactOpen, setEditContactOpen] = useState(false);
  const [saveContactOpen, setSaveContactOpen] = useState(false);
  const [clearHistoryOpen, setClearHistoryOpen] = useState(false);
  const [deleteConvOpen, setDeleteConvOpen] = useState(false);
  const [deleteContactOpen, setDeleteContactOpen] = useState(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [temperatureFilter, setTemperatureFilter] = useState("");

  // Mobile navigation state
  const [mobileView, setMobileView] = useState<"list" | "chat">("list");

  // Sync refs
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sendLockRef = useRef(false);

  // 1. Load conversation list
  const loadList = useCallback(async () => {
    if (!token) return;
    const res = await api.listWaConversations(token, {
      search: search.trim() || undefined,
      status: statusFilter || undefined,
      label: labelFilter || undefined,
      unreadOnly: unreadOnly || undefined,
      temperature: temperatureFilter || undefined,
      pageSize: 50,
    });
    if (res.success && res.data) {
      setConversations((res.data.items || []) as Conv[]);
      if (Array.isArray(res.data.presetLabels)) {
        setPresetLabels(res.data.presetLabels as string[]);
      }
    }
    setLoadingList(false);
  }, [token, search, statusFilter, labelFilter, unreadOnly, temperatureFilter]);

  // 2. Load thread details & messages
  const loadThread = useCallback(
    async (id: string) => {
      if (!token) return;
      setLoadingThread(true);
      const [c, m] = await Promise.all([
        api.getWaConversation(id, token),
        api.listWaMessages(id, token),
      ]);
      if (c.success && c.data) {
        setDetail(c.data as { conversation: Record<string, unknown>; contact: Record<string, unknown> | null });
        if ((c.data as { conversation?: { aiSummary?: Record<string, unknown> } }).conversation?.aiSummary) {
          setAiSummary(
            (c.data as { conversation: { aiSummary: Record<string, unknown> } }).conversation.aiSummary
          );
        } else {
          setAiSummary(null);
        }
      }
      if (m.success && m.data?.items) {
        setMessages(m.data.items as Msg[]);
      }
      setLoadingThread(false);

      // Async fetch AI suggestions and reset typing
      void api.waAiReplies(id, token).then((r) => {
        if (r.success && r.data?.suggestions) setAiSuggestions(r.data.suggestions);
      });
      void api.waSetTyping(id, false, token);
    },
    [token]
  );

  // Typing heartbeat while composing
  useEffect(() => {
    if (!token || !selectedId || !composer.trim() || noteMode) return;
    void api.waSetTyping(selectedId, true, token);
    const t = setTimeout(() => {
      void api.waSetTyping(selectedId, false, token);
    }, 4000);
    return () => clearTimeout(t);
  }, [composer, selectedId, token, noteMode]);

  // Poll typing status of other agents
  useEffect(() => {
    if (!token || !selectedId) return;
    const t = setInterval(() => {
      void api.waGetTyping(selectedId, token).then((r) => {
        if (r.success && r.data?.agents) {
          setTypingAgents(r.data.agents.map((a) => a.name));
        }
      });
    }, 3000);
    return () => clearInterval(t);
  }, [token, selectedId]);

  // Initial load
  useEffect(() => {
    void loadList();
    if (token) {
      void api.waDashboard(token).then((r) => {
        if (r.success && r.data) setDash(r.data);
      });
      if (canAssign) {
        void api.waAgents(token).then((r) => {
          if (r.success && r.data?.agents) {
            setAgents(r.data.agents as Array<{ id: string; name?: string; email?: string }>);
          }
        });
      }
    }
  }, [loadList, token, canAssign]);

  // Selection change
  useEffect(() => {
    if (selectedId) {
      void loadThread(selectedId);
      setMobileView("chat");
    }
  }, [selectedId, loadThread]);

  // Background polling (every 8s)
  useEffect(() => {
    if (!token) return;
    pollRef.current = setInterval(() => {
      void loadList();
      if (selectedId) void loadThread(selectedId);
    }, 8000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [token, selectedId, loadList, loadThread]);

  // Send message or note
  const send = async () => {
    if (!token || !selectedId || !composer.trim() || sending || sendLockRef.current) return;
    sendLockRef.current = true;
    setSending(true);
    try {
      if (noteMode) {
        const res = await api.addWaNote(selectedId, composer.trim(), token);
        if (!res.success) toast.error(res.error || "Note failed");
        else {
          setComposer("");
          await loadThread(selectedId);
        }
      } else {
        const res = await api.sendWaMessage(selectedId, composer.trim(), token);
        if (!res.success) toast.error(res.error || "Send failed");
        else {
          setComposer("");
          await loadThread(selectedId);
          await loadList();
        }
      }
    } finally {
      sendLockRef.current = false;
      setSending(false);
    }
  };

  const loadMedia = async () => {
    if (!token || !selectedId) return;
    const res = await api.waMedia(selectedId, token);
    if (res.success && res.data) setMediaData(res.data);
  };

  const loadTimeline = async () => {
    if (!token || !selectedId) return;
    const res = await api.waTimeline(selectedId, token);
    if (res.success && res.data?.items) setTimeline(res.data.items);
  };

  useEffect(() => {
    if (rightTab === "media") void loadMedia();
    if (rightTab === "timeline") void loadTimeline();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rightTab, selectedId]);

  // Actions
  const handleStatusChange = async (status: string) => {
    if (!token || !selectedId) return;
    const res = await api.setWaConversationStatus(selectedId, status, token);
    if (res.success) {
      toast.success("Status updated");
      await loadThread(selectedId);
      await loadList();
    } else toast.error(res.error || "Failed to update status");
  };

  const handleAssignChange = async (assignedToUserId: string) => {
    if (!token || !selectedId || !assignedToUserId) return;
    const res = await api.assignWaConversation(selectedId, assignedToUserId, token);
    if (res.success) {
      toast.success("Conversation assigned");
      await loadThread(selectedId);
      await loadList();
    } else toast.error(res.error || "Failed to assign conversation");
  };

  const handleTogglePin = async () => {
    if (!token || !selectedId) return;
    const res = await api.waTogglePin(selectedId, token);
    if (res.success) {
      const pinned = (res.data as { pinned?: boolean })?.pinned;
      toast.success(pinned ? "Conversation pinned" : "Conversation unpinned");
      await loadList();
      await loadThread(selectedId);
    } else toast.error(res.error || "Failed to toggle pin");
  };

  const handleSnoozePreset = async (preset: string) => {
    if (!token || !selectedId) return;
    const res = await api.waSnooze(selectedId, { preset }, token);
    if (res.success) {
      toast.success("Conversation snoozed");
      setSelectedId(null);
      await loadList();
    } else toast.error(res.error || "Failed to snooze conversation");
  };

  const handleSnoozeCustom = async (untilIso: string) => {
    if (!token || !selectedId) return;
    const res = await api.waSnooze(selectedId, { until: untilIso }, token);
    if (res.success) {
      toast.success("Conversation snoozed");
      setSelectedId(null);
      await loadList();
    } else toast.error(res.error || "Failed to snooze conversation");
  };

  const handleAddLabel = async (label: string) => {
    if (!token || !selectedId) return;
    const cur = conversations.find((x) => x.id === selectedId);
    const labels = [...new Set([...(cur?.labels || []), label])];
    const res = await api.waSetLabels(selectedId, labels, token);
    if (res.success) {
      toast.success("Label added");
      await loadList();
      await loadThread(selectedId);
    } else toast.error(res.error || "Failed to add label");
  };

  const handleExport = async (format: string) => {
    if (!token || !selectedId) return;
    const url = api.waExportUrl(selectedId, format);
    try {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `whatsapp-export.${format === "xlsx" ? "csv" : format}`;
      a.click();
      toast.success("Export downloaded");
    } catch {
      toast.error("Export failed");
    }
  };

  const handleMarkSpam = async () => {
    if (!token || !selectedId) return;
    if (!confirm("Are you sure you want to mark this conversation as spam and block this number?")) return;
    const res = await api.waMarkSpam(selectedId, true, token);
    if (res.success) {
      toast.success("Marked spam & number blocked");
      setSelectedId(null);
      await loadList();
    } else toast.error(res.error || "Failed to mark spam");
  };

  const handleFollowUpTomorrow = async () => {
    if (!token || !selectedId) return;
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(10, 0, 0, 0);
    const res = await api.waFollowUp(selectedId, tomorrow.toISOString(), undefined, token);
    if (res.success) toast.success("Follow-up task created for tomorrow 10:00 AM");
    else toast.error(res.error || "Failed to set follow-up");
  };

  const handleTranscribe = async (messageId: string) => {
    if (!token || !selectedId) return;
    const res = await api.waTranscribe(messageId, token);
    if (res.success) {
      toast.success("Voice note transcribed");
      await loadThread(selectedId);
    } else toast.error(res.error || "Transcribe failed");
  };

  const handleReact = async (messageId: string, emoji: string) => {
    if (!token || !selectedId) return;
    await api.waReact(messageId, emoji, token);
    await loadThread(selectedId);
  };

  const handleTemperatureChange = async (temperature: string) => {
    if (!token || !selectedId) return;
    const res = await api.setWaTemperature(selectedId, temperature as "HOT" | "WARM" | "COLD" | "NONE", token);
    if (res.success) {
      toast.success(`Temperature set to ${temperature}`);
      await loadThread(selectedId);
      await loadList();
    } else {
      toast.error(res.error || "Failed to update temperature");
    }
  };

  const handleConvertLead = async () => {
    if (!token || !selectedId) return;
    if (!confirm("Convert this Lead into a Client Contact? Deals and history will be preserved.")) return;
    const res = await api.convertWaLead(selectedId, token);
    if (res.success) {
      toast.success("Lead successfully converted to Client Contact");
      await loadThread(selectedId);
      await loadList();
    } else {
      toast.error(res.error || "Failed to convert lead");
    }
  };

  const handleToggleReadState = async (unread: boolean) => {
    if (!token || !selectedId) return;
    const res = await api.setWaReadState(selectedId, unread, token);
    if (res.success) {
      toast.success(unread ? "Marked as unread" : "Marked as read");
      await loadList();
    } else {
      toast.error(res.error || "Failed to update read status");
    }
  };

  const handleArchiveConversation = async (archive = true) => {
    if (!token || !selectedId) return;
    const res = await api.archiveWaConversation(selectedId, archive, token);
    if (res.success) {
      toast.success(archive ? "Conversation archived" : "Conversation unarchived");
      await loadThread(selectedId);
      await loadList();
    } else {
      toast.error(res.error || "Failed to update archive status");
    }
  };

  const handleBlockContact = async (block = true) => {
    if (!token || !selectedId) return;
    const action = block ? "block" : "unblock";
    if (!confirm(`Are you sure you want to ${action} this contact?`)) return;
    const res = await api.blockWaContact(selectedId, block, token);
    if (res.success) {
      toast.success(block ? "Contact blocked" : "Contact unblocked");
      await loadThread(selectedId);
      await loadList();
    } else {
      toast.error(res.error || `Failed to ${action} contact`);
    }
  };

  const activeConvFromList = conversations.find((c) => c.id === selectedId);
  const contact = detail?.contact || null;
  const conv = detail?.conversation || null;
  const resolvedContactId =
    (detail?.contact?.id as string | undefined) ||
    (detail?.conversation?.contactId as string | undefined) ||
    (activeConvFromList?.contactId as string | undefined) ||
    null;
  const hasLinkedContact = Boolean(
    resolvedContactId &&
    resolvedContactId !== "" &&
    resolvedContactId !== "null" &&
    resolvedContactId !== "undefined"
  );

  return (
    <div className="h-full flex flex-col bg-card border border-border rounded-xl shadow-xs overflow-hidden min-h-0">
      {/* Mini KPI Dashboard Drawer (Collapsible) */}
      {showDash && dash && (
        <div className="border-b border-border bg-muted/30 px-4 py-2.5 shrink-0 flex flex-wrap gap-2.5 items-center justify-between text-xs animate-in slide-in-from-top-1 duration-150">
          <div className="flex flex-wrap gap-3 items-center">
            <span className="font-semibold text-foreground">Live Metrics:</span>
            <div className="flex items-center gap-1.5 bg-card px-2 py-0.5 rounded-md border border-border">
              <span className="text-muted-foreground">Open:</span>
              <span className="font-bold text-foreground">{String(dash.openConversations ?? 0)}</span>
            </div>
            <div className="flex items-center gap-1.5 bg-card px-2 py-0.5 rounded-md border border-border">
              <span className="text-muted-foreground">Closed:</span>
              <span className="font-bold text-foreground">{String(dash.closedConversations ?? 0)}</span>
            </div>
            <div className="flex items-center gap-1.5 bg-card px-2 py-0.5 rounded-md border border-border">
              <span className="text-muted-foreground">Unread:</span>
              <span className="font-bold text-primary">{String(dash.unreadConversations ?? 0)}</span>
            </div>
            <div className="flex items-center gap-1.5 bg-card px-2 py-0.5 rounded-md border border-border">
              <span className="text-muted-foreground">Sent Today:</span>
              <span className="font-bold text-foreground">{String(dash.messagesSentToday ?? dash.todayReplies ?? 0)}</span>
            </div>
            <div className="flex items-center gap-1.5 bg-card px-2 py-0.5 rounded-md border border-border">
              <span className="text-muted-foreground">Received:</span>
              <span className="font-bold text-foreground">{String(dash.messagesReceivedToday ?? 0)}</span>
            </div>
            {dash.averageResponseTimeMinutes != null && (
              <div className="flex items-center gap-1.5 bg-card px-2 py-0.5 rounded-md border border-border">
                <span className="text-muted-foreground">Avg Reply:</span>
                <span className="font-bold text-foreground">{String(dash.averageResponseTimeMinutes)}m</span>
              </div>
            )}
            {dash.averageCsat != null && (
              <div className="flex items-center gap-1.5 bg-card px-2 py-0.5 rounded-md border border-border">
                <span className="text-muted-foreground">CSAT:</span>
                <span className="font-bold text-emerald-600">{String(dash.averageCsat)}</span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowDash(false)}
            className="text-xs text-muted-foreground hover:text-foreground underline ml-auto"
          >
            Hide stats
          </button>
        </div>
      )}

      {/* Main 3-Panel Flexible Layout */}
      <div className="flex-1 min-h-0 flex w-full overflow-hidden">
        {/* Panel A: Conversation Sidebar */}
        <div className={`${mobileView === "chat" ? "hidden lg:flex" : "flex"} shrink-0`}>
          <WhatsAppConversationList
            conversations={conversations}
            selectedId={selectedId}
            onSelectConversation={(id) => {
              setSelectedId(id);
              setMobileView("chat");
            }}
            loading={loadingList}
            search={search}
            setSearch={setSearch}
            statusFilter={statusFilter}
            setStatusFilter={setStatusFilter}
            labelFilter={labelFilter}
            setLabelFilter={setLabelFilter}
            unreadOnly={unreadOnly}
            setUnreadOnly={setUnreadOnly}
            temperatureFilter={temperatureFilter}
            setTemperatureFilter={setTemperatureFilter}
            presetLabels={presetLabels}
            currentUserId={user?.id}
            onRefresh={() => void loadList()}
            canAssign={canAssign}
            onOpenBroadcast={() => setBroadcastOpen(true)}
            onOpenAutomation={async () => {
              setAutomationOpen(true);
              if (!token) return;
              const res = await api.waGetSla(token);
              if (res.success && res.data) {
                setSlaManagerMin(Number(res.data.escalateManagerMinutes ?? 15));
                setSlaAdminMin(Number(res.data.escalateAdminMinutes ?? 30));
              }
            }}
            onToggleStats={() => setShowDash((v) => !v)}
            showDash={showDash}
          />
        </div>

        {/* Panel B: Main Chat Area (Flexible Width) */}
        <div className={`flex-1 min-w-0 flex flex-col h-full min-h-0 ${mobileView === "list" && !selectedId ? "hidden lg:flex" : "flex"}`}>
          <WhatsAppChatArea
            token={token}
            selectedId={selectedId}
            conv={conv}
            contact={contact}
            messages={messages}
            loadingThread={loadingThread}
            composer={composer}
            setComposer={setComposer}
            noteMode={noteMode}
            setNoteMode={setNoteMode}
            sending={sending}
            onSend={() => void send()}
            aiSuggestions={aiSuggestions}
            typingAgents={typingAgents}
            canAssign={canAssign}
            agents={agents}
            onStatusChange={handleStatusChange}
            onAssignChange={handleAssignChange}
            onTogglePin={handleTogglePin}
            onSnoozePreset={handleSnoozePreset}
            onOpenCustomSnooze={() => setCustomSnoozeOpen(true)}
            onAddLabel={handleAddLabel}
            onExport={handleExport}
            onMarkSpam={handleMarkSpam}
            onOpenMerge={() => setMergeTargetId("")}
            onFollowUpTomorrow={handleFollowUpTomorrow}
            onTranscribe={handleTranscribe}
            onReact={handleReact}
            rightPanelOpen={rightPanelOpen}
            onToggleRightPanel={() => setRightPanelOpen((v) => !v)}
            onBackToList={() => setMobileView("list")}
            presetLabels={presetLabels}
            onOpenEditContact={() => setEditContactOpen(true)}
            onOpenSaveContact={() => setSaveContactOpen(true)}
            onConvertLead={handleConvertLead}
            onToggleReadState={handleToggleReadState}
            onArchiveConversation={handleArchiveConversation}
            onOpenClearHistory={() => setClearHistoryOpen(true)}
            onBlockContact={handleBlockContact}
            onOpenDeleteConversation={() => setDeleteConvOpen(true)}
            onOpenDeleteContact={() => setDeleteContactOpen(true)}
            onOpenSendTemplate={() => setTemplateModalOpen(true)}
          />
        </div>

        {/* Panel C: Contact Information (Collapsible) */}
        {selectedId && rightPanelOpen && (
          <div className="hidden xl:flex shrink-0">
            <WhatsAppContactPanel
              token={token}
              selectedId={selectedId}
              contact={contact}
              conv={conv}
              rightTab={rightTab}
              setRightTab={setRightTab}
              mediaData={mediaData}
              timeline={timeline}
              aiSummary={aiSummary}
              setAiSummary={setAiSummary}
              onClose={() => setRightPanelOpen(false)}
              presetLabels={presetLabels}
              onAddLabel={handleAddLabel}
              onOpenEditContact={() => setEditContactOpen(true)}
              onOpenSaveContact={() => setSaveContactOpen(true)}
              onConvertLead={handleConvertLead}
              onTemperatureChange={handleTemperatureChange}
              onArchive={handleArchiveConversation}
              agents={agents}
              onAssignChange={handleAssignChange}
              canAssign={canAssign}
            />
          </div>
        )}
      </div>

      {/* Shared Modals */}
      <WhatsAppModals
        token={token}
        agents={agents}
        automationOpen={automationOpen}
        setAutomationOpen={setAutomationOpen}
        slaManagerMin={slaManagerMin}
        setSlaManagerMin={setSlaManagerMin}
        slaAdminMin={slaAdminMin}
        setSlaAdminMin={setSlaAdminMin}
        ruleName={ruleName}
        setRuleName={setRuleName}
        ruleIndustry={ruleIndustry}
        setRuleIndustry={setRuleIndustry}
        ruleLocation={ruleLocation}
        setRuleLocation={setRuleLocation}
        ruleAssignee={ruleAssignee}
        setRuleAssignee={setRuleAssignee}
        broadcastOpen={broadcastOpen}
        setBroadcastOpen={setBroadcastOpen}
        broadcastName={broadcastName}
        setBroadcastName={setBroadcastName}
        broadcastBody={broadcastBody}
        setBroadcastBody={setBroadcastBody}
        mergeTargetId={mergeTargetId}
        setMergeTargetId={setMergeTargetId}
        selectedId={selectedId}
        onMergeSuccess={async () => {
          if (selectedId) await loadThread(selectedId);
          await loadList();
        }}
        customSnoozeOpen={customSnoozeOpen}
        setCustomSnoozeOpen={setCustomSnoozeOpen}
        onSnoozeCustom={handleSnoozeCustom}
        editContactOpen={editContactOpen}
        setEditContactOpen={setEditContactOpen}
        saveContactOpen={saveContactOpen}
        setSaveContactOpen={setSaveContactOpen}
        clearHistoryOpen={clearHistoryOpen}
        setClearHistoryOpen={setClearHistoryOpen}
        deleteConvOpen={deleteConvOpen}
        setDeleteConvOpen={setDeleteConvOpen}
        deleteContactOpen={deleteContactOpen}
        setDeleteContactOpen={setDeleteContactOpen}
        conv={conv}
        contact={contact}
        hasLinkedContact={hasLinkedContact}
        linkedContactId={resolvedContactId}
        onRefreshThread={async () => {
          if (selectedId) await loadThread(selectedId);
        }}
        onRefreshList={async () => {
          await loadList();
        }}
      />

      {templateModalOpen && (
        <SendWhatsAppTemplateModal
          open={templateModalOpen}
          onClose={() => setTemplateModalOpen(false)}
          token={token || ""}
          conversationId={selectedId || (conv?.id as string | undefined) || undefined}
          contact={{
            id: String(resolvedContactId || ""),
            name: String(contact?.name || conv?.contactName || activeConvFromList?.contactName || "Customer"),
            phone: String(conv?.phone || activeConvFromList?.phone || ""),
            company: contact?.company ? String(contact.company) : (conv?.company ? String(conv.company) : null),
            email: contact?.email ? String(contact.email) : null,
            status: contact?.status ? String(contact.status) : null,
            value: contact?.value != null ? Number(contact.value) : null,
            assignedTo: contact?.assignedTo ? String(contact.assignedTo) : null,
            assignedToName: contact?.assignedToName ? String(contact.assignedToName) : null,
            customFields: (contact?.customFields as Record<string, unknown>) || null,
          }}
          onSent={async ({ conversationId }) => {
            setTemplateModalOpen(false);
            if (conversationId) {
              await loadThread(conversationId);
            } else if (selectedId) {
              await loadThread(selectedId);
            }
            await loadList();
          }}
        />
      )}
    </div>
  );
}
