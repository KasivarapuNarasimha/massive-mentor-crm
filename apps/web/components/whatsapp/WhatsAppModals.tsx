"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { toast } from "sonner";
import {
  parseConversationTemperature,
} from "./whatsapp-types";

export function WhatsAppModals({
  token,
  agents,
  automationOpen,
  setAutomationOpen,
  slaManagerMin,
  setSlaManagerMin,
  slaAdminMin,
  setSlaAdminMin,
  ruleName,
  setRuleName,
  ruleIndustry,
  setRuleIndustry,
  ruleLocation,
  setRuleLocation,
  ruleAssignee,
  setRuleAssignee,
  broadcastOpen,
  setBroadcastOpen,
  broadcastName,
  setBroadcastName,
  broadcastBody,
  setBroadcastBody,
  mergeTargetId,
  setMergeTargetId,
  selectedId,
  onMergeSuccess,
  customSnoozeOpen,
  setCustomSnoozeOpen,
  onSnoozeCustom,
  editContactOpen,
  setEditContactOpen,
  saveContactOpen,
  setSaveContactOpen,
  clearHistoryOpen,
  setClearHistoryOpen,
  deleteConvOpen,
  setDeleteConvOpen,
  deleteContactOpen,
  setDeleteContactOpen,
  conv,
  contact,
  hasLinkedContact,
  linkedContactId,
  onRefreshThread,
  onRefreshList,
}: {
  token: string | null;
  agents: Array<{ id: string; name?: string; email?: string }>;
  automationOpen: boolean;
  setAutomationOpen: (v: boolean) => void;
  slaManagerMin: number;
  setSlaManagerMin: (v: number) => void;
  slaAdminMin: number;
  setSlaAdminMin: (v: number) => void;
  ruleName: string;
  setRuleName: (v: string) => void;
  ruleIndustry: string;
  setRuleIndustry: (v: string) => void;
  ruleLocation: string;
  setRuleLocation: (v: string) => void;
  ruleAssignee: string;
  setRuleAssignee: (v: string) => void;
  broadcastOpen: boolean;
  setBroadcastOpen: (v: boolean) => void;
  broadcastName: string;
  setBroadcastName: (v: string) => void;
  broadcastBody: string;
  setBroadcastBody: (v: string) => void;
  mergeTargetId: string | null;
  setMergeTargetId: (v: string | null) => void;
  selectedId: string | null;
  onMergeSuccess: () => Promise<void>;
  customSnoozeOpen: boolean;
  setCustomSnoozeOpen: (v: boolean) => void;
  onSnoozeCustom: (untilIso: string) => Promise<void>;
  editContactOpen: boolean;
  setEditContactOpen: (v: boolean) => void;
  saveContactOpen: boolean;
  setSaveContactOpen: (v: boolean) => void;
  clearHistoryOpen: boolean;
  setClearHistoryOpen: (v: boolean) => void;
  deleteConvOpen: boolean;
  setDeleteConvOpen: (v: boolean) => void;
  deleteContactOpen: boolean;
  setDeleteContactOpen: (v: boolean) => void;
  conv: Record<string, unknown> | null;
  contact: Record<string, unknown> | null;
  hasLinkedContact?: boolean;
  linkedContactId?: string | null;
  onRefreshThread: () => Promise<void>;
  onRefreshList: () => Promise<void>;
}) {
  const [customDate, setCustomDate] = useState("");
  const [merging, setMerging] = useState(false);
  const [savingSla, setSavingSla] = useState(false);
  const [savingRule, setSavingRule] = useState(false);
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  // Edit contact form state
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editCompany, setEditCompany] = useState("");
  const [editStatus, setEditStatus] = useState("new");
  const [editTemp, setEditTemp] = useState<"HOT" | "WARM" | "COLD" | "NONE">("NONE");
  const [editAssignedTo, setEditAssignedTo] = useState("");
  const [editSource, setEditSource] = useState("WhatsApp");
  const [editIndustry, setEditIndustry] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [savingContact, setSavingContact] = useState(false);

  // Save as contact form state
  const [saveName, setSaveName] = useState("");
  const [savePhone, setSavePhone] = useState("");
  const [saveEmail, setSaveEmail] = useState("");
  const [saveCompany, setSaveCompany] = useState("");
  const [saveType, setSaveType] = useState<"client" | "lead">("client");
  const [saveStatus, setSaveStatus] = useState("active");
  const [saveTemp, setSaveTemp] = useState<"HOT" | "WARM" | "COLD">("WARM");
  const [saveNotes, setSaveNotes] = useState("");
  const [creatingContact, setCreatingContact] = useState(false);

  // Destructive action loaders
  const [clearingHistory, setClearingHistory] = useState(false);
  const [deletingConv, setDeletingConv] = useState(false);
  const [deletingContact, setDeletingContact] = useState(false);
  const [confirmDeleteContactOpen, setConfirmDeleteContactOpen] = useState(false);

  // Sync edit form fields when opening
  useEffect(() => {
    if (editContactOpen) {
      setEditName(String(contact?.name || conv?.contactName || ""));
      setEditPhone(String(contact?.phone || conv?.phone || ""));
      setEditEmail(String(contact?.email || ""));
      setEditCompany(String(contact?.company || conv?.company || ""));
      setEditStatus(String(contact?.status || conv?.status || "new"));
      const parsed =
        (conv?.temperature as "HOT" | "WARM" | "COLD" | null) ||
        parseConversationTemperature(conv?.labels as string[], contact?.customFields as Record<string, unknown> | null);
      setEditTemp(parsed || "NONE");
      setEditAssignedTo(String(contact?.assignedTo || conv?.assignedToUserId || ""));
      setEditSource(String(contact?.source || "WhatsApp"));
      setEditIndustry(String(contact?.industry || ""));
      setEditNotes(String(contact?.description || ""));
    }
  }, [editContactOpen, contact, conv]);

  // Sync save contact form fields when opening
  useEffect(() => {
    if (saveContactOpen) {
      setSaveName(String(conv?.contactName && conv.contactName !== conv.phone ? conv.contactName : ""));
      setSavePhone(String(conv?.phone || ""));
      setSaveEmail("");
      setSaveCompany(String(conv?.company || ""));
      setSaveType("client");
      setSaveStatus("active");
      const parsed =
        (conv?.temperature as "HOT" | "WARM" | "COLD" | null) ||
        parseConversationTemperature(conv?.labels as string[]);
      setSaveTemp(parsed || "WARM");
      setSaveNotes("");
    }
  }, [saveContactOpen, conv]);

  const contactRecord = contact as Record<string, unknown> | null;
  const convRecord = conv as Record<string, unknown> | null;
  const fallbackContactId =
    linkedContactId ||
    (contact?.id as string | undefined) ||
    (conv?.contactId as string | undefined) ||
    (contactRecord?._id ? String(contactRecord._id) : undefined) ||
    (convRecord?.contact && typeof convRecord.contact === "object" && "id" in (convRecord.contact as object)
      ? String((convRecord.contact as { id: unknown }).id)
      : undefined) ||
    null;

  const isContactLinked = Boolean(
    hasLinkedContact !== undefined
      ? hasLinkedContact
      : (fallbackContactId && fallbackContactId !== '' && fallbackContactId !== 'null' && fallbackContactId !== 'undefined')
  );

  return (
    <>
      {/* 1. Edit Contact / Lead Details Modal */}
      {editContactOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-lg p-5 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <div>
                <h3 className="font-semibold text-base text-foreground">Edit Contact & Lead Details</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Update CRM contact fields, temperature classification, and assigned agent.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditContactOpen(false)}
                className="text-muted-foreground hover:text-foreground text-lg px-2 py-1 rounded-md hover:bg-muted"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs space-y-1 block">
                  <span className="text-muted-foreground font-medium">Full Name</span>
                  <input
                    className="mm-input w-full text-sm h-9"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="Contact name"
                  />
                </label>
                <label className="text-xs space-y-1 block">
                  <span className="text-muted-foreground font-medium">Phone Number (E.164)</span>
                  <input
                    className="mm-input w-full text-sm h-9"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="+919876543210"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs space-y-1 block">
                  <span className="text-muted-foreground font-medium">Email</span>
                  <input
                    type="email"
                    className="mm-input w-full text-sm h-9"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder="name@example.com"
                  />
                </label>
                <label className="text-xs space-y-1 block">
                  <span className="text-muted-foreground font-medium">Company Name</span>
                  <input
                    className="mm-input w-full text-sm h-9"
                    value={editCompany}
                    onChange={(e) => setEditCompany(e.target.value)}
                    placeholder="Company or Business"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs space-y-1 block">
                  <span className="text-muted-foreground font-medium">Lead Status</span>
                  <select
                    className="mm-input w-full text-sm h-9"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                  >
                    <option value="new">New</option>
                    <option value="contacted">Contacted</option>
                    <option value="qualified">Qualified</option>
                    <option value="proposal">Proposal</option>
                    <option value="negotiation">Negotiation</option>
                    <option value="won">Won / Converted</option>
                    <option value="lost">Lost</option>
                  </select>
                </label>

                <label className="text-xs space-y-1 block">
                  <span className="text-muted-foreground font-medium">Assigned Agent</span>
                  <select
                    className="mm-input w-full text-sm h-9"
                    value={editAssignedTo}
                    onChange={(e) => setEditAssignedTo(e.target.value)}
                  >
                    <option value="">Unassigned</option>
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name || a.email}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Lead Temperature Classification */}
              <div className="space-y-1.5">
                <span className="text-xs text-muted-foreground font-medium">Lead Temperature Classification</span>
                <div className="grid grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditTemp("HOT")}
                    className={`h-9 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      editTemp === "HOT"
                        ? "bg-red-500 text-white border-red-600 shadow-xs ring-2 ring-red-400/30"
                        : "border-border hover:bg-muted text-foreground"
                    }`}
                  >
                    <span>🔥</span>
                    <span>Hot</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditTemp("WARM")}
                    className={`h-9 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      editTemp === "WARM"
                        ? "bg-amber-500 text-white border-amber-600 shadow-xs ring-2 ring-amber-400/30"
                        : "border-border hover:bg-muted text-foreground"
                    }`}
                  >
                    <span>⚡</span>
                    <span>Warm</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditTemp("COLD")}
                    className={`h-9 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      editTemp === "COLD"
                        ? "bg-blue-500 text-white border-blue-600 shadow-xs ring-2 ring-blue-400/30"
                        : "border-border hover:bg-muted text-foreground"
                    }`}
                  >
                    <span>❄️</span>
                    <span>Cold</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditTemp("NONE")}
                    className={`h-9 rounded-lg border text-xs font-medium flex items-center justify-center transition-all ${
                      editTemp === "NONE"
                        ? "bg-muted text-foreground border-border font-semibold ring-2 ring-border"
                        : "border-border hover:bg-muted text-muted-foreground"
                    }`}
                  >
                    None
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs space-y-1 block">
                  <span className="text-muted-foreground font-medium">Source</span>
                  <input
                    className="mm-input w-full text-sm h-9"
                    value={editSource}
                    onChange={(e) => setEditSource(e.target.value)}
                    placeholder="WhatsApp / Inbound"
                  />
                </label>
                <label className="text-xs space-y-1 block">
                  <span className="text-muted-foreground font-medium">Industry</span>
                  <input
                    className="mm-input w-full text-sm h-9"
                    value={editIndustry}
                    onChange={(e) => setEditIndustry(e.target.value)}
                    placeholder="e.g. Real Estate, Education"
                  />
                </label>
              </div>

              <label className="text-xs space-y-1 block">
                <span className="text-muted-foreground font-medium">Notes & Context</span>
                <textarea
                  className="mm-input w-full text-sm min-h-[70px] resize-none"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Additional background, requirements or notes..."
                />
              </label>
            </div>

            <div className="flex items-center justify-between gap-2.5 pt-3 border-t border-border">
              {isContactLinked ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteContactOpen(true)}
                  className="mm-btn border border-rose-200 dark:border-rose-900/60 bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 dark:text-rose-300 h-9 px-3.5 text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-2xs"
                  title="Delete/archive this CRM contact"
                  data-testid="edit-modal-delete-contact-btn"
                >
                  <span>🗑️</span>
                  <span>Delete Contact</span>
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="mm-btn mm-btn-secondary h-9 px-4 text-xs"
                  onClick={() => setEditContactOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingContact || !selectedId}
                  className="mm-btn mm-btn-primary h-9 px-4 text-xs font-medium disabled:opacity-50"
                onClick={async () => {
                  if (!token || !selectedId) return;
                  setSavingContact(true);
                  try {
                    const res = await api.updateWaContact(
                      selectedId,
                      {
                        name: editName.trim(),
                        phone: editPhone.trim(),
                        email: editEmail.trim() || undefined,
                        company: editCompany.trim() || undefined,
                        status: editStatus,
                        temperature: editTemp,
                        assignedTo: editAssignedTo || undefined,
                        source: editSource.trim() || undefined,
                        industry: editIndustry.trim() || undefined,
                        description: editNotes.trim() || undefined,
                      },
                      token
                    );
                    if (res.success) {
                      toast.success("Contact details updated successfully");
                      setEditContactOpen(false);
                      await onRefreshThread();
                      await onRefreshList();
                    } else {
                      toast.error(res.error || "Failed to update contact");
                    }
                  } finally {
                    setSavingContact(false);
                  }
                }}
              >
                {savingContact ? "Saving..." : "Save Changes"}
              </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. Save as CRM Contact Modal */}
      {saveContactOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <div>
                <h3 className="font-semibold text-base text-foreground">Save as CRM Contact</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Create a permanent CRM Contact and link it to this WhatsApp conversation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSaveContactOpen(false)}
                className="text-muted-foreground hover:text-foreground text-lg px-2 py-1 rounded-md hover:bg-muted"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <label className="text-xs space-y-1 block">
                <span className="text-muted-foreground font-medium">Full Name *</span>
                <input
                  className="mm-input w-full text-sm h-9"
                  value={saveName}
                  onChange={(e) => setSaveName(e.target.value)}
                  placeholder="e.g. John Doe"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs space-y-1 block">
                  <span className="text-muted-foreground font-medium">Phone Number *</span>
                  <input
                    className="mm-input w-full text-sm h-9"
                    value={savePhone}
                    onChange={(e) => setSavePhone(e.target.value)}
                    placeholder="+91..."
                  />
                </label>
                <label className="text-xs space-y-1 block">
                  <span className="text-muted-foreground font-medium">Email</span>
                  <input
                    type="email"
                    className="mm-input w-full text-sm h-9"
                    value={saveEmail}
                    onChange={(e) => setSaveEmail(e.target.value)}
                    placeholder="email@example.com"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs space-y-1 block">
                  <span className="text-muted-foreground font-medium">Company Name</span>
                  <input
                    className="mm-input w-full text-sm h-9"
                    value={saveCompany}
                    onChange={(e) => setSaveCompany(e.target.value)}
                    placeholder="Business / Org"
                  />
                </label>
                <label className="text-xs space-y-1 block">
                  <span className="text-muted-foreground font-medium">Contact Type</span>
                  <select
                    className="mm-input w-full text-sm h-9"
                    value={saveType}
                    onChange={(e) => setSaveType(e.target.value as "client" | "lead")}
                  >
                    <option value="client">Client / Customer</option>
                    <option value="lead">Sales Lead</option>
                  </select>
                </label>
              </div>

              {/* Temperature */}
              <div className="space-y-1.5">
                <span className="text-xs text-muted-foreground font-medium">Lead Temperature</span>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setSaveTemp("HOT")}
                    className={`h-8 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      saveTemp === "HOT"
                        ? "bg-red-500 text-white border-red-600 shadow-xs"
                        : "border-border hover:bg-muted text-foreground"
                    }`}
                  >
                    <span>🔥</span>
                    <span>Hot</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSaveTemp("WARM")}
                    className={`h-8 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      saveTemp === "WARM"
                        ? "bg-amber-500 text-white border-amber-600 shadow-xs"
                        : "border-border hover:bg-muted text-foreground"
                    }`}
                  >
                    <span>⚡</span>
                    <span>Warm</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSaveTemp("COLD")}
                    className={`h-8 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      saveTemp === "COLD"
                        ? "bg-blue-500 text-white border-blue-600 shadow-xs"
                        : "border-border hover:bg-muted text-foreground"
                    }`}
                  >
                    <span>❄️</span>
                    <span>Cold</span>
                  </button>
                </div>
              </div>

              <label className="text-xs space-y-1 block">
                <span className="text-muted-foreground font-medium">Initial Notes</span>
                <textarea
                  className="mm-input w-full text-sm min-h-[60px] resize-none"
                  value={saveNotes}
                  onChange={(e) => setSaveNotes(e.target.value)}
                  placeholder="Notes about this contact..."
                />
              </label>
            </div>

            <div className="flex gap-2.5 pt-2 border-t border-border">
              <button
                type="button"
                className="mm-btn mm-btn-secondary flex-1 h-9 text-xs"
                onClick={() => setSaveContactOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={creatingContact || !saveName.trim() || !savePhone.trim() || !selectedId}
                className="mm-btn mm-btn-primary flex-1 h-9 text-xs font-medium disabled:opacity-50"
                onClick={async () => {
                  if (!token || !selectedId || !saveName.trim() || !savePhone.trim()) {
                    toast.error("Name and phone number are required");
                    return;
                  }
                  setCreatingContact(true);
                  try {
                    const res = await api.saveWaContact(
                      selectedId,
                      {
                        name: saveName.trim(),
                        phone: savePhone.trim(),
                        email: saveEmail.trim() || undefined,
                        company: saveCompany.trim() || undefined,
                        type: saveType,
                        status: saveStatus,
                        temperature: saveTemp,
                        description: saveNotes.trim() || undefined,
                      },
                      token
                    );
                    if (res.success) {
                      toast.success("Contact created and linked to conversation");
                      setSaveContactOpen(false);
                      await onRefreshThread();
                      await onRefreshList();
                    } else {
                      toast.error(res.error || "Failed to create contact");
                    }
                  } finally {
                    setCreatingContact(false);
                  }
                }}
              >
                {creatingContact ? "Creating..." : "Save as Contact"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Clear Chat History Confirmation Modal */}
      {clearHistoryOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center gap-3 pb-2 border-b border-border">
              <div className="w-9 h-9 rounded-lg bg-rose-500/10 text-rose-600 flex items-center justify-center text-lg shrink-0">
                🧹
              </div>
              <div>
                <h3 className="font-semibold text-base text-foreground">Clear Chat History</h3>
                <p className="text-xs text-muted-foreground">Massive Mentor CRM Internal Action</p>
              </div>
            </div>

            <div className="space-y-3">
              <div className="bg-rose-500/10 border border-rose-500/20 rounded-lg p-3 text-xs text-rose-800 dark:text-rose-300 space-y-1">
                <p className="font-semibold">⚠️ Notice: CRM-side message deletion</p>
                <p className="text-[11px] leading-relaxed">
                  This will remove all stored messages for this conversation inside your CRM database.
                  Meta Cloud API <strong>does not</strong> delete messages on the customer&apos;s phone. Contact profile, tags, and timeline events remain safe.
                </p>
              </div>
              <p className="text-xs text-muted-foreground">
                Are you sure you want to permanently clear the conversation history for <strong>{String(contact?.name || conv?.contactName || "this contact")}</strong>?
              </p>
            </div>

            <div className="flex gap-2.5 pt-2 border-t border-border">
              <button
                type="button"
                className="mm-btn mm-btn-secondary flex-1 h-9 text-xs"
                onClick={() => setClearHistoryOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearingHistory || !selectedId}
                className="mm-btn bg-rose-600 hover:bg-rose-700 text-white flex-1 h-9 text-xs font-medium disabled:opacity-50"
                onClick={async () => {
                  if (!token || !selectedId) return;
                  setClearingHistory(true);
                  try {
                    const res = await api.clearWaChatHistory(selectedId, token);
                    if (res.success) {
                      toast.success("CRM chat history cleared");
                      setClearHistoryOpen(false);
                      await onRefreshThread();
                    } else {
                      toast.error(res.error || "Failed to clear history");
                    }
                  } finally {
                    setClearingHistory(false);
                  }
                }}
              >
                {clearingHistory ? "Clearing..." : "Yes, Clear CRM Messages"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Delete Conversation Modal */}
      {deleteConvOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center gap-3 pb-2 border-b border-border">
              <div className="w-9 h-9 rounded-lg bg-rose-500/10 text-rose-600 flex items-center justify-center text-lg shrink-0">
                🗑️
              </div>
              <div>
                <h3 className="font-semibold text-base text-foreground">Delete Conversation</h3>
                <p className="text-xs text-muted-foreground">Manage conversation record</p>
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-xs text-muted-foreground leading-relaxed">
                Choose how you want to handle this conversation for <strong>{String(contact?.name || conv?.contactName || "this contact")}</strong>:
              </p>

              <div className="bg-muted/40 border border-border rounded-lg p-3 space-y-2 text-xs">
                <p className="font-semibold text-foreground">💡 Recommended: Archive Conversation</p>
                <p className="text-muted-foreground text-[11px] leading-relaxed">
                  Archiving hides the thread from active inboxes while keeping historical notes and deals intact. If the customer messages again, the conversation reopens automatically.
                </p>
                <button
                  type="button"
                  className="mm-btn mm-btn-secondary w-full h-8 text-xs font-medium"
                  onClick={async () => {
                    if (!token || !selectedId) return;
                    const res = await api.archiveWaConversation(selectedId, true, token);
                    if (res.success) {
                      toast.success("Conversation archived");
                      setDeleteConvOpen(false);
                      await onRefreshList();
                    } else {
                      toast.error(res.error || "Failed to archive");
                    }
                  }}
                >
                  Archive Conversation Instead
                </button>
              </div>

              <div className="pt-2 border-t border-border">
                <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium mb-2">
                  Permanent CRM deletion: Removes conversation metadata and messages from the CRM inbox.
                </p>
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    className="mm-btn mm-btn-secondary flex-1 h-9 text-xs"
                    onClick={() => setDeleteConvOpen(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={deletingConv || !selectedId}
                    className="mm-btn bg-rose-600 hover:bg-rose-700 text-white flex-1 h-9 text-xs font-medium disabled:opacity-50"
                    onClick={async () => {
                      if (!token || !selectedId) return;
                      setDeletingConv(true);
                      try {
                        const res = await api.deleteWaConversation(selectedId, token);
                        if (res.success) {
                          toast.success("Conversation deleted from CRM");
                          setDeleteConvOpen(false);
                          await onRefreshList();
                        } else {
                          toast.error(res.error || "Failed to delete conversation");
                        }
                      } finally {
                        setDeletingConv(false);
                      }
                    }}
                  >
                    {deletingConv ? "Deleting..." : "Permanently Delete"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. Delete Contact Confirmation Modal */}
      {(confirmDeleteContactOpen || deleteContactOpen) && (
        <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center gap-3 pb-2 border-b border-border">
              <div className="w-9 h-9 rounded-lg bg-rose-500/10 text-rose-600 flex items-center justify-center text-lg shrink-0">
                🗑️
              </div>
              <div>
                <h3 className="font-semibold text-base text-foreground">Delete Contact</h3>
                <p className="text-xs text-muted-foreground">Archive CRM Contact Record</p>
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-xs text-foreground leading-relaxed">
                Are you sure you want to delete this contact? This action will archive the CRM contact. Related deals, tasks, notes, and WhatsApp conversation history will be preserved.
              </p>
              {Boolean(contact?.name) && (
                <div className="bg-muted/50 rounded-lg p-2.5 border border-border text-xs text-muted-foreground">
                  Contact: <span className="font-medium text-foreground">{String(contact?.name || "")}</span>
                  {Boolean(contact?.phone) && <span className="ml-2 font-mono text-[11px]">({String(contact?.phone)})</span>}
                </div>
              )}
            </div>

            <div className="flex gap-2.5 pt-2 border-t border-border">
              <button
                type="button"
                className="mm-btn mm-btn-secondary flex-1 h-9 text-xs"
                onClick={() => {
                  setConfirmDeleteContactOpen(false);
                  setDeleteContactOpen(false);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingContact || !selectedId}
                className="mm-btn bg-rose-600 hover:bg-rose-700 text-white flex-1 h-9 text-xs font-medium disabled:opacity-50"
                onClick={async () => {
                  if (!token || !selectedId) return;
                  setDeletingContact(true);
                  try {
                    const res = await api.deleteWaContact(selectedId, token);
                    if (res.success) {
                      toast.success("Contact deleted successfully");
                      setConfirmDeleteContactOpen(false);
                      setDeleteContactOpen(false);
                      setEditContactOpen(false);
                      await onRefreshThread();
                      await onRefreshList();
                    } else {
                      toast.error(res.error || "Failed to delete contact");
                    }
                  } finally {
                    setDeletingContact(false);
                  }
                }}
              >
                {deletingContact ? "Deleting..." : "Delete Contact"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SLA & Automation Modal */}
      {automationOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-lg p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <div>
                <h3 className="font-semibold text-base text-foreground">SLA & Auto-Assignment</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Escalate unanswered chats and automatically assign incoming leads.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAutomationOpen(false)}
                className="text-muted-foreground hover:text-foreground text-lg px-2 py-1 rounded-md hover:bg-muted"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                SLA Escalation Policy
              </h4>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs space-y-1 block">
                  <span className="text-muted-foreground font-medium">Notify Manager after</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      className="mm-input w-full text-sm h-9"
                      value={slaManagerMin}
                      onChange={(e) => setSlaManagerMin(Number(e.target.value) || 15)}
                    />
                    <span className="text-xs text-muted-foreground">min</span>
                  </div>
                </label>
                <label className="text-xs space-y-1 block">
                  <span className="text-muted-foreground font-medium">Notify Admin after</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      className="mm-input w-full text-sm h-9"
                      value={slaAdminMin}
                      onChange={(e) => setSlaAdminMin(Number(e.target.value) || 30)}
                    />
                    <span className="text-xs text-muted-foreground">min</span>
                  </div>
                </label>
              </div>
              <button
                type="button"
                disabled={savingSla}
                className="mm-btn mm-btn-secondary w-full h-9 text-xs font-medium"
                onClick={async () => {
                  if (!token) return;
                  setSavingSla(true);
                  try {
                    const res = await api.waUpdateSla(
                      {
                        isActive: true,
                        escalateManagerMinutes: slaManagerMin,
                        escalateAdminMinutes: slaAdminMin,
                      },
                      token
                    );
                    if (res.success) toast.success("SLA escalation policy saved");
                    else toast.error(res.error || "Failed to save SLA");
                  } finally {
                    setSavingSla(false);
                  }
                }}
              >
                {savingSla ? "Saving..." : "Save SLA Policy"}
              </button>
            </div>

            <hr className="border-border" />

            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Create Auto-Assign Rule
              </h4>
              <div className="space-y-2">
                <input
                  className="mm-input w-full text-sm h-9"
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder="Rule Name (e.g. Hyderabad Sales)"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    className="mm-input w-full text-sm h-9"
                    value={ruleIndustry}
                    onChange={(e) => setRuleIndustry(e.target.value)}
                    placeholder="Industry contains..."
                  />
                  <input
                    className="mm-input w-full text-sm h-9"
                    value={ruleLocation}
                    onChange={(e) => setRuleLocation(e.target.value)}
                    placeholder="Location contains..."
                  />
                </div>
                <select
                  className="mm-input w-full text-sm h-9"
                  value={ruleAssignee}
                  onChange={(e) => setRuleAssignee(e.target.value)}
                >
                  <option value="">Select Assignee...</option>
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name || a.email}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={savingRule || !ruleName.trim() || !ruleAssignee}
                className="mm-btn mm-btn-primary w-full h-9 text-xs font-medium disabled:opacity-50"
                onClick={async () => {
                  if (!token) return;
                  if (!ruleName.trim() || !ruleAssignee) {
                    toast.error("Rule name and assignee required");
                    return;
                  }
                  setSavingRule(true);
                  try {
                    const conditions: Record<string, string> = {};
                    if (ruleIndustry.trim()) conditions.industry = ruleIndustry.trim();
                    if (ruleLocation.trim()) conditions.locationContains = ruleLocation.trim();
                    const res = await api.waSaveRule(
                      {
                        name: ruleName.trim(),
                        priority: 50,
                        isActive: true,
                        conditions,
                        assignToUserId: ruleAssignee,
                      },
                      token
                    );
                    if (res.success) {
                      toast.success("Auto-assign rule created");
                      setRuleName("");
                      setRuleIndustry("");
                      setRuleLocation("");
                      setRuleAssignee("");
                    } else toast.error(res.error || "Failed to save rule");
                  } finally {
                    setSavingRule(false);
                  }
                }}
              >
                {savingRule ? "Saving Rule..." : "Create Auto-Assign Rule"}
              </button>
            </div>

            <div className="pt-2 border-t border-border flex justify-end">
              <button
                type="button"
                className="mm-btn mm-btn-secondary h-9 px-4 text-xs"
                onClick={() => setAutomationOpen(false)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Broadcast Campaign Modal */}
      {broadcastOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <div>
                <h3 className="font-semibold text-base text-foreground">Broadcast Campaign</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Send approved message template or broadcast text to all qualified leads.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBroadcastOpen(false)}
                className="text-muted-foreground hover:text-foreground text-lg px-2 py-1 rounded-md hover:bg-muted"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <label className="block text-xs font-medium text-foreground space-y-1">
                <span>Campaign Name</span>
                <input
                  className="mm-input w-full text-sm h-9"
                  value={broadcastName}
                  onChange={(e) => setBroadcastName(e.target.value)}
                  placeholder="e.g. Festival Wishes"
                />
              </label>

              <label className="block text-xs font-medium text-foreground space-y-1">
                <span>Message Body</span>
                <textarea
                  className="mm-input w-full text-sm min-h-[110px] resize-none"
                  value={broadcastBody}
                  onChange={(e) => setBroadcastBody(e.target.value)}
                  placeholder="Type broadcast message or leave empty if using template..."
                />
              </label>
            </div>

            <div className="flex gap-2.5 pt-2 border-t border-border">
              <button
                type="button"
                className="mm-btn mm-btn-secondary flex-1 h-9 text-xs"
                onClick={() => setBroadcastOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendingBroadcast || !broadcastName.trim()}
                className="mm-btn mm-btn-primary flex-1 h-9 text-xs font-medium disabled:opacity-50"
                onClick={async () => {
                  if (!token) return;
                  setSendingBroadcast(true);
                  try {
                    const res = await api.waCreateBroadcast(
                      {
                        name: broadcastName,
                        body: broadcastBody || "Hello from Massive Mentor!",
                        audienceFilter: { type: "lead" },
                        sendNow: true,
                      },
                      token
                    );
                    if (res.success) {
                      toast.success("Broadcast campaign started");
                      setBroadcastOpen(false);
                    } else toast.error(res.error || "Broadcast failed");
                  } finally {
                    setSendingBroadcast(false);
                  }
                }}
              >
                {sendingBroadcast ? "Starting..." : "Send to Leads"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Merge Modal */}
      {mergeTargetId !== null && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <div>
                <h3 className="font-semibold text-base text-foreground">Merge Conversations</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Merge another conversation thread into this active one.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMergeTargetId(null)}
                className="text-muted-foreground hover:text-foreground text-lg px-2 py-1 rounded-md hover:bg-muted"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-foreground space-y-1">
                <span>Secondary Conversation ID to merge:</span>
                <input
                  className="mm-input w-full text-sm h-9"
                  value={mergeTargetId}
                  onChange={(e) => setMergeTargetId(e.target.value)}
                  placeholder="Paste conversation ID"
                />
              </label>
              <p className="text-[11px] text-muted-foreground">
                All messages from the secondary conversation will be moved into this thread and the secondary conversation will be archived.
              </p>
            </div>

            <div className="flex gap-2.5 pt-2 border-t border-border">
              <button
                type="button"
                className="mm-btn mm-btn-secondary flex-1 h-9 text-xs"
                onClick={() => setMergeTargetId(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={merging || !mergeTargetId.trim()}
                className="mm-btn mm-btn-primary flex-1 h-9 text-xs font-medium disabled:opacity-50"
                onClick={async () => {
                  if (!token || !selectedId || !mergeTargetId.trim()) return;
                  setMerging(true);
                  try {
                    const res = await api.waMerge(selectedId, mergeTargetId.trim(), token);
                    if (res.success) {
                      toast.success("Conversations merged successfully");
                      setMergeTargetId(null);
                      await onMergeSuccess();
                    } else toast.error(res.error || "Merge failed");
                  } finally {
                    setMerging(false);
                  }
                }}
              >
                {merging ? "Merging..." : "Merge Conversations"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Snooze Modal */}
      {customSnoozeOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <div>
                <h3 className="font-semibold text-base text-foreground">Snooze Conversation</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Select a specific date and time to reopen this conversation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomSnoozeOpen(false)}
                className="text-muted-foreground hover:text-foreground text-lg px-2 py-1 rounded-md hover:bg-muted"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-foreground space-y-1">
                <span>Reopen Date & Time</span>
                <input
                  type="datetime-local"
                  className="mm-input w-full text-sm h-9"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                />
              </label>
            </div>

            <div className="flex gap-2.5 pt-2 border-t border-border">
              <button
                type="button"
                className="mm-btn mm-btn-secondary flex-1 h-9 text-xs"
                onClick={() => setCustomSnoozeOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!customDate}
                className="mm-btn mm-btn-primary flex-1 h-9 text-xs font-medium disabled:opacity-50"
                onClick={async () => {
                  if (!customDate) return;
                  const d = new Date(customDate);
                  if (isNaN(d.getTime())) {
                    toast.error("Invalid date/time");
                    return;
                  }
                  await onSnoozeCustom(d.toISOString());
                  setCustomSnoozeOpen(false);
                }}
              >
                Snooze
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
