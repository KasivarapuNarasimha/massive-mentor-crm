export interface AiDeliverableItem {
  label: string;
  detail?: string;
}

export interface AiArtifactLink {
  name: string;
  url?: string;
  type?: string;
}

export interface AiCodeBlock {
  title: string;
  language: string;
  code: string;
}

export interface NormalizedAiOutput {
  title: string;
  agentName: string;
  status: string;
  summary: string | null;
  completedWork: string[];
  deliverables: AiDeliverableItem[];
  artifacts: AiArtifactLink[];
  codeBlocks: AiCodeBlock[];
  recommendations: string[];
  nextActions: string[];
  warnings: string[];
  extraEntries: Array<{ key: string; value: unknown }>;
}

const KNOWN_KEYS = new Set([
  "title",
  "taskTitle",
  "taskId",
  "runId",
  "agentType",
  "agentName",
  "status",
  "executed",
  "blocked",
  "summary",
  "message",
  "description",
  "completedWork",
  "completedSteps",
  "actionsTaken",
  "deliverablesCompleted",
  "deliverable",
  "deliverables",
  "artifacts",
  "files",
  "links",
  "recommendation",
  "recommendations",
  "insights",
  "suggestions",
  "nextActions",
  "nextSteps",
  "followUps",
  "actionItems",
  "warning",
  "warnings",
  "blockedReason",
  "error",
  "errors",
  "code",
  "sourceCode",
  "script",
  "sql",
]);

export function formatAgentName(raw?: string | null): string {
  if (!raw) return "AI Agent";
  return raw
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatFieldLabel(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function asStringList(value: unknown): string[] {
  if (value === null || value === undefined) return [];
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? [trimmed] : [];
  }
  if (Array.isArray(value)) {
    const out: string[] = [];
    for (const item of value) {
      if (typeof item === "string" && item.trim()) {
        out.push(item.trim());
      } else if (item && typeof item === "object") {
        const rec = item as Record<string, unknown>;
        const text =
          (typeof rec.title === "string" && rec.title) ||
          (typeof rec.summary === "string" && rec.summary) ||
          (typeof rec.description === "string" && rec.description) ||
          (typeof rec.action === "string" && rec.action) ||
          (typeof rec.name === "string" && rec.name) ||
          (typeof rec.message === "string" && rec.message);
        if (text) out.push(text);
        else out.push(JSON.stringify(item));
      } else if (item !== null && item !== undefined) {
        out.push(String(item));
      }
    }
    return out;
  }
  if (typeof value === "object") {
    const rec = value as Record<string, unknown>;
    const text =
      (typeof rec.summary === "string" && rec.summary) ||
      (typeof rec.description === "string" && rec.description) ||
      (typeof rec.message === "string" && rec.message);
    return text ? [text] : [JSON.stringify(value)];
  }
  return [String(value)];
}

function extractFencedCode(
  text: string,
  defaultTitle: string,
  codeBlocks: AiCodeBlock[]
): string {
  const fenceRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let cleaned = text.replace(fenceRegex, (_match, lang: string, body: string) => {
    const trimmed = body.trim();
    if (trimmed) {
      codeBlocks.push({
        title: defaultTitle,
        language: (lang || "text").toLowerCase(),
        code: trimmed,
      });
    }
    return "";
  });
  cleaned = cleaned.replace(/\n{3,}/g, "\n\n").trim();
  return cleaned;
}

function isSafeUrl(url: string): boolean {
  const u = url.trim();
  return u.startsWith("https://") || u.startsWith("http://") || u.startsWith("/");
}

function parseArtifacts(raw: unknown): AiArtifactLink[] {
  if (!Array.isArray(raw)) return [];
  const out: AiArtifactLink[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const name =
      (typeof rec.name === "string" && rec.name.trim()) ||
      (typeof rec.title === "string" && rec.title.trim()) ||
      (typeof rec.filename === "string" && rec.filename.trim()) ||
      "";
    const url =
      (typeof rec.url === "string" && isSafeUrl(rec.url) && rec.url.trim()) ||
      (typeof rec.href === "string" && isSafeUrl(rec.href) && rec.href.trim()) ||
      (typeof rec.downloadUrl === "string" && isSafeUrl(rec.downloadUrl) && rec.downloadUrl.trim()) ||
      undefined;
    const type = typeof rec.type === "string" ? rec.type.trim() : undefined;
    if (name || url) {
      out.push({ name: name || url || "Artifact", url, type });
    }
  }
  return out;
}

function parseDeliverables(raw: unknown, codeBlocks: AiCodeBlock[]): AiDeliverableItem[] {
  if (raw === null || raw === undefined) return [];
  if (typeof raw === "string") {
    const cleaned = extractFencedCode(raw, "Deliverable Code", codeBlocks);
    return cleaned ? [{ label: cleaned }] : [];
  }
  if (Array.isArray(raw)) {
    const out: AiDeliverableItem[] = [];
    for (const item of raw) {
      if (typeof item === "string") {
        const cleaned = extractFencedCode(item, "Deliverable Code", codeBlocks);
        if (cleaned) out.push({ label: cleaned });
      } else if (item && typeof item === "object") {
        const rec = item as Record<string, unknown>;
        const label =
          (typeof rec.title === "string" && rec.title) ||
          (typeof rec.name === "string" && rec.name) ||
          (typeof rec.label === "string" && rec.label) ||
          (typeof rec.type === "string" && formatFieldLabel(rec.type)) ||
          "Deliverable";
        const detailRaw =
          (typeof rec.summary === "string" && rec.summary) ||
          (typeof rec.description === "string" && rec.description) ||
          (typeof rec.content === "string" && rec.content) ||
          (typeof rec.detail === "string" && rec.detail) ||
          undefined;
        const detail = detailRaw ? extractFencedCode(detailRaw, label, codeBlocks) : undefined;
        if (typeof rec.code === "string" && rec.code.trim()) {
          codeBlocks.push({
            title: label,
            language: typeof rec.language === "string" ? rec.language : "typescript",
            code: rec.code.trim(),
          });
        }
        out.push({ label, detail: detail || undefined });
      }
    }
    return out;
  }
  if (typeof raw === "object") {
    const rec = raw as Record<string, unknown>;
    const out: AiDeliverableItem[] = [];
    for (const [k, v] of Object.entries(rec)) {
      if (v === null || v === undefined) continue;
      if (k === "code" && typeof v === "string" && v.trim()) {
        codeBlocks.push({
          title: "Deliverable Code",
          language: typeof rec.language === "string" ? rec.language : "typescript",
          code: v.trim(),
        });
        continue;
      }
      if (typeof v === "string") {
        const cleaned = extractFencedCode(v, formatFieldLabel(k), codeBlocks);
        if (cleaned) out.push({ label: formatFieldLabel(k), detail: cleaned });
      } else if (Array.isArray(v)) {
        out.push({ label: formatFieldLabel(k), detail: asStringList(v).join(" • ") });
      } else if (typeof v === "object") {
        out.push({ label: formatFieldLabel(k), detail: JSON.stringify(v) });
      } else {
        out.push({ label: formatFieldLabel(k), detail: String(v) });
      }
    }
    return out;
  }
  return [{ label: String(raw) }];
}

export function normalizeAiOutput(
  data: unknown,
  meta?: {
    goal?: string | null;
    agentType?: string | null;
    status?: string | null;
    failureReason?: string | null;
  }
): NormalizedAiOutput {
  const codeBlocks: AiCodeBlock[] = [];
  const baseStatus = meta?.status || "COMPLETED";
  const baseAgent = formatAgentName(meta?.agentType);
  const baseTitle = meta?.goal?.trim() || "Agent Execution Output";

  if (data === null || data === undefined) {
    return {
      title: baseTitle,
      agentName: baseAgent,
      status: baseStatus,
      summary: null,
      completedWork: [],
      deliverables: [],
      artifacts: [],
      codeBlocks: [],
      recommendations: [],
      nextActions: [],
      warnings: meta?.failureReason ? [meta.failureReason] : [],
      extraEntries: [],
    };
  }

  if (typeof data === "string") {
    const cleaned = extractFencedCode(data, "Generated Code", codeBlocks);
    return {
      title: baseTitle,
      agentName: baseAgent,
      status: baseStatus,
      summary: cleaned || null,
      completedWork: [],
      deliverables: [],
      artifacts: [],
      codeBlocks,
      recommendations: [],
      nextActions: [],
      warnings: meta?.failureReason ? [meta.failureReason] : [],
      extraEntries: [],
    };
  }

  if (Array.isArray(data)) {
    const items = asStringList(data);
    return {
      title: baseTitle,
      agentName: baseAgent,
      status: baseStatus,
      summary: items.length > 0 ? `Generated ${items.length} result item${items.length === 1 ? "" : "s"}.` : null,
      completedWork: items,
      deliverables: [],
      artifacts: [],
      codeBlocks: [],
      recommendations: [],
      nextActions: [],
      warnings: meta?.failureReason ? [meta.failureReason] : [],
      extraEntries: [],
    };
  }

  if (typeof data !== "object") {
    return {
      title: baseTitle,
      agentName: baseAgent,
      status: baseStatus,
      summary: String(data),
      completedWork: [],
      deliverables: [],
      artifacts: [],
      codeBlocks: [],
      recommendations: [],
      nextActions: [],
      warnings: meta?.failureReason ? [meta.failureReason] : [],
      extraEntries: [],
    };
  }

  const obj = data as Record<string, unknown>;
  const title =
    (typeof obj.title === "string" && obj.title.trim()) ||
    (typeof obj.taskTitle === "string" && obj.taskTitle.trim()) ||
    baseTitle;
  const agentName = formatAgentName(
    (typeof obj.agentName === "string" && obj.agentName) ||
      (typeof obj.agentType === "string" && obj.agentType) ||
      meta?.agentType
  );
  const status =
    (typeof obj.status === "string" && obj.status.trim()) || baseStatus;

  const rawSummary =
    (typeof obj.summary === "string" && obj.summary) ||
    (typeof obj.message === "string" && obj.message) ||
    (typeof obj.description === "string" && obj.description) ||
    null;
  const summary = rawSummary ? extractFencedCode(rawSummary, "Summary Code", codeBlocks) || null : null;

  for (const [codeKey, lang] of [
    ["code", "typescript"],
    ["sourceCode", "typescript"],
    ["script", "bash"],
    ["sql", "sql"],
  ] as const) {
    if (typeof obj[codeKey] === "string" && (obj[codeKey] as string).trim()) {
      codeBlocks.push({
        title: formatFieldLabel(codeKey),
        language: lang,
        code: (obj[codeKey] as string).trim(),
      });
    }
  }

  const completedWork = [
    ...asStringList(obj.completedWork),
    ...asStringList(obj.completedSteps),
    ...asStringList(obj.actionsTaken),
    ...asStringList(obj.deliverablesCompleted),
  ];

  const deliverables = [
    ...parseDeliverables(obj.deliverable, codeBlocks),
    ...parseDeliverables(obj.deliverables, codeBlocks),
  ];

  const artifacts = [
    ...parseArtifacts(obj.artifacts),
    ...parseArtifacts(obj.files),
    ...parseArtifacts(obj.links),
  ];

  const recommendations = [
    ...asStringList(obj.recommendation),
    ...asStringList(obj.recommendations),
    ...asStringList(obj.insights),
    ...asStringList(obj.suggestions),
  ];

  const nextActions = [
    ...asStringList(obj.nextActions),
    ...asStringList(obj.nextSteps),
    ...asStringList(obj.followUps),
    ...asStringList(obj.actionItems),
  ];

  const warnings = [
    ...asStringList(obj.warning),
    ...asStringList(obj.warnings),
    ...asStringList(obj.blockedReason),
    ...asStringList(obj.error),
    ...asStringList(obj.errors),
    ...(meta?.failureReason ? [meta.failureReason] : []),
  ];

  const extraEntries: Array<{ key: string; value: unknown }> = [];
  for (const [k, v] of Object.entries(obj)) {
    if (KNOWN_KEYS.has(k) || v === null || v === undefined || v === "") continue;
    extraEntries.push({ key: k, value: v });
  }

  return {
    title,
    agentName,
    status,
    summary,
    completedWork,
    deliverables,
    artifacts,
    codeBlocks,
    recommendations,
    nextActions,
    warnings,
    extraEntries,
  };
}
