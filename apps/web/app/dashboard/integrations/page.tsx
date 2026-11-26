"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Script from "next/script";
import { useSearchParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import {
  api,
  type IntegrationSubscriptionItem,
  type IntegrationSubscriptionsSummary,
  type IntegrationOrderResult,
} from "@/lib/api";
import { toast } from "sonner";
import { PasswordInput } from "@/components/ui/PasswordInput";

// ── Types ─────────────────────────────────────────────────────────────

type IntegrationRow = {
  provider: string;
  isActive: boolean;
  configured: boolean;
  status: string;
  connectionStatus?: string;
  lastValidatedAt?: string | null;
  lastError?: string | null;
  businessId?: string | null;
  preferredMode?: "basic" | "enterprise";
  effectiveMode?: "basic" | "enterprise";
  modeLabel?: string;
  modeDescription?: string;
  enterpriseConnected?: boolean;
  webhook?: {
    callbackUrl?: string;
    verifyToken?: string | null;
    hasVerifyToken?: boolean;
    webhookVerifiedAt?: string | null;
    lastWebhookReceivedAt?: string | null;
    status?: string;
  } | null;
  configPreview?: {
    hasAccessToken?: boolean;
    accessTokenPreview?: string | null;
    phoneNumberId?: string | null;
    hasVerifyToken?: boolean;
    hasAppSecret?: boolean;
    verifyToken?: string | null;
    apiVersion?: string;
    displayName?: string | null;
    phoneDisplay?: string | null;
    wabaName?: string | null;
    wabaId?: string | null;
    qualityRating?: string | null;
    webhookVerifiedAt?: string | null;
    lastWebhookReceivedAt?: string | null;
    preferredMode?: "basic" | "enterprise";
  };
};

type HistoryItem = {
  id: string;
  to: string;
  body: string;
  status: string;
  createdAt: string;
  error?: string | null;
};

type ProviderCategory = "all" | "social" | "collab" | "pro" | "email";

type MarketplaceProvider = {
  id: string;
  name: string;
  category: ProviderCategory;
  categoryLabel: string;
  description: string;
  operational: boolean;
  iconBg: string;
  iconSvg: React.ReactNode;
};

// ── Provider Catalog ──────────────────────────────────────────────────

const MARKETPLACE_PROVIDERS: MarketplaceProvider[] = [
  {
    id: "whatsapp",
    name: "WhatsApp Business",
    category: "social",
    categoryLabel: "Social & Messaging",
    description: "Meta Cloud API & Click-to-Chat. Send automated alerts, manage customer conversations, and track real-time delivery receipts.",
    operational: true,
    iconBg: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
    iconSvg: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
      </svg>
    ),
  },
  {
    id: "instagram",
    name: "Instagram Direct",
    category: "social",
    categoryLabel: "Social & Messaging",
    description: "Sync direct messages, story mentions, and customer inquiries directly to the CRM unified communications hub.",
    operational: false,
    iconBg: "bg-pink-500/10 text-pink-600 dark:text-pink-400 border-pink-500/20",
    iconSvg: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <rect width="20" height="20" x="2" y="2" rx="5" ry="5" strokeWidth={2} />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11.37A4 4 0 1112.63 8 4 4 0 0116 11.37zm1.5-4.87h.01" />
      </svg>
    ),
  },
  {
    id: "facebook_messenger",
    name: "Facebook Messenger",
    category: "social",
    categoryLabel: "Social & Messaging",
    description: "Engage page visitors, auto-respond to prospective leads, and assign conversations to sales executives.",
    operational: false,
    iconBg: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20",
    iconSvg: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
      </svg>
    ),
  },
  {
    id: "facebook_pages",
    name: "Facebook Pages",
    category: "social",
    categoryLabel: "Social & Messaging",
    description: "Monitor customer reviews, sync post comments, and turn public interactions into qualified CRM leads.",
    operational: false,
    iconBg: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20",
    iconSvg: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 2h-3a5 5 0 00-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 011-1h3z" />
      </svg>
    ),
  },
  {
    id: "telegram",
    name: "Telegram Bot",
    category: "social",
    categoryLabel: "Social & Messaging",
    description: "Enterprise bot alerts, broadcast announcements, and customer support channels via Telegram Bot API.",
    operational: false,
    iconBg: "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20",
    iconSvg: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
      </svg>
    ),
  },
  {
    id: "slack",
    name: "Slack",
    category: "collab",
    categoryLabel: "Team Collaboration",
    description: "Instant channel notifications for newly created leads, deal stage updates, payment alerts, and team activity.",
    operational: false,
    iconBg: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
    iconSvg: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
      </svg>
    ),
  },
  {
    id: "microsoft_teams",
    name: "Microsoft Teams",
    category: "collab",
    categoryLabel: "Team Collaboration",
    description: "Sync calendar meetings, deliver automated pipeline briefings, and link CRM tasks inside Teams channels.",
    operational: false,
    iconBg: "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/20",
    iconSvg: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 01-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
  },
  {
    id: "discord",
    name: "Discord",
    category: "collab",
    categoryLabel: "Team Collaboration",
    description: "Real-time webhook events, community server alerts, and developer updates triggered by CRM workflows.",
    operational: false,
    iconBg: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20",
    iconSvg: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  },
  {
    id: "linkedin",
    name: "LinkedIn",
    category: "pro",
    categoryLabel: "Professional & Social",
    description: "Capture B2B lead generation forms, match prospective buyer profiles, and sync commercial inquiries.",
    operational: false,
    iconBg: "bg-blue-600/10 text-blue-700 dark:text-blue-300 border-blue-600/20",
    iconSvg: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 8a6 6 0 016 6v7h-4v-7a2 2 0 00-2-2 2 2 0 00-2 2v7h-4v-7a6 6 0 016-6zM2 9h4v12H2z" />
        <circle cx="4" cy="4" r="2" strokeWidth={2} />
      </svg>
    ),
  },
  {
    id: "x_twitter",
    name: "X / Twitter",
    category: "pro",
    categoryLabel: "Professional & Social",
    description: "Track brand keywords, monitor executive mentions, and route inbound support queries into CRM tickets.",
    operational: false,
    iconBg: "bg-neutral-500/10 text-neutral-800 dark:text-neutral-200 border-neutral-500/20",
    iconSvg: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
      </svg>
    ),
  },
  {
    id: "youtube",
    name: "YouTube",
    category: "pro",
    categoryLabel: "Professional & Social",
    description: "Monitor channel engagement, extract prospective leads from comments, and track marketing campaign conversions.",
    operational: false,
    iconBg: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20",
    iconSvg: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  },
  {
    id: "gmail",
    name: "Gmail",
    category: "email",
    categoryLabel: "Email & Communication",
    description: "Direct Google OAuth integration for sending personalized emails, logging thread history, and delivery tracking.",
    operational: true,
    iconBg: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20",
    iconSvg: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
      </svg>
    ),
  },
  {
    id: "google_chat",
    name: "Google Chat",
    category: "social",
    categoryLabel: "Social & Messaging",
    description: "Deliver real-time lead updates and pipeline milestones directly into Google Workspace Chat rooms.",
    operational: false,
    iconBg: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
    iconSvg: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8h2a2 2 0 012 2v6a2 2 0 01-2 2h-2v4l-4-4H9a1.994 1.994 0 01-1.414-.586m0 0L11 14h4a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2v4l.586-.586z" />
      </svg>
    ),
  },
  {
    id: "email_smtp",
    name: "Email SMTP",
    category: "email",
    categoryLabel: "Email & Communication",
    description: "Custom transactional SMTP mailer with TLS/SSL encryption, custom domain sender, and delivery receipts.",
    operational: true,
    iconBg: "bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/20",
    iconSvg: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 12a4 4 0 10-8 0 4 4 0 008 0zm0 0v1.5a2.5 2.5 0 005 0V12a9 9 0 10-9 9m4.5-1.206a8.959 8.959 0 01-4.5 1.207" />
      </svg>
    ),
  },
];

const CALLBACK_URL =
  process.env.NEXT_PUBLIC_WHATSAPP_WEBHOOK_URL ||
  "https://api.massivementor.in/api/integrations/whatsapp/webhook";

function randomVerifyToken(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return `mm_wa_${Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")}`;
}

async function copyText(label: string, text: string) {
  if (!text) {
    toast.error(`Nothing to copy for ${label}`);
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${label} copied`);
  } catch {
    toast.error("Could not copy — select and copy manually");
  }
}

function StepRow({
  done,
  active,
  label,
  detail,
}: {
  done: boolean;
  active?: boolean;
  label: string;
  detail?: string;
}) {
  return (
    <div
      className={`flex items-start gap-3 rounded-lg border px-3 py-2 ${
        done
          ? "border-border bg-muted/40"
          : active
            ? "border-primary/40 bg-muted/30"
            : "border-border bg-card"
      }`}
    >
      <span
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
          done
            ? "bg-emerald-600 text-white"
            : active
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-muted-foreground"
        }`}
      >
        {done ? "✓" : "·"}
      </span>
      <div className="min-w-0">
        <div className="text-sm font-medium text-foreground">{label}</div>
        {detail ? <p className="mm-secondary mt-0.5">{detail}</p> : null}
      </div>
    </div>
  );
}

// ── Main Page Component ───────────────────────────────────────────────

export default function IntegrationsPage() {
  const { token, user } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();

  // Active Tab
  const initialTab = searchParams.get("tab") || "marketplace";
  const [activeTab, setActiveTab] = useState<"marketplace" | "my-integrations" | "billing">(
    initialTab === "my-integrations" || initialTab === "billing" ? initialTab : "marketplace"
  );

  const handleTabChange = (tab: "marketplace" | "my-integrations" | "billing") => {
    setActiveTab(tab);
    router.replace(`/dashboard/integrations?tab=${tab}`);
  };

  // State: Integrations & Subscriptions
  const [integrations, setIntegrations] = useState<IntegrationRow[]>([]);
  const [subscriptions, setSubscriptions] = useState<IntegrationSubscriptionItem[]>([]);
  const [subSummary, setSubSummary] = useState<IntegrationSubscriptionsSummary | null>(null);
  const [paymentHistory, setPaymentHistory] = useState<
    Array<{
      id: string;
      subscriptionId: string;
      amount: number;
      currency: string;
      status: string;
      invoiceNumber?: string | null;
      createdAt: string;
    }>
  >([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filter State for Marketplace
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<ProviderCategory>("all");

  // WhatsApp form state (preserved exactly)
  const [accessToken, setAccessToken] = useState("");
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [wabaId, setWabaId] = useState("");
  const [verifyToken, setVerifyToken] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [apiVersion, setApiVersion] = useState("v19.0");
  const [saving, setSaving] = useState(false);
  const [validating, setValidating] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [testConnResult, setTestConnResult] = useState<"Connected" | "Failed" | null>(null);
  const [testTo, setTestTo] = useState("");
  const [testMsg, setTestMsg] = useState("Hello from Massive Mentor CRM — connection test.");
  const [sending, setSending] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [savingMode, setSavingMode] = useState(false);

  // Google Calendar Integration State
  const [calendarStatus, setCalendarStatus] = useState<{
    connected: boolean;
    status: string;
    email?: string | null;
    scopes?: string | null;
    lastValidatedAt?: string | null;
    reconnectRequired?: boolean;
    lastError?: string | null;
  }>({ connected: false, status: "not_connected" });
  const [loadingCalendar, setLoadingCalendar] = useState(false);
  const [testingCalendar, setTestingCalendar] = useState(false);
  const [disconnectingCalendar, setDisconnectingCalendar] = useState(false);

  // Checkout modal state
  const [checkoutProvider, setCheckoutProvider] = useState<MarketplaceProvider | null>(null);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [pendingOrder, setPendingOrder] = useState<IntegrationOrderResult | null>(null);
  const [checkoutMode, setCheckoutMode] = useState<"onetime" | "recurring">("onetime");

  // Cancellation modal state
  const [cancellingSub, setCancellingSub] = useState<IntegrationSubscriptionItem | null>(null);
  const [cancellingLoading, setCancellingLoading] = useState(false);

  // Active subscriptions map by provider
  const activeSubByProvider = useMemo(() => {
    const map = new Map<string, IntegrationSubscriptionItem>();
    for (const sub of subscriptions) {
      if (sub.status === "active") {
        map.set(sub.provider.toLowerCase(), sub);
      }
    }
    return map;
  }, [subscriptions]);

  const wa = integrations.find((i) => i.provider === "whatsapp");
  const preferredMode: "basic" | "enterprise" =
    wa?.preferredMode || wa?.configPreview?.preferredMode || "basic";
  const effectiveMode: "basic" | "enterprise" = wa?.effectiveMode || "basic";
  const enterpriseConnected = !!wa?.enterpriseConnected;

  const connectionStatus = useMemo(
    () => (wa?.connectionStatus || wa?.status || "not_connected").toLowerCase(),
    [wa]
  );

  const displayVerifyToken =
    verifyToken.trim() || wa?.webhook?.verifyToken || wa?.configPreview?.verifyToken || "";
  const webhookVerified = !!(wa?.webhook?.webhookVerifiedAt || wa?.configPreview?.webhookVerifiedAt);
  const lastWebhookAt =
    wa?.webhook?.lastWebhookReceivedAt || wa?.configPreview?.lastWebhookReceivedAt || null;

  const step1Done = webhookVerified || !!lastWebhookAt;
  const step2Done = !!(
    wa?.configured &&
    wa?.lastValidatedAt &&
    connectionStatus !== "invalid_token" &&
    connectionStatus !== "not_connected"
  );
  const step3Done = connectionStatus === "connected";

  // Data Loading
  const load = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    try {
      const [intRes, subRes] = await Promise.all([
        api.get<{ integrations: IntegrationRow[] }>("/integrations", token),
        api.getIntegrationSubscriptions(token),
      ]);

      if (intRes.success && intRes.data?.integrations) {
        setIntegrations(intRes.data.integrations);
        const w = intRes.data.integrations.find((i) => i.provider === "whatsapp");
        if (w?.configPreview?.phoneNumberId) setPhoneNumberId(w.configPreview.phoneNumberId);
        if (w?.configPreview?.wabaId) setWabaId(w.configPreview.wabaId);
        if (w?.configPreview?.apiVersion) setApiVersion(w.configPreview.apiVersion);
        const vt = w?.webhook?.verifyToken || w?.configPreview?.verifyToken;
        if (vt) setVerifyToken((prev) => prev || vt);
      }

      if (subRes.success && subRes.data) {
        setSubscriptions(subRes.data.subscriptions || []);
        setSubSummary(subRes.data.summary || null);
      }
    } catch {
      toast.error("Failed to load integrations and subscriptions");
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  const loadHistory = useCallback(async () => {
    if (!token) return;
    const res = await api.get<{ items?: HistoryItem[] }>(
      "/integrations/whatsapp/history?pageSize=20",
      token
    );
    if (res.success && res.data) {
      setHistory((res.data as { items?: HistoryItem[] }).items || []);
    }
  }, [token]);

  const loadCalendarStatus = useCallback(async () => {
    if (!token) return;
    const res = await api.get<{
      connected: boolean;
      status: string;
      email?: string | null;
      scopes?: string | null;
      lastValidatedAt?: string | null;
      reconnectRequired?: boolean;
      lastError?: string | null;
    }>("/integrations/google-calendar/status", token);
    if (res.success && res.data) {
      setCalendarStatus(res.data);
    }
  }, [token]);

  useEffect(() => {
    load();
    loadHistory();
    loadCalendarStatus();

    // Check OAuth return query parameters
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const gCal = params.get("google_calendar");
      if (gCal === "connected") {
        const email = params.get("email");
        toast.success(`Google Calendar successfully connected${email ? ` (${decodeURIComponent(email)})` : ""}!`);
        window.history.replaceState({}, document.title, window.location.pathname);
      } else if (gCal === "error") {
        const msg = params.get("message") || "Authorization failed";
        toast.error(`Google Calendar connection failed: ${decodeURIComponent(msg)}`);
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }
  }, [load, loadHistory, loadCalendarStatus]);

  const connectCalendar = async () => {
    if (!token) return;
    setLoadingCalendar(true);
    const res = await api.get<{ authUrl: string }>("/integrations/google-calendar/auth-url", token);
    setLoadingCalendar(false);
    if (res.success && res.data?.authUrl) {
      window.location.href = res.data.authUrl;
    } else {
      toast.error(res.error || "Failed to initiate Google Calendar connection");
    }
  };

  const testCalendar = async () => {
    if (!token) return;
    setTestingCalendar(true);
    const res = await api.post<{ ok: boolean; email?: string; summary?: string; timeZone?: string; error?: string }>(
      "/integrations/google-calendar/test-connection",
      {},
      token
    );
    setTestingCalendar(false);
    if (res.success && res.data?.ok) {
      toast.success(`Calendar verified: ${res.data.summary || "Primary"} (${res.data.timeZone || "UTC"})`);
      await loadCalendarStatus();
    } else {
      toast.error(res.data?.error || res.error || "Connection test failed");
    }
  };

  const disconnectCalendar = async () => {
    if (!token) return;
    if (!window.confirm("Are you sure you want to disconnect Google Calendar?")) return;
    setDisconnectingCalendar(true);
    const res = await api.post<{ success: boolean; message: string }>(
      "/integrations/google-calendar/disconnect",
      {},
      token
    );
    setDisconnectingCalendar(false);
    if (res.success) {
      toast.success(res.data?.message || "Google Calendar disconnected");
      await loadCalendarStatus();
    } else {
      toast.error(res.error || "Failed to disconnect Google Calendar");
    }
  };

  // WhatsApp Operations (preserved)
  const validateOnly = async () => {
    if (!token) return;
    if (!accessToken.trim() || !phoneNumberId.trim()) {
      toast.error("Access Token and Phone Number ID are required to validate");
      return;
    }
    setValidating(true);
    setTestConnResult(null);
    const res = await api.post(
      "/integrations/whatsapp/validate",
      {
        accessToken: accessToken.trim().replace(/^Bearer\s+/i, "").trim(),
        phoneNumberId: phoneNumberId.trim(),
        wabaId: wabaId.trim() || undefined,
        apiVersion,
      },
      token
    );
    setValidating(false);
    if (res.success && res.data) {
      const d = res.data as { displayName?: string; phoneDisplay?: string; wabaName?: string };
      setTestConnResult("Connected");
      toast.success(
        [
          d.displayName ? `Number: ${d.displayName}` : "Credentials valid",
          d.phoneDisplay ? `Phone: ${d.phoneDisplay}` : null,
          d.wabaName ? `WABA: ${d.wabaName}` : null,
        ]
          .filter(Boolean)
          .join(" · ")
      );
    } else {
      setTestConnResult("Failed");
      toast.error(res.error || "Validation failed");
    }
  };

  const testConnection = async () => {
    if (!token) return;
    if (accessToken.trim() && phoneNumberId.trim()) {
      await validateOnly();
      return;
    }
    setTestingConn(true);
    setTestConnResult(null);
    const res = await api.post("/integrations/whatsapp/test-connection", {}, token);
    setTestingConn(false);
    if (res.success && res.data) {
      const d = res.data as { status?: string; displayName?: string; wabaName?: string };
      setTestConnResult("Connected");
      toast.success(
        [d.status || "Connected", d.displayName ? `· ${d.displayName}` : null, d.wabaName ? `· ${d.wabaName}` : null]
          .filter(Boolean)
          .join(" ")
      );
      await load();
    } else {
      setTestConnResult("Failed");
      toast.error(res.error || "Connection failed");
      await load();
    }
  };

  const saveWhatsApp = async () => {
    if (!token) return;
    if (!phoneNumberId.trim()) {
      toast.error("Phone Number ID is required");
      return;
    }
    if (!accessToken.trim() && !wa?.configPreview?.hasAccessToken) {
      toast.error("Access Token is required");
      return;
    }
    const vt = verifyToken.trim() || randomVerifyToken();
    if (!verifyToken.trim()) setVerifyToken(vt);

    setSaving(true);
    const config: Record<string, string> = {
      phoneNumberId: phoneNumberId.trim(),
      apiVersion: apiVersion || "v19.0",
      verifyToken: vt,
    };
    if (wabaId.trim()) config.wabaId = wabaId.trim();
    if (accessToken.trim()) config.accessToken = accessToken.trim().replace(/^Bearer\s+/i, "").trim();
    if (appSecret.trim()) config.appSecret = appSecret.trim();

    const res = await api.post("/integrations/configure", { provider: "whatsapp", config }, token);
    setSaving(false);
    if (res.success) {
      const data = res.data as {
        integration?: {
          status?: string;
          displayName?: string;
          wabaName?: string;
          webhook?: { verifyToken?: string };
        };
      };
      const ig = data?.integration;
      if (ig?.webhook?.verifyToken) setVerifyToken(ig.webhook.verifyToken);
      toast.success(
        ig?.status === "verification_pending"
          ? "Credentials saved — complete webhook setup (Step 1)"
          : "WhatsApp connected"
      );
      setAccessToken("");
      setAppSecret("");
      setTestConnResult("Connected");
      await load();
    } else {
      setTestConnResult("Failed");
      toast.error(res.error || "Failed to save — credentials not valid");
    }
  };

  const setPreferredMode = async (mode: "basic" | "enterprise") => {
    if (!token) return;
    if (mode === "enterprise" && !enterpriseConnected && !wa?.configured) {
      toast.message("Enterprise Mode needs Cloud API credentials below. You can still use Basic Mode now.");
    }
    setSavingMode(true);
    const res = await api.setWhatsAppPreferredMode(mode, token);
    setSavingMode(false);
    if (res.success && res.data) {
      toast.success(
        res.data.mode === "enterprise"
          ? "Enterprise Mode — automatic WhatsApp delivery"
          : "Basic Mode — messages open in WhatsApp (no setup required)"
      );
      await load();
    } else {
      toast.error(res.error || "Could not update preferred mode");
    }
  };

  const sendTest = async () => {
    if (!token) return;
    if (!testTo.trim() || !testMsg.trim()) {
      toast.error("Phone and message are required");
      return;
    }
    setSending(true);
    const res = await api.sendWhatsAppMessage(
      { to: testTo.trim(), message: testMsg.trim() },
      token
    );
    setSending(false);
    if (res.success && res.data) {
      const d = res.data as { mode?: string; status?: string; uiHint?: string; basic?: { waUrl?: string } };
      if (d.mode === "basic" || d.basic?.waUrl) {
        if (d.basic?.waUrl) {
          window.open(d.basic.waUrl, "_blank", "noopener,noreferrer");
        }
        toast.message(d.uiHint || "Opening WhatsApp...");
        return;
      }
      const st = d.status || "sent";
      toast.success(`Test WhatsApp message ${st}`);
      await loadHistory();
    } else {
      const err = res.error || "";
      if (/not configured|access token|phone number id|cloud api/i.test(err)) {
        toast.message("Opening WhatsApp...");
      } else {
        toast.error(err || "Could not send");
      }
    }
  };

  // ── Checkout & Subscription Operations ──────────────────────────────

  const handleStartSubscribe = (provider: MarketplaceProvider) => {
    if (!token) {
      toast.error("Please sign in to subscribe to integrations.");
      return;
    }
    const activeSub = subscriptions.find(
      (s) => s.provider.toLowerCase() === provider.id.toLowerCase() && s.status === "active"
    );
    if (activeSub) {
      toast.info(`${provider.name} is already active for this workspace.`);
      return;
    }
    setCheckoutProvider(provider);
    setCheckoutMode("onetime");
    setPendingOrder(null);
  };

  const handleProceedGenuineCheckout = async () => {
    if (!token || !checkoutProvider) return;
    if (!window.Razorpay) {
      toast.error("Razorpay SDK not loaded. Refresh and try again.");
      return;
    }
    setCheckoutLoading(true);
    try {
      if (checkoutMode === "recurring") {
        const mandateRes = await api.createRecurringMandate(
          {
            type: "integration_addon",
            provider: checkoutProvider.id,
          },
          token
        );
        if (!mandateRes.success || !mandateRes.data) {
          toast.error(mandateRes.error || "Failed to initialize recurring mandate");
          setCheckoutLoading(false);
          return;
        }
        const mandate = mandateRes.data;
        const rzp = new window.Razorpay({
          key: mandate.keyId,
          subscription_id: mandate.subscriptionId,
          name: "Massive Mentor CRM",
          description: `${checkoutProvider.name} Integration AutoPay`,
          prefill: {
            name: user?.name || "",
            email: user?.email || "",
          },
          theme: { color: "#7c3aed" },
          handler: async (resp: {
            razorpay_subscription_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            const verify = await api.verifyRecurringMandate(
              {
                razorpaySubscriptionId: resp.razorpay_subscription_id,
                razorpayPaymentId: resp.razorpay_payment_id,
                razorpaySignature: resp.razorpay_signature,
              },
              token
            );
            if (verify.success) {
              toast.success(`${checkoutProvider.name} AutoPay activated!`);
              setCheckoutProvider(null);
              setPendingOrder(null);
              await load();
              handleTabChange("billing");
            } else {
              toast.error(verify.error || "Mandate verification failed");
            }
            setCheckoutLoading(false);
          },
          modal: {
            ondismiss: () => setCheckoutLoading(false),
          },
        });
        rzp.open();
      } else {
        const res = await api.createIntegrationSubscriptionOrder(checkoutProvider.id, token);
        if (!res.success || !res.data) {
          toast.error(res.error || "Failed to create subscription order");
          setCheckoutLoading(false);
          return;
        }
        if (res.data.reactivatedWithoutCharge) {
          toast.success(res.data.message || `${checkoutProvider.name} subscription reactivated!`);
          setCheckoutProvider(null);
          setPendingOrder(null);
          setCheckoutLoading(false);
          await load();
          handleTabChange("billing");
          return;
        }
        const orderData = res.data.order || (res.data.orderId ? (res.data as unknown as IntegrationOrderResult) : null);
        if (!orderData || !orderData.orderId) {
          toast.error("Failed to retrieve valid order details. Please try again.");
          setCheckoutLoading(false);
          return;
        }

        const rzp = new window.Razorpay({
          key: orderData.keyId,
          amount: orderData.amount,
          currency: orderData.currency,
          name: "Massive Mentor CRM",
          description: `${checkoutProvider.name} Integration Add-on`,
          order_id: orderData.orderId,
          prefill: {
            name: user?.name || "",
            email: user?.email || "",
          },
          theme: { color: "#7c3aed" },
          handler: async (resp: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            const verify = await api.verifyIntegrationSubscriptionPayment(
              {
                provider: checkoutProvider.id,
                razorpayOrderId: resp.razorpay_order_id,
                razorpayPaymentId: resp.razorpay_payment_id,
                razorpaySignature: resp.razorpay_signature,
              },
              token
            );
            if (verify.success) {
              toast.success(`${checkoutProvider.name} subscription activated!`);
              setCheckoutProvider(null);
              setPendingOrder(null);
              await load();
              handleTabChange("billing");
            } else {
              toast.error(verify.error || "Payment verification failed");
            }
            setCheckoutLoading(false);
          },
          modal: {
            ondismiss: () => setCheckoutLoading(false),
          },
        });
        rzp.open();
      }
    } catch (err: unknown) {
      toast.error((err instanceof Error ? err.message : undefined) || "Checkout failed to initialize");
      setCheckoutLoading(false);
    }
  };

  const handleCancelSubscription = async () => {
    if (!token || !cancellingSub) return;
    setCancellingLoading(true);
    try {
      const isRecurring = !!cancellingSub.recurring?.razorpaySubscriptionId;
      const res = isRecurring
        ? await api.cancelRecurringMandate({ type: "integration_addon", provider: cancellingSub.provider }, token)
        : await api.cancelIntegrationSubscription(cancellingSub.provider, token);

      if (res.success) {
        toast.success(`Renewal cancelled for ${cancellingSub.provider.toUpperCase()}`);
        setCancellingSub(null);
        await load();
      } else {
        toast.error(res.error || "Cancellation failed");
      }
    } catch {
      toast.error("Network error during cancellation");
    } finally {
      setCancellingLoading(false);
    }
  };

  // ── Filtered Marketplace Providers ──────────────────────────────────

  const filteredProviders = useMemo(() => {
    return MARKETPLACE_PROVIDERS.filter((p) => {
      const matchesCategory = selectedCategory === "all" || p.category === selectedCategory;
      const matchesSearch =
        searchQuery.trim() === "" ||
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.description.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [selectedCategory, searchQuery]);

  // ── Render ──────────────────────────────────────────────────────────

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 overflow-x-hidden pb-24 md:pb-12">
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Integrations & Add-on Marketplace
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Connect third-party communications, social channels, and enterprise messaging to your CRM.
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-1.5 p-1 bg-muted rounded-xl border border-border shrink-0">
          <button
            type="button"
            onClick={() => handleTabChange("marketplace")}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              activeTab === "marketplace"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Marketplace
          </button>
          <button
            type="button"
            onClick={() => handleTabChange("my-integrations")}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              activeTab === "my-integrations"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            My Integrations
          </button>
          <button
            type="button"
            onClick={() => handleTabChange("billing")}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              activeTab === "billing"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Subscription & Billing
            {subSummary && subSummary.activeCount > 0 && (
              <span className="ml-1.5 px-1.5 py-0.2 rounded-full text-[10px] bg-primary/20 text-primary font-bold">
                {subSummary.activeCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-48 rounded-xl bg-card border border-border animate-pulse" />
          <div className="h-48 rounded-xl bg-card border border-border animate-pulse" />
          <div className="h-48 rounded-xl bg-card border border-border animate-pulse" />
        </div>
      ) : (
        <>
          {/* ========================================================================= */}
          {/* TAB 1: INTEGRATION MARKETPLACE */}
          {/* ========================================================================= */}
          {activeTab === "marketplace" && (
            <div className="space-y-6">
              {/* Search & Categories */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-card p-3 rounded-xl border border-border">
                {/* Search Input */}
                <div className="relative flex-1 max-w-md">
                  <span className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-muted-foreground">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                  </span>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search 14 providers by name or capability..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary text-foreground"
                  />
                </div>

                {/* Category Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: "all", label: "All (14)" },
                      { id: "social", label: "Social & Messaging" },
                      { id: "collab", label: "Team Collaboration" },
                      { id: "pro", label: "Professional" },
                      { id: "email", label: "Email" },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`px-2.5 py-1 text-xs rounded-lg font-medium transition-colors ${
                        selectedCategory === cat.id
                          ? "bg-primary text-primary-foreground font-semibold"
                          : "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Google Calendar Integration Section */}
          <section className="mm-card p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 20a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zm0-12H5V6h14v2zm-7 5h5v5h-5v-5z"/>
                  </svg>
                </div>
                <div>
                  <h2 className="text-base font-semibold">Google Calendar</h2>
                  <p className="mm-secondary text-xs sm:text-sm mt-0.5">
                    Sync meetings, product demos, and client appointments directly to your Google Calendar.
                  </p>
                </div>
              </div>
              <div>
                {calendarStatus.connected ? (
                  <span className="mm-badge mm-badge-success">Connected</span>
                ) : calendarStatus.reconnectRequired || calendarStatus.status === "reconnect_required" ? (
                  <span className="mm-badge mm-badge-danger">Reconnect Required</span>
                ) : calendarStatus.status === "invalid_token" ? (
                  <span className="mm-badge mm-badge-danger">Reconnection Required</span>
                ) : (
                  <span className="mm-badge">Not Connected</span>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-border bg-muted/30 p-3.5 sm:p-4 my-3 text-xs sm:text-sm">
              {calendarStatus.connected ? (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="mm-secondary">Connected Google Account:</span>{" "}
                      <span className="font-semibold text-foreground">
                        {calendarStatus.email || "Primary Calendar"}
                      </span>
                    </div>
                    {calendarStatus.lastValidatedAt && (
                      <div className="text-xs text-muted-foreground">
                        Last verified: {new Date(calendarStatus.lastValidatedAt).toLocaleString()}
                      </div>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Active Scopes: <code className="bg-muted px-1.5 py-0.5 rounded">calendar.events</code> (Event read/write). Gmail access is strictly excluded.
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={testingCalendar}
                      onClick={testCalendar}
                      className="mm-btn mm-btn-secondary text-xs disabled:opacity-40"
                    >
                      {testingCalendar ? "Verifying..." : "Test Calendar Connection"}
                    </button>
                    <button
                      type="button"
                      disabled={disconnectingCalendar}
                      onClick={disconnectCalendar}
                      className="mm-btn mm-btn-danger text-xs disabled:opacity-40"
                    >
                      {disconnectingCalendar ? "Disconnecting..." : "Disconnect Google Calendar"}
                    </button>
                  </div>
                </div>
              ) : calendarStatus.reconnectRequired || calendarStatus.status === "reconnect_required" ? (
                <div className="space-y-3">
                  <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg text-xs text-amber-800 dark:text-amber-200">
                    <div className="font-semibold flex items-center gap-1.5 mb-1">
                      <span>⚠️</span> Action Required: Calendar Permission Missing
                    </div>
                    <p className="leading-relaxed">
                      {calendarStatus.lastError ||
                        "The connected Google Account is missing the required calendar.events scope. Please reconnect and ensure you check the box to grant calendar event access on Google's consent screen."}
                    </p>
                    {calendarStatus.email && (
                      <p className="mt-1 text-[11px] opacity-80">
                        Connected Account: <span className="font-mono">{calendarStatus.email}</span>
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={loadingCalendar}
                      onClick={connectCalendar}
                      className="mm-btn mm-btn-primary flex items-center gap-2 disabled:opacity-40"
                    >
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FBBC05"/>
                        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335"/>
                      </svg>
                      {loadingCalendar ? "Connecting to Google..." : "Reconnect Google Calendar"}
                    </button>
                    <button
                      type="button"
                      disabled={disconnectingCalendar}
                      onClick={disconnectCalendar}
                      className="mm-btn mm-btn-secondary text-xs disabled:opacity-40"
                    >
                      {disconnectingCalendar ? "Disconnecting..." : "Disconnect"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="mm-secondary leading-relaxed">
                    Connect your Google account to automatically synchronize meetings booked in Massive Mentor CRM. Events created for leads, deals, and clients will appear on your Google Calendar with automated Google Meet links.
                  </p>
                  <div className="rounded border border-primary/20 bg-primary/5 p-2.5 text-xs text-primary">
                    🔒 <strong>Privacy & Security Boundary:</strong> Only event scheduling permission (<code className="font-mono">calendar.events</code>) is requested. Your inbox, messages, and Gmail are completely untouched.
                  </div>
                  <button
                    type="button"
                    disabled={loadingCalendar}
                    onClick={connectCalendar}
                    className="mm-btn mm-btn-primary flex items-center gap-2 disabled:opacity-40 mt-2"
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FBBC05"/>
                      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335"/>
                    </svg>
                    {loadingCalendar ? "Connecting to Google..." : "Connect with Google"}
                  </button>
                </div>
              )}
            </div>
          </section>

              {/* Provider Cards Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredProviders.map((provider) => {
                  const sub = activeSubByProvider.get(provider.id);
                  const isSubscribed = !!sub;

                  return (
                    <div
                      key={provider.id}
                      className="flex flex-col justify-between bg-card rounded-xl border border-border p-4 sm:p-5 hover:border-primary/40 transition-all shadow-sm"
                    >
                      <div>
                        {/* Card Header */}
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <div className="flex items-center gap-3">
                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center border ${provider.iconBg}`}>
                              {provider.iconSvg}
                            </div>
                            <div>
                              <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                                {provider.name}
                              </h3>
                              <span className="text-[11px] text-muted-foreground">
                                {provider.categoryLabel}
                              </span>
                            </div>
                          </div>

                          {/* Operational vs Coming Soon */}
                          {provider.operational ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                              Operational
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-muted text-muted-foreground border border-border">
                              Coming Soon
                            </span>
                          )}
                        </div>

                        {/* Description */}
                        <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3 mb-4">
                          {provider.description}
                        </p>
                      </div>

                      {/* Card Footer: Pricing & Action */}
                      <div className="pt-3 border-t border-border mt-2 space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <div>
                            <span className="text-sm font-bold text-foreground">₹599</span>
                            <span className="text-muted-foreground"> / month</span>
                          </div>
                          <span className="text-[10px] text-muted-foreground">+ 18% GST (₹107.82)</span>
                        </div>

                        {/* Subscription status indicator */}
                        {isSubscribed && (
                          <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
                            <span>✓</span>
                            <span>Active Subscription</span>
                          </div>
                        )}

                        {/* Action Buttons */}
                        <div>
                          {!provider.operational ? (
                            <button
                              type="button"
                              disabled
                              className="w-full py-2 px-3 rounded-lg text-xs font-semibold bg-muted text-muted-foreground cursor-not-allowed opacity-60"
                            >
                              Coming Soon
                            </button>
                          ) : isSubscribed ? (
                            <button
                              type="button"
                              onClick={() => handleTabChange("my-integrations")}
                              className="w-full py-2 px-3 rounded-lg text-xs font-semibold bg-muted text-foreground hover:bg-muted/80 transition-colors border border-border"
                            >
                              Configure Integration →
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleStartSubscribe(provider)}
                              className="w-full py-2 px-3 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 transition-colors shadow-sm"
                            >
                              Subscribe & Activate (₹599/mo)
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 2: MY INTEGRATIONS */}
          {/* ========================================================================= */}
          {activeTab === "my-integrations" && (
            <div className="space-y-6">
              {/* Connected Integrations Banner */}
              <div className="bg-card rounded-xl border border-border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-foreground">Active Workspace Connections</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Operational communication endpoints and API webhooks connected to this workspace.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold border border-emerald-500/20">
                    WhatsApp: {effectiveMode === "enterprise" ? "Enterprise" : "Basic"}
                  </span>
                  <span className="text-xs px-2.5 py-1 rounded-lg bg-teal-500/10 text-teal-600 dark:text-teal-400 font-semibold border border-teal-500/20">
                    SMTP: Active
                  </span>
                </div>
              </div>

              {/* Other Operational Services Overview */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Gmail Card */}
                <div className="bg-card rounded-xl border border-border p-4 flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-red-500/10 text-red-600 flex items-center justify-center border border-red-500/20">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                      </svg>
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">Gmail Integration</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">Google OAuth API dispatch for one-to-one emails.</p>
                    </div>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded font-semibold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                    Available
                  </span>
                </div>

                {/* Email SMTP Card */}
                <div className="bg-card rounded-xl border border-border p-4 flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-teal-500/10 text-teal-600 flex items-center justify-center border border-teal-500/20">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 12a4 4 0 10-8 0 4 4 0 008 0zm0 0v1.5a2.5 2.5 0 005 0V12a9 9 0 10-9 9m4.5-1.206a8.959 8.959 0 01-4.5 1.207" />
                      </svg>
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">Hostinger Email SMTP</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">Platform transactional mailer via port 465 SSL.</p>
                    </div>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded font-semibold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                    Configured
                  </span>
                </div>
              </div>

              {/* Complete WhatsApp Configuration Panel (Preserved functionality) */}
              <div className="space-y-4">
                {/* Preferred Mode Selector */}
                <section className="bg-card rounded-xl border border-border p-4 sm:p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                    <div>
                      <h2 className="text-base font-semibold text-foreground">WhatsApp Business Configuration</h2>
                      <p className="text-xs text-muted-foreground mt-1">
                        Effective mode:{" "}
                        <span className="font-semibold text-foreground">
                          {effectiveMode === "enterprise" ? "Enterprise Mode" : "Basic Mode"}
                        </span>
                      </p>
                    </div>
                    {effectiveMode === "enterprise" ? (
                      <span className="text-xs px-2.5 py-1 rounded-full font-semibold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                        Automatic delivery
                      </span>
                    ) : (
                      <span className="text-xs px-2.5 py-1 rounded-full font-semibold bg-primary/10 text-primary border border-primary/20">
                        No setup required
                      </span>
                    )}
                  </div>

                  <div className="mb-4 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
                    {effectiveMode === "enterprise" ? (
                      <>
                        <div className="text-xs font-semibold text-foreground">Enterprise Mode Active</div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Automatic WhatsApp delivery enabled. Conversations, delivery & read receipts active.
                        </p>
                      </>
                    ) : (
                      <>
                        <div className="text-xs font-semibold text-foreground">Basic Mode Active</div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          No setup required. Outbound messages open directly in WhatsApp Web or Desktop with pre-filled text.
                          {preferredMode === "enterprise" && !enterpriseConnected
                            ? " (Enterprise preferred, but Cloud API credentials not yet connected — fallback to Basic.)"
                            : ""}
                        </p>
                      </>
                    )}
                  </div>

                  <h3 className="text-xs font-semibold text-foreground mb-2">Preferred Mode</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label
                      className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${
                        preferredMode === "basic"
                          ? "border-primary/50 bg-primary/5"
                          : "border-border bg-card hover:bg-muted/30"
                      }`}
                    >
                      <input
                        type="radio"
                        name="wa-preferred-mode"
                        className="mt-1"
                        checked={preferredMode === "basic"}
                        disabled={savingMode}
                        onChange={() => void setPreferredMode("basic")}
                      />
                      <div>
                        <div className="text-xs font-semibold text-foreground">Basic WhatsApp (Default)</div>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          Opens WhatsApp with pre-filled text. Works instantly with zero Meta setup.
                        </p>
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${
                        preferredMode === "enterprise"
                          ? "border-primary/50 bg-primary/5"
                          : "border-border bg-card hover:bg-muted/30"
                      }`}
                    >
                      <input
                        type="radio"
                        name="wa-preferred-mode"
                        className="mt-1"
                        checked={preferredMode === "enterprise"}
                        disabled={savingMode}
                        onChange={() => void setPreferredMode("enterprise")}
                      />
                      <div>
                        <div className="text-xs font-semibold text-foreground">Enterprise Cloud API</div>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          Automatic send, incoming webhooks, read receipts. Requires Meta System Token + Phone Number ID below.
                        </p>
                      </div>
                    </label>
                  </div>
                </section>

                {/* Enterprise Cloud API Setup */}
                <section className="bg-card rounded-xl border border-border p-4 sm:p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-foreground">Enterprise Cloud API (Optional)</h2>
                      <p className="text-xs text-muted-foreground mt-1">
                        Meta WhatsApp Cloud API credentials for fully automated background delivery.
                      </p>
                    </div>
                    {connectionStatus === "connected" ? (
                      <span className="text-xs px-2.5 py-1 rounded-full font-semibold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                        Connected
                      </span>
                    ) : connectionStatus === "verification_pending" ? (
                      <span className="text-xs px-2.5 py-1 rounded-full font-semibold bg-amber-500/10 text-amber-600 border border-amber-500/20">
                        Verification Pending
                      </span>
                    ) : (
                      <span className="text-xs px-2.5 py-1 rounded-full font-semibold bg-muted text-muted-foreground border border-border">
                        Not Connected
                      </span>
                    )}
                  </div>

                  {/* Setup Wizard Progress */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-foreground">Setup Wizard</h3>
                    <StepRow
                      done={step1Done}
                      active={!step1Done}
                      label="Step 1: Verify Webhook"
                      detail={
                        step1Done
                          ? "Meta verified your Callback URL"
                          : "Copy Callback URL + Verify Token into Meta Developers"
                      }
                    />
                    <StepRow
                      done={step2Done}
                      active={step1Done && !step2Done}
                      label="Step 2: Validate Credentials"
                      detail={
                        step2Done
                          ? "Graph API accepted Access Token + Phone Number ID"
                          : "Enter token + Phone Number ID → Validate / Test Connection"
                      }
                    />
                    <StepRow
                      done={step3Done}
                      active={step2Done && !step3Done}
                      label="Step 3: Connected"
                      detail={
                        step3Done
                          ? "Ready to send and receive WhatsApp messages"
                          : "Complete webhook verification and save valid credentials"
                      }
                    />
                  </div>

                  {/* Webhook Status Panel */}
                  <div className="grid sm:grid-cols-3 gap-2">
                    <div className="p-3 rounded-lg bg-muted/30 border border-border">
                      <div className="text-[10px] uppercase font-bold text-muted-foreground mb-1">Webhook Status</div>
                      <div className="text-xs font-semibold">
                        {webhookVerified || lastWebhookAt ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-bold">Verified</span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400 font-bold">Not Verified</span>
                        )}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-muted/30 border border-border sm:col-span-2">
                      <div className="text-[10px] uppercase font-bold text-muted-foreground mb-1">Last Webhook Received</div>
                      <div className="text-xs text-foreground font-mono">
                        {lastWebhookAt
                          ? new Date(lastWebhookAt).toLocaleString()
                          : "No events yet — send a message or wait for delivery status"}
                      </div>
                    </div>
                  </div>

                  {/* Callback URL & Verify Token */}
                  <div className="p-3.5 rounded-lg bg-muted/30 border border-border space-y-3">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-medium text-muted-foreground">Callback URL</span>
                        <button
                          type="button"
                          onClick={() => copyText("Callback URL", CALLBACK_URL)}
                          className="px-2 py-1 text-[11px] font-semibold rounded bg-muted hover:bg-muted/80 text-foreground border border-border"
                        >
                          Copy Callback URL
                        </button>
                      </div>
                      <code className="block break-all text-xs font-mono p-2 rounded bg-background border border-border text-foreground">
                        {CALLBACK_URL}
                      </code>
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-medium text-muted-foreground">Verify Token</span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setVerifyToken(randomVerifyToken())}
                            className="px-2 py-1 text-[11px] font-semibold rounded bg-muted hover:bg-muted/80 text-foreground border border-border"
                          >
                            Generate
                          </button>
                          <button
                            type="button"
                            onClick={() => copyText("Verify Token", displayVerifyToken)}
                            className="px-2 py-1 text-[11px] font-semibold rounded bg-muted hover:bg-muted/80 text-foreground border border-border"
                          >
                            Copy Token
                          </button>
                        </div>
                      </div>
                      <code className="block break-all text-xs font-mono p-2 rounded bg-background border border-border text-foreground">
                        {displayVerifyToken || "Generate or enter a verify token, then Save"}
                      </code>
                    </div>
                  </div>

                  {/* Detected Meta Profile */}
                  {(wa?.configPreview?.displayName ||
                    wa?.configPreview?.phoneDisplay ||
                    wa?.configPreview?.wabaName) && (
                    <div className="p-3 rounded-lg border border-border bg-muted/30">
                      <h3 className="text-xs font-semibold mb-2 text-foreground">Detected from Meta Graph API</h3>
                      <div className="grid sm:grid-cols-2 gap-2 text-xs">
                        {wa.configPreview?.displayName && (
                          <div>
                            Display Name: <span className="font-semibold text-foreground">{wa.configPreview.displayName}</span>
                          </div>
                        )}
                        {wa.configPreview?.phoneDisplay && (
                          <div>
                            Phone Display: <span className="font-semibold text-foreground">{wa.configPreview.phoneDisplay}</span>
                          </div>
                        )}
                        {wa.configPreview?.wabaName && (
                          <div>
                            WABA Name: <span className="font-semibold text-foreground">{wa.configPreview.wabaName}</span>
                          </div>
                        )}
                        {wa.configPreview?.qualityRating && (
                          <div>
                            Quality Rating: <span className="font-semibold text-foreground">{wa.configPreview.qualityRating}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Credentials Form */}
                  <div className="space-y-3 pt-2">
                    <div>
                      <label className="block text-xs font-medium text-muted-foreground mb-1">
                        Access Token {wa?.configPreview?.hasAccessToken ? "(leave blank to keep current)" : "*"}
                      </label>
                      <PasswordInput
                        autoComplete="off"
                        value={accessToken}
                        onChange={(e) => setAccessToken(e.target.value)}
                        placeholder="EAA… (raw System User permanent token)"
                        className="w-full text-xs"
                      />
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-muted-foreground mb-1">Phone Number ID *</label>
                        <input
                          value={phoneNumberId}
                          onChange={(e) => setPhoneNumberId(e.target.value)}
                          placeholder="From Meta WhatsApp → API Setup"
                          className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-background text-foreground"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-muted-foreground mb-1">WABA ID (Optional)</label>
                        <input
                          value={wabaId}
                          onChange={(e) => setWabaId(e.target.value)}
                          placeholder="WhatsApp Business Account ID"
                          className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-background text-foreground"
                        />
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-muted-foreground mb-1">Verify Token *</label>
                        <input
                          value={verifyToken}
                          onChange={(e) => setVerifyToken(e.target.value)}
                          placeholder="Must match Meta webhook verify token"
                          className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-background text-foreground"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-muted-foreground mb-1">API Version</label>
                        <input
                          value={apiVersion}
                          onChange={(e) => setApiVersion(e.target.value)}
                          placeholder="v19.0"
                          className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-background text-foreground"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-muted-foreground mb-1">
                        Meta App Secret {wa?.configPreview?.hasAppSecret ? "(leave blank to keep current)" : "* required"}
                      </label>
                      <PasswordInput
                        autoComplete="off"
                        value={appSecret}
                        onChange={(e) => setAppSecret(e.target.value)}
                        placeholder="From Meta App → Settings → Basic → App Secret"
                        className="w-full text-xs"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      <button
                        type="button"
                        disabled={testingConn || validating}
                        onClick={testConnection}
                        className="px-3 py-2 text-xs font-semibold rounded-lg border border-border bg-muted hover:bg-muted/80 text-foreground disabled:opacity-50"
                      >
                        {testingConn || validating ? "Testing…" : "Test Connection"}
                      </button>

                      {testConnResult === "Connected" && (
                        <span className="text-xs px-2 py-0.5 rounded font-semibold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                          Connected
                        </span>
                      )}
                      {testConnResult === "Failed" && (
                        <span className="text-xs px-2 py-0.5 rounded font-semibold bg-red-500/10 text-red-600 border border-red-500/20">
                          Failed
                        </span>
                      )}

                      <button
                        type="button"
                        disabled={validating}
                        onClick={validateOnly}
                        className="px-3 py-2 text-xs font-semibold rounded-lg border border-border bg-muted hover:bg-muted/80 text-foreground disabled:opacity-50"
                      >
                        {validating ? "Validating…" : "Validate Credentials"}
                      </button>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={saveWhatsApp}
                        className="px-4 py-2 text-xs font-semibold rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 ml-auto"
                      >
                        {saving ? "Saving…" : "Save & Connect"}
                      </button>
                    </div>
                  </div>

                  {/* Test Send Section */}
                  <div className="mt-6 pt-4 border-t border-border space-y-3">
                    <h3 className="text-xs font-semibold text-foreground">Send Test WhatsApp Message</h3>
                    <div className="space-y-2">
                      <input
                        value={testTo}
                        onChange={(e) => setTestTo(e.target.value)}
                        placeholder="Recipient phone with country code (e.g. 9198xxxxxxxx)"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-background text-foreground"
                      />
                      <textarea
                        value={testMsg}
                        onChange={(e) => setTestMsg(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-border bg-background text-foreground h-16"
                      />
                      <button
                        type="button"
                        disabled={sending}
                        onClick={sendTest}
                        className="px-4 py-2 text-xs font-semibold rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                      >
                        {sending ? "Sending..." : "Send Test Message"}
                      </button>
                    </div>

                    {history.length > 0 && (
                      <div className="mt-4 pt-3 border-t border-border">
                        <h4 className="text-xs font-semibold text-foreground mb-2">Recent Outbound Messages</h4>
                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {history.map((h) => (
                            <div
                              key={h.id}
                              className="text-xs p-2 rounded bg-muted/40 border border-border flex justify-between gap-2"
                            >
                              <div className="truncate">
                                <span className="font-semibold text-foreground">→ {h.to}:</span> {h.body}
                                {h.error && <p className="text-[11px] text-destructive mt-0.5">{h.error}</p>}
                              </div>
                              <div className="text-[10px] text-muted-foreground text-right shrink-0">
                                <div>{h.status}</div>
                                <div>{new Date(h.createdAt).toLocaleTimeString()}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 3: SUBSCRIPTION & BILLING */}
          {/* ========================================================================= */}
          {activeTab === "billing" && (
            <div className="space-y-6">
              {/* Financial Summary KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-card rounded-xl border border-border p-4 shadow-sm">
                  <div className="text-xs font-medium text-muted-foreground">Active Add-on Subscriptions</div>
                  <div className="text-2xl font-bold text-foreground mt-1">
                    {subSummary ? subSummary.activeCount : 0}
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">Independent provider channels</div>
                </div>

                <div className="bg-card rounded-xl border border-border p-4 shadow-sm">
                  <div className="text-xs font-medium text-muted-foreground">Monthly Subtotal</div>
                  <div className="text-2xl font-bold text-foreground mt-1">
                    ₹{subSummary ? Number(subSummary.monthlySubtotal).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00"}
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">₹599.00 per active provider</div>
                </div>

                <div className="bg-card rounded-xl border border-border p-4 shadow-sm">
                  <div className="text-xs font-medium text-muted-foreground">GST (18%)</div>
                  <div className="text-2xl font-bold text-foreground mt-1">
                    ₹{subSummary ? Number(subSummary.monthlyGst).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00"}
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">Applicable statutory tax</div>
                </div>

                <div className="bg-card rounded-xl border border-border p-4 shadow-sm bg-primary/5 border-primary/20">
                  <div className="text-xs font-medium text-primary">Gross Monthly Add-ons Total</div>
                  <div className="text-2xl font-bold text-foreground mt-1">
                    ₹{subSummary ? Number(subSummary.monthlyTotal).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00"}
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">Billed monthly per workspace</div>
                </div>
              </div>

              {/* Active Subscriptions Management */}
              <div className="bg-card rounded-xl border border-border overflow-hidden shadow-sm">
                <div className="p-4 sm:p-5 border-b border-border flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-foreground">Subscribed Add-ons</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Active and historical subscription states for your workspace integrations.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTabChange("marketplace")}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
                  >
                    + Add New Integration
                  </button>
                </div>

                {subscriptions.length === 0 ? (
                  <div className="p-8 text-center space-y-3">
                    <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mx-auto text-xl">
                      ⚡
                    </div>
                    <h3 className="text-sm font-semibold text-foreground">No Active Integration Subscriptions</h3>
                    <p className="text-xs text-muted-foreground max-w-md mx-auto">
                      You haven&apos;t subscribed to any paid integrations yet. Browse the Marketplace to unlock automatic
                      social channels and messaging providers at ₹599/month.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleTabChange("marketplace")}
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-primary text-primary-foreground hover:bg-primary/90"
                    >
                      Browse Marketplace
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-muted/50 border-b border-border text-muted-foreground uppercase text-[10px] tracking-wider">
                        <tr>
                          <th className="px-4 py-3">Provider</th>
                          <th className="px-4 py-3">Monthly Charge</th>
                          <th className="px-4 py-3">Current Period Ends</th>
                          <th className="px-4 py-3">Renewal Status</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {subscriptions.map((sub) => {
                          const providerMeta = MARKETPLACE_PROVIDERS.find(
                            (p) => p.id === sub.provider.toLowerCase()
                          );

                          return (
                            <tr key={sub.id} className="hover:bg-muted/30 transition-colors">
                              <td className="px-4 py-3.5 font-medium text-foreground flex items-center gap-2.5">
                                <div className="w-7 h-7 rounded-lg bg-muted flex items-center justify-center shrink-0">
                                  {providerMeta?.iconSvg || "🔌"}
                                </div>
                                <span>{providerMeta?.name || sub.provider.toUpperCase()}</span>
                              </td>
                              <td className="px-4 py-3.5 text-foreground font-semibold">
                                ₹599.00 <span className="text-[10px] text-muted-foreground">+ 18% GST</span>
                              </td>
                              <td className="px-4 py-3.5 text-muted-foreground">
                                {sub.renewalDate
                                  ? new Date(sub.renewalDate).toLocaleDateString()
                                  : "—"}
                              </td>
                              <td className="px-4 py-3.5">
                                {sub.recurring?.razorpaySubscriptionId ? (
                                  sub.autoRenew && sub.recurring.mandateStatus === "active" ? (
                                    <span className="text-violet-600 dark:text-violet-400 font-semibold flex items-center gap-1 text-xs">
                                      <span>⚡</span> AutoPay Mandate
                                    </span>
                                  ) : (
                                    <span className="text-amber-600 dark:text-amber-400 font-semibold text-xs">
                                      AutoPay Cancelled
                                    </span>
                                  )
                                ) : !sub.autoRenew ? (
                                  <span className="text-amber-600 dark:text-amber-400 font-semibold text-xs">
                                    Cancelling at period end
                                  </span>
                                ) : sub.status === "active" ? (
                                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold text-xs">
                                    Manual / 30-day cycle
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground text-xs">Disabled</span>
                                )}
                              </td>
                              <td className="px-4 py-3.5">
                                {sub.status === "active" ? (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                                    Active
                                  </span>
                                ) : sub.status === "cancelled" ? (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-600 border border-amber-500/20">
                                    Cancelled
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-muted text-muted-foreground border border-border">
                                    {sub.status}
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3.5 text-right">
                                {sub.status === "active" && sub.autoRenew ? (
                                  <button
                                    type="button"
                                    onClick={() => setCancellingSub(sub)}
                                    className="px-2.5 py-1 text-xs font-medium text-destructive hover:bg-destructive/10 rounded transition-colors"
                                  >
                                    Cancel Renewal
                                  </button>
                                ) : sub.status === "cancelled" || !sub.autoRenew ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (providerMeta) handleStartSubscribe(providerMeta);
                                    }}
                                    className="px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/10 rounded transition-colors"
                                  >
                                    Reactivate
                                  </button>
                                ) : null}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Payment History */}
              <div className="bg-card rounded-xl border border-border overflow-hidden shadow-sm">
                <div className="p-4 sm:p-5 border-b border-border">
                  <h2 className="text-base font-semibold text-foreground">Add-on Payment History</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Verified transactions and invoices for platform integration add-ons.
                  </p>
                </div>

                {paymentHistory.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">
                    No payment history recorded yet. Invoices will appear here once processed.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-muted/50 border-b border-border text-muted-foreground uppercase text-[10px] tracking-wider">
                        <tr>
                          <th className="px-4 py-3">Date</th>
                          <th className="px-4 py-3">Invoice #</th>
                          <th className="px-4 py-3">Amount</th>
                          <th className="px-4 py-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {paymentHistory.map((item) => (
                          <tr key={item.id} className="hover:bg-muted/30 transition-colors">
                            <td className="px-4 py-3 text-muted-foreground">
                              {new Date(item.createdAt).toLocaleDateString()}
                            </td>
                            <td className="px-4 py-3 font-mono text-foreground">
                              {item.invoiceNumber || item.id}
                            </td>
                            <td className="px-4 py-3 font-semibold text-foreground">
                              ₹{Number(item.amount).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="px-4 py-3">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                                {item.status.toUpperCase()}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* ========================================================================= */}
      {/* CHECKOUT CONFIRMATION MODAL */}
      {/* ========================================================================= */}
      {checkoutProvider && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
          <div className="w-full max-w-md bg-card border border-border rounded-2xl shadow-xl overflow-hidden p-6 space-y-5">
            {/* Header */}
            <div className="flex items-center gap-3">
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center border ${checkoutProvider.iconBg}`}>
                {checkoutProvider.iconSvg}
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">Subscribe to {checkoutProvider.name}</h3>
                <p className="text-xs text-muted-foreground">Independent workspace add-on</p>
              </div>
            </div>

            {/* Itemized Order Breakdown */}
            <div className="p-4 rounded-xl bg-muted/40 border border-border space-y-2.5 text-xs">
              <div className="flex justify-between items-center text-muted-foreground">
                <span>Monthly Base Price</span>
                <span className="font-medium text-foreground">₹599.00</span>
              </div>
              <div className="flex justify-between items-center text-muted-foreground">
                <span>GST (18%)</span>
                <span className="font-medium text-foreground">₹107.82</span>
              </div>
              <div className="border-t border-border pt-2 flex justify-between items-center text-sm font-bold text-foreground">
                <span>Total Amount</span>
                <span className="text-primary text-base">₹706.82</span>
              </div>
              <p className="text-[10px] text-muted-foreground pt-1">
                Prices in INR. Tax invoice issued automatically upon successful authorization.
              </p>
            </div>

            {/* Payment Options: One-Time vs AutoPay Mandate */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-foreground">Payment Option</label>
              <div className="grid grid-cols-1 gap-2">
                <label
                  className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                    checkoutMode === "onetime"
                      ? "border-primary bg-primary/5"
                      : "border-border bg-muted/20 hover:bg-muted/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="integrationCheckoutMode"
                    value="onetime"
                    checked={checkoutMode === "onetime"}
                    onChange={() => setCheckoutMode("onetime")}
                    className="mt-0.5 text-primary focus:ring-primary"
                  />
                  <div className="text-xs">
                    <span className="font-semibold text-foreground">One-Time Payment (₹706.82)</span>
                    <p className="text-muted-foreground mt-0.5">
                      Provides active access for 30 days. No recurring charges.
                    </p>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                    checkoutMode === "recurring"
                      ? "border-primary bg-primary/5"
                      : "border-border bg-muted/20 hover:bg-muted/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="integrationCheckoutMode"
                    value="recurring"
                    checked={checkoutMode === "recurring"}
                    onChange={() => setCheckoutMode("recurring")}
                    className="mt-0.5 text-primary focus:ring-primary"
                  />
                  <div className="text-xs">
                    <span className="font-semibold text-foreground">
                      Monthly AutoPay (Razorpay Mandate)
                    </span>
                    <p className="text-muted-foreground mt-0.5">
                      Automatically renews monthly. 24h pre-debit notice sent before renewal. Cancel anytime.
                    </p>
                  </div>
                </label>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={checkoutLoading}
                onClick={() => {
                  setCheckoutProvider(null);
                  setPendingOrder(null);
                }}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-border bg-muted hover:bg-muted/80 text-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={checkoutLoading}
                onClick={handleProceedGenuineCheckout}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 flex items-center gap-2"
              >
                {checkoutLoading
                  ? "Processing…"
                  : checkoutMode === "recurring"
                    ? "Authorize AutoPay (₹706.82)"
                    : "Pay with Razorpay (₹706.82)"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* CANCEL RENEWAL CONFIRMATION MODAL */}
      {/* ========================================================================= */}
      {cancellingSub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-card border border-border rounded-2xl shadow-xl p-5 space-y-4">
            <h3 className="text-base font-bold text-foreground">Cancel Add-on Renewal?</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Your subscription for <strong className="text-foreground">{cancellingSub.provider.toUpperCase()}</strong> will
              remain active until{" "}
              <strong className="text-foreground">
                {cancellingSub.renewalDate
                  ? new Date(cancellingSub.renewalDate).toLocaleDateString()
                  : "the end of the current period"}
              </strong>
              . After that date, automatic renewals will stop and no further monthly charges will occur.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={cancellingLoading}
                onClick={() => setCancellingSub(null)}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-border bg-muted hover:bg-muted/80 text-foreground"
              >
                Keep Active
              </button>
              <button
                type="button"
                disabled={cancellingLoading}
                onClick={handleCancelSubscription}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
              >
                {cancellingLoading ? "Cancelling…" : "Confirm Cancellation"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
