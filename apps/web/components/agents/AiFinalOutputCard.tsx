"use client";

import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { StepJsonInspector } from "./StepJsonInspector";
import { formatFieldLabel, normalizeAiOutput } from "./ai-output-parser";
import { getFriendlyAgentInfo, getFriendlyStatusLabel } from "./agent-ux-helpers";

interface AiFinalOutputCardProps {
  data: unknown;
  goal?: string | null;
  agentType?: string | null;
  status?: string | null;
  failureReason?: string | null;
  canViewTechnicalDetails?: boolean;
}

function renderNestedValue(value: unknown, depth = 0): React.ReactNode {
  if (value === null || value === undefined) return <span className="text-slate-400">—</span>;
  if (typeof value === "boolean") return <span>{value ? "Yes" : "No"}</span>;
  if (typeof value === "number" || typeof value === "string") {
    return <span className="break-words">{String(value)}</span>;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="text-slate-400">None</span>;
    return (
      <ul className="list-disc list-inside space-y-1 text-slate-700">
        {value.map((item, idx) => (
          <li key={idx} className="text-xs leading-relaxed">
            {typeof item === "object" && item !== null ? renderNestedValue(item, depth + 1) : String(item)}
          </li>
        ))}
      </ul>
    );
  }
  if (typeof value === "object" && depth < 3) {
    const entries = Object.entries(value as Record<string, unknown>).filter(
      ([, v]) => v !== null && v !== undefined && v !== ""
    );
    if (entries.length === 0) return <span className="text-slate-400">—</span>;
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1">
        {entries.map(([k, v]) => (
          <div key={k} className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {formatFieldLabel(k)}
            </div>
            <div className="text-xs text-slate-800 mt-0.5">{renderNestedValue(v, depth + 1)}</div>
          </div>
        ))}
      </div>
    );
  }
  return <span className="font-mono text-xs text-slate-700">{JSON.stringify(value)}</span>;
}

export function AiFinalOutputCard({
  data,
  goal,
  agentType,
  status,
  failureReason,
  canViewTechnicalDetails = true,
}: AiFinalOutputCardProps) {
  const { token } = useAuth();
  const [techExpanded, setTechExpanded] = useState(false);
  const [copiedReport, setCopiedReport] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  const [taskCreated, setTaskCreated] = useState(false);
  const [copiedCodeIdx, setCopiedCodeIdx] = useState<number | null>(null);

  const normalized = normalizeAiOutput(data, {
    goal,
    agentType,
    status,
    failureReason,
  });

  const friendlyAgent = getFriendlyAgentInfo(agentType);
  const friendlyStatus = getFriendlyStatusLabel(status || normalized.status);
  const isFailed =
    normalized.status.toUpperCase() === "FAILED" ||
    normalized.status.toUpperCase() === "KILLED" ||
    normalized.status.toUpperCase() === "CANCELLED";

  const buildPlainTextReport = () => {
    const lines: string[] = [
      `${normalized.title}`,
      `Assistant: ${friendlyAgent.displayName}`,
      `Status: ${friendlyStatus.label}`,
      "",
    ];
    if (normalized.summary) {
      lines.push("Summary", normalized.summary, "");
    }
    if (normalized.deliverables.length > 0) {
      lines.push("Deliverables");
      normalized.deliverables.forEach((d) => {
        lines.push(`- ${d.label}${d.detail ? `: ${d.detail}` : ""}`);
      });
      lines.push("");
    }
    if (normalized.recommendations.length > 0) {
      lines.push("Recommendations");
      normalized.recommendations.forEach((r) => lines.push(`- ${r}`));
      lines.push("");
    }
    if (normalized.nextActions.length > 0) {
      lines.push("Next Steps");
      normalized.nextActions.forEach((n) => lines.push(`- ${n}`));
      lines.push("");
    }
    return lines.join("\n").trim();
  };

  const handleCopyReport = async () => {
    try {
      await navigator.clipboard.writeText(buildPlainTextReport());
      setCopiedReport(true);
      toast.success("Results copied to clipboard.");
      setTimeout(() => setCopiedReport(false), 2000);
    } catch {
      toast.error("Could not copy to clipboard.");
    }
  };

  const handleDownloadReport = () => {
    const content = buildPlainTextReport();
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ai-result-${Date.now()}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success("Results downloaded.");
  };

  const handleCreateTask = async () => {
    if (!token || creatingTask || taskCreated) return;
    setCreatingTask(true);
    try {
      const taskTitle =
        normalized.nextActions[0] ||
        normalized.recommendations[0] ||
        `Follow up: ${normalized.title.slice(0, 80)}`;
      const res = await api.createCrmTask(
        {
          title: taskTitle.slice(0, 140),
          description: normalized.summary || normalized.title,
          priority: "medium",
          status: "todo",
        },
        token
      );
      if (res.success) {
        setTaskCreated(true);
        toast.success("Task added to CRM Tasks.");
      } else {
        toast.error(res.error || "Could not create task.");
      }
    } catch {
      toast.error("Could not create task.");
    } finally {
      setCreatingTask(false);
    }
  };

  const copyCode = async (code: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCodeIdx(idx);
      setTimeout(() => setCopiedCodeIdx(null), 2000);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5 shadow-2xs">
      {/* Header + Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <span>{friendlyAgent.displayName}</span>
            <span>·</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                isFailed
                  ? "bg-rose-50 text-rose-700 border-rose-200"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200"
              }`}
            >
              {friendlyStatus.label}
            </span>
          </div>
          <h3 className="font-semibold text-lg text-slate-900 leading-snug">
            Final Results
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyReport}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition"
          >
            {copiedReport ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            onClick={handleDownloadReport}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition"
          >
            Download
          </button>
          {token && !isFailed && (
            <button
              type="button"
              onClick={handleCreateTask}
              disabled={creatingTask || taskCreated}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-xs font-semibold text-white transition"
            >
              {taskCreated ? "Task Created" : creatingTask ? "Creating..." : "Create Task"}
            </button>
          )}
        </div>
      </div>

      {/* Summary */}
      {(normalized.summary || normalized.title) && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1.5">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            Summary
          </div>
          <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
            {normalized.summary || normalized.title}
          </p>
        </div>
      )}

      {/* Deliverables */}
      {(normalized.deliverables.length > 0 || normalized.completedWork.length > 0) && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            Deliverables
          </div>
          <div className="grid grid-cols-1 gap-2.5">
            {normalized.deliverables.map((d, i) => (
              <div
                key={`del-${i}`}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 space-y-1"
              >
                <div className="text-sm font-medium text-slate-900">{d.label}</div>
                {d.detail && (
                  <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                    {d.detail}
                  </p>
                )}
              </div>
            ))}
            {normalized.completedWork.map((item, i) => (
              <div
                key={`cw-${i}`}
                className="flex items-start gap-2 text-sm text-slate-700 bg-slate-50 rounded-lg border border-slate-200 px-3.5 py-2.5"
              >
                <span className="text-emerald-600 font-semibold mt-0.5">✓</span>
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recommendations & Next Steps */}
      {(normalized.recommendations.length > 0 || normalized.nextActions.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {normalized.recommendations.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
              <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                Recommendations
              </div>
              <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-700">
                {normalized.recommendations.map((rec, i) => (
                  <li key={i} className="leading-relaxed">
                    {rec}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {normalized.nextActions.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
              <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                Next Steps
              </div>
              <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-700">
                {normalized.nextActions.map((act, i) => (
                  <li key={i} className="leading-relaxed">
                    {act}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Artifacts */}
      {normalized.artifacts.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            Files & Links
          </div>
          <div className="flex flex-wrap gap-2">
            {normalized.artifacts.map((art, i) =>
              art.url ? (
                <a
                  key={i}
                  href={art.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-xs font-medium text-slate-800 transition"
                >
                  <span>{art.name}</span>
                  <span aria-hidden>↗</span>
                </a>
              ) : (
                <span
                  key={i}
                  className="inline-flex items-center px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-700"
                >
                  {art.name}
                </span>
              )
            )}
          </div>
        </div>
      )}

      {/* Code Blocks if present */}
      {normalized.codeBlocks.length > 0 && (
        <div className="space-y-3">
          {normalized.codeBlocks.map((block, idx) => (
            <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
              <div className="flex items-center justify-between px-3.5 py-2 bg-slate-100 border-b border-slate-200">
                <span className="text-xs font-medium text-slate-800">{block.title}</span>
                <button
                  type="button"
                  onClick={() => copyCode(block.code, idx)}
                  className="px-2 py-0.5 rounded text-xs bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 transition"
                >
                  {copiedCodeIdx === idx ? "Copied" : "Copy"}
                </button>
              </div>
              <pre className="p-3.5 overflow-auto max-h-72 font-mono text-xs leading-relaxed text-slate-800">
                <code>{block.code}</code>
              </pre>
            </div>
          ))}
        </div>
      )}

      {/* Additional Readable Highlights */}
      {normalized.extraEntries.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            Key Details
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {normalized.extraEntries.map(({ key, value }) => (
              <div key={key} className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {formatFieldLabel(key)}
                </div>
                <div className="text-xs text-slate-800 mt-0.5">{renderNestedValue(value)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Collapsed Technical Details */}
      {canViewTechnicalDetails && (
        <div className="pt-3 border-t border-slate-100 space-y-2">
          <button
            type="button"
            onClick={() => setTechExpanded((v) => !v)}
            aria-expanded={techExpanded}
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 hover:text-slate-800 transition"
          >
            <svg
              className={`w-3.5 h-3.5 transition-transform duration-200 ${techExpanded ? "rotate-90" : ""}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
            <span>Technical Details</span>
          </button>

          {techExpanded && (
            <StepJsonInspector
              label="Final Output"
              data={data}
              variant={isFailed ? "error" : "output"}
              initialExpanded={true}
            />
          )}
        </div>
      )}
    </div>
  );
}
