"use client";

import { useState } from "react";
import Link from "next/link";
import { ResponsiveModal } from "@/components/ui/PageShell";
import type { AgentApprovalItem } from "@/types/agent";
import { getFriendlyApprovalDetails } from "./agent-ux-helpers";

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
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className={`w-2 h-2 rounded-full ${pendingList.length > 0 ? "bg-amber-500 animate-pulse" : "bg-emerald-500"}`} />
          <h3 className="font-semibold text-slate-900 text-sm">
            Approvals Needed
          </h3>
          {pendingList.length > 0 && (
            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
              {pendingList.length} Pending
            </span>
          )}
        </div>
        <Link
          href="/dashboard/agents/approvals"
          className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline"
        >
          View all approvals →
        </Link>
      </div>

      <div className="divide-y divide-slate-100">
        {loading && pendingList.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Checking for pending approvals...
          </div>
        ) : pendingList.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No actions waiting for approval right now.
          </div>
        ) : (
          pendingList.map((item) => {
            const isProcessing = actionInProgress === item.id;
            const friendly = getFriendlyApprovalDetails(item);
            return (
              <div
                key={item.id}
                className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 transition"
              >
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {friendly.actionTitle}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-medium border ${
                        friendly.isMockSimulation
                          ? "bg-blue-50 text-blue-700 border-blue-200"
                          : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {friendly.spendTypeLabel}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                    <span><strong className="text-slate-900">Proposed Cost:</strong> {friendly.proposedCostLabel}</span>
                    <span>·</span>
                    <span><strong className="text-slate-900">Actual Cost:</strong> {friendly.actualCostLabel}</span>
                    <span>·</span>
                    <span><strong className="text-slate-900">Status:</strong> {friendly.statusLabel}</span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    <span className="font-medium text-slate-900">Purpose:</span> {friendly.purpose}
                  </p>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    <span className="font-medium text-slate-700">Why approval is required:</span> {friendly.whyRequired}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setRejectingItem(item)}
                    disabled={isProcessing}
                    className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition disabled:opacity-50"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApprove(item)}
                    disabled={isProcessing}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white transition disabled:opacity-50"
                  >
                    {isProcessing ? "Approving..." : "Approve"}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {rejectingItem && (
        <ResponsiveModal
          open={!!rejectingItem}
          onClose={() => setRejectingItem(null)}
          title={`Reject ${getFriendlyApprovalDetails(rejectingItem).actionTitle}?`}
          size="md"
          footer={
            <div className="flex w-full justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setRejectingItem(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReject}
                disabled={actionInProgress === rejectingItem.id}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white"
              >
                {actionInProgress === rejectingItem.id ? "Rejecting..." : "Confirm Reject"}
              </button>
            </div>
          }
        >
          <div className="space-y-3 py-2 text-sm bg-white text-slate-900">
            <p className="text-slate-600 text-xs leading-relaxed">
              Rejecting this action prevents the assistant from performing it. No funds will be spent and no external action will be taken.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reason (Optional)
              </label>
              <input
                type="text"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g., Let's adjust the budget or wording first"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
          </div>
        </ResponsiveModal>
      )}
    </div>
  );
}
