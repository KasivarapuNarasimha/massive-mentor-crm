"use client";

import { useState } from "react";
import { StepJsonInspector } from "./StepJsonInspector";
import { formatFieldLabel, normalizeAiOutput } from "./ai-output-parser";

interface AiFinalOutputCardProps {
  data: unknown;
  goal?: string | null;
  agentType?: string | null;
  status?: string | null;
  failureReason?: string | null;
  canViewTechnicalDetails?: boolean;
}

function renderNestedValue(value: unknown, depth = 0): React.ReactNode {
  if (value === null || value === undefined) return <span className="text-slate-500">—</span>;
  if (typeof value === "boolean") return <span>{value ? "Yes" : "No"}</span>;
  if (typeof value === "number" || typeof value === "string") {
    return <span className="break-words">{String(value)}</span>;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="text-slate-500">None</span>;
    return (
      <ul className="list-disc list-inside space-y-1 text-slate-200">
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
    if (entries.length === 0) return <span className="text-slate-500">—</span>;
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1">
        {entries.map(([k, v]) => (
          <div key={k} className="rounded-lg bg-slate-900/60 border border-slate-800 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {formatFieldLabel(k)}
            </div>
            <div className="text-xs text-slate-200 mt-0.5">{renderNestedValue(v, depth + 1)}</div>
          </div>
        ))}
      </div>
    );
  }
  return <span className="font-mono text-xs text-slate-300">{JSON.stringify(value)}</span>;
}

export function AiFinalOutputCard({
  data,
  goal,
  agentType,
  status,
  failureReason,
  canViewTechnicalDetails = true,
}: AiFinalOutputCardProps) {
  const [techExpanded, setTechExpanded] = useState(false);
  const [copiedCodeIdx, setCopiedCodeIdx] = useState<number | null>(null);

  const normalized = normalizeAiOutput(data, {
    goal,
    agentType,
    status,
    failureReason,
  });

  const isFailed =
    normalized.status.toUpperCase() === "FAILED" ||
    normalized.status.toUpperCase() === "KILLED" ||
    normalized.status.toUpperCase() === "CANCELLED";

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
    <div
      className={`rounded-2xl border p-6 space-y-5 ${
        isFailed
          ? "border-rose-500/30 bg-rose-950/15"
          : "border-emerald-500/30 bg-emerald-950/15"
      }`}
    >
      {/* Header: Task Title, Agent Name, Execution Status */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
            <span
              className={`inline-block w-2 h-2 rounded-full ${
                isFailed ? "bg-rose-400" : "bg-emerald-400"
              }`}
            />
            <span>{normalized.agentName}</span>
          </div>
          <h3 className="font-bold text-lg text-white leading-snug">{normalized.title}</h3>
        </div>
        <span
          className={`self-start px-3 py-1 rounded-full text-xs font-semibold border ${
            isFailed
              ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
              : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
          }`}
        >
          {normalized.status}
        </span>
      </div>

      {/* Warnings / Errors */}
      {normalized.warnings.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-1.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
            Warnings & Errors
          </div>
          <ul className="list-disc list-inside space-y-1 text-sm text-amber-100">
            {normalized.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Human-Readable Summary */}
      {normalized.summary && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-1.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Summary
          </div>
          <p className="text-sm text-slate-100 leading-relaxed whitespace-pre-line">
            {normalized.summary}
          </p>
        </div>
      )}

      {/* Completed Work */}
      {normalized.completedWork.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Completed Work
          </div>
          <ul className="space-y-1.5">
            {normalized.completedWork.map((item, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-slate-200">
                <span className="text-emerald-400 mt-0.5">✓</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Deliverables */}
      {normalized.deliverables.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Deliverables
          </div>
          <div className="grid grid-cols-1 gap-2.5">
            {normalized.deliverables.map((d, i) => (
              <div
                key={i}
                className="rounded-lg border border-slate-800/80 bg-slate-950/60 px-3.5 py-2.5 space-y-1"
              >
                <div className="text-sm font-medium text-white">{d.label}</div>
                {d.detail && (
                  <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line">
                    {d.detail}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Real Artifacts Only */}
      {normalized.artifacts.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Artifacts
          </div>
          <div className="flex flex-wrap gap-2">
            {normalized.artifacts.map((art, i) =>
              art.url ? (
                <a
                  key={i}
                  href={art.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-xs font-medium text-indigo-200 transition"
                >
                  <span>{art.name}</span>
                  <span aria-hidden>↗</span>
                </a>
              ) : (
                <span
                  key={i}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-200"
                >
                  {art.name}
                </span>
              )
            )}
          </div>
        </div>
      )}

      {/* Dedicated Code Viewer (when output contains code) */}
      {normalized.codeBlocks.length > 0 && (
        <div className="space-y-3">
          {normalized.codeBlocks.map((block, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-slate-700/80 bg-slate-950 overflow-hidden"
            >
              <div className="flex items-center justify-between px-3.5 py-2 bg-slate-900 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-200">{block.title}</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-mono uppercase text-sky-300">
                    {block.language}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => copyCode(block.code, idx)}
                  className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
                >
                  {copiedCodeIdx === idx ? "Copied" : "Copy Code"}
                </button>
              </div>
              <pre className="p-3.5 overflow-auto max-h-80 font-mono text-xs leading-relaxed text-sky-100">
                <code>{block.code}</code>
              </pre>
            </div>
          ))}
        </div>
      )}

      {/* Recommendations & Next Actions */}
      {(normalized.recommendations.length > 0 || normalized.nextActions.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {normalized.recommendations.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                Recommendations
              </div>
              <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-200">
                {normalized.recommendations.map((rec, i) => (
                  <li key={i} className="leading-relaxed">
                    {rec}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {normalized.nextActions.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                Next Actions
              </div>
              <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-200">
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

      {/* Additional Structured Fields */}
      {normalized.extraEntries.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4 space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Execution Details
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {normalized.extraEntries.map(({ key, value }) => (
              <div
                key={key}
                className="rounded-lg bg-slate-950/60 border border-slate-800/80 px-3 py-2"
              >
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {formatFieldLabel(key)}
                </div>
                <div className="text-xs text-slate-200 mt-0.5">{renderNestedValue(value)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Collapsed Technical Details (Raw JSON) */}
      {canViewTechnicalDetails && (
        <div className="pt-2 border-t border-slate-800/70 space-y-2">
          <button
            type="button"
            onClick={() => setTechExpanded((v) => !v)}
            aria-expanded={techExpanded}
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-slate-200 transition"
          >
            <svg
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                techExpanded ? "rotate-90" : ""
              }`}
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
