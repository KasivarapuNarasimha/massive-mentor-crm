"use client";

import { useState } from "react";

interface StepJsonInspectorProps {
  label: "Tool Input" | "Tool Output" | "Error Message" | "Run Parameters" | "Final Output";
  data: unknown;
  variant?: "default" | "input" | "output" | "error";
  initialExpanded?: boolean;
}

export function StepJsonInspector({
  label,
  data,
  variant = "default",
  initialExpanded = true,
}: StepJsonInspectorProps) {
  const [isExpanded, setIsExpanded] = useState(initialExpanded);
  const [copied, setCopied] = useState(false);

  if (data === null || data === undefined) {
    return null;
  }

  const jsonString =
    typeof data === "string"
      ? data
      : JSON.stringify(data, null, 2);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(jsonString);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const headerColors = {
    default: "text-slate-400 bg-slate-800/60 border-slate-700/60",
    input: "text-sky-300 bg-sky-950/40 border-sky-800/40",
    output: "text-emerald-300 bg-emerald-950/40 border-emerald-800/40",
    error: "text-rose-300 bg-rose-950/40 border-rose-800/40",
  }[variant];

  const codeColors = {
    default: "text-slate-200",
    input: "text-sky-200",
    output: "text-emerald-200",
    error: "text-rose-200",
  }[variant];

  return (
    <div className="rounded-lg border border-slate-800 overflow-hidden bg-slate-950/60 text-xs">
      <div
        className={`flex items-center justify-between px-3 py-1.5 border-b cursor-pointer select-none transition ${headerColors}`}
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex items-center gap-2 font-mono font-medium">
          <svg
            className={`w-3.5 h-3.5 transition-transform duration-200 ${
              isExpanded ? "rotate-90 text-slate-300" : "text-slate-500"
            }`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
          <span className="uppercase text-[11px] tracking-wider">{label}</span>
          <span className="text-[10px] text-slate-500 font-normal">
            ({jsonString.length} chars)
          </span>
        </div>

        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={handleCopy}
            className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition flex items-center gap-1"
          >
            {copied ? (
              <>
                <svg className="w-3 h-3 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span className="text-emerald-400">Copied</span>
              </>
            ) : (
              <>
                <svg className="w-3 h-3 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
                <span>Copy JSON</span>
              </>
            )}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="p-3 max-h-80 overflow-auto font-mono text-[11px] leading-relaxed">
          <pre className={codeColors}>{jsonString}</pre>
        </div>
      )}
    </div>
  );
}
