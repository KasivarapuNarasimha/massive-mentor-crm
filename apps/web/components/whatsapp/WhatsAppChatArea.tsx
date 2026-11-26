"use client";

import { useEffect, useRef, useState } from "react";
import { Msg, REACTION_EMOJIS, STATUSES, statusBadge, deliveryIcon, getInitials, parseConversationTemperature, getTemperatureBadge, getTemperatureIcon } from "./whatsapp-types";
import { toast } from "sonner";

export function WhatsAppChatArea({
  token,
  selectedId,
  conv,
  contact,
  messages,
  loadingThread,
  composer,
  setComposer,
  noteMode,
  setNoteMode,
  sending,
  onSend,
  aiSuggestions,
  typingAgents,
  canAssign,
  agents,
  onStatusChange,
  onAssignChange,
  onTogglePin,
  onSnoozePreset,
  onOpenCustomSnooze,
  onAddLabel,
  onExport,
  onMarkSpam,
  onOpenMerge,
  onFollowUpTomorrow,
  onTranscribe,
  onReact,
  rightPanelOpen,
  onToggleRightPanel,
  onBackToList,
  presetLabels,
  onOpenEditContact,
  onOpenSaveContact,
  onConvertLead,
  onToggleReadState,
  onArchiveConversation,
  onOpenClearHistory,
  onBlockContact,
  onOpenDeleteConversation,
  onOpenDeleteContact,
  onOpenSendTemplate,
}: {
  token: string | null;
  selectedId: string | null;
  conv: Record<string, unknown> | null;
  contact: Record<string, unknown> | null;
  messages: Msg[];
  loadingThread: boolean;
  composer: string;
  setComposer: (v: string) => void;
  noteMode: boolean;
  setNoteMode: (v: boolean) => void;
  sending: boolean;
  onSend: () => void;
  aiSuggestions: string[];
  typingAgents: string[];
  canAssign: boolean;
  agents: Array<{ id: string; name?: string; email?: string }>;
  onStatusChange: (status: string) => Promise<void>;
  onAssignChange: (agentId: string) => Promise<void>;
  onTogglePin: () => Promise<void>;
  onSnoozePreset: (preset: string) => Promise<void>;
  onOpenCustomSnooze: () => void;
  onAddLabel: (label: string) => Promise<void>;
  onExport: (format: string) => Promise<void>;
  onMarkSpam: () => Promise<void>;
  onOpenMerge: () => void;
  onFollowUpTomorrow: () => Promise<void>;
  onTranscribe: (messageId: string) => Promise<void>;
  onReact: (messageId: string, emoji: string) => Promise<void>;
  rightPanelOpen: boolean;
  onToggleRightPanel: () => void;
  onBackToList: () => void;
  presetLabels: string[];
  onOpenEditContact: () => void;
  onOpenSaveContact: () => void;
  onConvertLead: () => Promise<void>;
  onToggleReadState: (unread: boolean) => Promise<void>;
  onArchiveConversation: (archive?: boolean) => Promise<void>;
  onOpenClearHistory: () => void;
  onBlockContact: (block?: boolean) => Promise<void>;
  onOpenDeleteConversation: () => void;
  onOpenDeleteContact: () => void;
  onOpenSendTemplate?: () => void;
}) {
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [showAllAi, setShowAllAi] = useState(false);
  const [aiSuggestionsOpen, setAiSuggestionsOpen] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const isWindowOpen = Boolean(conv?.isWindowOpen);
  const lastInboundAt = conv?.lastInboundAt ? String(conv.lastInboundAt) : null;
  const windowExpiresAt = conv?.windowExpiresAt ? String(conv.windowExpiresAt) : null;

  const [timeLeft, setTimeLeft] = useState<{ hours: number; minutes: number; seconds: number; expired: boolean } | null>(null);

  useEffect(() => {
    if (!windowExpiresAt) {
      setTimeLeft(null);
      return;
    }
    const calculate = () => {
      const diff = new Date(windowExpiresAt).getTime() - Date.now();
      if (diff <= 0) {
        setTimeLeft({ hours: 0, minutes: 0, seconds: 0, expired: true });
      } else {
        const hours = Math.floor(diff / (1000 * 60 * 60));
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((diff % (1000 * 60)) / 1000);
        setTimeLeft({ hours, minutes, seconds, expired: false });
      }
    };
    calculate();
    const interval = setInterval(calculate, 1000);
    return () => clearInterval(interval);
  }, [windowExpiresAt]);

  const isWindowActive = isWindowOpen && timeLeft ? !timeLeft.expired : isWindowOpen;

  // Auto scroll to bottom when messages load
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  // Close more menu when clicking outside
  useEffect(() => {
    const handleOutside = () => setMoreMenuOpen(false);
    if (moreMenuOpen) {
      window.addEventListener("click", handleOutside);
      return () => window.removeEventListener("click", handleOutside);
    }
  }, [moreMenuOpen]);

  if (!selectedId) {
    return (
      <section className="flex-1 min-w-0 flex flex-col h-full items-center justify-center bg-muted/20 p-8 text-center">
        <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-3 text-2xl border border-primary/20 shadow-xs">
          💬
        </div>
        <h3 className="font-semibold text-base text-foreground mb-1">WhatsApp Conversation Center</h3>
        <p className="text-xs text-muted-foreground max-w-sm leading-relaxed">
          Select a conversation from the sidebar to view message history, reply directly, assign agents, and manage customer inquiries.
        </p>
      </section>
    );
  }

  const contactName = String(contact?.name || conv?.contactName || "Customer");
  const phone = String(contact?.phone || conv?.phone || "");
  const company = String(contact?.company || conv?.company || "");
  const currentStatus = String(conv?.status || "open");
  const isPinned = Boolean(conv?.pinned);
  const slaBreached = Boolean(conv?.slaBreached);
  const temp = (conv?.temperature as string) || parseConversationTemperature(conv?.labels as string[], contact?.customFields as Record<string, unknown> | null);
  const isArchived = currentStatus === "closed" || (conv?.labels as string[])?.includes("Archived");
  const isBlocked = Boolean(conv?.isBlocked);
  const isLead = Boolean(contact && contact.type !== "client");
  const isClient = Boolean(contact && contact.type === "client");

  return (
    <section className="flex-1 min-w-0 flex flex-col h-full min-h-0 bg-background relative">
      {/* 1. Header (Compact 56px single-row) */}
      <header className="h-14 shrink-0 px-4 border-b border-border bg-card flex items-center justify-between gap-3 shadow-2xs z-10">
        {/* Left: Contact Info */}
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {/* Mobile Back Button */}
          <button
            type="button"
            onClick={onBackToList}
            className="lg:hidden p-1.5 -ml-1 text-muted-foreground hover:text-foreground rounded-md hover:bg-muted"
            title="Back to inbox"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>

          {/* Avatar with Status indicator */}
          <div className="relative shrink-0">
            <div className="w-9 h-9 rounded-full bg-primary/10 text-primary font-bold text-xs flex items-center justify-center border border-primary/20">
              {getInitials(contactName)}
            </div>
            <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-card" />
          </div>

          {/* Name & Phone */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="font-semibold text-sm text-foreground truncate">{contactName}</h3>
              {temp && (
                <span
                  className={`text-[9.5px] px-1.5 py-0.2 rounded-md font-semibold border flex items-center gap-0.5 shrink-0 ${getTemperatureBadge(temp)}`}
                  title={`Lead Temperature: ${temp}`}
                >
                  <span>{getTemperatureIcon(temp)}</span>
                  <span>{temp}</span>
                </span>
              )}
              {isClient && (
                <span className="text-[9.5px] px-1.5 py-0.2 rounded-md font-medium border bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 shrink-0">
                  Client
                </span>
              )}
              {isLead && (
                <span className="text-[9.5px] px-1.5 py-0.2 rounded-md font-medium border bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800 shrink-0">
                  Lead
                </span>
              )}
              {isBlocked && (
                <span className="text-[9.5px] px-1.5 py-0.2 rounded-md font-medium border bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800 shrink-0">
                  Blocked
                </span>
              )}
              {isArchived && (
                <span className="text-[9.5px] px-1.5 py-0.2 rounded-md font-medium border bg-muted text-muted-foreground border-border shrink-0">
                  Archived
                </span>
              )}
              {isPinned && <span className="text-xs shrink-0" title="Pinned conversation">📌</span>}
              {slaBreached && (
                <span className="text-[10px] bg-destructive/15 text-destructive font-medium px-1.5 py-0.2 rounded-xs shrink-0">
                  SLA Breached
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground truncate">
              {phone && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(phone);
                    toast.success("Phone copied to clipboard");
                  }}
                  className="hover:text-primary transition-colors flex items-center gap-1"
                  title="Click to copy phone"
                >
                  <span>{phone}</span>
                </button>
              )}
              {company && <span>• {company}</span>}
            </div>
          </div>
        </div>

        {/* Right: Actions Toolbar (Compact & Single Row) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Status Dropdown */}
          <select
            value={currentStatus}
            onChange={(e) => void onStatusChange(e.target.value)}
            className={`text-xs font-medium h-8 py-0 px-2.5 rounded-lg border transition-colors cursor-pointer ${statusBadge(currentStatus)}`}
          >
            {STATUSES.map((s) => (
              <option key={s.key} value={s.key} className="bg-card text-foreground">
                {s.label}
              </option>
            ))}
          </select>

          {/* Agent Assignment Selector */}
          {canAssign && agents.length > 0 && (
            <select
              value={String(conv?.assignedToUserId || "")}
              onChange={(e) => void onAssignChange(e.target.value)}
              className="mm-input text-xs h-8 py-0 px-2 max-w-[130px] hidden sm:block bg-background"
            >
              <option value="">Unassigned</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name || a.email}
                </option>
              ))}
            </select>
          )}

          {/* Quick Pin Toggle */}
          <button
            type="button"
            onClick={onTogglePin}
            title={isPinned ? "Unpin conversation" : "Pin conversation (max 10)"}
            className={`p-1.5 rounded-lg text-xs transition-colors ${
              isPinned ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300" : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            {isPinned ? "⭐" : "☆"}
          </button>

          {/* Quick Follow-up Reminder */}
          <button
            type="button"
            onClick={onFollowUpTomorrow}
            title="Remind Tomorrow at 10:00 AM"
            className="p-1.5 rounded-lg text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors hidden sm:inline-flex"
          >
            ⏰
          </button>

          {/* More Actions Menu (...) */}
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMoreMenuOpen((v) => !v);
              }}
              className="p-1.5 rounded-lg text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors font-bold text-sm"
              title="More actions"
            >
              •••
            </button>

            {moreMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-full mt-1.5 w-56 bg-card border border-border rounded-xl shadow-xl p-1.5 space-y-0.5 z-50 text-xs animate-in fade-in duration-100 max-h-[85vh] overflow-y-auto"
              >
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Contact & Lead Actions
                </div>

                {/* Edit Contact Details */}
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onOpenEditContact();
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-md hover:bg-muted text-foreground flex items-center gap-2 font-medium"
                >
                  <span>✏️</span>
                  <span>Edit Contact Details</span>
                </button>

                {/* Save as Contact / Create Contact */}
                {!contact ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onOpenSaveContact();
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-md hover:bg-muted text-foreground flex items-center gap-2 font-medium"
                  >
                    <span>➕</span>
                    <span>Save as CRM Contact</span>
                  </button>
                ) : isLead ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      void onConvertLead();
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-md hover:bg-muted text-foreground flex items-center gap-2 font-medium text-emerald-600 dark:text-emerald-400"
                  >
                    <span>🔄</span>
                    <span>Convert Lead to Client</span>
                  </button>
                ) : null}

                {/* Mark as Read / Unread */}
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void onToggleReadState(Number(conv?.unreadCount || 0) <= 0);
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-md hover:bg-muted text-foreground flex items-center gap-2"
                >
                  <span>📩</span>
                  <span>{Number(conv?.unreadCount || 0) > 0 ? "Mark as Read" : "Mark as Unread"}</span>
                </button>

                <hr className="border-border my-1" />

                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Conversation Controls
                </div>

                {/* Archive / Unarchive */}
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void onArchiveConversation(!isArchived);
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-md hover:bg-muted text-foreground flex items-center gap-2"
                >
                  <span>📦</span>
                  <span>{isArchived ? "Unarchive Conversation" : "Archive Conversation"}</span>
                </button>

                {/* Clear Chat History */}
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onOpenClearHistory();
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-md hover:bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center gap-2"
                >
                  <span>🧹</span>
                  <span>Clear Chat History (CRM)</span>
                </button>

                {/* Block / Unblock Contact */}
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void onBlockContact(!isBlocked);
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-md hover:bg-destructive/10 text-destructive flex items-center gap-2"
                >
                  <span>🚫</span>
                  <span>{isBlocked ? "Unblock Contact" : "Block Contact"}</span>
                </button>

                {/* Mark as Spam / Block */}
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void onMarkSpam();
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-md hover:bg-destructive/10 text-destructive flex items-center gap-2"
                >
                  <span>⚠️</span>
                  <span>Report Spam & Block</span>
                </button>

                <hr className="border-border my-1" />

                {/* Snooze submenu */}
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Snooze & Reminder
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void onSnoozePreset("1h");
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-md hover:bg-muted text-foreground flex items-center justify-between"
                >
                  <span>Snooze for 1 hour</span>
                  <span className="text-muted-foreground text-[10px]">1h</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void onSnoozePreset("tomorrow");
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-md hover:bg-muted text-foreground flex items-center justify-between"
                >
                  <span>Snooze till tomorrow</span>
                  <span className="text-muted-foreground text-[10px]">9 AM</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onOpenCustomSnooze();
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-md hover:bg-muted text-foreground"
                >
                  Snooze custom date...
                </button>

                <hr className="border-border my-1" />

                {/* Labels select */}
                <div className="px-2 py-1 flex items-center justify-between text-muted-foreground">
                  <span>Add Label</span>
                  <select
                    className="text-[10px] bg-transparent text-primary hover:underline cursor-pointer border-none outline-none py-0"
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        void onAddLabel(e.target.value);
                        setMoreMenuOpen(false);
                      }
                    }}
                  >
                    <option value="" disabled>Select label</option>
                    {presetLabels.map((l) => (
                      <option key={l} value={l}>{l}</option>
                    ))}
                  </select>
                </div>

                {/* Export options */}
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Export
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void onExport("csv");
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-md hover:bg-muted text-foreground flex items-center justify-between"
                >
                  <span>Export to Excel/CSV</span>
                  <span className="text-[10px] text-muted-foreground">CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void onExport("pdf");
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-md hover:bg-muted text-foreground flex items-center justify-between"
                >
                  <span>Export to PDF</span>
                  <span className="text-[10px] text-muted-foreground">PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void onExport("txt");
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-md hover:bg-muted text-foreground flex items-center justify-between"
                >
                  <span>Export to Text</span>
                  <span className="text-[10px] text-muted-foreground">TXT</span>
                </button>

                <hr className="border-border my-1" />

                {canAssign && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onOpenMerge();
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-md hover:bg-muted text-foreground"
                  >
                    Merge conversation...
                  </button>
                )}

                {/* Destructive / Deletion Actions */}
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onOpenDeleteConversation();
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-md hover:bg-destructive/10 text-destructive flex items-center gap-2"
                >
                  <span>🗑️</span>
                  <span>Delete Conversation (CRM)</span>
                </button>

                {contact && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onOpenDeleteContact();
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-md hover:bg-destructive/10 text-destructive flex items-center gap-2 font-medium"
                  >
                    <span>⚠️</span>
                    <span>Delete Linked Contact</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Toggle Profile Sidebar Button */}
          <button
            type="button"
            onClick={onToggleRightPanel}
            title={rightPanelOpen ? "Collapse contact panel" : "Expand contact panel"}
            className={`p-1.5 rounded-lg text-xs transition-colors ${
              rightPanelOpen ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16m-7 6h7" />
            </svg>
          </button>
        </div>
      </header>

      {/* 24-Hour Customer Service Window Status Strip */}
      <div className={`px-4 py-2 border-b text-xs flex flex-wrap items-center justify-between gap-2.5 transition-colors ${
        isWindowActive
          ? "bg-emerald-50/70 border-emerald-200/80 text-emerald-900 dark:bg-emerald-950/20 dark:border-emerald-800/60 dark:text-emerald-200"
          : "bg-amber-50/80 border-amber-200 text-amber-900 dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-200"
      }`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${isWindowActive ? "bg-emerald-500 animate-pulse" : "bg-amber-500"}`} />
          <span className="font-semibold">
            {isWindowActive ? "24-Hour Customer Service Window Active" : "24-Hour Customer Service Window Expired"}
          </span>
          {lastInboundAt && (
            <span className="text-[11px] text-muted-foreground hidden md:inline truncate">
              · Customer replied {new Date(lastInboundAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, month: "short", day: "numeric" })}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isWindowActive && timeLeft && (
            <span className="font-mono text-[11px] font-semibold bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 rounded-md tabular-nums">
              ⏱️ {String(timeLeft.hours).padStart(2, "0")}h {String(timeLeft.minutes).padStart(2, "0")}m {String(timeLeft.seconds).padStart(2, "0")}s left
            </span>
          )}
          {onOpenSendTemplate && (
            <button
              type="button"
              onClick={onOpenSendTemplate}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md flex items-center gap-1 transition-all shadow-2xs ${
                isWindowActive
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : "bg-primary hover:bg-primary-hover text-primary-foreground"
              }`}
            >
              <span>✉️</span>
              <span>{isWindowActive ? "Use Template" : "Send Approved Meta Template"}</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Message Timeline Area */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3.5 bg-slate-50/50 dark:bg-zinc-950/40">
        {loadingThread ? (
          <div className="flex items-center justify-center py-12 text-muted-foreground text-xs">
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              <span>Loading messages...</span>
            </div>
          </div>
        ) : messages.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <p className="text-xs font-medium text-foreground mb-1">No messages in this conversation yet</p>
            <p className="text-[11px] text-muted-foreground">
              Send a reply below or wait for incoming messages.
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const isIn = m.direction === "inbound";
            const isNote = Boolean(m.isInternal);

            if (isNote) {
              return (
                <div key={m.id} className="flex justify-center my-2">
                  <div className="max-w-[85%] sm:max-w-[70%] bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-100 rounded-xl px-4 py-2.5 shadow-2xs space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase text-amber-700 dark:text-amber-300">
                      <span>🔒 Private Note • Team Only</span>
                      <span>
                        {new Date(m.createdAt).toLocaleTimeString("en-IN", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <div className="whitespace-pre-wrap break-words text-[13px] leading-relaxed">
                      {m.body}
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div key={m.id} className={`flex ${isIn ? "justify-start" : "justify-end"}`}>
                <div
                  className={`max-w-[85%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 shadow-2xs group relative transition-all ${
                    isIn
                      ? "bg-card border border-border/80 text-foreground rounded-tl-xs"
                      : "bg-emerald-600 dark:bg-emerald-700 text-white rounded-tr-xs"
                  }`}
                >
                  {/* Sender name for inbound if available */}
                  {isIn && m.senderName && (
                    <p className="text-[10px] font-semibold text-primary mb-0.5 truncate">{m.senderName}</p>
                  )}

                  {/* Message body */}
                  <div className="whitespace-pre-wrap break-words text-[13.5px] leading-relaxed select-text">
                    {m.body}
                  </div>

                  {/* Audio voice note transcription */}
                  {m.transcript && (
                    <div className="mt-1.5 text-xs text-muted-foreground border-t border-border/60 pt-1.5 italic">
                      🎙️ {m.transcript}
                    </div>
                  )}

                  {m.messageType === "audio" && !m.transcript && token && (
                    <button
                      type="button"
                      onClick={() => void onTranscribe(m.id)}
                      className="text-[11px] underline mt-1.5 block opacity-90 hover:opacity-100 font-medium"
                    >
                      🎙️ Transcribe voice note
                    </button>
                  )}

                  {/* Bottom Meta Row (Reactions, Time, Status) */}
                  <div
                    className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] ${
                      isIn ? "text-muted-foreground" : "text-emerald-100"
                    }`}
                  >
                    {/* Reactions display */}
                    {(m.reactions || []).length > 0 && (
                      <span className="mr-auto bg-black/10 dark:bg-white/10 px-1.5 py-0.2 rounded-full text-[10px]">
                        {(m.reactions || []).map((r) => r.emoji).join(" ")}
                      </span>
                    )}

                    {/* Reaction Toolbar on Hover */}
                    <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5 mr-1">
                      {REACTION_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => void onReact(m.id, em)}
                          className="hover:scale-125 transition-transform px-0.5"
                          title={`React with ${em}`}
                        >
                          {em}
                        </button>
                      ))}
                    </div>

                    {/* Time */}
                    <span>
                      {new Date(m.createdAt).toLocaleTimeString("en-IN", {
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: true,
                      })}
                    </span>

                    {/* Outbound delivery indicator */}
                    {!isIn && (
                      <span
                        className={
                          m.status === "read"
                            ? "text-sky-200 font-bold"
                            : m.status === "failed"
                            ? "text-destructive font-bold"
                            : "opacity-90 font-bold"
                        }
                        title={m.status}
                      >
                        {deliveryIcon(m.status)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}

        {/* Live typing indicator */}
        {typingAgents.length > 0 && (
          <div className="text-xs text-muted-foreground italic px-2 py-1 animate-pulse flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-primary animate-ping" />
            <span>{typingAgents.join(", ")} is typing a reply...</span>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* 3. Compact Collapsible AI Reply Suggestions */}
      {aiSuggestions.length > 0 && !noteMode && (
        <div className="shrink-0 border-t border-border/80 bg-card px-3.5 py-2 space-y-1.5 z-10">
          <div className="flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => setAiSuggestionsOpen((v) => !v)}
              className="text-[11px] font-semibold text-primary hover:underline flex items-center gap-1.5"
            >
              <span>✨ AI Reply Suggestions</span>
              <span className="text-[10px] text-muted-foreground">({aiSuggestions.length})</span>
              <span className="text-[10px]">{aiSuggestionsOpen ? "▲" : "▼"}</span>
            </button>
            {aiSuggestions.length > 2 && (
              <button
                type="button"
                onClick={() => setShowAllAi((v) => !v)}
                className="text-[10px] text-muted-foreground hover:text-foreground"
              >
                {showAllAi ? "Show fewer" : `View all (${aiSuggestions.length})`}
              </button>
            )}
          </div>

          {aiSuggestionsOpen && (
            <div className="flex flex-wrap gap-1.5">
              {(showAllAi ? aiSuggestions : aiSuggestions.slice(0, 2)).map((s, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setComposer(s);
                    textareaRef.current?.focus();
                  }}
                  className="text-left text-xs px-2.5 py-1.5 rounded-lg border border-border bg-muted/40 hover:bg-muted text-foreground transition-colors max-w-full truncate"
                  title="Click to insert into message composer"
                >
                  <span className="font-medium text-primary mr-1">↪</span>
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. Permanently Visible Message Composer */}
      <div className={`shrink-0 border-t border-border p-3 space-y-2 z-10 transition-colors ${
        noteMode ? "bg-amber-50/70 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800" : "bg-card"
      }`}>
        {/* Mode Toggle Toolbar */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1 bg-muted/60 p-0.5 rounded-lg">
            <button
              type="button"
              onClick={() => setNoteMode(false)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${
                !noteMode ? "bg-card text-foreground shadow-xs font-semibold" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              💬 WhatsApp Message
            </button>
            <button
              type="button"
              onClick={() => setNoteMode(true)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${
                noteMode
                  ? "bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100 shadow-xs font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              🔒 Private Note
            </button>
          </div>

          {noteMode && (
            <span className="text-[11px] text-amber-700 dark:text-amber-300 italic hidden sm:inline">
              Only internal team members will see this note.
            </span>
          )}
        </div>

        {/* Textarea & Send Input */}
        <div className="flex gap-2 items-end">
          <textarea
            ref={textareaRef}
            value={composer}
            disabled={!noteMode && !isWindowActive}
            onChange={(e) => setComposer(e.target.value)}
            rows={2}
            placeholder={
              noteMode
                ? "Write a private note for your team... (Press Enter to save)"
                : !isWindowActive
                  ? "24-Hour Customer Service Window expired. Free-form WhatsApp messages are blocked by Meta policy. Send an approved template instead or write a private note."
                  : "Type a WhatsApp reply... (Press Enter to send, Shift+Enter for new line)"
            }
            className={`mm-input flex-1 text-sm resize-none min-h-[48px] max-h-[140px] leading-relaxed p-2.5 bg-background focus:ring-1 focus:ring-primary ${
              !noteMode && !isWindowActive ? "opacity-60 cursor-not-allowed bg-muted/40" : ""
            }`}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                if (!noteMode && !isWindowActive) return;
                e.preventDefault();
                void onSend();
              }
            }}
          />

          {!noteMode && !isWindowActive && onOpenSendTemplate && (
            <button
              type="button"
              onClick={onOpenSendTemplate}
              className="h-10 px-3.5 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all shadow-xs shrink-0 bg-primary hover:bg-primary-hover text-primary-foreground"
              title="Send an approved Meta template to re-engage contact"
            >
              <span>✉️</span>
              <span>Send Template</span>
            </button>
          )}

          <button
            type="button"
            disabled={sending || (!noteMode && !isWindowActive) || !composer.trim()}
            onClick={() => void onSend()}
            title={!noteMode && !isWindowActive ? "Customer service window expired. Free-form messages blocked by Meta. Send an approved template instead." : undefined}
            className={`h-10 px-4 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all shadow-xs shrink-0 disabled:opacity-40 disabled:cursor-not-allowed ${
              noteMode
                ? "bg-amber-600 hover:bg-amber-700 text-white"
                : !isWindowActive
                  ? "bg-slate-400 text-white cursor-not-allowed"
                  : "bg-emerald-600 hover:bg-emerald-700 text-white"
            }`}
          >
            {sending ? (
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : noteMode ? (
              <>
                <span>Save Note</span>
                <span>🔒</span>
              </>
            ) : !isWindowActive ? (
              <span>Window Expired</span>
            ) : (
              <>
                <span>Send</span>
                <span>➤</span>
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
