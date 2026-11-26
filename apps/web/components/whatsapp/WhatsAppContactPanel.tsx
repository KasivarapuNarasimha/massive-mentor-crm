"use client";

import { useBusinessCurrency } from "@/lib/use-business-currency";
import {
  getInitials,
  parseConversationTemperature,
  getTemperatureBadge,
  getTemperatureIcon,
} from "./whatsapp-types";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useState } from "react";

export function WhatsAppContactPanel({
  token,
  selectedId,
  contact,
  conv,
  rightTab,
  setRightTab,
  mediaData,
  timeline,
  aiSummary,
  setAiSummary,
  onClose,
  presetLabels,
  onAddLabel,
  onOpenEditContact,
  onOpenSaveContact,
  onConvertLead,
  onTemperatureChange,
  onArchive,
  agents,
  onAssignChange,
  canAssign,
}: {
  token: string | null;
  selectedId: string | null;
  contact: Record<string, unknown> | null;
  conv: Record<string, unknown> | null;
  rightTab: "profile" | "media" | "timeline" | "summary";
  setRightTab: (v: "profile" | "media" | "timeline" | "summary") => void;
  mediaData: Record<string, unknown> | null;
  timeline: Array<Record<string, unknown>>;
  aiSummary: Record<string, unknown> | null;
  setAiSummary: (v: Record<string, unknown> | null) => void;
  onClose: () => void;
  presetLabels: string[];
  onAddLabel: (label: string) => Promise<void>;
  onOpenEditContact: () => void;
  onOpenSaveContact: () => void;
  onConvertLead: () => Promise<void>;
  onTemperatureChange: (temp: "HOT" | "WARM" | "COLD") => Promise<void>;
  onArchive: () => Promise<void>;
  agents: Array<{ id: string; name?: string; email?: string }>;
  onAssignChange: (agentId: string) => Promise<void>;
  canAssign: boolean;
}) {
  const { money } = useBusinessCurrency();
  const [summarizing, setSummarizing] = useState(false);
  const [applyingAiTemp, setApplyingAiTemp] = useState(false);

  const contactName = String(contact?.name || conv?.contactName || "Unknown Contact");
  const phone = String(contact?.phone || conv?.phone || "");
  const email = String(contact?.email || "");
  const company = String(contact?.company || conv?.company || "");
  const dealValue = contact?.dealValue != null ? Number(contact.dealValue) : null;
  const leadScore = contact?.aiScore != null ? Number(contact.aiScore) : null;
  const labels = Array.isArray(conv?.labels) ? (conv.labels as string[]) : [];
  const currentTemp =
    (conv?.temperature as "HOT" | "WARM" | "COLD" | null) ||
    parseConversationTemperature(labels, contact?.customFields as Record<string, unknown> | null);
  const isLead = Boolean(contact && contact.type !== "client");
  const isClient = Boolean(contact && contact.type === "client");
  const isArchived = conv?.status === "closed" || labels.includes("Archived");
  const aiTempRec = aiSummary?.temperatureRecommendation as "HOT" | "WARM" | "COLD" | undefined;
  const aiTempReason = aiSummary?.temperatureReason as string | undefined;

  const handleApplyAiRecommendation = async () => {
    if (!aiTempRec) return;
    setApplyingAiTemp(true);
    try {
      await onTemperatureChange(aiTempRec);
      toast.success(`Applied AI recommendation: ${aiTempRec}`);
    } catch {
      toast.error("Failed to apply recommendation");
    } finally {
      setApplyingAiTemp(false);
    }
  };

  return (
    <aside className="w-full lg:w-80 shrink-0 border-l border-border bg-card flex flex-col h-full min-h-0">
      {/* Panel C Header */}
      <div className="px-4 py-3 border-b border-border flex items-center justify-between shrink-0 bg-card">
        <h3 className="font-semibold text-xs tracking-tight text-foreground uppercase">Contact Info</h3>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted text-xs transition-colors"
          title="Collapse contact panel"
        >
          ✕
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-border text-xs shrink-0 bg-muted/30">
        {(
          [
            ["profile", "Profile"],
            ["media", "Media"],
            ["timeline", "Timeline"],
            ["summary", "AI Summary"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setRightTab(k)}
            className={`flex-1 py-2 px-1 text-center font-medium text-[11px] transition-colors border-b-2 ${
              rightTab === k
                ? "border-primary text-primary bg-card"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 text-xs space-y-4">
        {rightTab === "profile" && (
          <div className="space-y-4">
            {/* Contact Hero Card */}
            <div className="pb-3 border-b border-border space-y-2">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-primary/10 text-primary font-bold text-sm flex items-center justify-center border border-primary/20 shrink-0">
                  {getInitials(contactName)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h4 className="font-semibold text-sm text-foreground truncate">{contactName}</h4>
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
                  </div>
                  {phone && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(phone);
                        toast.success("Phone number copied to clipboard");
                      }}
                      className="text-xs text-muted-foreground hover:text-primary transition-colors flex items-center gap-1 mt-0.5 truncate font-mono"
                      title="Click to copy"
                    >
                      <span>{phone}</span>
                      <span className="text-[10px] text-muted-foreground/60">📋</span>
                    </button>
                  )}
                  {company && <p className="text-[11px] text-muted-foreground truncate">{company}</p>}
                </div>
              </div>

              {/* Quick Action Buttons */}
              <div className="flex items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={onOpenEditContact}
                  className="mm-btn mm-btn-secondary flex-1 h-7 text-[11px] font-medium flex items-center justify-center gap-1 py-0 px-2"
                >
                  <span>✏️</span>
                  <span>Edit</span>
                </button>
                {!contact ? (
                  <button
                    type="button"
                    onClick={onOpenSaveContact}
                    className="mm-btn mm-btn-primary flex-1 h-7 text-[11px] font-medium flex items-center justify-center gap-1 py-0 px-2"
                  >
                    <span>➕</span>
                    <span>Save Contact</span>
                  </button>
                ) : isLead ? (
                  <button
                    type="button"
                    onClick={() => void onConvertLead()}
                    className="mm-btn mm-btn-secondary flex-1 h-7 text-[11px] font-medium flex items-center justify-center gap-1 py-0 px-2 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                  >
                    <span>🔄</span>
                    <span>Convert</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => void onArchive()}
                  className="mm-btn mm-btn-secondary h-7 text-[11px] font-medium px-2 py-0"
                  title={isArchived ? "Unarchive conversation" : "Archive conversation"}
                >
                  <span>📦</span>
                </button>
              </div>
            </div>

            {/* Lead Temperature Classification (HOT / WARM / COLD) */}
            <div className="bg-muted/30 border border-border/80 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                  <span>Lead Temperature</span>
                </span>
                {currentTemp && (
                  <span
                    className={`text-[9.5px] px-2 py-0.5 rounded-md font-bold border flex items-center gap-1 ${getTemperatureBadge(currentTemp)}`}
                  >
                    <span>{getTemperatureIcon(currentTemp)}</span>
                    <span>{currentTemp}</span>
                  </span>
                )}
              </div>

              {/* Interactive One-Click Temperature Selectors */}
              <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => void onTemperatureChange("HOT")}
                  className={`py-1.5 px-1 rounded-lg text-xs font-semibold border flex flex-col items-center justify-center gap-0.5 transition-all ${
                    currentTemp === "HOT"
                      ? "bg-red-500 text-white border-red-600 shadow-xs"
                      : "bg-card border-border text-foreground hover:bg-red-50 dark:hover:bg-red-950/30 hover:border-red-300"
                  }`}
                  title="HOT: Strong buying intent, urgent requirement, ready for demo or purchase"
                >
                  <span className="text-sm">🔥</span>
                  <span className="text-[10px]">HOT</span>
                </button>

                <button
                  type="button"
                  onClick={() => void onTemperatureChange("WARM")}
                  className={`py-1.5 px-1 rounded-lg text-xs font-semibold border flex flex-col items-center justify-center gap-0.5 transition-all ${
                    currentTemp === "WARM"
                      ? "bg-amber-500 text-white border-amber-600 shadow-xs"
                      : "bg-card border-border text-foreground hover:bg-amber-50 dark:hover:bg-amber-950/30 hover:border-amber-300"
                  }`}
                  title="WARM: Interested, comparing solutions, needs follow-up or additional info"
                >
                  <span className="text-sm">⚡</span>
                  <span className="text-[10px]">WARM</span>
                </button>

                <button
                  type="button"
                  onClick={() => void onTemperatureChange("COLD")}
                  className={`py-1.5 px-1 rounded-lg text-xs font-semibold border flex flex-col items-center justify-center gap-0.5 transition-all ${
                    currentTemp === "COLD"
                      ? "bg-blue-500 text-white border-blue-600 shadow-xs"
                      : "bg-card border-border text-foreground hover:bg-blue-50 dark:hover:bg-blue-950/30 hover:border-blue-300"
                  }`}
                  title="COLD: Low engagement, not currently interested, long-term prospect"
                >
                  <span className="text-sm">❄️</span>
                  <span className="text-[10px]">COLD</span>
                </button>
              </div>

              {/* AI Lead Temperature Recommendation Banner */}
              {aiTempRec && aiTempRec !== currentTemp && (
                <div className="mt-2 p-2 bg-primary/5 border border-primary/20 rounded-lg space-y-1.5">
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="font-semibold text-primary flex items-center gap-1">
                      <span>✨ AI Suggestion:</span>
                      <span className="font-bold">{getTemperatureIcon(aiTempRec)} {aiTempRec}</span>
                    </span>
                    <button
                      type="button"
                      disabled={applyingAiTemp}
                      onClick={() => void handleApplyAiRecommendation()}
                      className="text-[10px] bg-primary text-primary-foreground font-semibold px-2 py-0.5 rounded hover:bg-primary/90 transition-colors shadow-2xs"
                    >
                      {applyingAiTemp ? "Applying..." : "Apply"}
                    </button>
                  </div>
                  {aiTempReason && (
                    <p className="text-[10px] text-muted-foreground leading-tight">
                      {aiTempReason}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Quick CRM Cards */}
            <div className="grid grid-cols-2 gap-2">
              <div className="bg-muted/40 border border-border/80 rounded-lg p-2.5 space-y-0.5">
                <span className="text-[10px] font-medium text-muted-foreground uppercase">Deal Value</span>
                <p className="font-semibold text-xs text-foreground truncate">
                  {dealValue != null ? money(dealValue) : "—"}
                </p>
              </div>
              <div className="bg-muted/40 border border-border/80 rounded-lg p-2.5 space-y-0.5">
                <span className="text-[10px] font-medium text-muted-foreground uppercase">Lead Score</span>
                <p className="font-semibold text-xs text-foreground flex items-center gap-1.5">
                  <span>{leadScore != null ? leadScore : "—"}</span>
                  {leadScore != null && (
                    <span
                      className={`w-2 h-2 rounded-full ${
                        leadScore >= 70 ? "bg-emerald-500" : leadScore >= 40 ? "bg-amber-500" : "bg-muted-foreground"
                      }`}
                    />
                  )}
                </p>
              </div>
            </div>

            {/* Field Details */}
            <div className="space-y-2.5 text-xs">
              <div className="space-y-1">
                <span className="text-[10px] font-medium text-muted-foreground uppercase">Email</span>
                <p className="font-medium text-foreground truncate">{email || "—"}</p>
              </div>

              <div className="space-y-1">
                <span className="text-[10px] font-medium text-muted-foreground uppercase">Assigned Agent</span>
                {canAssign && agents.length > 0 ? (
                  <select
                    value={String(conv?.assignedToUserId || "")}
                    onChange={(e) => void onAssignChange(e.target.value)}
                    className="mm-input text-xs h-7 py-0 px-2 w-full bg-background mt-0.5"
                  >
                    <option value="">Unassigned</option>
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name || a.email}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="font-medium text-foreground truncate">
                    {String(conv?.assignedToName || "Unassigned")}
                  </p>
                )}
              </div>

              {Boolean(contact?.source) && (
                <div className="space-y-1">
                  <span className="text-[10px] font-medium text-muted-foreground uppercase">Source</span>
                  <p className="font-medium text-foreground truncate">{String(contact?.source)}</p>
                </div>
              )}

              {Boolean(contact?.industry) && (
                <div className="space-y-1">
                  <span className="text-[10px] font-medium text-muted-foreground uppercase">Industry</span>
                  <p className="font-medium text-foreground truncate">{String(contact?.industry)}</p>
                </div>
              )}

              {Boolean(contact?.description) && (
                <div className="space-y-1">
                  <span className="text-[10px] font-medium text-muted-foreground uppercase">Notes</span>
                  <p className="text-muted-foreground line-clamp-3 leading-relaxed">
                    {String(contact?.description)}
                  </p>
                </div>
              )}

              <div className="space-y-1">
                <span className="text-[10px] font-medium text-muted-foreground uppercase">Last Follow-up</span>
                <p className="text-muted-foreground">
                  {contact?.lastContactedAt
                    ? new Date(String(contact.lastContactedAt)).toLocaleString("en-IN", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "—"}
                </p>
              </div>

              <div className="space-y-1">
                <span className="text-[10px] font-medium text-muted-foreground uppercase">Next Follow-up</span>
                <p className="text-muted-foreground">
                  {contact?.nextFollowUp
                    ? new Date(String(contact.nextFollowUp)).toLocaleString("en-IN", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "—"}
                </p>
              </div>
            </div>

            {/* Labels section */}
            <div className="pt-2 border-t border-border space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-medium text-muted-foreground uppercase">Labels</span>
                <select
                  className="text-[10px] bg-transparent text-primary hover:underline cursor-pointer border-none outline-none py-0"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      void onAddLabel(e.target.value);
                      e.target.value = "";
                    }
                  }}
                >
                  <option value="" disabled>+ Add label</option>
                  {presetLabels.map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-1">
                {labels.length === 0 ? (
                  <span className="text-[11px] text-muted-foreground italic">No labels applied</span>
                ) : (
                  labels.map((l) => (
                    <span key={l} className="text-[10px] bg-muted border border-border text-foreground px-2 py-0.5 rounded-md">
                      {l}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {rightTab === "media" && (
          <div className="space-y-3">
            <h4 className="text-[11px] font-semibold uppercase text-muted-foreground">Shared Media & Files</h4>
            {((mediaData?.sentFromLibrary as Array<Record<string, unknown>>) || []).length === 0 &&
            ((mediaData?.messages as Array<Record<string, unknown>>) || []).length === 0 ? (
              <div className="text-center py-6 text-muted-foreground">
                <p className="text-xs">No media in this conversation yet</p>
                <p className="text-[10px] text-muted-foreground/80 mt-1">Attachments sent or received will appear here</p>
              </div>
            ) : (
              <div className="space-y-2">
                {((mediaData?.sentFromLibrary as Array<Record<string, unknown>>) || []).map((f) => (
                  <div key={String(f.id)} className="bg-card border border-border rounded-lg p-2 flex items-center gap-2">
                    <span className="text-sm">📁</span>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-xs text-foreground truncate">{String(f.assetName || "Library Asset")}</p>
                      <p className="text-[10px] text-muted-foreground">{String(f.status || "shared")}</p>
                    </div>
                  </div>
                ))}
                {((mediaData?.messages as Array<Record<string, unknown>>) || []).map((f) => (
                  <div key={String(f.id)} className="bg-card border border-border rounded-lg p-2 flex items-center gap-2">
                    <span className="text-sm">📎</span>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-xs text-foreground truncate">
                        {String(f.mediaName || f.body || "Chat File")}
                      </p>
                      <p className="text-[10px] text-muted-foreground">{String(f.messageType || "file")}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {rightTab === "timeline" && (
          <div className="space-y-3">
            <h4 className="text-[11px] font-semibold uppercase text-muted-foreground">Activity Timeline</h4>
            {timeline.length === 0 ? (
              <div className="text-center py-6 text-muted-foreground">
                <p className="text-xs">No timeline events yet</p>
              </div>
            ) : (
              <ol className="relative border-l border-border ml-2 space-y-3">
                {timeline.map((ev, idx) => (
                  <li key={String(ev.id || idx)} className="ml-3 space-y-0.5">
                    <span className="absolute -left-1.5 mt-1.5 w-3 h-3 rounded-full border-2 border-card bg-primary" />
                    <p className="font-medium text-xs text-foreground">{String(ev.title)}</p>
                    {ev.detail ? (
                      <p className="text-[11px] text-muted-foreground break-words">{String(ev.detail)}</p>
                    ) : null}
                    <span className="text-[10px] text-muted-foreground/70 block">
                      {ev.at ? new Date(String(ev.at)).toLocaleString("en-IN") : ""}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        {rightTab === "summary" && (
          <div className="space-y-3">
            <button
              type="button"
              disabled={summarizing || !selectedId}
              onClick={async () => {
                if (!token || !selectedId) return;
                setSummarizing(true);
                try {
                  const res = await api.waSummarize(selectedId, token);
                  if (res.success && res.data) {
                    setAiSummary(res.data);
                    toast.success("AI Conversation Summary ready");
                  } else toast.error(res.error || "Summary failed");
                } finally {
                  setSummarizing(false);
                }
              }}
              className="mm-btn mm-btn-primary w-full h-9 text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <span>✨</span>
              <span>{summarizing ? "Generating AI Summary..." : "Summarize Conversation"}</span>
            </button>

            {aiSummary ? (
              <div className="space-y-3 pt-2">
                {Boolean(aiSummary.temperatureRecommendation) && (
                  <div className="bg-primary/5 border border-primary/20 rounded-lg p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase text-primary">
                        AI Intent Classification
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md border flex items-center gap-1 ${getTemperatureBadge(
                          String(aiSummary.temperatureRecommendation)
                        )}`}
                      >
                        <span>{getTemperatureIcon(String(aiSummary.temperatureRecommendation))}</span>
                        <span>{String(aiSummary.temperatureRecommendation)}</span>
                      </span>
                    </div>
                    {Boolean(aiSummary.temperatureReason) && (
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        {String(aiSummary.temperatureReason)}
                      </p>
                    )}
                    {String(aiSummary.temperatureRecommendation) !== currentTemp && (
                      <button
                        type="button"
                        disabled={applyingAiTemp}
                        onClick={() => void handleApplyAiRecommendation()}
                        className="w-full mt-1 mm-btn mm-btn-primary h-7 text-[11px] font-semibold flex items-center justify-center gap-1 shadow-2xs"
                      >
                        <span>
                          {applyingAiTemp
                            ? "Applying..."
                            : `Apply ${String(aiSummary.temperatureRecommendation)} Classification`}
                        </span>
                      </button>
                    )}
                  </div>
                )}

                <div className="bg-muted/40 border border-border/80 rounded-lg p-2.5 space-y-1">
                  <span className="text-[10px] font-semibold uppercase text-muted-foreground">Requirement</span>
                  <p className="font-medium text-xs text-foreground leading-relaxed">
                    {String(aiSummary.requirement || "—")}
                  </p>
                </div>

                <div className="bg-muted/40 border border-border/80 rounded-lg p-2.5 space-y-1">
                  <span className="text-[10px] font-semibold uppercase text-muted-foreground">Budget</span>
                  <p className="font-medium text-xs text-foreground leading-relaxed">
                    {String(aiSummary.budget || "—")}
                  </p>
                </div>

                <div className="bg-muted/40 border border-border/80 rounded-lg p-2.5 space-y-1">
                  <span className="text-[10px] font-semibold uppercase text-muted-foreground">Objections</span>
                  <p className="font-medium text-xs text-foreground leading-relaxed">
                    {String(aiSummary.objections || "None")}
                  </p>
                </div>

                <div className="bg-muted/40 border border-border/80 rounded-lg p-2.5 space-y-1">
                  <span className="text-[10px] font-semibold uppercase text-muted-foreground">Recommended Next Action</span>
                  <p className="font-medium text-xs text-primary leading-relaxed font-semibold">
                    {String(aiSummary.nextAction || "Follow up")}
                  </p>
                </div>

                {aiSummary.probability != null && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground font-medium">Close Probability</span>
                      <span className="font-bold text-foreground">{String(aiSummary.probability)}%</span>
                    </div>
                    <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-primary h-2 rounded-full transition-all duration-300"
                        style={{ width: `${Math.min(100, Math.max(0, Number(aiSummary.probability)))}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center py-6 text-muted-foreground">
                <p className="text-xs">Click above to generate an instant AI summary of lead requirement, budget, objections, and win probability.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
