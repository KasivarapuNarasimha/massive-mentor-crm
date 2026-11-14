"use client";

import React, { useEffect, useState } from "react";
import { getCallHistory } from "@/lib/telephony-api";
import { TelephonyCall } from "@/types/telephony";

interface ContactCallHistoryProps {
  contactId: string;
  token?: string;
}

export function ContactCallHistory({ contactId, token }: ContactCallHistoryProps) {
  const [calls, setCalls] = useState<TelephonyCall[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function fetchCalls() {
      if (!contactId) return;
      try {
        setLoading(true);
        setError(null);
        const data = await getCallHistory({ contactId, limit: 10 }, token);
        if (mounted && data) {
          setCalls(data.calls || []);
        }
      } catch (err) {
        if (mounted) {
          setError(err instanceof Error ? err.message : "Failed to load call history");
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }
    fetchCalls();
    return () => {
      mounted = false;
    };
  }, [contactId, token]);

  const formatDuration = (sec: number) => {
    if (!sec || sec <= 0) return "0s";
    const mins = Math.floor(sec / 60);
    const remSec = sec % 60;
    return mins > 0 ? `${mins}m ${remSec}s` : `${remSec}s`;
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "COMPLETED":
        return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20";
      case "MISSED":
      case "FAILED":
      case "BUSY":
        return "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20";
      case "IN_PROGRESS":
      case "RINGING_CUSTOMER":
      case "RINGING_AGENT":
        return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20";
      default:
        return "bg-muted text-muted-foreground border-border";
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold text-foreground tracking-wider uppercase">
          Call Activity ({calls.length})
        </h4>
      </div>

      {loading && (
        <div className="py-4 text-center text-xs text-muted-foreground">
          Loading call logs...
        </div>
      )}

      {error && (
        <div className="p-2 text-xs text-rose-500 bg-rose-500/10 rounded border border-rose-500/20">
          {error}
        </div>
      )}

      {!loading && !error && calls.length === 0 && (
        <div className="py-4 text-center text-xs text-muted-foreground bg-muted/20 rounded border border-border/50">
          No calls logged for this lead yet.
        </div>
      )}

      {!loading && calls.length > 0 && (
        <div className="divide-y divide-border rounded border border-border overflow-hidden bg-background">
          {calls.map((call) => (
            <div key={call.id} className="p-3 text-xs flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="font-medium text-foreground">
                  {call.user?.name || "Sales Rep"}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {new Date(call.initiatedAt).toLocaleString([], {
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] border font-medium uppercase ${getStatusBadge(
                    call.status
                  )}`}
                >
                  {call.status}
                </span>
                <span className="text-muted-foreground">
                  Duration: {formatDuration(call.durationSec)}
                </span>
                {call.hangupCause && (
                  <span className="text-muted-foreground/80 text-[11px]">
                    · Cause: {call.hangupCause}
                  </span>
                )}
              </div>
              {call.recordingUrl && (
                <div className="mt-1 pt-1 border-t border-border/50">
                  <a
                    href={call.recordingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline"
                  >
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    Listen to Recording
                  </a>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
