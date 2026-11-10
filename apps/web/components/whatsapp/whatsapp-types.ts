export type Conv = {
  id: string;
  phone: string;
  contactId?: string | null;
  contactName: string;
  company?: string | null;
  status: string;
  unreadCount: number;
  labels?: string[];
  temperature?: "HOT" | "WARM" | "COLD" | null;
  pinned?: boolean;
  snoozedUntil?: string | null;
  isSpam?: boolean;
  isBlocked?: boolean;
  lastMessageAt?: string | null;
  lastMessagePreview?: string | null;
  lastMessageDirection?: string | null;
  assignedToUserId?: string | null;
  assignedToName?: string | null;
  slaBreached?: boolean;
};

export type Temperature = "HOT" | "WARM" | "COLD" | null;

export const TEMPERATURES: Array<{
  key: "HOT" | "WARM" | "COLD";
  label: string;
  icon: string;
  color: string;
  badge: string;
  description: string;
}> = [
  {
    key: "HOT",
    label: "Hot",
    icon: "🔥",
    color: "bg-red-500",
    badge: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800",
    description: "Strong buying intent, urgent requirement, ready for demo or purchase",
  },
  {
    key: "WARM",
    label: "Warm",
    icon: "⚡",
    color: "bg-amber-500",
    badge: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800",
    description: "Interested, comparing options, needs follow-up or additional info",
  },
  {
    key: "COLD",
    label: "Cold",
    icon: "❄️",
    color: "bg-blue-500",
    badge: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800",
    description: "Low engagement, not currently interested, long-term prospect",
  },
];

export function getTemperatureBadge(temp?: string | null): string {
  if (!temp) return "";
  const t = temp.toUpperCase();
  if (t === "HOT" || t.includes("HOT")) {
    return "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800";
  }
  if (t === "WARM" || t.includes("WARM")) {
    return "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
  }
  if (t === "COLD" || t.includes("COLD")) {
    return "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800";
  }
  return "";
}

export function getTemperatureIcon(temp?: string | null): string {
  if (!temp) return "";
  const t = temp.toUpperCase();
  if (t === "HOT" || t.includes("HOT")) return "🔥";
  if (t === "WARM" || t.includes("WARM")) return "⚡";
  if (t === "COLD" || t.includes("COLD")) return "❄️";
  return "";
}

export function parseConversationTemperature(
  labels?: string[],
  customFields?: unknown
): "HOT" | "WARM" | "COLD" | null {
  for (const l of labels || []) {
    if (l.includes("Hot Lead") || l.toLowerCase() === "hot") return "HOT";
    if (l.includes("Warm Lead") || l.toLowerCase() === "warm") return "WARM";
    if (l.includes("Cold Lead") || l.toLowerCase() === "cold") return "COLD";
  }
  const cf =
    customFields && typeof customFields === "object"
      ? (customFields as Record<string, unknown>).temperature
      : null;
  if (cf === "HOT" || cf === "WARM" || cf === "COLD") return cf;
  return null;
}

export type Msg = {
  id: string;
  body: string;
  direction: string;
  status: string;
  messageType?: string;
  isInternal?: boolean;
  transcript?: string | null;
  reactions?: Array<{ emoji: string; userId: string }>;
  createdAt: string;
  senderName?: string | null;
  error?: string | null;
  mediaUrl?: string | null;
  mediaName?: string | null;
  mediaMime?: string | null;
};

export const REACTION_EMOJIS = ['👍', '❤️', '🙏', '😊'];

export const DEFAULT_LABELS = [
  '🔥 Hot Lead',
  '⚡ Warm Lead',
  '❄️ Cold Lead',
  '💎 High Value',
  '📅 Follow-up',
  '💳 Payment Pending',
  '⭐ VIP Customer',
];

export const STATUSES = [
  { key: 'open', label: 'Open', color: 'bg-emerald-500' },
  { key: 'pending', label: 'Pending', color: 'bg-amber-500' },
  { key: 'follow_up', label: 'Follow-up', color: 'bg-blue-500' },
  { key: 'won', label: 'Won', color: 'bg-indigo-500' },
  { key: 'lost', label: 'Lost', color: 'bg-rose-500' },
  { key: 'closed', label: 'Closed', color: 'bg-slate-400' },
];

export function statusBadge(status: string) {
  const map: Record<string, string> = {
    open: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
    pending: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
    follow_up: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800',
    won: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800',
    lost: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
    closed: 'bg-muted text-muted-foreground border-border',
  };
  return map[status] || map.open;
}

export function deliveryIcon(status: string) {
  if (status === 'read') return '✓✓';
  if (status === 'delivered') return '✓✓';
  if (status === 'sent') return '✓';
  if (status === 'failed') return '!';
  return '⋯';
}

export function formatTimeShort(isoDate?: string | null): string {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday = d.toDateString() === yesterday.toDateString();

  if (isToday) {
    return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
  }
  if (isYesterday) {
    return 'Yesterday';
  }
  if (now.getTime() - d.getTime() < 7 * 86400000) {
    return d.toLocaleDateString('en-IN', { weekday: 'short' });
  }
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function getInitials(name?: string | null): string {
  if (!name || !name.trim()) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
