"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { toast } from "sonner";

const WORKFLOWS = [
  { id: "new_lead_welcome", label: "New lead welcome" },
  { id: "lead_followup", label: "Lead follow-up" },
  { id: "demo_invitation", label: "Demo invitation" },
  { id: "post_demo_summary", label: "Post-demo summary" },
  { id: "proposal_quotation", label: "Proposal" },
  { id: "inactive_reactivation", label: "Inactive reactivation" },
] as const;

type WorkflowId = (typeof WORKFLOWS)[number]["id"];

type EmailHistoryRow = {
  id: string;
  action: string;
  subject: string;
  workflowType: string;
  mode: string;
  simulated: boolean;
  reasonCode: string | null;
  source: string | null;
  createdAt: string;
  senderName: string;
};

type GeneratedDraft = {
  subject: string;
  body: string;
  source: "ai" | "fallback";
  activityId: string;
  automaticallySendable: false;
  confidenceScore: number;
};

type MockDispatch = {
  messageId: string;
  activityId: string;
  mode: "mock";
  simulated: true;
  subject: string;
};

type Props = {
  contactId: string;
  token?: string | null;
};

export function RevenueEmailPanel({ contactId, token }: Props) {
  const [workflowType, setWorkflowType] = useState<WorkflowId>("lead_followup");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [source, setSource] = useState<"ai" | "fallback" | "human">("human");
  const [preview, setPreview] = useState(false);
  const [history, setHistory] = useState<EmailHistoryRow[]>([]);
  const [mockStatus, setMockStatus] = useState<MockDispatch | null>(null);
  const [busy, setBusy] = useState<"generate" | "dispatch" | null>(null);

  const loadHistory = useCallback(async () => {
    if (!token || !contactId) return;
    const res = await api.get<EmailHistoryRow[]>(`/crm/email/history/${contactId}`, token);
    if (res.success && Array.isArray(res.data)) setHistory(res.data);
  }, [contactId, token]);

  useEffect(() => {
    setSubject("");
    setBody("");
    setSource("human");
    setPreview(false);
    setMockStatus(null);
    void loadHistory();
  }, [contactId, loadHistory]);

  async function generate() {
    if (!token) {
      toast.error("Sign in again to generate an email.");
      return;
    }
    setBusy("generate");
    setMockStatus(null);
    try {
      const res = await api.post<GeneratedDraft>(
        "/crm/email/generate",
        { contactId, workflowType },
        token
      );
      if (!res.success || !res.data) {
        toast.error(res.error || "Could not generate the email draft.");
        return;
      }
      setSubject(res.data.subject);
      setBody(res.data.body);
      setSource(res.data.source);
      setPreview(true);
      toast.success(res.data.source === "fallback" ? "Fallback draft ready for review." : "Draft ready for review.");
      await loadHistory();
    } finally {
      setBusy(null);
    }
  }

  async function simulate() {
    if (!token) {
      toast.error("Sign in again to simulate dispatch.");
      return;
    }
    if (!subject.trim() || !body.trim()) {
      toast.error("Subject and body are required.");
      return;
    }
    setBusy("dispatch");
    try {
      const res = await api.post<MockDispatch>(
        "/crm/email/dispatch",
        {
          contactId,
          workflowType,
          subject: subject.trim(),
          body: body.trim(),
          source,
          humanConfirmed: true,
        },
        token
      );
      if (!res.success || !res.data) {
        toast.error(res.error || "Simulated dispatch was refused.");
        await loadHistory();
        return;
      }
      setMockStatus(res.data);
      toast.success("Simulated. No email was sent.");
      await loadHistory();
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs tracking-widest text-muted-foreground">REVENUE EMAIL</h3>
        <span className="text-[11px] px-2 py-0.5 rounded-full border border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30">
          Mock only
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        Generate a draft, edit it, preview it, then simulate dispatch. This does not send email.
      </p>
      <label className="block text-xs text-muted-foreground">
        Workflow
        <select
          value={workflowType}
          onChange={(event) => setWorkflowType(event.target.value as WorkflowId)}
          className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
        >
          {WORKFLOWS.map((workflow) => (
            <option key={workflow.id} value={workflow.id}>
              {workflow.label}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void generate()}
          disabled={busy !== null}
          className="px-3 py-1.5 text-xs rounded-lg border border-border bg-muted hover:bg-white/10 disabled:opacity-50"
        >
          {busy === "generate" ? "Generating..." : "Generate AI email"}
        </button>
        <button
          type="button"
          onClick={() => setPreview((open) => !open)}
          disabled={!subject && !body}
          className="px-3 py-1.5 text-xs rounded-lg border border-border bg-background disabled:opacity-50"
        >
          {preview ? "Hide preview" : "Preview"}
        </button>
        <button
          type="button"
          onClick={() => void simulate()}
          disabled={busy !== null || !subject.trim() || !body.trim()}
          className="px-3 py-1.5 text-xs rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30 disabled:opacity-50"
        >
          {busy === "dispatch" ? "Simulating..." : "Simulate dispatch"}
        </button>
      </div>
      <label className="block text-xs text-muted-foreground">
        Subject
        <input
          value={subject}
          onChange={(event) => {
            setSubject(event.target.value);
            setSource("human");
          }}
          className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
        />
      </label>
      <label className="block text-xs text-muted-foreground">
        Body
        <textarea
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
            setSource("human");
          }}
          rows={6}
          className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
        />
      </label>
      {preview && (subject || body) ? (
        <div className="rounded-md border border-border bg-background p-3 text-sm">
          <div className="text-[11px] tracking-widest text-muted-foreground mb-2">PREVIEW</div>
          <div className="font-medium">{subject || "(No subject)"}</div>
          <p className="mt-2 whitespace-pre-wrap text-sm">{body}</p>
        </div>
      ) : null}
      {mockStatus ? (
        <div className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200 dark:border-emerald-500/30">
          <div className="font-medium">SIMULATED (MOCK MODE)</div>
          <div className="mt-1">Message {mockStatus.messageId}</div>
          <div>Activity {mockStatus.activityId}</div>
        </div>
      ) : null}
      <div>
        <div className="text-[11px] tracking-widest text-muted-foreground mb-2">ACTIVITY</div>
        {history.length === 0 ? (
          <p className="text-xs text-muted-foreground">No email activity for this lead yet.</p>
        ) : (
          <ul className="space-y-2">
            {history.slice(0, 8).map((row) => (
              <li key={row.id} className="rounded-md border border-border px-3 py-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{row.action}</span>
                  <span className="text-muted-foreground">{new Date(row.createdAt).toLocaleString()}</span>
                </div>
                <div className="mt-1">{row.subject || row.reasonCode || "No subject"}</div>
                <div className="text-muted-foreground">
                  {row.mode === "mock" || row.simulated ? "Mock" : row.mode}
                  {row.reasonCode ? ` · ${row.reasonCode}` : ""}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
