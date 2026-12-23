"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { ExportFiltersBar } from "@/components/ui/ExportFiltersBar";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoading } from "@/components/ui/PageLoading";
import { friendlyError, SuccessMsg } from "@/lib/user-messages";
import { NotesPanel } from "@/components/crm/NotesPanel";
import { LeadSelector, CrmLeadSummary } from "@/components/crm/LeadSelector";
import {
  CustomFieldsFormSection,
  customFieldsFromRecord,
} from "@/components/custom-fields/CustomFieldsFormSection";

export interface Meeting {
  id: string;
  title: string;
  scheduledAt: string;
  durationMin?: number | null;
  notes?: string | null;
  outcome?: string | null;
  customFields?: Record<string, unknown> | null;
  userId?: string;
  user?: { id: string; name: string | null; email: string } | null;
  contactId?: string | null;
  contact?: {
    id: string;
    name: string;
    company?: string | null;
    type?: string | null;
    phone?: string | null;
    email?: string | null;
  } | null;
  dealId?: string | null;
  deal?: { id: string; title: string } | null;
}

export type CalendarView = "month" | "week" | "day" | "agenda";

// Date utility helpers
function startOfWeek(d: Date): Date {
  const date = new Date(d);
  const day = date.getDay();
  // Monday as start of week: Sunday (0) becomes 6, Monday (1) becomes 0
  const diff = date.getDate() - (day === 0 ? 6 : day - 1);
  date.setDate(diff);
  date.setHours(0, 0, 0, 0);
  return date;
}

function addDays(d: Date, n: number): Date {
  const res = new Date(d);
  res.setDate(res.getDate() + n);
  return res;
}

function isSameDay(d1: Date, d2: Date): boolean {
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
}

function isToday(d: Date): boolean {
  return isSameDay(d, new Date());
}

function formatTime(d: Date): string {
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function formatEndTime(start: Date, durationMin?: number | null): string {
  if (!durationMin || durationMin <= 0) return "";
  const end = new Date(start.getTime() + durationMin * 60 * 1000);
  return formatTime(end);
}

function getOutcomeBadge(outcome?: string | null) {
  if (!outcome) {
    return {
      label: "Scheduled",
      pillClass: "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30",
      dotClass: "bg-sky-500",
    };
  }
  const low = outcome.toLowerCase();
  if (low.includes("complete") || low.includes("won") || low.includes("held") || low.includes("success")) {
    return {
      label: outcome,
      pillClass: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
      dotClass: "bg-emerald-500",
    };
  }
  if (low.includes("cancel") || low.includes("no-show") || low.includes("miss") || low.includes("lost")) {
    return {
      label: outcome,
      pillClass: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30",
      dotClass: "bg-rose-500",
    };
  }
  if (low.includes("resched")) {
    return {
      label: outcome,
      pillClass: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30",
      dotClass: "bg-amber-500",
    };
  }
  return {
    label: outcome,
    pillClass: "bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30",
    dotClass: "bg-purple-500",
  };
}

// Template preview builder for WhatsApp confirmation
function buildDefaultWhatsAppMessage(params: {
  leadName?: string;
  title?: string;
  scheduledAt?: string;
  durationMin?: string;
  meetingLink?: string;
  employeeName?: string;
}) {
  const leadName = params.leadName?.trim() || "Valued Client";
  const title = params.title?.trim() || "Appointment";
  let dateStr = "TBD";
  let timeStr = "TBD";
  if (params.scheduledAt) {
    const d = new Date(params.scheduledAt);
    if (!Number.isNaN(d.getTime())) {
      dateStr = d.toLocaleDateString([], {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
      timeStr = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    }
  }
  const duration = params.durationMin ? `${params.durationMin} minutes` : "30 minutes";
  const link = params.meetingLink?.trim() || "Google Meet / Zoom (link will be shared)";
  const employee = params.employeeName || "Massive Mentor Team";

  return `Hello ${leadName},

Your appointment with Massive Mentor has been scheduled successfully.

📅 Appointment: ${title}
🗓️ Date: ${dateStr}
⏰ Time: ${timeStr}
⏳ Duration: ${duration}
🔗 Meeting Link: ${link}

👤 Assigned Specialist: ${employee}

We look forward to connecting with you! Please let us know if you need to reschedule.

Thank you,
Massive Mentor Team`;
}

export default function MeetingsPage() {
  const { token, user: currentUser } = useAuth();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState<Meeting | null>(null);

  // Mandatory CRM Lead Selection
  const [selectedLead, setSelectedLead] = useState<CrmLeadSummary | null>(null);
  const [leadError, setLeadError] = useState<string | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    title: "",
    scheduledAt: "",
    durationMin: "30",
    notes: "",
    outcome: "",
  });
  const [assignedUserId, setAssignedUserId] = useState<string>("");
  const [meetingLink, setMeetingLink] = useState<string>("");
  const [customFields, setCustomFields] = useState<Record<string, unknown>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // WhatsApp Appointment Confirmation State
  const [sendWhatsApp, setSendWhatsApp] = useState<boolean>(false);
  const [whatsAppPhone, setWhatsAppPhone] = useState<string>("");
  const [whatsAppMessage, setWhatsAppMessage] = useState<string>("");
  const [isManualMessageEdit, setIsManualMessageEdit] = useState<boolean>(false);
  const [whatsAppSendState, setWhatsAppSendState] = useState<"idle" | "sending" | "sent" | "failed" | "pending_manual_send">("idle");
  const [pendingBasicData, setPendingBasicData] = useState<{ waUrl?: string; phone?: string; message?: string } | null>(null);
  const [isRetryingWhatsApp, setIsRetryingWhatsApp] = useState<boolean>(false);
  const [whatsAppError, setWhatsAppError] = useState<string | null>(null);

  // Calendar state
  const [view, setView] = useState<CalendarView>("month");
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date());
  const [organizerFilter, setOrganizerFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [assignableMembers, setAssignableMembers] = useState<Array<{ id: string; name: string | null; email: string }>>([]);

  const load = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    try {
      // Request meetings (up to 200 for rich calendar views)
      const res = await api.getCrmMeetings("pageSize=200&sortBy=scheduledAt&sortDir=asc", token);
      const data = res.data as { meetings?: Meeting[] } | undefined;
      if (res.success && data?.meetings) {
        setMeetings(data.meetings);
      }
    } catch {
      toast.error("Could not load meetings.");
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  // Load assignable team members for organizer filter
  useEffect(() => {
    if (!token) return;
    let active = true;
    void api.listAssignableMembers(token).then((res) => {
      if (active && res.success && res.data?.members) {
        setAssignableMembers(res.data.members.map((m) => ({ id: m.id, name: m.name, email: m.email })));
      }
    }).catch(() => {});
    return () => { active = false; };
  }, [token]);

  // Combined list of organizers
  const organizersList = useMemo(() => {
    const map = new Map<string, { id: string; name: string; email: string }>();
    if (currentUser) {
      map.set(currentUser.id, {
        id: currentUser.id,
        name: currentUser.name || "My Account",
        email: currentUser.email || "",
      });
    }
    for (const m of assignableMembers) {
      if (!map.has(m.id)) {
        map.set(m.id, { id: m.id, name: m.name || m.email, email: m.email });
      }
    }
    for (const m of meetings) {
      if (m.userId && !map.has(m.userId)) {
        const name = m.user?.name || m.user?.email || "Team Member";
        map.set(m.userId, { id: m.userId, name, email: m.user?.email || "" });
      }
    }
    return Array.from(map.values());
  }, [currentUser, assignableMembers, meetings]);

  const assignedEmployeeName = useMemo(() => {
    if (!assignedUserId) return currentUser?.name || currentUser?.email || "Massive Mentor Team";
    const found = organizersList.find((o) => o.id === assignedUserId);
    return found ? (found.name || found.email) : currentUser?.name || "Massive Mentor Team";
  }, [assignedUserId, organizersList, currentUser]);

  const hasLeadConsent = useMemo(() => {
    if (!selectedLead) return false;
    const custom = (selectedLead.customFields || {}) as Record<string, unknown>;
    return (
      custom.explicitConsent === true ||
      custom.whatsappConsent === true ||
      custom.optIn === true
    );
  }, [selectedLead]);

  // Auto-generate WhatsApp message preview when parameters change (unless user manually edited it)
  useEffect(() => {
    if (!isManualMessageEdit) {
      setWhatsAppMessage(
        buildDefaultWhatsAppMessage({
          leadName: selectedLead?.name,
          title: formData.title,
          scheduledAt: formData.scheduledAt,
          durationMin: formData.durationMin,
          meetingLink,
          employeeName: assignedEmployeeName,
        })
      );
    }
  }, [
    isManualMessageEdit,
    selectedLead?.name,
    formData.title,
    formData.scheduledAt,
    formData.durationMin,
    meetingLink,
    assignedEmployeeName,
  ]);

  const toLocalDateTimeValue = (d: Date | string) => {
    if (!d) return "";
    const date = typeof d === "string" ? new Date(d) : d;
    if (Number.isNaN(date.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };

  const openCreate = (prefillDate?: Date) => {
    setEditingMeeting(null);
    setSelectedLead(null);
    setLeadError(null);
    setAssignedUserId(currentUser?.id || "");
    setMeetingLink("");
    setSendWhatsApp(false);
    setWhatsAppPhone("");
    setIsManualMessageEdit(false);
    setWhatsAppSendState("idle");
    setPendingBasicData(null);
    setIsRetryingWhatsApp(false);
    setWhatsAppError(null);

    let targetDate: Date;
    if (prefillDate && !Number.isNaN(prefillDate.getTime())) {
      targetDate = new Date(prefillDate);
    } else {
      // Default: tomorrow 10:00 local
      targetDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
      targetDate.setHours(10, 0, 0, 0);
    }
    setFormData({
      title: "",
      scheduledAt: toLocalDateTimeValue(targetDate),
      durationMin: "30",
      notes: "",
      outcome: "",
    });
    setCustomFields({});
    setShowModal(true);
  };

  const openEdit = (meeting: Meeting) => {
    setEditingMeeting(meeting);
    if (meeting.contact) {
      const contactExtra = meeting.contact as { phone?: string | null; email?: string | null };
      setSelectedLead({
        id: meeting.contact.id,
        name: meeting.contact.name,
        company: meeting.contact.company,
        phone: contactExtra.phone ?? undefined,
        email: contactExtra.email ?? undefined,
        type: meeting.contact.type,
      });
      setWhatsAppPhone(contactExtra.phone || "");
    } else if (meeting.contactId) {
      setSelectedLead({
        id: meeting.contactId,
        name: "Associated Contact",
      });
      setWhatsAppPhone("");
    } else {
      setSelectedLead(null);
      setWhatsAppPhone("");
    }
    setLeadError(null);
    setAssignedUserId(meeting.userId || currentUser?.id || "");
    setMeetingLink(String((meeting.customFields as Record<string, unknown> | null)?.meetingLink || ""));
    setSendWhatsApp(false);
    setIsManualMessageEdit(false);
    setWhatsAppSendState("idle");
    setPendingBasicData(null);
    setWhatsAppError(null);

    setFormData({
      title: meeting.title,
      scheduledAt: toLocalDateTimeValue(meeting.scheduledAt),
      durationMin: meeting.durationMin ? String(meeting.durationMin) : "",
      notes: meeting.notes || "",
      outcome: meeting.outcome || "",
    });
    setCustomFields(customFieldsFromRecord(meeting));
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingMeeting(null);
    setSelectedLead(null);
    setLeadError(null);
    setCustomFields({});
    setSendWhatsApp(false);
    setWhatsAppSendState("idle");
    setPendingBasicData(null);
    setIsRetryingWhatsApp(false);
    setWhatsAppError(null);
  };

  const handleSelectLead = (lead: CrmLeadSummary | null) => {
    setSelectedLead(lead);
    setLeadError(null);
    if (lead?.phone) {
      setWhatsAppPhone(lead.phone);
    } else if (lead && !lead.phone) {
      setWhatsAppPhone("");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;

    // 1. MANDATORY CRM LEAD VALIDATION
    if (!selectedLead || !selectedLead.id) {
      setLeadError("Please select a CRM Lead before scheduling this appointment.");
      toast.error("Please select a CRM Lead before scheduling this appointment.");
      return;
    }

    if (!formData.title.trim()) {
      toast.error("Title is required");
      return;
    }
    if (!formData.scheduledAt) {
      toast.error("Scheduled date is required");
      return;
    }

    const when = new Date(formData.scheduledAt);
    if (Number.isNaN(when.getTime())) {
      toast.error("Invalid scheduled date/time");
      return;
    }

    // 2. WHATSAPP CONFIRMATION VALIDATION (IF ENABLED)
    if (sendWhatsApp) {
      if (!hasLeadConsent) {
        toast.error("Customer messaging consent is absent. You must obtain explicit opt-in before sending WhatsApp appointment confirmations.");
        return;
      }
      const cleanPhone = (whatsAppPhone || "").replace(/[^\d+]/g, "");
      const digitsOnly = cleanPhone.replace(/\D/g, "");
      const isIndianMobile = (digitsOnly.length === 10 && /^[6-9]/.test(digitsOnly)) ||
        (digitsOnly.length === 12 && digitsOnly.startsWith("91") && /^[6-9]/.test(digitsOnly.slice(2)));
      if (!cleanPhone || (!isIndianMobile && (digitsOnly.length < 10 || digitsOnly.length > 15))) {
        toast.error("Please enter a valid mobile number (10 digits starting with 6-9 for India, or valid E.164).");
        return;
      }
      if (!whatsAppMessage.trim()) {
        toast.error("WhatsApp message content cannot be empty.");
        return;
      }
    }

    setIsSubmitting(true);
    setWhatsAppSendState("idle");
    setPendingBasicData(null);
    setWhatsAppError(null);

    const mergedCustomFields: Record<string, unknown> = {
      ...customFields,
      ...(meetingLink.trim() ? { meetingLink: meetingLink.trim() } : {}),
    };

    const payload: Record<string, unknown> = {
      contactId: selectedLead.id,
      title: formData.title.trim(),
      scheduledAt: when.toISOString(),
      notes: formData.notes.trim() || null,
      outcome: formData.outcome.trim() || null,
      userId: assignedUserId || currentUser?.id,
      customFields: mergedCustomFields,
    };
    if (formData.durationMin) payload.durationMin = parseInt(formData.durationMin, 10);

    let res;
    if (editingMeeting) {
      res = await api.updateCrmMeeting(editingMeeting.id, payload, token);
    } else {
      res = await api.createCrmMeeting(payload, token);
    }

    if (!res.success) {
      setIsSubmitting(false);
      toast.error(friendlyError(res.error, "Could not save meeting. Please try again."));
      return;
    }

    // 3. APPOINTMENT IS PERSISTED! NOW HANDLE WHATSAPP DISPATCH IF REQUESTED
    if (sendWhatsApp) {
      setWhatsAppSendState("sending");
      try {
        const whenDate = new Date(formData.scheduledAt);
        const dateStr = !Number.isNaN(whenDate.getTime())
          ? whenDate.toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short", year: "numeric" })
          : "Upcoming Date";
        const timeStr = !Number.isNaN(whenDate.getTime())
          ? whenDate.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
          : "Scheduled Time";

        const templateParams = [
          selectedLead.name.trim() || "Valued Client",
          assignedEmployeeName.trim() || "Massive Mentor Team",
          dateStr,
          timeStr,
        ];

        const waRes = await api.sendWhatsAppMessage(
          {
            to: whatsAppPhone.trim(),
            message: whatsAppMessage.trim(),
            contactId: selectedLead.id,
            templateName: "appointment_confirmation",
            templateLanguage: "en_US",
            templateParams,
          },
          token
        );

        if (waRes.success) {
          const resData = waRes.data;
          if (resData?.mode === "basic") {
            setWhatsAppSendState("pending_manual_send");
            setPendingBasicData({
              waUrl: resData.basic?.waUrl,
              phone: whatsAppPhone.trim(),
              message: whatsAppMessage.trim(),
            });
            toast.info("Meeting saved! WhatsApp is in Basic Mode. Please click 'Open WhatsApp' to send the confirmation.");
          } else {
            setWhatsAppSendState("sent");
            toast.success(
              editingMeeting
                ? "Meeting updated & WhatsApp confirmation sent successfully!"
                : "Meeting scheduled & WhatsApp confirmation sent successfully!"
            );
            closeModal();
          }
        } else {
          // WhatsApp failed, but appointment is preserved!
          setWhatsAppSendState("failed");
          const msg = waRes.error || "Failed to dispatch WhatsApp confirmation";
          setWhatsAppError(msg);
          toast.warning(`Meeting saved, but WhatsApp confirmation failed: ${msg}`);
        }
      } catch (waErr: unknown) {
        setWhatsAppSendState("failed");
        const msg = waErr instanceof Error ? waErr.message : "WhatsApp dispatch error";
        setWhatsAppError(msg);
        toast.warning(`Meeting saved, but WhatsApp confirmation failed: ${msg}`);
      }
    } else {
      toast.success(editingMeeting ? SuccessMsg.meetingUpdated : SuccessMsg.meetingCreated);
      closeModal();
    }

    const { emitDataChanged } = await import("@/lib/data-events");
    emitDataChanged({ module: "meeting", action: editingMeeting ? "update" : "create" });
    emitDataChanged({ module: "notification", action: "create" });
    load();
    setIsSubmitting(false);
  };

  const handleRetryWhatsApp = async () => {
    if (!token || !selectedLead || !whatsAppPhone.trim()) return;
    if (!hasLeadConsent) {
      toast.error("Customer messaging consent is absent. You must obtain explicit opt-in before sending WhatsApp appointment confirmations.");
      return;
    }
    const cleanPhone = (whatsAppPhone || "").replace(/[^\d+]/g, "");
    const digitsOnly = cleanPhone.replace(/\D/g, "");
    const isIndianMobile = (digitsOnly.length === 10 && /^[6-9]/.test(digitsOnly)) ||
      (digitsOnly.length === 12 && digitsOnly.startsWith("91") && /^[6-9]/.test(digitsOnly.slice(2)));
    if (!cleanPhone || (!isIndianMobile && (digitsOnly.length < 10 || digitsOnly.length > 15))) {
      toast.error("Please enter a valid mobile number (10 digits starting with 6-9 for India, or valid E.164).");
      return;
    }

    setIsRetryingWhatsApp(true);
    setWhatsAppError(null);
    setPendingBasicData(null);
    try {
      const whenDate = new Date(formData.scheduledAt);
      const dateStr = !Number.isNaN(whenDate.getTime())
        ? whenDate.toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short", year: "numeric" })
        : "Upcoming Date";
      const timeStr = !Number.isNaN(whenDate.getTime())
        ? whenDate.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
        : "Scheduled Time";

      const templateParams = [
        selectedLead.name.trim() || "Valued Client",
        assignedEmployeeName.trim() || "Massive Mentor Team",
        dateStr,
        timeStr,
      ];

      const waRes = await api.sendWhatsAppMessage(
        {
          to: whatsAppPhone.trim(),
          message: whatsAppMessage.trim(),
          contactId: selectedLead.id,
          templateName: "appointment_confirmation",
          templateLanguage: "en_US",
          templateParams,
        },
        token
      );
      if (waRes.success) {
        const resData = waRes.data;
        if (resData?.mode === "basic") {
          setWhatsAppSendState("pending_manual_send");
          setPendingBasicData({
            waUrl: resData.basic?.waUrl,
            phone: whatsAppPhone.trim(),
            message: whatsAppMessage.trim(),
          });
          toast.info("WhatsApp is in Basic Mode. Please click 'Open WhatsApp' to send the confirmation.");
        } else {
          setWhatsAppSendState("sent");
          toast.success("WhatsApp confirmation sent successfully!");
          closeModal();
        }
      } else {
        setWhatsAppSendState("failed");
        setWhatsAppError(waRes.error || "Retry failed");
        toast.error(`WhatsApp retry failed: ${waRes.error || "Unknown error"}`);
      }
    } catch (err: unknown) {
      setWhatsAppSendState("failed");
      const msg = err instanceof Error ? err.message : "Retry error";
      setWhatsAppError(msg);
      toast.error(`WhatsApp retry failed: ${msg}`);
    } finally {
      setIsRetryingWhatsApp(false);
    }
  };

  const handleDelete = async (id: string, title: string) => {
    if (!token) return;
    if (!confirm(`Delete meeting "${title}"?`)) return;
    const res = await api.deleteCrmMeeting(id, token);
    if (res.success) {
      toast.success(SuccessMsg.meetingDeleted);
      if (editingMeeting?.id === id) closeModal();
      load();
    } else {
      toast.error(friendlyError(res.error, "Could not delete meeting. Please try again."));
    }
  };

  const meetingCheck = async (meetingId: string, action: "check-in" | "check-out") => {
    if (!token) return;
    try {
      const { captureGps, toLocationBody } = await import("@/lib/location-client");
      const loc = await captureGps({ timeoutMs: 12000, force: true });
      if (loc.gpsDenied) toast.message("GPS denied — check-in uses city-level IP only");
      const res = await api.post(
        `/location/meetings/${meetingId}/${action}`,
        toLocationBody(loc),
        token
      );
      if (res.success) toast.success(action === "check-in" ? "Checked in" : "Checked out");
      else toast.error(res.error || "Failed");
    } catch {
      toast.error("Location check failed");
    }
  };

  // Filter meetings by organizer, status, and search query
  const filteredMeetings = useMemo(() => {
    return meetings.filter((m) => {
      // Organizer filter
      if (organizerFilter === "me") {
        if (currentUser && m.userId && m.userId !== currentUser.id) return false;
      } else if (organizerFilter !== "all") {
        if (m.userId !== organizerFilter) return false;
      }
      // Status filter
      if (statusFilter !== "all") {
        const out = (m.outcome || "").toLowerCase();
        if (statusFilter === "scheduled" && m.outcome) return false;
        if (statusFilter === "completed" && !out.includes("complete") && !out.includes("won") && !out.includes("held")) return false;
        if (statusFilter === "cancelled" && !out.includes("cancel") && !out.includes("no-show") && !out.includes("miss")) return false;
      }
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const inTitle = m.title.toLowerCase().includes(q);
        const inNotes = (m.notes || "").toLowerCase().includes(q);
        const inOrganizer = (m.user?.name || m.user?.email || "").toLowerCase().includes(q);
        const inContact = (m.contact?.name || m.contact?.company || "").toLowerCase().includes(q);
        const inDeal = (m.deal?.title || "").toLowerCase().includes(q);
        if (!inTitle && !inNotes && !inOrganizer && !inContact && !inDeal) return false;
      }
      return true;
    });
  }, [meetings, organizerFilter, statusFilter, searchQuery, currentUser]);

  // Date Navigation actions
  const navigatePrevious = () => {
    setCurrentDate((d) => {
      const next = new Date(d);
      if (view === "month") next.setMonth(next.getMonth() - 1);
      else if (view === "week") next.setDate(next.getDate() - 7);
      else if (view === "day") next.setDate(next.getDate() - 1);
      else next.setMonth(next.getMonth() - 1);
      return next;
    });
  };

  const navigateNext = () => {
    setCurrentDate((d) => {
      const next = new Date(d);
      if (view === "month") next.setMonth(next.getMonth() + 1);
      else if (view === "week") next.setDate(next.getDate() + 7);
      else if (view === "day") next.setDate(next.getDate() + 1);
      else next.setMonth(next.getMonth() + 1);
      return next;
    });
  };

  const navigateToday = () => {
    setCurrentDate(new Date());
  };

  // Header Title Range calculation
  const viewRangeTitle = useMemo(() => {
    if (view === "month" || view === "agenda") {
      return currentDate.toLocaleDateString([], { month: "long", year: "numeric" });
    }
    if (view === "day") {
      return currentDate.toLocaleDateString([], {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    }
    // Week view: from Monday to Sunday
    const start = startOfWeek(currentDate);
    const end = addDays(start, 6);
    const sameMonth = start.getMonth() === end.getMonth();
    const startStr = start.toLocaleDateString([], { month: "short", day: "numeric" });
    const endStr = end.toLocaleDateString([], {
      month: sameMonth ? undefined : "short",
      day: "numeric",
      year: "numeric",
    });
    return `${startStr} – ${endStr}`;
  }, [view, currentDate]);

  // Month View Days generator
  const monthCalendarWeeks = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const start = startOfWeek(firstDay);

    const weeks: Array<Array<{ date: Date; isCurrentMonth: boolean }>> = [];
    let currentWeek: Array<{ date: Date; isCurrentMonth: boolean }> = [];

    for (let i = 0; i < 42; i++) {
      const dayDate = addDays(start, i);
      const isCurrentMonth = dayDate.getMonth() === month;
      currentWeek.push({ date: dayDate, isCurrentMonth });

      if (currentWeek.length === 7) {
        weeks.push(currentWeek);
        currentWeek = [];
        // If 5th week ends and next day is next month, stop
        if (weeks.length === 5 && dayDate.getMonth() !== month) break;
      }
    }
    return weeks;
  }, [currentDate]);

  // Week View Days
  const weekDays = useMemo(() => {
    const start = startOfWeek(currentDate);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [currentDate]);

  // Hours array for Day and Week views (08:00 to 20:00)
  const calendarHours = useMemo(() => {
    return Array.from({ length: 13 }, (_, i) => i + 8); // 8 AM to 8 PM
  }, []);

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 overflow-x-hidden pb-20 md:pb-8">
      {/* Top Header Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
        <div>
          <h1 className="mm-page-title flex items-center gap-2">
            Team Calendar
            <span className="text-xs font-normal px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
              {filteredMeetings.length} {filteredMeetings.length === 1 ? "Meeting" : "Meetings"}
            </span>
          </h1>
          <p className="mm-secondary mt-0.5">
            Google Calendar-style team scheduling with real-time organizer views.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openCreate()}
            className="mm-btn mm-btn-primary focus-ring flex items-center gap-1.5 shadow-sm"
          >
            <span className="text-base leading-none font-bold">+</span>
            <span>Schedule Meeting</span>
          </button>
        </div>
      </div>

      {/* Calendar Controls & Toolbar */}
      <div className="mm-card p-3 sm:p-4 mb-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-sm">
        {/* Date Navigation & Range Label */}
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <button
            type="button"
            onClick={navigateToday}
            className="mm-btn mm-btn-secondary h-8 px-2.5 text-xs font-medium focus-ring"
          >
            Today
          </button>
          <div className="flex items-center rounded-lg border border-border bg-background p-0.5 shadow-xs">
            <button
              type="button"
              onClick={navigatePrevious}
              aria-label="Previous time period"
              className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <button
              type="button"
              onClick={navigateNext}
              aria-label="Next time period"
              className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
          <h2 className="text-base sm:text-lg font-semibold text-foreground tracking-tight select-none">
            {viewRangeTitle}
          </h2>
        </div>

        {/* View Switcher Tabs & Filters */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-wrap">
          {/* Organizer Filter */}
          <div className="flex items-center gap-1.5">
            <label htmlFor="calendar-organizer-filter" className="sr-only">
              Filter by organizer
            </label>
            <select
              id="calendar-organizer-filter"
              value={organizerFilter}
              onChange={(e) => setOrganizerFilter(e.target.value)}
              className="mm-input h-8 text-xs py-0 px-2 min-w-[130px]"
            >
              <option value="all">👥 All Organizers</option>
              <option value="me">👤 My Meetings</option>
              {organizersList
                .filter((o) => !currentUser || o.id !== currentUser.id)
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
            </select>
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-1.5">
            <label htmlFor="calendar-status-filter" className="sr-only">
              Filter by status
            </label>
            <select
              id="calendar-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="mm-input h-8 text-xs py-0 px-2 min-w-[110px]"
            >
              <option value="all">⚡ All Statuses</option>
              <option value="scheduled">Scheduled / Open</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          {/* Search Input */}
          <div className="relative min-w-[140px] sm:min-w-[160px]">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search meetings…"
              className="mm-input h-8 text-xs py-0 pl-7 pr-2 w-full"
            />
            <svg
              className="w-3.5 h-3.5 absolute left-2 top-2.5 text-muted-foreground pointer-events-none"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>

          {/* View Mode Segmented Buttons */}
          <div className="flex items-center rounded-lg border border-border bg-muted/60 p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setView("month")}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                view === "month"
                  ? "bg-background text-foreground shadow-xs font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Month
            </button>
            <button
              type="button"
              onClick={() => setView("week")}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                view === "week"
                  ? "bg-background text-foreground shadow-xs font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Week
            </button>
            <button
              type="button"
              onClick={() => setView("day")}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                view === "day"
                  ? "bg-background text-foreground shadow-xs font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Day
            </button>
            <button
              type="button"
              onClick={() => setView("agenda")}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                view === "agenda"
                  ? "bg-background text-foreground shadow-xs font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Agenda
            </button>
          </div>
        </div>
      </div>

      {/* Status Legend Bar */}
      <div className="flex items-center gap-4 text-xs text-muted-foreground mb-3 px-1 overflow-x-auto whitespace-nowrap">
        <span className="font-medium text-foreground">Legend:</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-sky-500 shrink-0" />
          <span>Scheduled / Open</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
          <span>Completed / Held</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
          <span>Cancelled / No-show</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
          <span>Rescheduled</span>
        </span>
      </div>

      {/* Main Calendar View Body */}
      {isLoading ? (
        <PageLoading variant="cards" rows={5} label="Loading team calendar…" />
      ) : (
        <div className="mm-card overflow-hidden shadow-sm border border-border">
          {/* ======================================================== */}
          {/* MONTH VIEW */}
          {/* ======================================================== */}
          {view === "month" && (
            <div className="w-full select-none">
              {/* Day of Week Header */}
              <div className="grid grid-cols-7 border-b border-border bg-muted/40 text-center text-xs font-semibold text-muted-foreground py-2">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((dayName, idx) => (
                  <div key={dayName} className={idx >= 5 ? "text-muted-foreground/70" : ""}>
                    {dayName}
                  </div>
                ))}
              </div>

              {/* Weeks Grid */}
              <div className="divide-y divide-border">
                {monthCalendarWeeks.map((week, wIdx) => (
                  <div key={wIdx} className="grid grid-cols-7 divide-x divide-border min-h-[105px] sm:min-h-[125px]">
                    {week.map(({ date, isCurrentMonth }) => {
                      const dayMeetings = filteredMeetings.filter((m) =>
                        isSameDay(new Date(m.scheduledAt), date)
                      );
                      const isCurrToday = isToday(date);

                      return (
                        <div
                          key={date.toISOString()}
                          onClick={() => {
                            const d = new Date(date);
                            d.setHours(10, 0, 0, 0);
                            openCreate(d);
                          }}
                          className={`p-1.5 sm:p-2 transition-colors cursor-pointer group flex flex-col justify-between ${
                            !isCurrentMonth
                              ? "bg-muted/15 text-muted-foreground/40"
                              : "hover:bg-accent/40"
                          } ${isCurrToday ? "bg-primary/5" : ""}`}
                          title={`Click to schedule meeting on ${date.toDateString()}`}
                        >
                          {/* Day header */}
                          <div className="flex items-center justify-between mb-1">
                            <span
                              className={`text-xs inline-flex items-center justify-center rounded-full w-6 h-6 transition-colors ${
                                isCurrToday
                                  ? "bg-primary text-primary-foreground font-bold shadow-xs"
                                  : isCurrentMonth
                                  ? "font-medium text-foreground"
                                  : "text-muted-foreground/50"
                              }`}
                            >
                              {date.getDate()}
                            </span>
                            {dayMeetings.length > 0 && (
                              <span className="text-[10px] text-muted-foreground sm:hidden font-mono">
                                ({dayMeetings.length})
                              </span>
                            )}
                          </div>

                          {/* Meeting pills */}
                          <div className="space-y-1 flex-1 overflow-hidden">
                            {dayMeetings.slice(0, 3).map((m) => {
                              const badge = getOutcomeBadge(m.outcome);
                              const start = new Date(m.scheduledAt);
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openEdit(m);
                                  }}
                                  className={`w-full text-left px-1.5 py-0.5 rounded text-[11px] leading-tight border truncate block transition-transform hover:scale-[1.01] ${badge.pillClass}`}
                                  title={`${m.title} (${formatTime(start)}) - Organizer: ${
                                    m.user?.name || m.user?.email || "Team member"
                                  }`}
                                >
                                  <span className="font-semibold mr-1">{formatTime(start)}</span>
                                  <span>{m.title}</span>
                                </button>
                              );
                            })}
                            {dayMeetings.length > 3 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCurrentDate(date);
                                  setView("day");
                                }}
                                className="text-[10px] font-semibold text-primary hover:underline px-1 block text-left"
                              >
                                +{dayMeetings.length - 3} more
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* WEEK VIEW */}
          {/* ======================================================== */}
          {view === "week" && (
            <div className="w-full overflow-x-auto">
              <div className="min-w-[720px]">
                {/* 7 Days Header */}
                <div className="grid grid-cols-8 border-b border-border bg-muted/40 divide-x divide-border">
                  <div className="p-2 text-center text-xs font-semibold text-muted-foreground">
                    Time
                  </div>
                  {weekDays.map((date) => {
                    const isCurrToday = isToday(date);
                    return (
                      <div
                        key={date.toISOString()}
                        className={`p-2 text-center text-xs ${
                          isCurrToday ? "bg-primary/10 text-primary font-bold" : "text-muted-foreground"
                        }`}
                      >
                        <div className="uppercase tracking-wider text-[10px]">
                          {date.toLocaleDateString([], { weekday: "short" })}
                        </div>
                        <div
                          className={`mt-0.5 inline-flex items-center justify-center w-6 h-6 rounded-full text-sm ${
                            isCurrToday ? "bg-primary text-primary-foreground font-bold shadow-xs" : "font-medium text-foreground"
                          }`}
                        >
                          {date.getDate()}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Hourly Rows */}
                <div className="divide-y divide-border">
                  {calendarHours.map((hour) => {
                    const hourLabel = `${hour === 12 ? 12 : hour % 12}:00 ${hour >= 12 ? "PM" : "AM"}`;
                    return (
                      <div key={hour} className="grid grid-cols-8 divide-x divide-border min-h-[58px]">
                        {/* Time slot column */}
                        <div className="p-1.5 text-right text-[11px] font-mono text-muted-foreground/80 select-none">
                          {hourLabel}
                        </div>

                        {/* 7 Days columns for this hour */}
                        {weekDays.map((date) => {
                          const slotDate = new Date(date);
                          slotDate.setHours(hour, 0, 0, 0);

                          const slotMeetings = filteredMeetings.filter((m) => {
                            const d = new Date(m.scheduledAt);
                            return isSameDay(d, date) && d.getHours() === hour;
                          });

                          return (
                            <div
                              key={date.toISOString() + hour}
                              onClick={() => openCreate(slotDate)}
                              className="p-1 hover:bg-accent/40 transition-colors cursor-pointer relative group flex flex-col gap-1 overflow-hidden"
                              title={`Schedule meeting at ${hourLabel} on ${date.toDateString()}`}
                            >
                              {slotMeetings.map((m) => {
                                const badge = getOutcomeBadge(m.outcome);
                                const start = new Date(m.scheduledAt);
                                return (
                                  <div
                                    key={m.id}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openEdit(m);
                                    }}
                                    className={`p-1.5 rounded border text-xs shadow-xs transition-transform hover:scale-[1.01] ${badge.pillClass}`}
                                    title={`${m.title} - ${m.user?.name || "Team member"}`}
                                  >
                                    <div className="font-semibold truncate leading-tight">{m.title}</div>
                                    <div className="text-[10px] opacity-80 mt-0.5 truncate flex items-center gap-1">
                                      <span>
                                        {formatTime(start)}
                                        {m.durationMin ? ` - ${formatEndTime(start, m.durationMin)}` : ""}
                                      </span>
                                    </div>
                                    {m.user?.name && (
                                      <div className="text-[10px] opacity-75 truncate mt-0.5">
                                        👤 {m.user.name}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* DAY VIEW */}
          {/* ======================================================== */}
          {view === "day" && (
            <div className="w-full divide-y divide-border">
              {/* Day summary header */}
              <div className="p-4 bg-muted/30 flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h3 className="font-semibold text-base text-foreground">
                    {currentDate.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Click any hour slot to schedule.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openCreate(currentDate)}
                  className="mm-btn mm-btn-secondary h-8 text-xs px-3 focus-ring"
                >
                  + Add to this day
                </button>
              </div>

              {/* Hourly breakdown */}
              {calendarHours.map((hour) => {
                const hourDate = new Date(currentDate);
                hourDate.setHours(hour, 0, 0, 0);
                const hourLabel = `${hour === 12 ? 12 : hour % 12}:00 ${hour >= 12 ? "PM" : "AM"}`;

                const hourMeetings = filteredMeetings.filter((m) => {
                  const d = new Date(m.scheduledAt);
                  return isSameDay(d, currentDate) && d.getHours() === hour;
                });

                return (
                  <div
                    key={hour}
                    onClick={() => openCreate(hourDate)}
                    className="flex flex-col sm:flex-row items-stretch border-b border-border hover:bg-accent/25 transition-colors cursor-pointer group p-2 sm:p-3 gap-2"
                  >
                    <div className="w-20 text-xs font-mono font-medium text-muted-foreground shrink-0 select-none pt-1">
                      {hourLabel}
                    </div>
                    <div className="flex-1 space-y-2">
                      {!hourMeetings.length ? (
                        <div className="text-xs text-muted-foreground/40 italic py-1 group-hover:text-muted-foreground transition-colors">
                          + Available slot
                        </div>
                      ) : (
                        hourMeetings.map((m) => {
                          const badge = getOutcomeBadge(m.outcome);
                          const start = new Date(m.scheduledAt);
                          return (
                            <div
                              key={m.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                openEdit(m);
                              }}
                              className={`p-3 rounded-lg border shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3 ${badge.pillClass}`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold text-sm">{m.title}</span>
                                  <span className="text-xs px-2 py-0.5 rounded-full border bg-background/50">
                                    {badge.label}
                                  </span>
                                </div>
                                <div className="text-xs opacity-85 mt-1 flex items-center gap-3 flex-wrap">
                                  <span>
                                    🕒 {formatTime(start)}
                                    {m.durationMin ? ` (${m.durationMin} min)` : ""}
                                  </span>
                                  {m.user && (
                                    <span>👤 Organizer: {m.user.name || m.user.email}</span>
                                  )}
                                  {m.contact && (
                                    <span>
                                      🤝 Contact: {m.contact.name}
                                      {m.contact.company ? ` (${m.contact.company})` : ""}
                                    </span>
                                  )}
                                  {m.deal && <span>💼 Deal: {m.deal.title}</span>}
                                </div>
                                {m.notes && (
                                  <p className="text-xs mt-1.5 opacity-90 line-clamp-2">
                                    {m.notes}
                                  </p>
                                )}
                              </div>
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="flex items-center gap-1.5 shrink-0"
                              >
                                <button
                                  type="button"
                                  onClick={() => meetingCheck(m.id, "check-in")}
                                  className="mm-btn h-8 px-2.5 text-xs border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                                >
                                  Check In
                                </button>
                                <button
                                  type="button"
                                  onClick={() => meetingCheck(m.id, "check-out")}
                                  className="mm-btn h-8 px-2.5 text-xs border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                                >
                                  Check Out
                                </button>
                                <a
                                  href={`/dashboard/ai-sales?meetingId=${encodeURIComponent(m.id)}`}
                                  className="mm-btn mm-btn-secondary h-8 px-2.5 text-xs inline-flex items-center"
                                >
                                  AI Summary
                                </a>
                                <button
                                  type="button"
                                  onClick={() => openEdit(m)}
                                  className="mm-btn mm-btn-secondary h-8 px-2.5 text-xs"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(m.id, m.title)}
                                  className="mm-btn mm-btn-danger h-8 px-2 text-xs"
                                >
                                  Del
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ======================================================== */}
          {/* AGENDA / LIST VIEW */}
          {/* ======================================================== */}
          {view === "agenda" && (
            <div className="w-full p-4 space-y-3">
              {filteredMeetings.length === 0 ? (
                <EmptyState
                  title="No meetings found"
                  description="No meetings scheduled for this filter. Schedule a new meeting with a teammate or contact."
                  action={
                    <button
                      type="button"
                      onClick={() => openCreate()}
                      className="mm-btn mm-btn-primary focus-ring"
                    >
                      Schedule Meeting
                    </button>
                  }
                />
              ) : (
                filteredMeetings.map((m) => {
                  const badge = getOutcomeBadge(m.outcome);
                  const scheduled = new Date(m.scheduledAt);
                  return (
                    <div
                      key={m.id}
                      className="mm-card p-3.5 sm:p-4 flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-start hover:border-primary/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[13px] font-semibold text-foreground">{m.title}</span>
                          <span className={`text-[11px] px-2 py-0.5 rounded-full border ${badge.pillClass}`}>
                            {badge.label}
                          </span>
                        </div>
                        <div className="mm-secondary mt-1 flex items-center gap-3 flex-wrap text-xs">
                          <span>
                            📅 {scheduled.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" })} at {formatTime(scheduled)}
                            {m.durationMin ? ` (${m.durationMin}m)` : ""}
                          </span>
                          {m.user && (
                            <span>👤 Organizer: {m.user.name || m.user.email}</span>
                          )}
                          {m.contact && (
                            <span>
                              🤝 Contact: {m.contact.name}
                              {m.contact.company ? ` (${m.contact.company})` : ""}
                            </span>
                          )}
                          {m.deal && <span>💼 Deal: {m.deal.title}</span>}
                        </div>
                        {m.notes && (
                          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                            {m.notes}
                          </p>
                        )}
                      </div>
                      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 text-xs w-full sm:w-auto shrink-0">
                        <button
                          type="button"
                          onClick={() => meetingCheck(m.id, "check-in")}
                          className="mm-btn h-9 px-3 text-xs border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400 dark:hover:bg-emerald-950/60"
                        >
                          Check In
                        </button>
                        <button
                          type="button"
                          onClick={() => meetingCheck(m.id, "check-out")}
                          className="mm-btn h-9 px-3 text-xs border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-400 dark:hover:bg-amber-950/60"
                        >
                          Check Out
                        </button>
                        <a
                          href={`/dashboard/ai-sales?meetingId=${encodeURIComponent(m.id)}`}
                          className="mm-btn mm-btn-secondary h-9 px-3 text-xs inline-flex items-center justify-center text-center"
                        >
                          AI Summary
                        </a>
                        <button
                          type="button"
                          onClick={() => openEdit(m)}
                          className="mm-btn mm-btn-secondary h-9 px-3 text-xs"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(m.id, m.title)}
                          className="mm-btn mm-btn-danger h-9 px-3 text-xs"
                        >
                          Del
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* Export Bar at Bottom */}
      <div className="mt-4">
        <ExportFiltersBar module="meetings" token={token} />
      </div>

      {/* Schedule / Edit Meeting Modal */}
      {showModal && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4 bg-black/50 dark:bg-black/60">
          <div className="relative w-full bg-card border border-border shadow-lg rounded-t-xl sm:rounded-lg max-h-[min(92dvh,100dvh)] sm:max-h-[85vh] flex flex-col overflow-hidden sm:max-w-3xl">
            <div className="shrink-0 px-4 sm:px-5 py-3 border-b border-border flex items-center justify-between">
              <h3 className="font-semibold text-base tracking-tight">
                {editingMeeting ? "Edit Meeting" : "Schedule Meeting"}
              </h3>
              <button
                type="button"
                onClick={closeModal}
                className="text-muted-foreground hover:text-foreground text-sm p-1 rounded"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4">
              <form id="meeting-form" onSubmit={handleSubmit} className="adaptive-form space-y-4">
                
                {/* 1. MANDATORY CRM LEAD SELECTION */}
                <div className="p-3 bg-muted/40 border border-border rounded-lg space-y-1.5">
                  <LeadSelector
                    token={token}
                    selectedLead={selectedLead}
                    onSelectLead={handleSelectLead}
                    error={leadError}
                    disabled={isSubmitting}
                  />
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <span>ℹ️</span> Selecting a CRM Lead is mandatory. Every appointment is linked to an existing lead.
                  </p>
                </div>

                {/* 2. MEETING DETAILS */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
                  <div className="md:col-span-2">
                    <label className="mm-label">
                      Meeting Title <span className="text-rose-500">*</span>
                      <input
                        value={formData.title}
                        onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                        placeholder="e.g. Discovery & Demo Call"
                        className="mt-1 mm-input"
                        required
                      />
                    </label>
                  </div>

                  {/* Assigned Specialist / Team Member */}
                  <div>
                    <label className="mm-label">
                      Assigned Team Member / Specialist
                      <select
                        value={assignedUserId}
                        onChange={(e) => setAssignedUserId(e.target.value)}
                        className="mt-1 mm-input"
                      >
                        {organizersList.map((org) => (
                          <option key={org.id} value={org.id}>
                            {org.name || org.email} {org.id === currentUser?.id ? "(You)" : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {/* Meeting Link / Location */}
                  <div>
                    <label className="mm-label">
                      Meeting Link / Location
                      <input
                        value={meetingLink}
                        onChange={(e) => setMeetingLink(e.target.value)}
                        placeholder="https://meet.google.com/... or Zoom / Office"
                        className="mt-1 mm-input"
                      />
                    </label>
                  </div>

                  {/* Date & Time */}
                  <label className="mm-label">
                    Date & time <span className="text-rose-500">*</span>
                    <input
                      type="datetime-local"
                      value={formData.scheduledAt}
                      onChange={(e) => setFormData({ ...formData, scheduledAt: e.target.value })}
                      className="mt-1 mm-input"
                      required
                    />
                  </label>

                  {/* Duration */}
                  <label className="mm-label">
                    Duration (minutes)
                    <input
                      value={formData.durationMin}
                      onChange={(e) => setFormData({ ...formData, durationMin: e.target.value })}
                      placeholder="e.g. 30"
                      type="number"
                      min="5"
                      step="5"
                      className="mt-1 mm-input"
                    />
                  </label>

                  {/* Notes / Agenda */}
                  <div className="md:col-span-2">
                    <label className="mm-label">
                      Notes / Agenda
                      <textarea
                        value={formData.notes}
                        onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                        placeholder="Meeting agenda, discussion topics, preparation notes..."
                        className="mt-1 mm-input min-h-20"
                      />
                    </label>
                  </div>

                  {/* Outcome */}
                  <div className="md:col-span-2">
                    <label className="mm-label">
                      Outcome / Status
                      <input
                        value={formData.outcome}
                        onChange={(e) => setFormData({ ...formData, outcome: e.target.value })}
                        placeholder="e.g. Scheduled, Completed, Cancelled, Rescheduled"
                        className="mt-1 mm-input"
                      />
                    </label>
                  </div>
                </div>

                {/* 3. CUSTOM FIELDS */}
                <CustomFieldsFormSection
                  entity="meeting"
                  values={customFields}
                  onChange={setCustomFields}
                  disabled={isSubmitting}
                />

                {/* 4. WHATSAPP APPOINTMENT CONFIRMATION */}
                <div className="border border-emerald-500/30 bg-emerald-500/5 dark:bg-emerald-950/10 rounded-lg p-3.5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={sendWhatsApp}
                        onChange={(e) => setSendWhatsApp(e.target.checked)}
                        className="w-4 h-4 text-emerald-600 rounded border-border focus:ring-emerald-500"
                      />
                      <span className="font-semibold text-sm text-foreground">
                        Send WhatsApp Appointment Confirmation
                      </span>
                    </label>
                    <span className="text-[10px] font-medium tracking-wide uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                      WhatsApp Notification
                    </span>
                  </div>

                  {sendWhatsApp && (
                    <div className="space-y-3 pt-2 border-t border-emerald-500/20">
                      {/* Recipient Phone & Consent Info */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-foreground mb-1">
                            Recipient WhatsApp Phone <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="tel"
                            value={whatsAppPhone}
                            onChange={(e) => setWhatsAppPhone(e.target.value)}
                            placeholder="+91 98765 43210"
                            className="w-full px-3 py-2 text-sm bg-background border border-border rounded-md focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                          />
                          {!whatsAppPhone && selectedLead && (
                            <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">
                              ⚠️ Selected lead does not have a phone number on file. Please enter one above.
                            </p>
                          )}
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-foreground mb-1">
                            Customer Opt-in Status
                          </label>
                          <div className="p-2 rounded border border-border bg-background text-xs flex items-center justify-between">
                            <span className="truncate max-w-[160px]">
                              {selectedLead ? `Lead: ${selectedLead.name}` : "No lead selected"}
                            </span>
                            {hasLeadConsent ? (
                              <span className="font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                                ✓ Opt-in Verified
                              </span>
                            ) : (
                              <span className="font-semibold text-rose-600 dark:text-rose-400 shrink-0" title="Customer has not provided explicit WhatsApp opt-in">
                                ✗ Consent Absent
                              </span>
                            )}
                          </div>
                          {!hasLeadConsent && selectedLead && (
                            <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
                              ⚠️ Customer messaging consent is absent for this contact. Obtain explicit opt-in before sending WhatsApp messages.
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Message Preview and Editable Box */}
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-semibold text-foreground">
                            Message Preview (Editable)
                          </label>
                          {isManualMessageEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsManualMessageEdit(false);
                                setWhatsAppMessage(
                                  buildDefaultWhatsAppMessage({
                                    leadName: selectedLead?.name,
                                    title: formData.title,
                                    scheduledAt: formData.scheduledAt,
                                    durationMin: formData.durationMin,
                                    meetingLink,
                                    employeeName: assignedEmployeeName,
                                  })
                                );
                              }}
                              className="text-[11px] text-emerald-600 hover:text-emerald-700 underline cursor-pointer"
                            >
                              Reset to default template
                            </button>
                          )}
                        </div>
                        <textarea
                          value={whatsAppMessage}
                          onChange={(e) => {
                            setIsManualMessageEdit(true);
                            setWhatsAppMessage(e.target.value);
                          }}
                          rows={8}
                          className="w-full p-2.5 text-xs font-mono bg-background border border-border rounded-md focus:outline-none focus:ring-1 focus:ring-emerald-500 leading-relaxed"
                          placeholder="Compose message..."
                        />
                        <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] text-muted-foreground">
                          <span className="font-semibold">Supported variables:</span>
                          <span className="bg-muted px-1 rounded">{"{{lead_name}}"}</span>
                          <span className="bg-muted px-1 rounded">{"{{appointment_title}}"}</span>
                          <span className="bg-muted px-1 rounded">{"{{appointment_date}}"}</span>
                          <span className="bg-muted px-1 rounded">{"{{appointment_time}}"}</span>
                          <span className="bg-muted px-1 rounded">{"{{duration}}"}</span>
                          <span className="bg-muted px-1 rounded">{"{{meeting_link}}"}</span>
                          <span className="bg-muted px-1 rounded">{"{{employee_name}}"}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Basic Mode manual dispatch banner */}
                  {whatsAppSendState === "pending_manual_send" && pendingBasicData && (
                    <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-lg space-y-2">
                      <div className="text-xs font-semibold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                        <span>📲</span> WhatsApp Basic Mode — Action Required
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        The appointment has been successfully saved. Because WhatsApp Cloud API is not connected, the confirmation message cannot be dispatched automatically in the background. Please click below to open WhatsApp and send the confirmation to <span className="font-mono font-medium text-foreground">{pendingBasicData.phone}</span>.
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {pendingBasicData.waUrl && (
                          <a
                            href={pendingBasicData.waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mm-btn mm-btn-primary h-8 px-3 text-xs bg-emerald-600 hover:bg-emerald-700 flex items-center gap-1.5 text-white"
                          >
                            <span>💬</span> Open WhatsApp to Send
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={closeModal}
                          className="mm-btn mm-btn-secondary h-8 px-3 text-xs"
                        >
                          I Have Sent It / Close
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Retry banner if WhatsApp failed */}
                  {whatsAppSendState === "failed" && whatsAppError && (
                    <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-lg flex items-center justify-between gap-2">
                      <div className="text-xs text-rose-700 dark:text-rose-300">
                        <span className="font-semibold">WhatsApp Delivery Failed:</span> {whatsAppError}
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          The appointment is saved in CRM. You can retry sending the confirmation below.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleRetryWhatsApp}
                        disabled={isRetryingWhatsApp}
                        className="px-3 py-1.5 text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white rounded cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        {isRetryingWhatsApp ? "Retrying..." : "Retry WhatsApp"}
                      </button>
                    </div>
                  )}
                </div>
              </form>
              {editingMeeting?.id ? (
                <div className="mt-4 pt-4 border-t border-border">
                  <NotesPanel
                    entityType="meeting"
                    entityId={editingMeeting.id}
                    compact
                    title="Attached notes"
                  />
                </div>
              ) : null}
            </div>
            <div className="shrink-0 border-t border-border px-4 sm:px-5 pt-3 modal-footer-safe bg-background-secondary/60 flex gap-2 relative z-10">
              <button
                type="button"
                onClick={closeModal}
                className="mm-btn mm-btn-secondary flex-1 touch-manipulation min-h-11"
              >
                {whatsAppSendState === "failed" || whatsAppSendState === "pending_manual_send" ? "Close" : "Cancel"}
              </button>
              {whatsAppSendState === "pending_manual_send" && pendingBasicData?.waUrl ? (
                <a
                  href={pendingBasicData.waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mm-btn mm-btn-primary flex-1 focus-ring touch-manipulation min-h-11 bg-emerald-600 hover:bg-emerald-700 flex items-center justify-center gap-1.5 text-white font-medium text-sm"
                >
                  <span>💬</span> Open WhatsApp to Send
                </a>
              ) : whatsAppSendState === "failed" ? (
                <button
                  type="button"
                  onClick={handleRetryWhatsApp}
                  disabled={isRetryingWhatsApp}
                  className="mm-btn mm-btn-primary flex-1 focus-ring touch-manipulation min-h-11 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50"
                >
                  {isRetryingWhatsApp ? "Retrying WhatsApp..." : "Retry WhatsApp Confirmation"}
                </button>
              ) : (
                <button
                  type="submit"
                  form="meeting-form"
                  disabled={isSubmitting}
                  className={`mm-btn mm-btn-primary flex-1 focus-ring touch-manipulation min-h-11 ${
                    isSubmitting ? "mm-btn-loading" : ""
                  }`}
                >
                  {isSubmitting ? "Saving..." : sendWhatsApp ? "Save & Send Confirmation" : "Save Appointment"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
