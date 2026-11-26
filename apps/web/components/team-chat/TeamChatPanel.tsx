"use client";
import React, { useEffect, useRef, useState, useMemo } from "react";
import { useAuth } from "@/lib/auth-context";
import { useTeamChat, ChatRequestError, type ChatMessage } from "./TeamChatProvider";

function IconMessageSquare({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}
function IconHash({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <line x1="4" y1="9" x2="20" y2="9" /><line x1="4" y1="15" x2="20" y2="15" /><line x1="10" y1="3" x2="8" y2="21" /><line x1="16" y1="3" x2="14" y2="21" />
    </svg>
  );
}
function IconUsers({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}
function IconSearch({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}
function IconPaperclip({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
    </svg>
  );
}
function IconSend({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" />
    </svg>
  );
}
function IconPlus({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}
function IconArrowLeft({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <line x1="19" y1="12" x2="5" y2="12" /><polyline points="12 19 5 12 12 5" />
    </svg>
  );
}
function IconInfo({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" />
    </svg>
  );
}
function IconDownload({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}
function IconFileText({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" />
    </svg>
  );
}
function IconCheckCheck({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <path d="M18 6 7 17l-5-5" /><path d="m22 10-7.5 7.5L13 16" />
    </svg>
  );
}
function IconGlobe({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" /><line x1="2" y1="12" x2="22" y2="12" /><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
    </svg>
  );
}
function IconX({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}
function IconLoader({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={`${className} animate-spin`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}

function formatBytes(bytes: number, decimals = 1) {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
}

function renderMessageContent(content: string, currentUserId?: string) {
  // Check for attachment pattern: [attachment:filename|size|mime|assetId](url)
  const attachmentMatch = content.match(/\[attachment:([^|]+)\|([^|]+)\|([^|]+)\|([a-zA-Z0-9_-]+)\]\(([^)]+)\)/);
  if (attachmentMatch) {
    const filename = attachmentMatch[1];
    const size = parseInt(attachmentMatch[2], 10) || 0;
    const mime = attachmentMatch[3];
    const url = attachmentMatch[5];
    const isImage = mime.startsWith("image/");

    return (
      <div className="space-y-2">
        {isImage ? (
          <div className="rounded-lg overflow-hidden border border-border/50 max-w-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={filename} className="w-full h-auto max-h-60 object-cover" />
            <div className="p-2 bg-background/80 flex items-center justify-between text-xs">
              <span className="truncate font-medium">{filename}</span>
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                download={filename}
                className="text-primary hover:underline flex items-center gap-1 shrink-0 ml-2"
              >
                <IconDownload className="w-3.5 h-3.5" />
                <span>{formatBytes(size)}</span>
              </a>
            </div>
          </div>
        ) : (
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            download={filename}
            className="flex items-center gap-3 p-2.5 rounded-lg border border-border/60 bg-background/50 hover:bg-muted/70 transition-colors max-w-sm"
          >
            <div className="w-9 h-9 rounded bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <IconFileText className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium truncate">{filename}</p>
              <p className="text-[10px] text-muted-foreground">{formatBytes(size)}</p>
            </div>
            <IconDownload className="w-4 h-4 text-muted-foreground shrink-0" />
          </a>
        )}
      </div>
    );
  }

  const mentionRegex = /@\[([^\]]+)\]\(([^)]+)\)/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = mentionRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      parts.push(content.slice(lastIndex, match.index));
    }
    const displayName = match[1];
    const mentionUserId = match[2];
    const isMe = currentUserId && mentionUserId === currentUserId;

    parts.push(
      <span
        key={match.index}
        className={`inline-flex items-center px-1.5 py-0.5 rounded text-xs mx-0.5 font-medium transition-colors ${
          isMe
            ? "bg-amber-400/20 text-amber-700 dark:text-amber-300 border border-amber-400/40 font-semibold"
            : "bg-primary/15 text-primary border border-primary/20 hover:bg-primary/25"
        }`}
        title={isMe ? "You were mentioned" : `@${displayName}`}
      >
        @{displayName}
      </span>
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < content.length) {
    parts.push(content.slice(lastIndex));
  }

  return parts;
}

export function TeamChatPanel({ compact = false }: { compact?: boolean }) {
  const c = useTeamChat();
  const { user } = useAuth();
  const [filterTab, setFilterTab] = useState<"all" | "direct" | "channels">("all");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [dialog, setDialog] = useState<"direct" | "group" | "channel" | "browse_channels" | "members" | null>(null);
  const [memberSearch, setMemberSearch] = useState("");
  const [members, setMembers] = useState<Array<{ id: string; name: string }>>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Message search modal state
  const [isSearchingMessages, setIsSearchingMessages] = useState(false);
  const [messageSearchQuery, setMessageSearchQuery] = useState("");
  const [messageSearchResults, setMessageSearchResults] = useState<
    Array<{
      id: string;
      conversationId: string;
      senderId: string | null;
      senderName: string;
      content: string;
      sequence: number;
      createdAt: string;
      conversationName: string | null;
      conversationKind: string;
    }>
  >([]);
  const [searchLoading, setSearchLoading] = useState(false);

  // Mention autocomplete state
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [mentionState, setMentionState] = useState<{ query: string; start: number; end: number } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [workspaceMembers, setWorkspaceMembers] = useState<Array<{ id: string; name: string }>>([]);

  const pending = useRef<{ id: string; content: string; conversation: string } | null>(null);
  const read = useRef({ id: "", sequence: 0 });
  const end = useRef<HTMLDivElement>(null);
  const id = c.selected;
  const last = c.history?.messages.at(-1)?.sequence || 0;
  const active = useRef(id);
  active.current = id;
  const { setViewing, read: markRead, request, uploadAttachment, searchMessages, joinChannel } = c;
  const historyVersion = c.history;
  const modal = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!dialog) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusable = () =>
      Array.from(
        modal.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]),input:not([disabled]),[tabindex="0"]'
        ) || []
      );
    const timer = setTimeout(() => focusable()[0]?.focus(), 0);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setDialog(null);
        return;
      }
      if (e.key !== "Tab") return;
      const nodes = focusable(),
        first = nodes[0],
        lastNode = nodes.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        lastNode?.focus();
      }
      if (!e.shiftKey && document.activeElement === lastNode) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, [dialog]);

  useEffect(() => {
    setViewing(true);
    return () => setViewing(false);
  }, [setViewing]);

  useEffect(() => {
    setDraft("");
    setError("");
    setMentionState(null);
    pending.current = null;
    read.current = { id: id || "", sequence: 0 };
  }, [id]);

  useEffect(() => {
    if (
      !id ||
      !last ||
      document.visibilityState !== "visible" ||
      read.current.id !== id ||
      read.current.sequence >= last
    )
      return;
    read.current.sequence = last;
    void markRead(last).catch(() => {
      if (read.current.id === id) read.current.sequence = 0;
    });
    end.current?.scrollIntoView({ block: "nearest" });
  }, [id, last, markRead, historyVersion]);

  useEffect(() => {
    if (!dialog || dialog === "browse_channels") return;
    let isActive = true;
    const timer = setTimeout(() => {
      void request<Array<{ id: string; name: string }>>(
        `/members?search=${encodeURIComponent(memberSearch)}`
      )
        .then(rows => {
          if (isActive) setMembers(rows);
        })
        .catch(e => {
          if (isActive) setError(e.message);
        });
    }, 250);
    return () => {
      isActive = false;
      clearTimeout(timer);
    };
  }, [dialog, memberSearch, request]);

  const eligibleCandidates = useMemo(() => {
    const list: Array<{ id: string; name: string; isParticipant: boolean }> = [];
    const seen = new Set<string>();
    if (user?.id) seen.add(user.id);

    if (c.history?.participants) {
      for (const p of c.history.participants) {
        if (p.active && !seen.has(p.id)) {
          seen.add(p.id);
          list.push({ id: p.id, name: p.name, isParticipant: true });
        }
      }
    }
    for (const m of workspaceMembers) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        list.push({ id: m.id, name: m.name, isParticipant: false });
      }
    }
    return list;
  }, [c.history?.participants, workspaceMembers, user?.id]);

  const filteredMentions = useMemo(() => {
    if (!mentionState) return [];
    const q = mentionState.query.toLowerCase();
    if (!q) return eligibleCandidates.slice(0, 8);
    return eligibleCandidates.filter(m => m.name.toLowerCase().includes(q)).slice(0, 8);
  }, [mentionState, eligibleCandidates]);

  useEffect(() => {
    if (!mentionState || !id) return;
    let activeQuery = true;
    const timer = setTimeout(() => {
      void request<Array<{ id: string; name: string }>>(
        `/members?search=${encodeURIComponent(mentionState.query)}`
      )
        .then(rows => {
          if (activeQuery) setWorkspaceMembers(rows);
        })
        .catch(() => {});
    }, 200);
    return () => {
      activeQuery = false;
      clearTimeout(timer);
    };
  }, [mentionState?.query, id, request]);

  const selectMention = (member: { id: string; name: string }) => {
    if (!mentionState) return;
    const before = draft.slice(0, mentionState.start);
    const after = draft.slice(mentionState.end);
    const mentionToken = `@[${member.name}](${member.id}) `;
    const newDraft = before + mentionToken + after;
    setDraft(newDraft);
    setMentionState(null);
    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        const newCursor = before.length + mentionToken.length;
        textareaRef.current.setSelectionRange(newCursor, newCursor);
      }
    }, 0);
  };

  const handleDraftChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setDraft(val);
    const cursor = e.target.selectionStart ?? val.length;
    const textBeforeCursor = val.slice(0, cursor);
    const atMatch = /(?:^|\s)@([^\s@]*)$/.exec(textBeforeCursor);
    if (atMatch) {
      const matchStart = textBeforeCursor.length - atMatch[1].length - 1;
      setMentionState({
        query: atMatch[1],
        start: matchStart,
        end: cursor,
      });
      setMentionIndex(0);
    } else {
      setMentionState(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionState && filteredMentions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setMentionIndex(i => (i + 1) % filteredMentions.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setMentionIndex(i => (i - 1 + filteredMentions.length) % filteredMentions.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        selectMention(filteredMentions[mentionIndex] || filteredMentions[0]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setMentionState(null);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  async function send() {
    if (!id || busy || !draft.trim()) return;
    setBusy(true);
    setError("");
    setMentionState(null);
    const item = pending.current || {
      id: crypto.randomUUID(),
      content: draft.trim(),
      conversation: id,
    };
    pending.current = item;
    try {
      await c.request(`/conversations/${encodeURIComponent(item.conversation)}/messages`, {
        content: item.content,
        clientMessageId: item.id,
      });
      if (active.current === item.conversation) {
        setDraft("");
        pending.current = null;
        await c.refresh();
      }
    } catch (e) {
      if (active.current === item.conversation) {
        if (e instanceof ChatRequestError && e.status && e.status < 500) pending.current = null;
        setError(
          (e instanceof Error ? e.message : "Send failed.") +
            (pending.current ? " Retry reuses the same message ID; do not send a duplicate." : "")
        );
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !id) return;
    if (file.size > 25 * 1024 * 1024) {
      setError("File exceeds 25 MB limit.");
      return;
    }
    setUploadingFile(true);
    setError("");
    try {
      await uploadAttachment(id, file);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload file.");
    } finally {
      setUploadingFile(false);
    }
  }

  async function handleSearchMessages() {
    if (!messageSearchQuery.trim()) return;
    setSearchLoading(true);
    try {
      const results = await searchMessages(messageSearchQuery.trim());
      setMessageSearchResults(results);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed.");
    } finally {
      setSearchLoading(false);
    }
  }

  async function create() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (dialog === "members") {
        await c.request(`/conversations/${id}/members`, { userIds: chosen });
        await c.refresh();
      } else {
        const isChan = dialog === "channel";
        const channelName = isChan && !name.startsWith("#") ? `# ${name.trim()}` : name.trim();
        const result = await c.request<{ id: string }>(
          dialog === "direct" ? "/direct" : "/groups",
          dialog === "direct"
            ? { userId: chosen[0] }
            : { name: channelName, description, userIds: chosen }
        );
        await c.refresh();
        c.select(result.id);
      }
      setDialog(null);
      setChosen([]);
      setName("");
      setDescription("");
      setMemberSearch("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to create conversation.");
    } finally {
      setBusy(false);
    }
  }

  if (!c.enabled) {
    return (
      <p className="p-6 text-sm text-muted-foreground">
        Team Chat is not available for this workspace or permission set.
      </p>
    );
  }

  const allConversations = c.overview.conversations;
  const filteredConversations = allConversations.filter(x => {
    if (filterTab === "direct" && x.kind !== "direct") return false;
    if (filterTab === "channels" && x.kind !== "group") return false;
    const searchTarget = `${x.name || x.peer || "Direct conversation"}`.toLowerCase();
    return searchTarget.includes(search.toLowerCase());
  });

  const selectedConv = allConversations.find(x => x.id === id);
  const title = c.history?.conversation.name || selectedConv?.peer || selectedConv?.name || "Conversation";

  return (
    <section
      aria-label="Team Chat"
      className={`flex min-h-0 overflow-hidden rounded-xl border border-border bg-card shadow-sm ${
        compact ? "h-full" : "h-[calc(100dvh-13rem)] min-h-[30rem]"
      }`}
    >
      {/* Sidebar */}
      <aside
        className={`${
          id ? (compact ? "hidden" : "hidden md:flex") : "flex"
        } ${compact ? "w-full" : "w-full md:w-80"} flex-col border-r border-border min-h-0 shrink-0 bg-muted/20`}
      >
        <div className="p-3.5 border-b border-border space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-sm flex items-center gap-1.5">
                <IconMessageSquare className="w-4 h-4 text-primary" />
                Team Chat
                {c.overview.unreadTotal > 0 && (
                  <span className="text-xs bg-primary text-primary-foreground font-medium rounded-full px-1.5 py-0.2">
                    {c.overview.unreadTotal}
                  </span>
                )}
              </h2>
              <p role="status" className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1">
                <span
                  className={`w-2 h-2 rounded-full ${
                    c.status === "live"
                      ? "bg-emerald-500 animate-pulse"
                      : c.status === "offline"
                      ? "bg-rose-500"
                      : "bg-amber-500"
                  }`}
                />
                {c.status === "live"
                  ? "Connected"
                  : c.status === "offline"
                  ? "Offline — reconnect to send"
                  : c.status === "denied"
                  ? "Access ended"
                  : c.status === "reconnecting"
                  ? "Reconnecting…"
                  : "Connecting…"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsSearchingMessages(true)}
              title="Search all messages"
              className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            >
              <IconSearch className="w-4 h-4" />
            </button>
          </div>

          {/* Tab Selector */}
          <div className="flex rounded-lg bg-muted/70 p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setFilterTab("all")}
              className={`flex-1 py-1 rounded-md transition-all ${
                filterTab === "all" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilterTab("direct")}
              className={`flex-1 py-1 rounded-md transition-all flex items-center justify-center gap-1 ${
                filterTab === "direct" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <IconUsers className="w-3 h-3" />
              Direct
            </button>
            <button
              type="button"
              onClick={() => setFilterTab("channels")}
              className={`flex-1 py-1 rounded-md transition-all flex items-center justify-center gap-1 ${
                filterTab === "channels" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <IconHash className="w-3 h-3" />
              Channels
            </button>
          </div>

          {/* Quick Search */}
          <div className="relative">
            <IconSearch className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
            <input
              id={compact ? "quick-chat-search" : "team-chat-search"}
              aria-label="Search conversations"
              className="w-full pl-8 pr-3 py-1.5 rounded-md border border-border bg-background text-xs placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search conversations…"
            />
          </div>

          {/* Action Buttons */}
          <div className="flex gap-2">
            {c.overview.canSend && (
              <button
                type="button"
                className="flex-1 rounded-md bg-primary text-primary-foreground text-xs font-medium py-1.5 px-2.5 flex items-center justify-center gap-1 hover:bg-primary/90 transition-colors shadow-xs"
                onClick={() => {
                  setDialog("direct");
                  setChosen([]);
                }}
              >
                <IconPlus className="w-3.5 h-3.5" />
                New message
              </button>
            )}
            {c.overview.canManage && (
              <button
                type="button"
                className="rounded-md border border-border bg-background hover:bg-muted text-xs font-medium py-1.5 px-2.5 flex items-center gap-1 transition-colors"
                onClick={() => {
                  setDialog("channel");
                  setChosen([]);
                }}
              >
                <IconHash className="w-3 h-3" />
                New channel
              </button>
            )}
            <button
              type="button"
              title="Browse workspace channels"
              className="rounded-md border border-border bg-background hover:bg-muted text-xs p-1.5 transition-colors"
              onClick={() => setDialog("browse_channels")}
            >
              <IconGlobe className="w-3.5 h-3.5 text-muted-foreground" />
            </button>
          </div>
        </div>

        {/* Conversation List */}
        <div className="flex-1 overflow-y-auto divide-y divide-border/50" aria-label="Conversations">
          {!filteredConversations.length ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              {search
                ? "No matching conversations found."
                : filterTab === "channels"
                ? "No channel conversations yet. Create #channel or browse channels."
                : "No conversations yet. Start a message with a teammate."}
            </div>
          ) : (
            filteredConversations.map(x => (
              <button
                type="button"
                key={x.id}
                onClick={() => c.select(x.id)}
                aria-current={id === x.id ? "true" : undefined}
                className={`w-full text-left p-3 transition-colors flex items-start gap-3 ${
                  id === x.id ? "bg-accent/80 font-medium" : "hover:bg-muted/60"
                }`}
              >
                <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0 font-semibold text-xs mt-0.5">
                  {x.kind === "group" ? (
                    <IconHash className="w-4 h-4 text-primary" />
                  ) : (
                    (x.peer || "U").slice(0, 2).toUpperCase()
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-xs font-semibold text-foreground">
                      {x.name || x.peer || "Direct conversation"}
                    </span>
                    {x.unread > 0 && (
                      <span
                        aria-label={`${x.unread} unread messages`}
                        className="rounded-full bg-primary text-primary-foreground px-1.5 py-0.2 text-[10px] font-bold"
                      >
                        {x.unread}
                      </span>
                    )}
                  </div>
                  <span className="block truncate text-[11px] text-muted-foreground mt-0.5">
                    {x.preview || "No messages yet"}
                  </span>
                </div>
              </button>
            ))
          )}
        </div>

        {c.error && (
          <div role="alert" className="p-2.5 text-xs text-destructive bg-destructive/10 border-t border-destructive/20 flex items-center justify-between">
            <span className="truncate">{c.error}</span>
            <button type="button" onClick={() => void c.refresh()} className="underline text-xs shrink-0 ml-2">
              Retry
            </button>
          </div>
        )}
        <div className="p-2 border-t border-border/40 text-[10px] text-muted-foreground text-center">
          Enterprise Team Messaging · Encrypted & Isolated
        </div>
      </aside>

      {/* Main Chat Area */}
      <div className={`${id ? "flex" : compact ? "hidden" : "hidden md:flex"} flex-col flex-1 min-w-0 min-h-0 bg-background`}>
        {!id ? (
          <div className="m-auto p-8 text-center max-w-sm space-y-3">
            <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
              <IconMessageSquare className="w-6 h-6" />
            </div>
            <h3 className="font-semibold text-foreground text-base">Keep your team in sync</h3>
            <p className="text-xs text-muted-foreground">
              Choose a conversation from the sidebar or start a new message with a colleague.
            </p>
            <div className="flex justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setDialog("direct");
                  setChosen([]);
                }}
                className="text-xs bg-primary text-primary-foreground font-medium px-3 py-1.5 rounded-md hover:bg-primary/90"
              >
                Send direct message
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Header */}
            <header className="flex items-center justify-between p-3 border-b border-border bg-card">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => c.select(null)}
                  aria-label="Back to conversations"
                  className="rounded p-1 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                >
                  <IconArrowLeft className="w-4 h-4" />
                </button>
                <div className="w-7 h-7 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0 font-semibold text-xs">
                  {selectedConv?.kind === "group" ? (
                    <IconHash className="w-3.5 h-3.5 text-primary" />
                  ) : (
                    title.slice(0, 2).toUpperCase()
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold text-xs text-foreground truncate">{title}</h3>
                  <p className="text-[10px] text-muted-foreground truncate">
                    {c.history?.conversation.description ||
                      (selectedConv?.kind === "group"
                        ? `${c.history?.participants.length || 0} participants`
                        : "Direct conversation")}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDetails(v => !v)}
                  aria-expanded={details}
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground py-1 px-2 rounded-md hover:bg-muted transition-colors border border-border/50"
                >
                  <IconInfo className="w-3.5 h-3.5" />
                  <span>Details</span>
                </button>
              </div>
            </header>

            {/* Conversation Details Drawer */}
            {details && (
              <div className="border-b border-border bg-muted/30 p-3 max-h-48 overflow-y-auto text-xs space-y-2">
                <div className="flex justify-between items-start">
                  <p className="font-medium text-foreground">
                    {c.history?.conversation.description || "Internal workspace discussion."}
                  </p>
                  <button type="button" onClick={() => setDetails(false)} className="text-muted-foreground hover:text-foreground">
                    <IconX className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div>
                  <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Participants ({c.history?.participants.length || 0})
                  </span>
                  <ul className="mt-1.5 space-y-1">
                    {c.history?.participants.map(p => (
                      <li key={p.id} className="flex items-center gap-2">
                        <span className={`w-1.5 h-1.5 rounded-full ${p.active ? "bg-emerald-500" : "bg-muted-foreground"}`} />
                        <span>{p.name}</span>
                        {!p.active && <span className="text-[10px] text-muted-foreground">(inactive)</span>}
                      </li>
                    ))}
                  </ul>
                </div>
                {c.history?.conversation.kind === "group" && c.overview.canManage && (
                  <button
                    type="button"
                    className="mt-2 text-xs text-primary font-medium underline flex items-center gap-1"
                    onClick={() => {
                      setDialog("members");
                      setChosen([]);
                    }}
                  >
                    <IconPlus className="w-3 h-3" /> Add participants
                  </button>
                )}
              </div>
            )}

            {/* Message Feed */}
            <div
              className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3.5 bg-background"
              role="log"
              aria-label="Messages"
              aria-live="polite"
            >
              {c.history?.nextBefore && (
                <button
                  type="button"
                  className="block mx-auto text-xs text-primary hover:underline font-medium py-1 px-3 rounded-full border border-primary/20 bg-primary/5 transition-colors"
                  onClick={() => void c.older().catch(e => setError(e.message))}
                >
                  Load older messages
                </button>
              )}
              {c.loading ? (
                <div role="status" className="flex items-center justify-center p-8 text-xs text-muted-foreground gap-2">
                  <IconLoader className="w-4 h-4 animate-spin text-primary" />
                  <span>Loading messages…</span>
                </div>
              ) : !c.history?.messages.length ? (
                <div className="text-center p-12 text-xs text-muted-foreground">
                  No messages yet. Say hello to your teammate.
                </div>
              ) : (
                c.history.messages.map((m: ChatMessage) => {
                  const isMe = m.senderId === user?.id;
                  return (
                    <article
                      key={m.id}
                      className={`max-w-[85%] sm:max-w-[75%] w-fit rounded-xl p-3 shadow-xs ${
                        isMe
                          ? "ml-auto bg-primary text-primary-foreground rounded-tr-none"
                          : "bg-muted/80 text-foreground rounded-tl-none border border-border/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 text-[11px] font-semibold mb-1 opacity-90">
                        <span>{m.senderId ? m.senderName : "Deleted member"}</span>
                        <span className="text-[10px] font-normal opacity-70">
                          {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </div>
                      <div className="whitespace-pre-wrap break-words text-xs leading-relaxed">
                        {renderMessageContent(m.content, user?.id)}
                        {/* {m.content} */}
                      </div>
                      <div className="flex items-center justify-end gap-1 mt-1 opacity-70 text-[9px]">
                        <time dateTime={m.createdAt}>{new Date(m.createdAt).toLocaleDateString()}</time>
                        {isMe && <IconCheckCheck className="w-3 h-3 text-primary-foreground" />}
                      </div>
                    </article>
                  );
                })
              )}
              <div ref={end} />
            </div>

            {(error || c.error) && (
              <p role="alert" className="px-3 py-1.5 text-xs text-destructive bg-destructive/10 border-t border-destructive/20">
                {error || c.error}
              </p>
            )}

            {/* Input Bar */}
            <form
              onSubmit={e => {
                e.preventDefault();
                void send();
              }}
              className="relative flex items-end gap-2 border-t border-border p-3 bg-card"
            >
              {/* Mention Autocomplete Listbox */}
              {mentionState && (
                <div
                  role="listbox"
                  aria-label="Eligible team members to mention"
                  className="absolute bottom-full left-3 mb-2 w-72 max-h-56 overflow-y-auto rounded-lg border border-border bg-popover text-popover-foreground shadow-lg z-50 p-1 divide-y divide-border/40"
                >
                  <div className="px-2 py-1 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Mention member {filteredMentions.length ? `(${filteredMentions.length})` : ""}
                  </div>
                  {!filteredMentions.length ? (
                    <div className="p-3 text-xs text-muted-foreground text-center">
                      No matching members found
                    </div>
                  ) : (
                    filteredMentions.map((m, idx) => (
                      <button
                        key={m.id}
                        type="button"
                        role="option"
                        aria-selected={idx === mentionIndex}
                        onMouseDown={e => {
                          e.preventDefault();
                          selectMention(m);
                        }}
                        onMouseEnter={() => setMentionIndex(idx)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-md flex items-center gap-2.5 text-xs transition-colors ${
                          idx === mentionIndex ? "bg-accent text-accent-foreground font-medium" : "hover:bg-muted"
                        }`}
                      >
                        <span className="w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[10px] font-semibold shrink-0">
                          {m.name.slice(0, 2).toUpperCase()}
                        </span>
                        <span className="truncate flex-1">{m.name}</span>
                        {m.isParticipant && (
                          <span className="text-[10px] text-muted-foreground shrink-0">In chat</span>
                        )}
                      </button>
                    ))
                  )}
                </div>
              )}

              {/* Hidden file input for attachment upload */}
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={handleFileUpload}
                accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,text/plain"
              />

              <button
                type="button"
                title="Attach file (up to 25 MB)"
                disabled={busy || uploadingFile || !c.overview.canSend}
                onClick={() => fileInputRef.current?.click()}
                className="p-2.5 rounded-lg border border-border/70 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50 shrink-0"
              >
                {uploadingFile ? (
                  <IconLoader className="w-4 h-4 animate-spin text-primary" />
                ) : (
                  <IconPaperclip className="w-4 h-4" />
                )}
              </button>

              <textarea
                ref={textareaRef}
                aria-label="Message"
                maxLength={4000}
                value={draft}
                disabled={busy || !!pending.current || !c.overview.canSend}
                onChange={handleDraftChange}
                onKeyDown={handleKeyDown}
                rows={2}
                className="resize-none min-w-0 flex-1 border border-border bg-background text-foreground rounded-lg p-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary leading-normal"
                placeholder="Write a message… (type @ to mention a teammate)"
              />

              <button
                type="submit"
                disabled={
                  busy ||
                  !draft.trim() ||
                  c.status === "offline" ||
                  c.status === "denied" ||
                  !c.overview.canSend
                }
                className="rounded-lg bg-primary text-primary-foreground px-4 py-2.5 text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5 shrink-0 hover:bg-primary/90 transition-colors shadow-xs"
              >
                {busy ? (
                  <IconLoader className="w-4 h-4 animate-spin" />
                ) : (
                  <IconSend className="w-3.5 h-3.5" />
                )}
                <span>{busy ? "Sending…" : pending.current ? "Retry" : "Send"}</span>
              </button>
            </form>
          </>
        )}
      </div>

      {/* Global Message Search Modal */}
      {isSearchingMessages && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Search Messages"
          className="fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-xl bg-card border border-border p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <IconSearch className="w-4 h-4 text-primary" />
                Search Messages Across Workspace
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsSearchingMessages(false);
                  setMessageSearchResults([]);
                  setMessageSearchQuery("");
                }}
                className="text-muted-foreground hover:text-foreground"
              >
                <IconX className="w-4 h-4" />
              </button>
            </div>
            <div className="flex gap-2">
              <input
                className="flex-1 rounded-md border border-border bg-background px-3 py-2 text-xs focus:ring-1 focus:ring-primary focus:outline-none"
                placeholder="Type keyword or phrase to search…"
                value={messageSearchQuery}
                onChange={e => setMessageSearchQuery(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleSearchMessages();
                  }
                }}
              />
              <button
                type="button"
                onClick={handleSearchMessages}
                disabled={searchLoading || !messageSearchQuery.trim()}
                className="rounded-md bg-primary text-primary-foreground text-xs font-medium px-3.5 py-2 hover:bg-primary/90 disabled:opacity-50"
              >
                {searchLoading ? "Searching…" : "Search"}
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto divide-y divide-border/40">
              {searchLoading ? (
                <div className="p-4 text-center text-xs text-muted-foreground">Searching messages…</div>
              ) : !messageSearchResults.length ? (
                <div className="p-4 text-center text-xs text-muted-foreground">
                  {messageSearchQuery ? "No messages found matching your query." : "Search team conversation history."}
                </div>
              ) : (
                messageSearchResults.map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      c.select(m.conversationId);
                      setIsSearchingMessages(false);
                    }}
                    className="w-full text-left p-2.5 hover:bg-muted/70 transition-colors space-y-1"
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-primary">
                      <span>{m.conversationName || "Direct conversation"}</span>
                      <span className="text-[10px] text-muted-foreground font-normal">
                        {new Date(m.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-xs text-foreground line-clamp-2">{m.content}</p>
                    <span className="text-[10px] text-muted-foreground font-medium">From: {m.senderName}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dialog for Direct, Channel, Add Members, Browse Channels */}
      {dialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            dialog === "direct"
              ? "New message"
              : dialog === "channel"
              ? "Create channel"
              : dialog === "group"
              ? "Create group"
              : dialog === "browse_channels"
              ? "Browse workspace channels"
              : "Add participants"
          }
          className="fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4"
        >
          <div
            ref={modal}
            className="w-full max-w-md max-h-[85dvh] overflow-auto rounded-xl bg-card border border-border p-5 space-y-3.5 shadow-xl"
          >
            <h3 className="font-semibold text-sm">
              {dialog === "direct"
                ? "New message"
                : dialog === "channel"
                ? "Create channel"
                : dialog === "group"
                ? "Create group"
                : dialog === "browse_channels"
                ? "Browse workspace channels"
                : "Add participants"}
            </h3>

            {dialog === "browse_channels" ? (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground">
                  Available channels in this business workspace:
                </p>
                <div className="max-h-60 overflow-y-auto divide-y divide-border/50 border rounded-lg p-1">
                  {!c.channels.length ? (
                    <p className="p-4 text-center text-xs text-muted-foreground">
                      No channels created yet in this workspace.
                    </p>
                  ) : (
                    c.channels.map(ch => (
                      <div key={ch.id} className="p-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate flex items-center gap-1">
                            <IconHash className="w-3.5 h-3.5 text-primary" />
                            {ch.name}
                          </p>
                          <p className="text-[10px] text-muted-foreground truncate">
                            {ch.description || `${ch.participantCount} members`}
                          </p>
                        </div>
                        {ch.isJoined ? (
                          <button
                            type="button"
                            onClick={() => {
                              c.select(ch.id);
                              setDialog(null);
                            }}
                            className="rounded text-xs bg-muted hover:bg-accent font-medium px-2.5 py-1"
                          >
                            Open
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              await joinChannel(ch.id);
                              setDialog(null);
                            }}
                            className="rounded text-xs bg-primary text-primary-foreground font-medium px-2.5 py-1 hover:bg-primary/90"
                          >
                            Join
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setDialog(null)}
                    className="text-xs font-medium px-3 py-1.5 rounded-md hover:bg-muted"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : (
              <>
                {(dialog === "channel" || dialog === "group") && (
                  <>
                    <label className="block text-xs font-medium">
                      {dialog === "channel" ? "Channel name" : "Group name"}
                      <input
                        value={name}
                        maxLength={100}
                        placeholder={dialog === "channel" ? "# announcements" : "Sales Team"}
                        onChange={e => setName(e.target.value)}
                        className="block w-full mt-1 border border-border rounded-md p-2 text-xs bg-background focus:ring-1 focus:ring-primary focus:outline-none"
                      />
                    </label>
                    <label className="block text-xs font-medium">
                      Description (optional)
                      <input
                        value={description}
                        maxLength={500}
                        placeholder="Purpose of this channel"
                        onChange={e => setDescription(e.target.value)}
                        className="block w-full mt-1 border border-border rounded-md p-2 text-xs bg-background focus:ring-1 focus:ring-primary focus:outline-none"
                      />
                    </label>
                  </>
                )}

                <label className="block text-xs font-medium">
                  {dialog === "direct" ? "Select teammate" : "Invite participants"}
                  <input
                    value={memberSearch}
                    onChange={e => setMemberSearch(e.target.value)}
                    maxLength={80}
                    placeholder="Search teammates by name or email…"
                    className="block w-full mt-1 border border-border rounded-md p-2 text-xs bg-background focus:ring-1 focus:ring-primary focus:outline-none"
                  />
                </label>

                <div className="max-h-48 overflow-y-auto border border-border rounded-lg p-2 divide-y divide-border/30">
                  {members.length ? (
                    members.map(m => (
                      <label key={m.id} className="flex items-center gap-2.5 p-2 text-xs hover:bg-muted/50 rounded cursor-pointer">
                        <input
                          type={dialog === "direct" ? "radio" : "checkbox"}
                          name="chat-members"
                          checked={chosen.includes(m.id)}
                          onChange={() =>
                            setChosen(prev =>
                              dialog === "direct"
                                ? [m.id]
                                : prev.includes(m.id)
                                ? prev.filter(x => x !== m.id)
                                : [...prev, m.id]
                            )
                          }
                          className="rounded text-primary"
                        />
                        <span className="font-medium text-foreground">{m.name}</span>
                      </label>
                    ))
                  ) : (
                    <p className="text-xs text-muted-foreground p-3 text-center">
                      No eligible teammates found in this workspace.
                    </p>
                  )}
                </div>

                {dialog !== "direct" && (
                  <p className="text-[10px] text-muted-foreground">
                    Invited participants can view and reply to messages. Up to 50 participants.
                  </p>
                )}

                {error && <p role="alert" className="text-xs text-destructive">{error}</p>}

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setDialog(null)}
                    className="px-3 py-1.5 text-xs font-medium rounded-md hover:bg-muted transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy || !chosen.length || ((dialog === "channel" || dialog === "group") && !name.trim())}
                    onClick={() => void create()}
                    className="rounded-md bg-primary text-primary-foreground font-medium text-xs px-3.5 py-1.5 disabled:opacity-50 hover:bg-primary/90 transition-colors shadow-xs"
                  >
                    {busy ? "Working…" : dialog === "members" ? "Add" : "Continue"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
