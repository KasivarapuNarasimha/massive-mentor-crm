"use client";

import type { AgentManifest, AgentBudgetStatus } from "@/types/agent";
import { getFriendlyAgentInfo } from "./agent-ux-helpers";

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
}: AgentDirectoryProps) {
  const isEmergencyStopActive = budget?.isEmergencyStopActive ?? false;

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Choose an AI Assistant
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Select an assistant to handle marketing, sales follow-ups, operations, or customer support.
          </p>
        </div>
        <span className="text-xs font-medium text-slate-600 bg-slate-100 px-2.5 py-1 rounded-md self-start sm:self-auto">
          {manifests.length} Assistants Ready
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {manifests.map((agent) => {
          const friendly = getFriendlyAgentInfo(agent.type, agent.name, agent.description);
          return (
            <div
              key={agent.type}
              className="p-5 rounded-xl border border-slate-200 bg-white flex flex-col justify-between hover:border-slate-300 transition"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-sm text-slate-900">
                    {friendly.displayName}
                  </h3>
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Ready
                  </span>
                </div>

                <p className="mt-2.5 text-xs text-slate-600 leading-relaxed">
                  {friendly.shortRole}
                </p>

                <div className="mt-4 pt-3 border-t border-slate-100">
                  <div className="text-[11px] font-medium text-slate-400 mb-1">Example task</div>
                  <p className="text-xs text-slate-600 italic line-clamp-2">
                    “{friendly.examples[0]}”
                  </p>
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => onSelectAgentForLaunch(agent)}
                  disabled={isEmergencyStopActive}
                  className="w-full sm:w-auto px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white transition"
                >
                  Assign Task
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
