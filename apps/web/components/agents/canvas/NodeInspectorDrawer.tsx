"use client";

import React from "react";
import type { WorkflowNode, AgentType, WorkflowEdge } from "@/types/agent";

interface NodeInspectorDrawerProps {
  selectedNode: WorkflowNode | null;
  allNodes: WorkflowNode[];
  edges: WorkflowEdge[];
  onUpdateNode: (updated: WorkflowNode) => void;
  onUpdateDependencies: (nodeId: string, predecessorIds: string[]) => void;
  onClose: () => void;
}

const AGENT_OPTIONS: { type: AgentType; label: string; desc: string }[] = [
  {
    type: "OPERATIONS_AGENT",
    label: "Operations Orchestrator",
    desc: "Workforce coordination, CRM updates, task delegation, and cross-team synthesis.",
  },
  {
    type: "MARKETING_AGENT",
    label: "Marketing Specialist",
    desc: "Content generation, ad campaign optimization, and lead enrichment.",
  },
  {
    type: "SALES_AGENT",
    label: "Sales Specialist",
    desc: "Lead outreach, WhatsApp engagement, deal pipeline advancement, and follow-ups.",
  },
  {
    type: "SUPPORT_AGENT",
    label: "Support Specialist",
    desc: "Customer query triage, issue resolution, and satisfaction verification.",
  },
];

export function NodeInspectorDrawer({
  selectedNode,
  allNodes,
  edges,
  onUpdateNode,
  onUpdateDependencies,
  onClose,
}: NodeInspectorDrawerProps) {
  if (!selectedNode) return null;

  // Predecessor nodes are nodes that point to selectedNode (edge.target === selectedNode.id)
  const currentPredecessors = edges
    .filter((e) => e.target === selectedNode.id)
    .map((e) => e.source);

  // Eligible predecessors: Any other node in the graph (cannot depend on itself)
  const eligiblePredecessors = allNodes.filter((n) => n.id !== selectedNode.id);

  const handleDependencyToggle = (predecessorId: string) => {
    let updated: string[];
    if (currentPredecessors.includes(predecessorId)) {
      updated = currentPredecessors.filter((id) => id !== predecessorId);
    } else {
      updated = [...currentPredecessors, predecessorId];
    }
    onUpdateDependencies(selectedNode.id, updated);
  };

  return (
    <div className="w-80 md:w-96 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 h-full flex flex-col shrink-0 shadow-lg z-20">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Agent Step Inspector
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Configure agent role, prompt, and execution gates
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {/* Step Label */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Step Name / Label
          </label>
          <input
            type="text"
            value={selectedNode.label}
            onChange={(e) => onUpdateNode({ ...selectedNode, label: e.target.value })}
            placeholder="e.g. Lead Qualification & Scoring"
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        {/* Agent Specialist Type */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Assigned Specialist Agent
          </label>
          <div className="space-y-2">
            {AGENT_OPTIONS.map((opt) => (
              <label
                key={opt.type}
                className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition ${
                  selectedNode.agentType === opt.type
                    ? "border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30"
                    : "border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                }`}
              >
                <input
                  type="radio"
                  name="agentType"
                  value={opt.type}
                  checked={selectedNode.agentType === opt.type}
                  onChange={() => onUpdateNode({ ...selectedNode, agentType: opt.type })}
                  className="mt-0.5 text-indigo-600 focus:ring-indigo-500"
                />
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    {opt.label}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    {opt.desc}
                  </div>
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Task Instructions */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Specialist Instructions / Goal
          </label>
          <textarea
            rows={4}
            value={selectedNode.instructions}
            onChange={(e) => onUpdateNode({ ...selectedNode, instructions: e.target.value })}
            placeholder="Provide specific instructions for what this agent should accomplish..."
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        {/* Allocated Budget */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Allocated Budget (₹ INR)
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-xs text-slate-400">
              ₹
            </span>
            <input
              type="number"
              min={1}
              value={selectedNode.allocatedBudgetInr}
              onChange={(e) =>
                onUpdateNode({
                  ...selectedNode,
                  allocatedBudgetInr: Math.max(1, Number(e.target.value) || 0),
                })
              }
              className="w-full pl-7 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <p className="mt-1 text-[10px] text-slate-400">
            Atomically reserved prior to execution. Unused tokens returned to workspace budget.
          </p>
        </div>

        {/* Human Approval Gate */}
        <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20">
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={!!selectedNode.requiresApproval}
              onChange={(e) =>
                onUpdateNode({
                  ...selectedNode,
                  requiresApproval: e.target.checked,
                })
              }
              className="mt-0.5 rounded border-amber-300 text-amber-600 focus:ring-amber-500"
            />
            <div>
              <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
                Require Human Approval Gate
              </div>
              <p className="text-[11px] text-amber-700 dark:text-amber-400 leading-snug">
                Pauses the workflow and dispatches an approval request to the Approval Inbox before this agent executes.
              </p>
            </div>
          </label>
        </div>

        {/* Dependencies (DAG In-Degree) */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Predecessor Dependencies
          </label>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2">
            This step will wait for the selected predecessor agents to complete before running:
          </p>

          {eligiblePredecessors.length === 0 ? (
            <p className="text-xs text-slate-400 italic">No other agent steps in workflow yet.</p>
          ) : (
            <div className="space-y-1.5 border border-slate-200 dark:border-slate-800 rounded-lg p-2 max-h-48 overflow-y-auto">
              {eligiblePredecessors.map((p) => {
                const isChecked = currentPredecessors.includes(p.id);
                return (
                  <label
                    key={p.id}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded text-xs cursor-pointer transition ${
                      isChecked
                        ? "bg-indigo-50 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200 font-semibold"
                        : "hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => handleDependencyToggle(p.id)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="truncate">{p.label || p.id}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
