"use client";

import { useState } from "react";
import Link from "next/link";
import { ResponsiveModal } from "@/components/ui/PageShell";
import type { AgentApprovalItem } from "@/types/agent";

interface PendingApprovalsDrawerProps {
  approvals: AgentApprovalItem[];
  loading: boolean;
  onApprove: (item: AgentApprovalItem) => Promise<void>;
  onReject: (item: AgentApprovalItem, reason: string) => Promise<void>;
}

export function PendingApprovalsDrawer({
  approvals,
  loading,
  onApprove,
  onReject,
}: PendingApprovalsDrawerProps) {
  const [rejectingItem, setRejectingItem] = useState<AgentApprovalItem | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);

  const pendingList = approvals.filter((a) => a.status === "PENDING");

  const handleApprove = async (item: AgentApprovalItem) => {
    setActionInProgress(item.id);
    try {
      await onApprove(item);
    } finally {
      setActionInProgress(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectingItem) return;
    setActionInProgress(rejectingItem.id);
    try {
      await onReject(rejectingItem, rejectReason.trim() || "Rejected by founder");
      setRejectingItem(null);
      setRejectReason("");
    } finally {
      setActionInProgress(null);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
          <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
            Pending Authorization Requests
          </h3>
          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            {pendingList.length} Action{pendingList.length === 1 ? "" : "s"}
          </span>
        </div>
        <Link
          href="/dashboard/agents/approvals"
          className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
        >
          View Approval Inbox →
        </Link>
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {loading && pendingList.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Checking for pending approvals...
          </div>
        ) : pendingList.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 flex items-center justify-center gap-2">
            <svg className="w-4 h-4 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            <span>All autonomous operations authorized. No pending requests.</span>
          </div>
        ) : (
          pendingList.map((item) => {
            const isProcessing = actionInProgress === item.id;
            return (
              <div
                key={item.id}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                      {item.actionName}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Step {item.stepNumber}
                    </span>
                    {item.proposedCostInr > 0 && (
                      <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                        ₹{item.proposedCostInr} INR
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 truncate">
                    {item.actionSummary || item.runGoal || "Authorization required for action"}
                  </p>
                  <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-400">
                    <span>Nonce: {item.challengeNonce?.substring(0, 8)}...</span>
                    <span>Created: {new Date(item.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setRejectingItem(item)}
                    disabled={isProcessing}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition disabled:opacity-50"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApprove(item)}
                    disabled={isProcessing}
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white shadow-2xs transition flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {isProcessing ? (
                      <span>Authorizing...</span>
                    ) : (
                      <>
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                        <span>Approve Action</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Reject Reason Confirmation Modal */}
      {rejectingItem && (
        <ResponsiveModal
          open={!!rejectingItem}
          onClose={() => setRejectingItem(null)}
          title={`Reject ${rejectingItem.actionName}?`}
          size="md"
          footer={
            <div className="flex w-full justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setRejectingItem(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReject}
                disabled={actionInProgress === rejectingItem.id}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white shadow-sm"
              >
                {actionInProgress === rejectingItem.id ? "Rejecting..." : "Confirm Rejection"}
              </button>
            </div>
          }
        >
          <div className="space-y-3 py-2 text-sm">
            <p className="text-slate-600 dark:text-slate-300">
              Rejecting this action will cancel tool execution and signal the agent to rethink its plan.
            </p>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-500 mb-1">
                Reason for Rejection (Optional)
              </label>
              <input
                type="text"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Budget too high, or copy requires editing"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </ResponsiveModal>
      )}
    </div>
  );
}
