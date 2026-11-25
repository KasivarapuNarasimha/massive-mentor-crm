"use client";

import { ResponsiveModal } from "@/components/ui/PageShell";

interface EmergencyStopModalProps {
  open: boolean;
  isStopActive: boolean;
  loading: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function EmergencyStopModal({
  open,
  isStopActive,
  loading,
  onClose,
  onConfirm,
}: EmergencyStopModalProps) {
  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title={isStopActive ? "Resume All Agent Execution?" : "Engage Workspace Emergency Kill Switch?"}
      size="md"
      footer={
        <div className="flex w-full justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`px-4 py-2 text-sm font-semibold rounded-lg text-white shadow-sm transition ${
              isStopActive
                ? "bg-emerald-600 hover:bg-emerald-500"
                : "bg-rose-600 hover:bg-rose-500"
            } disabled:opacity-50`}
          >
            {loading
              ? isStopActive
                ? "Resuming..."
                : "Halting..."
              : isStopActive
              ? "Confirm & Resume Execution"
              : "Confirm Emergency Halt"}
          </button>
        </div>
      }
    >
      <div className="space-y-3 py-2 text-sm text-slate-600 dark:text-slate-300">
        {isStopActive ? (
          <>
            <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-semibold">
              <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              <span>Restore Autonomous Agent Operations</span>
            </div>
            <p>
              This will re-enable worker task processing, queued job dispatching, and allow agents to resume normal execution across your workspace.
            </p>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-semibold">
              <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <span>Immediate Workspace Execution Halt</span>
            </div>
            <p>
              Engaging the emergency kill switch will immediately:
            </p>
            <ul className="list-disc pl-5 space-y-1 text-xs text-slate-500 dark:text-slate-400">
              <li>Abort all in-flight worker tool dispatches across all active agents.</li>
              <li>Reject all pending background and queued tasks.</li>
              <li>Prevent any new runs or subtask delegations from starting.</li>
              <li>Cancel pending human approvals.</li>
            </ul>
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
              Use this when unintended behavior or excessive external API requests are detected.
            </p>
          </>
        )}
      </div>
    </ResponsiveModal>
  );
}
