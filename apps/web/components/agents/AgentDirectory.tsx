"use client";

import type { AgentManifest, AgentBudgetStatus } from "@/types/agent";

interface AgentDirectoryProps {
  manifests: AgentManifest[];
  budget: AgentBudgetStatus | null;
  onSelectAgentForLaunch: (agent: AgentManifest) => void;
  onViewAgentDetails: (agent: AgentManifest) => void;
}

export function AgentDirectory({
  manifests,
  budget,
  onSelectAgentForLaunch,
  onViewAgentDetails,
}: AgentDirectoryProps) {
  const isEmergencyStopActive = budget?.isEmergencyStopActive ?? false;

  const getAgentTheme = (type: string) => {
    switch (type) {
      case "MARKETING_AGENT":
        return {
          badge: "bg-purple-100 text-purple-700 dark:bg-purple-900/60 dark:text-purple-300",
          border: "hover:border-purple-300 dark:hover:border-purple-700",
          accent: "text-purple-600 dark:text-purple-400",
          icon: (
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
            </svg>
          ),
        };
      case "SALES_AGENT":
        return {
          badge: "bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-300",
          border: "hover:border-blue-300 dark:hover:border-blue-700",
          accent: "text-blue-600 dark:text-blue-400",
          icon: (
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
            </svg>
          ),
        };
      case "SUPPORT_AGENT":
        return {
          badge: "bg-teal-100 text-teal-700 dark:bg-teal-900/60 dark:text-teal-300",
          border: "hover:border-teal-300 dark:hover:border-teal-700",
          accent: "text-teal-600 dark:text-teal-400",
          icon: (
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 5.636l-3.536 3.536m0 5.656l3.536 3.536M9.172 9.172L5.636 5.636m3.536 9.192l-3.536 3.536M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-5 0a4 4 0 11-8 0 4 4 0 018 0z" />
            </svg>
          ),
        };
      case "OPERATIONS_AGENT":
      default:
        return {
          badge: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300",
          border: "hover:border-emerald-300 dark:hover:border-emerald-700",
          accent: "text-emerald-600 dark:text-emerald-400",
          icon: (
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
            </svg>
          ),
        };
    }
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Specialist Autonomous Agent Directory
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Pre-configured autonomous agents with strict tool permission policies and auto-approval limits.
          </p>
        </div>
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-md self-start sm:self-auto">
          {manifests.length} Agents Available
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {manifests.map((agent) => {
          const theme = getAgentTheme(agent.type);
          return (
            <div
              key={agent.type}
              className={`p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs flex flex-col justify-between transition-all duration-200 ${theme.border}`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className={`p-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 ${theme.accent}`}>
                      {theme.icon}
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                        {agent.name}
                      </h3>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        <span className="text-[11px] text-slate-500 font-medium">Ready & Autonomous</span>
                      </div>
                    </div>
                  </div>
                </div>

                <p className="mt-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                  {agent.description}
                </p>

                {/* Capabilities / Tools */}
                <div className="mt-4">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-1.5">
                    Permitted Capabilities:
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {agent.allowedTools?.slice(0, 4).map((tool) => (
                      <span
                        key={tool}
                        className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                      >
                        {tool}
                      </span>
                    ))}
                    {(agent.allowedTools?.length || 0) > 4 && (
                      <span className="px-1.5 py-0.5 rounded text-[11px] text-slate-400">
                        +{agent.allowedTools.length - 4} more
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Bottom Card Meta & Actions */}
              <div className="mt-5 pt-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onViewAgentDetails(agent)}
                  className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"
                >
                  View Details
                </button>

                <button
                  type="button"
                  onClick={() => onSelectAgentForLaunch(agent)}
                  disabled={isEmergencyStopActive}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white shadow-2xs transition flex items-center gap-1.5"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span>Launch Agent</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
