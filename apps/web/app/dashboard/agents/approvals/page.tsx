"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import type { AgentApprovalItem } from "@/types/agent";

export default function AgentApprovalsInboxPage() {
  const { token, isAuthenticated } = useAuth();

  const [approvals, setApprovals] = useState<AgentApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("PENDING");
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Reject modal state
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
    <div className="min-h-screen bg-slate-900 text-slate-100 p-6 sm:p-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
            <Link href="/dashboard/agents" className="hover:text-slate-200">
              Agent Control Center
            </Link>
            <span>/</span>
            <span className="text-slate-200">Approval Inbox</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Agent Approval Inbox</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Human-in-the-loop authorization gates for external financial spend, Meta campaigns, and bulk customer communications.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {["PENDING", "APPROVED", "REJECTED"].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
                statusFilter === st
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-800 text-slate-400 hover:text-slate-200"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Security Banner */}
      <div className="rounded-xl border border-indigo-500/20 bg-indigo-950/20 p-4 text-xs text-indigo-300 flex items-start gap-3">
        <svg className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
        </svg>
        <div>
          <strong className="text-white font-medium">Autonomous Guardrail Policy:</strong> Even with auto-approval ceilings configured, external mutations like ad spend, real WhatsApp blasts, customer calls, or contract alterations always require cryptographically signed approval here before proceeding.
        </div>
      </div>

      {/* Approvals List */}
      <div className="space-y-4">
        {loading ? (
          <div className="rounded-xl border border-slate-800 bg-slate-800/30 p-12 text-center text-sm text-slate-400">
            Loading approval requests...
          </div>
        ) : approvals.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-800/30 p-12 text-center text-sm text-slate-400">
            No {statusFilter.toLowerCase()} approval requests. Your agents are operating smoothly within baseline limits.
          </div>
        ) : (
          approvals.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-slate-800 bg-slate-800/40 p-6 flex flex-col md:flex-row md:items-center justify-between gap-6 hover:border-slate-700 transition"
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-xs font-mono font-bold px-2.5 py-1 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                    {item.actionName}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                    Step {item.stepNumber}
                  </span>
                  <span className="text-xs font-semibold text-emerald-400">
                    Proposed Cost: ₹{item.proposedCostInr}
                  </span>
                </div>

                <h3 className="text-base font-semibold text-white">{item.actionSummary}</h3>

                {item.runGoal && (
                  <div className="text-xs text-slate-400 flex items-center gap-2">
                    <span>Goal:</span>
                    <Link
                      href={`/dashboard/agents/runs/${item.runId}`}
                      className="text-indigo-400 hover:text-indigo-300 underline underline-offset-2 truncate max-w-md"
                    >
                      {item.runGoal}
                    </Link>
                  </div>
                )}

                <div className="text-[11px] text-slate-500 font-mono flex items-center gap-4 pt-1">
                  <span>Nonce: {item.challengeNonce.slice(0, 16)}...</span>
                  <span>Expires: {new Date(item.expiresAt).toLocaleString()}</span>
                  <span>Created: {new Date(item.createdAt).toLocaleTimeString()}</span>
                </div>

                {Boolean(item.payload) && (
                  <details className="text-xs text-slate-400 mt-2">
                    <summary className="cursor-pointer hover:text-slate-200">
                      View Action Parameters
                    </summary>
                    <pre className="mt-1.5 p-3 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 font-mono text-[11px] overflow-x-auto">
                      {JSON.stringify(item.payload, null, 2)}
                    </pre>
                  </details>
                )}
              </div>

              {item.status === "PENDING" ? (
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    onClick={() => {
                      setRejectingItem(item);
                      setRejectReason("");
                    }}
                    disabled={actionLoading === item.id}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 transition"
                  >
                    Reject
                  </button>
                  <button
                    onClick={() => handleApprove(item)}
                    disabled={actionLoading === item.id}
                    className="px-5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg transition flex items-center gap-2"
                  >
                    {actionLoading === item.id ? "Authorizing..." : "Approve & Resume"}
                  </button>
                </div>
              ) : (
                <div className="shrink-0">
                  <span
                    className={`px-3 py-1 text-xs font-semibold rounded-full ${
                      item.status === "APPROVED"
                        ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                        : "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Reject Modal */}
      {rejectingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-800 p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white">Reject Approval Request</h3>
            <p className="mt-1 text-xs text-slate-400">
              Rejecting this request will mark the action step as rejected and prevent the agent from executing it.
            </p>

            <div className="mt-4">
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Reason for Rejection (Optional)
              </label>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Budget allocation deferred, or creative angle requires refinement."
                className="w-full rounded-lg bg-slate-900 border border-slate-700 p-2.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setRejectingItem(null)}
                className="px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-medium transition"
              >
                Back
              </button>
              <button
                onClick={handleConfirmReject}
                disabled={actionLoading === rejectingItem.id}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition"
              >
                {actionLoading === rejectingItem.id ? "Rejecting..." : "Confirm Rejection"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
