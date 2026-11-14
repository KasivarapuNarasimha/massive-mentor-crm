"use client";

import { ResponsiveModal } from "@/components/ui/PageShell";
import type { AgentManifest } from "@/types/agent";

interface AgentDetailsModalProps {
  agent: AgentManifest | null;
  open: boolean;
  onClose: () => void;
  onLaunch: (agent: AgentManifest) => void;
}

export function AgentDetailsModal({
  agent,
  open,
  onClose,
  onLaunch,
}: AgentDetailsModalProps) {
  if (!agent) return null;

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title={`${agent.name} Specifications`}
      size="lg"
      footer={
        <div className="flex w-full justify-between items-center">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Auto-Approval: Up to ₹{agent.autoApproveCeilingInr} INR
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onLaunch(agent);
              }}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white shadow-sm transition"
            >
              Launch This Agent
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4 py-2 text-sm text-slate-700 dark:text-slate-300">
        <div>
          <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Agent Role & Responsibilities
          </h4>
          <p className="mt-1 text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
            {agent.description}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-xs">
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">Agent Type</span>
            <span className="font-semibold text-slate-900 dark:text-white font-mono">{agent.type}</span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">Max Execution Steps</span>
            <span className="font-semibold text-slate-900 dark:text-white">{agent.maxSteps} steps</span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">Auto-Approval Cap</span>
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">₹{agent.autoApproveCeilingInr}</span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">Customer Consent Check</span>
            <span className="font-semibold text-slate-900 dark:text-white">
              {agent.type === "SALES_AGENT" ? "Enforced (24h Meta Window)" : "Standard"}
            </span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">Delegation Level</span>
            <span className="font-semibold text-slate-900 dark:text-white">Up to Depth 2</span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">Runtime Sandbox</span>
            <span className="font-semibold text-indigo-600 dark:text-indigo-400">Phase 2 Autonomous</span>
          </div>
        </div>

        <div>
          <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
            Authorized Capability Tools ({agent.allowedTools?.length || 0})
          </h4>
          <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto p-2 rounded-lg bg-slate-100/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800">
            {agent.allowedTools?.map((tool) => (
              <span
                key={tool}
                className="px-2 py-1 rounded-md text-xs font-mono bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shadow-2xs"
              >
                {tool}
              </span>
            ))}
          </div>
        </div>

        <div className="rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 p-3 text-xs text-blue-800 dark:text-blue-300">
          <p className="font-medium">Mandatory Security Policies:</p>
          <p className="mt-1 text-blue-700 dark:text-blue-400/90 leading-relaxed">
            All external communications (WhatsApp/Email), external ad spends, and financial commitments require explicit human confirmation. The ₹{agent.autoApproveCeilingInr} ceiling applies exclusively to non-destructive internal queries and drafts.
          </p>
        </div>
      </div>
    </ResponsiveModal>
  );
}
