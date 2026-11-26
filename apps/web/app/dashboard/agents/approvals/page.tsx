"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import type { AgentApprovalItem } from "@/types/agent";
import { getFriendlyApprovalDetails } from "@/components/agents/agent-ux-helpers";

export default function AgentApprovalsInboxPage() {
  const { token, isAuthenticated } = useAuth();

  const [approvals, setApprovals] = useState<AgentApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("PENDING");
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const [rejectingItem, setRejectingItem] = useState<AgentApprovalItem | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const fetchApprovals = useCallback(async () => {
    if (!token) return;
    try {
      setLoading(true);
      const res = await api.listAgentApprovals(
        { status: statusFilter || undefined },
        token
      );
      if (res.success && res.data) {
        setApprovals(res.data.approvals || []);
      }
    } catch (err) {
      console.error("Failed to load approvals:", err);
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter]);

  useEffect(() => {
    if (isAuthenticated) {
      fetchApprovals();
    }
  }, [isAuthenticated, fetchApprovals]);

  const handleApprove = async (item: AgentApprovalItem) => {
    if (!token) return;
    setActionLoading(item.id);
    try {
      const res = await api.respondAgentApproval(
        item.id,
        {
          decision: "APPROVED",
          challengeNonce: item.challengeNonce,
        },
        token
      );
      if (res.success) {
        fetchApprovals();
      }
    } finally {
      setActionLoading(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!token || !rejectingItem) return;
    setActionLoading(rejectingItem.id);
    try {
      const res = await api.respondAgentApproval(
        rejectingItem.id,
        {
          decision: "REJECTED",
          challengeNonce: rejectingItem.challengeNonce,
          rejectedReason: rejectReason.trim() || "Rejected by founder",
        },
        token
      );
      if (res.success) {
        setRejectingItem(null);
        setRejectReason("");
        fetchApprovals();
      }
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 p-6 sm:p-8 space-y-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
              <Link href="/dashboard/agents" className="hover:text-slate-900">
                AI Assistants
              </Link>
              <span>/</span>
              <span className="text-slate-900 font-medium">Approvals</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Founder Approvals</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Review and approve important AI actions before any spending or external communication happens.
            </p>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
            {[
              { key: "PENDING", label: "Pending" },
              { key: "APPROVED", label: "Approved" },
              { key: "REJECTED", label: "Rejected" },
            ].map((st) => (
              <button
                key={st.key}
                onClick={() => setStatusFilter(st.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition ${
                  statusFilter === st.key
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
          <strong className="text-slate-900 font-semibold">Why Founder Approval is required:</strong>{" "}
          Actions that involve spending above your ₹500 automatic limit, ad campaigns, or external customer messages always wait for your explicit approval first.
        </div>

        <div className="space-y-4">
          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
              Loading approval requests...
            </div>
          ) : approvals.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
              No {statusFilter.toLowerCase()} approval requests right now.
            </div>
          ) : (
            approvals.map((item) => {
              const friendly = getFriendlyApprovalDetails(item);
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="space-y-3 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-900">
                          {friendly.actionTitle}
                        </h3>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                            friendly.isMockSimulation
                              ? "bg-blue-50 text-blue-700 border-blue-200"
                              : "bg-amber-50 text-amber-800 border-amber-200"
                          }`}
                        >
                          {friendly.spendTypeLabel}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                          <div className="text-[11px] font-semibold text-slate-500 uppercase">Proposed Cost</div>
                          <div className="text-xs font-semibold text-slate-900 mt-0.5">{friendly.proposedCostLabel}</div>
                        </div>
                        <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                          <div className="text-[11px] font-semibold text-slate-500 uppercase">Actual Cost</div>
                          <div className="text-xs font-semibold text-slate-900 mt-0.5">{friendly.actualCostLabel}</div>
                        </div>
                        <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                          <div className="text-[11px] font-semibold text-slate-500 uppercase">Approval Status</div>
                          <div className="text-xs font-semibold text-slate-900 mt-0.5">{friendly.statusLabel}</div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                          <div className="text-[11px] font-semibold text-slate-500 uppercase">Purpose</div>
                          <p className="text-xs text-slate-800 mt-1 leading-relaxed">{friendly.purpose}</p>
                        </div>
                        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                          <div className="text-[11px] font-semibold text-slate-500 uppercase">Business Impact</div>
                          <p className="text-xs text-slate-800 mt-1 leading-relaxed">{friendly.businessImpact}</p>
                        </div>
                      </div>

                      <p className="text-xs text-slate-500">
                        <span className="font-medium text-slate-700">Why approval is required:</span> {friendly.whyRequired}
                      </p>

                      {item.runGoal && (
                        <div className="text-xs text-slate-500">
                          Task:{" "}
                          <Link
                            href={`/dashboard/agents/runs/${item.runId}`}
                            className="text-slate-900 font-medium underline underline-offset-2"
                          >
                            {item.runGoal}
                          </Link>
                        </div>
                      )}
                    </div>

                    {item.status === "PENDING" ? (
                      <div className="flex items-center gap-2.5 shrink-0">
                        <button
                          onClick={() => {
                            setRejectingItem(item);
                            setRejectReason("");
                          }}
                          disabled={actionLoading === item.id}
                          className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition"
                        >
                          Reject
                        </button>
                        <button
                          onClick={() => handleApprove(item)}
                          disabled={actionLoading === item.id}
                          className="px-5 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white transition"
                        >
                          {actionLoading === item.id ? "Approving..." : "Approve"}
                        </button>
                      </div>
                    ) : (
                      <span
                        className={`px-3 py-1 text-xs font-medium rounded-full border self-start ${
                          item.status === "APPROVED"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-rose-50 text-rose-700 border-rose-200"
                        }`}
                      >
                        {item.status === "APPROVED" ? "Approved" : "Rejected"}
                      </span>
                    )}
                  </div>

                  {Boolean(item.payload) && (
                    <details className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                      <summary className="cursor-pointer hover:text-slate-800 font-medium">
                        Technical Details
                      </summary>
                      <pre className="mt-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 font-mono text-[11px] overflow-x-auto">
                        {JSON.stringify(item.payload, null, 2)}
                      </pre>
                    </details>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {rejectingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-base font-bold text-slate-900">Reject Request</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Rejecting this action prevents the assistant from performing it. No spending or external changes will occur.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reason (Optional)
              </label>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g., Please revise the budget or message first."
                className="w-full rounded-lg bg-white border border-slate-200 p-2.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-slate-400"
              />
            </div>
            <div className="flex justify-end gap-2.5">
              <button
                onClick={() => setRejectingItem(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmReject}
                disabled={actionLoading === rejectingItem.id}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
              >
                {actionLoading === rejectingItem.id ? "Rejecting..." : "Confirm Reject"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
