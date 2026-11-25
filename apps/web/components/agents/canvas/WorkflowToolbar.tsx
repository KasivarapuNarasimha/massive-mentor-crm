"use client";

import React, { useState } from "react";
import type {
  AgentWorkflowDefinition,
  AgentType,
  WorkflowValidationResult,
  AgentBudgetStatus,
} from "@/types/agent";

interface WorkflowToolbarProps {
  workflowName: string;
  workflowDescription: string;
  onChangeName: (name: string) => void;
  onChangeDescription: (desc: string) => void;
  workflowsList: AgentWorkflowDefinition[];
  selectedWorkflowId: string;
  onSelectWorkflow: (id: string) => void;
  onNewWorkflow: () => void;
  onAddNode: (agentType: AgentType) => void;
  onValidate: () => void;
  onSave: () => void;
  onLaunch: () => void;
  validating: boolean;
  saving: boolean;
  launching: boolean;
  validationResult: WorkflowValidationResult | null;
  budget: AgentBudgetStatus | null;
}

export function WorkflowToolbar({
  workflowName,
  workflowDescription,
  onChangeName,
  onChangeDescription,
  workflowsList,
  selectedWorkflowId,
  onSelectWorkflow,
  onNewWorkflow,
  onAddNode,
  onValidate,
  onSave,
  onLaunch,
  validating,
  saving,
  launching,
  validationResult,
  budget,
}: WorkflowToolbarProps) {
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showDescEditor, setShowDescEditor] = useState(false);

  const estimatedBudget = validationResult?.estimatedBudgetInr ?? 0;
  const isEmergencyStopActive = budget?.isEmergencyStopActive ?? false;

  return (
    <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs z-20">
      {/* Left: Workflow Selection & Metadata */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {/* Template / Workflow Selector */}
        <select
          value={selectedWorkflowId}
          onChange={(e) => onSelectWorkflow(e.target.value)}
          className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="" disabled>
            Select a workflow or template...
          </option>
          <optgroup label="Enterprise Multi-Agent Templates">
            {workflowsList
              .filter((w) => w.isTemplate)
              .map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
          </optgroup>
          {workflowsList.some((w) => !w.isTemplate) && (
            <optgroup label="Saved Workspace Workflows">
              {workflowsList
                .filter((w) => !w.isTemplate)
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
            </optgroup>
          )}
        </select>

        {/* Workflow Title Input */}
        <div className="flex items-center gap-1.5 min-w-0">
          <input
            type="text"
            value={workflowName}
            onChange={(e) => onChangeName(e.target.value)}
            placeholder="Workflow Name"
            className="text-sm font-bold text-slate-900 dark:text-white bg-transparent hover:bg-slate-50 dark:hover:bg-slate-800/50 focus:bg-white dark:focus:bg-slate-800 px-2 py-1 rounded border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-indigo-500 focus:outline-none transition w-48 sm:w-64 truncate"
          />
          <button
            type="button"
            onClick={() => setShowDescEditor(!showDescEditor)}
            title="Edit workflow description"
            className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </button>
        </div>

        <button
          type="button"
          onClick={onNewWorkflow}
          className="text-xs font-semibold px-2 py-1 rounded text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
        >
          + New Canvas
        </button>
      </div>

      {/* Center/Right: Actions & Launch */}
      <div className="flex items-center gap-2.5 shrink-0">
        {/* Estimated Budget Pill */}
        <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs">
          <span className="text-slate-500 dark:text-slate-400">Est. Budget:</span>
          <span className="font-bold text-slate-900 dark:text-white font-mono">
            ₹{estimatedBudget}
          </span>
        </div>

        {/* Add Agent Node Button with Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowAddMenu(!showAddMenu)}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition flex items-center gap-1.5"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            <span>Add Agent</span>
          </button>

          {showAddMenu && (
            <div className="absolute right-0 mt-1 w-56 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl py-1 z-30">
              <button
                type="button"
                onClick={() => {
                  onAddNode("OPERATIONS_AGENT");
                  setShowAddMenu(false);
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-xs"
              >
                <span>⚙️</span>
                <div>
                  <div className="font-bold text-slate-800 dark:text-slate-200">
                    Operations Orchestrator
                  </div>
                  <div className="text-[10px] text-slate-400">Workforce coordination & CRM</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  onAddNode("MARKETING_AGENT");
                  setShowAddMenu(false);
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-xs"
              >
                <span>📣</span>
                <div>
                  <div className="font-bold text-slate-800 dark:text-slate-200">
                    Marketing Specialist
                  </div>
                  <div className="text-[10px] text-slate-400">Content, copy & ad creation</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  onAddNode("SALES_AGENT");
                  setShowAddMenu(false);
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-xs"
              >
                <span>💼</span>
                <div>
                  <div className="font-bold text-slate-800 dark:text-slate-200">
                    Sales Specialist
                  </div>
                  <div className="text-[10px] text-slate-400">Outreach, WhatsApp & closing</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  onAddNode("SUPPORT_AGENT");
                  setShowAddMenu(false);
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-xs"
              >
                <span>🎧</span>
                <div>
                  <div className="font-bold text-slate-800 dark:text-slate-200">
                    Support Specialist
                  </div>
                  <div className="text-[10px] text-slate-400">Customer feedback & triage</div>
                </div>
              </button>
            </div>
          )}
        </div>

        {/* Validate Button */}
        <button
          type="button"
          onClick={onValidate}
          disabled={validating}
          className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition flex items-center gap-1.5"
        >
          <svg
            className={`w-3.5 h-3.5 ${validating ? "animate-spin text-indigo-600" : ""}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>Validate</span>
        </button>

        {/* Save Workflow */}
        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
        >
          {saving ? "Saving..." : "Save"}
        </button>

        {/* Launch Workflow Button */}
        <button
          type="button"
          onClick={onLaunch}
          disabled={launching || isEmergencyStopActive}
          className="px-3.5 py-1.5 text-xs font-bold rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white shadow-xs transition flex items-center gap-1.5"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>{launching ? "Launching..." : "Launch Workflow"}</span>
        </button>
      </div>

      {/* Description Popover / Inline Bar */}
      {showDescEditor && (
        <div className="w-full pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <input
            type="text"
            value={workflowDescription}
            onChange={(e) => onChangeDescription(e.target.value)}
            placeholder="Add a detailed workflow objective and execution guidelines..."
            className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="button"
            onClick={() => setShowDescEditor(false)}
            className="px-2.5 py-1 text-xs font-semibold rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            Done
          </button>
        </div>
      )}
    </div>
  );
}
