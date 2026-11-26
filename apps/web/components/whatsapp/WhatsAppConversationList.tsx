"use client";

import { useMemo, useState } from "react";
import {
  Conv,
  STATUSES,
  statusBadge,
  formatTimeShort,
  getInitials,
  parseConversationTemperature,
  getTemperatureBadge,
  getTemperatureIcon,
} from "./whatsapp-types";

export function WhatsAppConversationList({
  conversations,
  selectedId,
  onSelectConversation,
  loading,
  search,
  setSearch,
  statusFilter,
  setStatusFilter,
  labelFilter,
  setLabelFilter,
  unreadOnly,
  setUnreadOnly,
  temperatureFilter,
  setTemperatureFilter,
  presetLabels,
  currentUserId,
  onRefresh,
  canAssign,
  onOpenBroadcast,
  onOpenAutomation,
  onToggleStats,
  showDash,
}: {
  conversations: Conv[];
  selectedId: string | null;
  onSelectConversation: (id: string) => void;
  loading: boolean;
  search: string;
  setSearch: (v: string) => void;
  statusFilter: string;
  setStatusFilter: (v: string) => void;
  labelFilter: string;
  setLabelFilter: (v: string) => void;
  unreadOnly: boolean;
  setUnreadOnly: (v: boolean) => void;
  temperatureFilter: string;
  setTemperatureFilter: (v: string) => void;
  presetLabels: string[];
  currentUserId?: string | null;
  onRefresh: () => void;
  canAssign: boolean;
  onOpenBroadcast: () => void;
  onOpenAutomation: () => void;
  onToggleStats: () => void;
  showDash: boolean;
}) {
  const [tabFilter, setTabFilter] = useState<"all" | "unread" | "mine">("all");
  const [sortBy, setSortBy] = useState<"latest" | "temperature" | "unread">("latest");
  const [showFilters, setShowFilters] = useState(false);

  // Client-side quick filtering by tab and temperature
  const filteredConversations = useMemo(() => {
    const list = conversations.filter((c) => {
      if (tabFilter === "unread" && c.unreadCount <= 0) return false;
      if (tabFilter === "mine" && currentUserId && c.assignedToUserId !== currentUserId) return false;
      
      const temp = c.temperature || parseConversationTemperature(c.labels);
      if (temperatureFilter === "HOT" && temp !== "HOT") return false;
      if (temperatureFilter === "WARM" && temp !== "WARM") return false;
      if (temperatureFilter === "COLD" && temp !== "COLD") return false;

      return true;
    });

    if (sortBy === "temperature") {
      const weight = (c: Conv) => {
        const t = c.temperature || parseConversationTemperature(c.labels);
        if (t === "HOT") return 3;
        if (t === "WARM") return 2;
        if (t === "COLD") return 1;
        return 0;
      };
      return [...list].sort((a, b) => {
        const wa = weight(a);
        const wb = weight(b);
        if (wb !== wa) return wb - wa;
        return (new Date(b.lastMessageAt || 0).getTime()) - (new Date(a.lastMessageAt || 0).getTime());
      });
    }

    if (sortBy === "unread") {
      return [...list].sort((a, b) => b.unreadCount - a.unreadCount);
    }

    return list;
  }, [conversations, tabFilter, temperatureFilter, sortBy, currentUserId]);

  const hasActiveFilters = Boolean(
    statusFilter || labelFilter || unreadOnly || search.trim() || temperatureFilter
  );

  return (
    <aside className="w-full lg:w-80 shrink-0 border-r border-border bg-card flex flex-col h-full min-h-0">
      {/* Sidebar Header */}
      <div className="px-3.5 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0 bg-card">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold text-sm tracking-tight text-foreground">Inbox</h2>
          <span className="text-[11px] font-semibold text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
            {conversations.length}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleStats}
            title={showDash ? "Hide live metrics" : "View live metrics"}
            className={`p-1.5 rounded-md text-xs transition-colors ${
              showDash ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
          </button>
          {canAssign && (
            <>
              <button
                type="button"
                onClick={onOpenBroadcast}
                title="Broadcast Campaign"
                className="p-1.5 rounded-md text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
                </svg>
              </button>
              <button
                type="button"
                onClick={onOpenAutomation}
                title="SLA & Auto-Assignment Rules"
                className="p-1.5 rounded-md text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onRefresh}
            title="Refresh inbox"
            className="p-1.5 rounded-md text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </button>
        </div>
      </div>

      {/* Search Input */}
      <div className="p-2.5 space-y-2 border-b border-border bg-card shrink-0">
        <div className="relative">
          <svg
            className="w-4 h-4 absolute left-2.5 top-2.5 text-muted-foreground pointer-events-none"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations..."
            className="mm-input w-full text-xs h-9 pl-8 pr-7 bg-muted/30 focus:bg-background"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2.5 top-2 text-muted-foreground hover:text-foreground text-xs"
            >
              ✕
            </button>
          )}
        </div>

        {/* Tab Pills: All / Unread / Mine */}
        <div className="flex items-center gap-1 bg-muted/50 p-0.5 rounded-lg text-xs">
          <button
            type="button"
            onClick={() => {
              setTabFilter("all");
              setUnreadOnly(false);
            }}
            className={`flex-1 py-1 px-2 rounded-md font-medium text-[11px] transition-all ${
              tabFilter === "all" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => {
              setTabFilter("unread");
              setUnreadOnly(true);
            }}
            className={`flex-1 py-1 px-2 rounded-md font-medium text-[11px] transition-all ${
              tabFilter === "unread" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Unread
          </button>
          <button
            type="button"
            onClick={() => setTabFilter("mine")}
            className={`flex-1 py-1 px-2 rounded-md font-medium text-[11px] transition-all ${
              tabFilter === "mine" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Assigned to me
          </button>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            title="Filter by status, temperature or label"
            className={`p-1 rounded-md text-xs transition-colors ${
              showFilters || statusFilter || labelFilter || temperatureFilter ? "text-primary bg-primary/10" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
            </svg>
          </button>
        </div>

        {/* Lead Temperature Filter Bar */}
        <div className="flex items-center gap-1 text-[10px]">
          <span className="text-muted-foreground/80 font-medium px-1">Temp:</span>
          <button
            type="button"
            onClick={() => setTemperatureFilter("")}
            className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
              !temperatureFilter ? "bg-primary/10 text-primary font-semibold" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setTemperatureFilter(temperatureFilter === "HOT" ? "" : "HOT")}
            className={`px-1.5 py-0.5 rounded-md font-medium transition-colors flex items-center gap-1 ${
              temperatureFilter === "HOT"
                ? "bg-red-500 text-white shadow-2xs font-semibold"
                : "text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
            }`}
            title="Filter HOT leads (urgent intent)"
          >
            <span>🔥</span>
            <span>Hot</span>
          </button>
          <button
            type="button"
            onClick={() => setTemperatureFilter(temperatureFilter === "WARM" ? "" : "WARM")}
            className={`px-1.5 py-0.5 rounded-md font-medium transition-colors flex items-center gap-1 ${
              temperatureFilter === "WARM"
                ? "bg-amber-500 text-white shadow-2xs font-semibold"
                : "text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30"
            }`}
            title="Filter WARM leads (needs follow-up)"
          >
            <span>⚡</span>
            <span>Warm</span>
          </button>
          <button
            type="button"
            onClick={() => setTemperatureFilter(temperatureFilter === "COLD" ? "" : "COLD")}
            className={`px-1.5 py-0.5 rounded-md font-medium transition-colors flex items-center gap-1 ${
              temperatureFilter === "COLD"
                ? "bg-blue-500 text-white shadow-2xs font-semibold"
                : "text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30"
            }`}
            title="Filter COLD leads"
          >
            <span>❄️</span>
            <span>Cold</span>
          </button>

          {/* Quick Sort Dropdown */}
          <div className="ml-auto flex items-center">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "latest" | "temperature" | "unread")}
              className="text-[10px] bg-transparent text-muted-foreground hover:text-foreground border-none outline-none cursor-pointer py-0 pr-1 text-right font-medium"
              title="Sort conversations"
            >
              <option value="latest">Latest</option>
              <option value="temperature">Hot first</option>
              <option value="unread">Unread</option>
            </select>
          </div>
        </div>

        {/* Expandable Advanced Filters */}
        {showFilters && (
          <div className="pt-1.5 space-y-1.5 animate-in slide-in-from-top-1 duration-150">
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="mm-input text-[11px] h-7 py-0 bg-background"
              >
                <option value="">All statuses</option>
                {STATUSES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
              <select
                value={labelFilter}
                onChange={(e) => setLabelFilter(e.target.value)}
                className="mm-input text-[11px] h-7 py-0 bg-background"
              >
                <option value="">All labels</option>
                {presetLabels.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter("");
                  setLabelFilter("");
                  setSearch("");
                  setUnreadOnly(false);
                  setTabFilter("all");
                }}
                className="text-[10px] text-muted-foreground hover:text-primary transition-colors underline"
              >
                Reset all filters
              </button>
            )}
          </div>
        )}
      </div>

      {/* Conversation Cards Scroll List */}
      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-border/40">
        {loading ? (
          <div className="p-3 space-y-2.5">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex gap-2.5 p-2 rounded-lg">
                <div className="mm-skeleton w-9 h-9 rounded-full shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="mm-skeleton h-3.5 w-3/4 rounded-sm" />
                  <div className="mm-skeleton h-2.5 w-full rounded-sm" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredConversations.length === 0 ? (
          <div className="p-6 text-center text-muted-foreground">
            <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center mx-auto mb-2 text-muted-foreground">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            </div>
            <p className="text-xs font-medium text-foreground">No conversations found</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {hasActiveFilters ? "Try adjusting your search or filters." : "Incoming WhatsApp messages will appear here."}
            </p>
          </div>
        ) : (
          filteredConversations.map((c) => {
            const isSelected = selectedId === c.id;
            const temp = c.temperature || parseConversationTemperature(c.labels);
            const hasCustomName = Boolean(c.contactName && c.contactName !== c.phone);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectConversation(c.id)}
                className={`w-full text-left p-3 transition-colors flex gap-2.5 cursor-pointer relative ${
                  isSelected
                    ? "bg-primary/5 dark:bg-primary/10 border-l-4 border-l-primary"
                    : "hover:bg-muted/40 border-l-4 border-l-transparent"
                }`}
              >
                {/* Contact Avatar */}
                <div className="relative shrink-0">
                  <div className="w-9 h-9 rounded-full bg-primary/10 text-primary font-semibold text-xs flex items-center justify-center border border-primary/20">
                    {getInitials(c.contactName || c.phone)}
                  </div>
                  {c.pinned && (
                    <span className="absolute -top-1 -right-1 text-[10px]" title="Pinned">
                      📌
                    </span>
                  )}
                  {c.slaBreached && (
                    <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-destructive rounded-full border-2 border-card" title="SLA Breached" />
                  )}
                </div>

                {/* Conversation Snippet */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1 mb-0.5">
                    <span className="font-semibold text-xs text-foreground truncate">
                      {c.contactName || c.phone}
                    </span>
                    <span className="text-[10px] text-muted-foreground whitespace-nowrap shrink-0">
                      {formatTimeShort(c.lastMessageAt)}
                    </span>
                  </div>

                  {hasCustomName && (
                    <p className="text-[10px] text-muted-foreground/80 truncate -mt-0.5 mb-1 font-mono">
                      {c.phone}
                    </p>
                  )}

                  <p className="text-[11px] text-muted-foreground truncate mb-1.5">
                    {c.lastMessageDirection === "outbound" && (
                      <span className="text-primary font-medium mr-1">You:</span>
                    )}
                    {c.lastMessagePreview || c.phone}
                  </p>

                  {/* Status, Temperature, Assignee and Badges */}
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1 overflow-hidden flex-wrap">
                      <span className={`text-[9px] px-1.5 py-0.2 rounded-md font-medium border ${statusBadge(c.status)}`}>
                        {c.status}
                      </span>
                      {temp && (
                        <span
                          className={`text-[9px] px-1.5 py-0.2 rounded-md font-semibold border flex items-center gap-0.5 ${getTemperatureBadge(temp)}`}
                          title={`Lead temperature: ${temp}`}
                        >
                          <span>{getTemperatureIcon(temp)}</span>
                          <span>{temp}</span>
                        </span>
                      )}
                      {c.assignedToName ? (
                        <span className="text-[9px] text-muted-foreground bg-muted/60 px-1 rounded-xs truncate max-w-[80px]">
                          {c.assignedToName}
                        </span>
                      ) : (
                        <span className="text-[9px] text-muted-foreground italic">
                          Unassigned
                        </span>
                      )}
                    </div>
                    {c.unreadCount > 0 && (
                      <span className="shrink-0 text-[10px] font-bold bg-primary text-primary-foreground rounded-full px-1.5 py-0.2 min-w-[1.25rem] text-center shadow-xs">
                        {c.unreadCount}
                      </span>
                    )}
                  </div>

                  {/* Labels chips */}
                  {(c.labels || []).filter(l => !l.includes("Hot Lead") && !l.includes("Warm Lead") && !l.includes("Cold Lead")).length > 0 && (
                    <div className="flex flex-wrap gap-0.5 mt-1">
                      {(c.labels || [])
                        .filter(l => !l.includes("Hot Lead") && !l.includes("Warm Lead") && !l.includes("Cold Lead"))
                        .slice(0, 2)
                        .map((l) => (
                          <span key={l} className="text-[8.5px] bg-muted text-muted-foreground px-1 py-0.2 rounded-xs">
                            {l}
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
