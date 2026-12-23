"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { useSafePortal } from "@/lib/portal-context";
import { QuotationReferenceSelect } from "@/components/quotations/QuotationReferenceSelect";
import { API_BASE_URL } from "@/lib/api";

type Line = { position: string; description: string; quantity: string; unitPrice: string; taxRate: string; discount: { percentage: string; fixedAmount: string } };
type Pricing = { grandTotal: string; tax: string; taxableBase: string; totalDiscount: string };
type Snapshot = {
  id: string;
  customerSnapshot: { name: string; email: string | null; phone?: string | null; company?: string | null };
  pricingOutput: Pricing;
  canonicalInput: { engineInput: { items: Line[]; discount: { percentage: string; fixedAmount: string } } };
  events: { id: string; event: string; createdAt: string }[];
};
type Revision = {
  id: string;
  currency: string;
  version: number;
  revisionNumber: number;
  state: string;
  approvalState: string;
  contactId: string;
  dealId: string | null;
  issueDate: string;
  validUntil: string;
  terms: string;
  notes: string;
  currentSnapshotId: string | null;
  snapshots: Snapshot[];
};
type CatalogRow = {
  id: string;
  number: string;
  customer: string;
  customerEmail: string;
  deal: string;
  total: string;
  currency: string;
  status: string;
  validUntil: string;
  createdAt: string;
  invoiceId: string | null;
};
type Detail = {
  id: string;
  number: string;
  version: number;
  ownerUserId: string;
  currentDraftRevisionId: string | null;
  effectiveSentRevisionId: string | null;
  revisions: Revision[];
};
type Invoice = {
  id: string;
  amount: string;
  taxAmount: string;
  customer: { name?: string; email?: string };
  number: string;
  currency: string;
  status: string;
  statusLabel: string;
  paidAmount: string;
  outstandingBalance: string;
  total: string;
  history: { id: string; paymentId: string | null; amount: string; reversalOfId: string | null; paidAt: string }[];
};
type Report = { items: { invoiceId: string; number: string; currency: string; outstandingBalance: string; status: string; statusLabel: string }[]; nextCursor: string | null };

const fresh = (position: string): Line => ({ position, description: "", quantity: "1", unitPrice: "", taxRate: "", discount: { percentage: "0", fixedAmount: "0" } });
const today = () => new Date().toISOString().slice(0, 10);

function friendlyErrorMessage(err: unknown): string {
  if (!err) return "Operation unavailable.";
  const raw = err instanceof Error ? err.message : String(err);
  const dict: Record<string, string> = {
    CUSTOMER_EMAIL_REQUIRED: "A valid customer email is required to send this quotation.",
    CUSTOMER_UNAVAILABLE: "The selected customer record is not available or accessible.",
    INVALID_QUOTATION_VALIDITY: "Validity date must be today or in the future.",
    QUOTATION_APPROVAL_REQUIRED: "Quotation discount exceeds the threshold and requires manager approval before sending.",
    SELF_APPROVAL_FORBIDDEN: "You cannot approve your own quotation. Another authorized sales manager or admin must approve it.",
    QUOTATION_ALREADY_CONVERTED: "This quotation has already been accepted and converted to an invoice.",
    ZERO_TOTAL_INVOICE_POLICY_REQUIRED: "Quotation grand total must be greater than zero.",
    IDEMPOTENCY_KEY_CONFLICT: "A conflicting request is already being processed. Please retry.",
    SINGLE_IDEMPOTENCY_KEY_REQUIRED: "Idempotency conflict. Please refresh and try again.",
    EXISTING_DEAL_FINANCE_RECONCILIATION_REQUIRED: "An active invoice or sales order already exists for this deal.",
    COMMERCIAL_SMTP_REQUIRED: "Commercial email delivery is not configured on this server.",
    DELIVERY_NOT_FOUND: "The requested delivery was not found.",
    QUOTATION_LINK_UNAVAILABLE: "This quotation link has expired, was revoked, or is unavailable.",
    QUOTATION_VERSION_CONFLICT: "This quotation was modified by another action. Please reload.",
    COMMERCIAL_ACCESS_DENIED: "You do not have permission to access Quotations in this workspace. Ask your workspace admin to enable the Quotations module or grant quotation permissions for your role.",
    COMMERCIAL_BILLING_DENIED: "Quotations is not available under your workspace's current subscription plan. Please check Billing & Plans.",
    COMMERCIAL_AUTHORIZATION_FAILED: "Unable to verify quotation access for this workspace right now. Please refresh or re-select your workspace.",
    COMMERCIAL_BILLING_AUTHORIZATION_FAILED: "Unable to verify billing eligibility for Quotations right now. Please try again.",
  };
  return dict[raw] || raw;
}

export default function CommercialWorkspace() {
  const { token, user, isLoading } = useAuth();
  const portalCtx = useSafePortal();
  const portalBusinessId = portalCtx?.portal?.businessId || "";
  const [business, setBusiness] = useState("");
  const [contact, setContact] = useState("");
  const [deal, setDeal] = useState("");
  const [issue, setIssue] = useState(today);
  const [until, setUntil] = useState("");
  const [terms, setTerms] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>([fresh("0")]);
  const [percentage, setPercentage] = useState("0");
  const [fixedAmount, setFixedAmount] = useState("0");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [accessError, setAccessError] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [list, setList] = useState<CatalogRow[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [listLoaded, setListLoaded] = useState(false);
  const [invoiceId, setInvoiceId] = useState("");
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("bank");
  const [reference, setReference] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const nextPosition = useRef(BigInt(1));
  const pending = useRef<{ request: string; key: string; encoded: string | undefined } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const resolvedBiz = params.get("businessId") || portalBusinessId || user?.businessId || "";
    if (resolvedBiz && !business) setBusiness(resolvedBiz);
    const c = params.get("contactId");
    if (c) setContact(c);
    const d = params.get("dealId");
    if (d) setDeal(d);
  }, [portalBusinessId, user?.businessId, business]);

  const active = detail?.revisions.find((r) => r.id === (detail.currentDraftRevisionId || detail.effectiveSentRevisionId));
  const snapshot = active?.snapshots.find((s) => s.id === active.currentSnapshotId);

  const request = useCallback(
    async function <T>(path: string, method = "GET", body?: unknown): Promise<T> {
      if (!token || !business.trim()) throw Error("Select an authorized workspace first.");
      let encoded = body === undefined ? undefined : JSON.stringify(body);
      const semantic = method === "POST" && path.endsWith("/payments") ? JSON.stringify({ ...(body as object), paidAt: null }) : encoded,
        signature = JSON.stringify([business, path, method, semantic]);
      if (method !== "GET") {
        if (pending.current?.request !== signature) pending.current = { request: signature, key: crypto.randomUUID(), encoded };
        else encoded = pending.current.encoded;
      }
      const response = await fetch(API_BASE_URL + path, {
        method,
        headers: {
          authorization: "Bearer " + token,
          "x-business-id": business,
          ...(encoded === undefined ? {} : { "content-type": "application/json", "idempotency-key": pending.current!.key }),
        },
        body: encoded,
        cache: "no-store",
        signal: AbortSignal.timeout(25000),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw Error(result.code || "Commercial operation unavailable.");
      return result.data;
    },
    [token, business]
  );

  const work = useCallback(async function (run: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await run();
      pending.current = null;
    } catch (e) {
      setMessage(friendlyErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }, []);

  const loadList = useCallback(
    async function (cursor?: string) {
      if (!token || !business.trim()) return;
      const params = new URLSearchParams({ search, status, ...(cursor ? { cursor } : {}) });
      const result = await request<{ items: CatalogRow[]; nextCursor: string | null }>("/quotations/search?" + params);
      setAccessError("");
      setList((old) => (cursor ? [...old, ...result.items] : result.items));
      setNextCursor(result.nextCursor);
      setListLoaded(true);
    },
    [token, business, search, status, request]
  );

  useEffect(() => {
    if (token && business.trim()) {
      loadList().catch((err) => {
        const msg = friendlyErrorMessage(err);
        setAccessError(msg);
        setMessage(msg);
        setListLoaded(true);
      });
    }
  }, [token, business, loadList]);

  async function duplicate() {
    if (!detail) return;
    setDetail(null);
    setInvoice(null);
    setIssue(today());
    setUntil("");
    setMessage("Copy prepared as a new draft. Choose validity and save to allocate a new quotation number.");
    pending.current = null;
  }

  async function load(id: string) {
    const q = await request<Detail>("/quotations/" + encodeURIComponent(id));
    setDetail(q);
    const r = q.revisions.find((r) => r.id === (q.currentDraftRevisionId || q.effectiveSentRevisionId)),
      s = r?.snapshots.find((s) => s.id === r.currentSnapshotId);
    if (r && s) {
      setContact(r.contactId);
      setDeal(r.dealId || "");
      setIssue(r.issueDate.slice(0, 10));
      setUntil(r.validUntil.slice(0, 10));
      setTerms(r.terms);
      setNotes(r.notes);
      const inputs = s.canonicalInput.engineInput;
      setLines(inputs.items.map((line, i) => ({ ...line, description: (s as Snapshot & { canonicalInput: { contentEnvelope: { items: Line[] } } }).canonicalInput.contentEnvelope.items[i].description })));
      setPercentage(inputs.discount.percentage);
      setFixedAmount(inputs.discount.fixedAmount);
      nextPosition.current = inputs.items.reduce((n, l) => (BigInt(l.position) > n ? BigInt(l.position) : n), BigInt(0)) + BigInt(1);
    }
  }

  function payload() {
    if (!user || !contact || !until) throw Error("Customer and expiry date are required.");
    return {
      contactId: contact,
      dealId: deal || null,
      ownerUserId: detail?.ownerUserId || user.id,
      issueDate: new Date(issue + "T00:00:00.000Z").toISOString(),
      validUntil: new Date(until + "T23:59:59.000Z").toISOString(),
      terms,
      notes,
      pricing: { items: lines, discount: { percentage, fixedAmount } },
    };
  }

  async function save(revision = false) {
    const path = detail ? "/quotations/" + detail.id + (revision ? "/revisions" : "") : "/quotations";
    const body = {
      ...payload(),
      ...(detail ? { expectedVersion: detail.version } : {}),
      ...(detail && !revision ? { expectedRevisionVersion: active!.version } : {}),
    };
    const result = await request<{ quotationId: string }>(path, detail && !revision ? "PATCH" : "POST", body);
    await load(result.quotationId);
    setMessage(revision ? "New draft revision created with server-calculated pricing." : "Draft saved with server-calculated pricing.");
    await loadList();
  }

  async function action(act: string) {
    if (!detail || !active || !snapshot) return;
    if (act === "send" && !window.confirm("Send this sealed quotation to the customer email shown in the snapshot?")) return;
    await request("/quotations/" + detail.id + "/" + act, "POST", {
      expectedVersion: detail.version,
      expectedRevisionVersion: active.version,
      snapshotId: snapshot.id,
      ...(act === "send" ? {} : { reason }),
    });
    await load(detail.id);
    setMessage(act === "send" ? "Quotation sent. Customer verification is required." : "Approval history updated.");
    await loadList();
  }

  async function loadInvoice(id = invoiceId) {
    setInvoice(await request<Invoice>("/commercial/invoices/" + encodeURIComponent(id)));
    setInvoiceId(id);
  }

  async function downloadPdf() {
    if (!token || !detail || !snapshot) return;
    const response = await fetch(`${API_BASE_URL}/quotations/${encodeURIComponent(detail.id)}/snapshots/${encodeURIComponent(snapshot.id)}/pdf`, {
      headers: { authorization: "Bearer " + token, "x-business-id": business },
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) throw Error("QUOTATION_PDF_UNAVAILABLE");
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = /^QT-\d{4}-\d{5}$/.test(detail.number) ? detail.number + ".pdf" : "quotation.pdf";
    link.click();
    URL.revokeObjectURL(url);
  }

  const update = (position: string, key: keyof Omit<Line, "discount" | "position">, value: string) =>
    setLines(lines.map((l) => (l.position === position ? { ...l, [key]: value } : l)));

  if (isLoading) return <main className="p-8">Loading session...</main>;
  if (!token)
    return (
      <main className="p-8">
        <Link href="/login">Sign in to manage quotations</Link>
      </main>
    );

  const inputClass = "w-full rounded border border-slate-300 bg-white p-2 text-slate-900 text-sm focus:border-slate-500 focus:outline-none";
  const button = "rounded bg-slate-900 px-4 py-2 text-sm text-white font-medium hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed";

  const isConverted = list.some((q) => q.id === detail?.id && q.invoiceId);
  const matchedListRow = list.find((q) => q.id === detail?.id);
  const activeInvoiceId = matchedListRow?.invoiceId || null;

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="flex items-center justify-between border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Quotations</h1>
          <p className="mt-1 text-sm text-slate-600">Every operation requires your workspace’s explicit commercial grants. Tax-exclusive pricing and discounts are calculated by the server.</p>
        </div>
        <Link href="/dashboard" className="text-sm font-medium text-slate-600 hover:text-slate-900 underline">
          CRM dashboard
        </Link>
      </header>

      <div className="flex items-center gap-4 rounded-lg bg-slate-50 p-3 border border-slate-200">
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <span>Workspace ID:</span>
          <input
            className="w-80 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-mono text-slate-900"
            value={business}
            disabled={busy}
            onChange={(e) => {
              setBusiness(e.target.value);
              setDetail(null);
              setList([]);
              setListLoaded(false);
              setNextCursor(null);
              setContact("");
              setDeal("");
              setInvoice(null);
              setReport(null);
              pending.current = null;
            }}
          />
        </label>
        {business && <span className="text-xs text-emerald-700 font-medium">✓ Workspace active</span>}
      </div>

      {accessError && (
        <div
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 flex flex-wrap items-center justify-between gap-3"
        >
          <div>
            <p className="font-semibold">Quotations Access Restricted</p>
            <p className="mt-0.5 text-xs text-amber-800">{accessError}</p>
          </div>
          <Link
            href="/dashboard/team"
            className="rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
          >
            Check Team &amp; Roles
          </Link>
        </div>
      )}

      {message && !accessError && (
        <div role="status" className="rounded-lg border border-slate-300 bg-slate-100 p-3 text-sm text-slate-900">
          {message}
        </div>
      )}

      {/* Quotation Catalog Section */}
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm font-medium text-slate-700">
            Search quotations
            <input
              className={inputClass}
              value={search}
              placeholder="Number, customer or deal"
              onChange={(e) => {
                setSearch(e.target.value);
                setListLoaded(false);
                setNextCursor(null);
              }}
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Status
            <select
              className={inputClass}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setListLoaded(false);
                setNextCursor(null);
              }}
            >
              <option value="">All statuses</option>
              {["draft", "pending_approval", "sent", "accepted", "rejected", "expired", "converted"].map((s) => (
                <option key={s} value={s}>
                  {s.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </label>
          <button className={button} disabled={busy} onClick={() => work(() => loadList())}>
            Search / refresh
          </button>
          <button
            className="rounded bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            disabled={busy}
            onClick={() => {
              setDetail(null);
              pending.current = null;
              setLines([fresh("0")]);
              setContact("");
              setDeal("");
              setIssue(today());
              setUntil("");
              setTerms("");
              setNotes("");
              setPercentage("0");
              setFixedAmount("0");
              nextPosition.current = BigInt(1);
            }}
          >
            Create Quotation
          </button>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-600">
              <tr>
                {["Quotation", "Customer", "Deal", "Amount", "Valid until", "Created", "Status", "Actions"].map((h) => (
                  <th className="p-3 font-semibold" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {listLoaded &&
                list.map((q) => (
                  <tr key={q.id} className={detail?.id === q.id ? "bg-slate-50 font-medium" : "hover:bg-slate-50/50"}>
                    <td className="p-3 font-mono">{q.number}</td>
                    <td className="p-3">
                      <span className="font-medium text-slate-900">{q.customer || "—"}</span>
                      {q.customerEmail && <br />}
                      <span className="text-xs text-slate-500">{q.customerEmail}</span>
                    </td>
                    <td className="p-3 text-slate-600">{q.deal || "—"}</td>
                    <td className="whitespace-nowrap p-3 font-medium">
                      {q.currency} {q.total}
                    </td>
                    <td className="p-3 text-slate-600">{new Date(q.validUntil).toLocaleDateString()}</td>
                    <td className="p-3 text-slate-600">{new Date(q.createdAt).toLocaleDateString()}</td>
                    <td className="p-3">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${
                          q.status === "converted"
                            ? "bg-emerald-100 text-emerald-800"
                            : q.status === "accepted"
                            ? "bg-green-100 text-green-800"
                            : q.status === "sent"
                            ? "bg-indigo-100 text-indigo-800"
                            : q.status === "pending_approval"
                            ? "bg-amber-100 text-amber-800"
                            : q.status === "expired"
                            ? "bg-rose-100 text-rose-800"
                            : "bg-slate-100 text-slate-800"
                        }`}
                      >
                        {q.status.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <button className="text-slate-900 font-medium underline hover:text-slate-700" disabled={busy} onClick={() => work(() => load(q.id))}>
                        View / edit
                      </button>
                      {q.invoiceId && (
                        <button className="ml-3 text-emerald-700 font-medium underline hover:text-emerald-900" disabled={busy} onClick={() => work(() => loadInvoice(q.invoiceId!))}>
                          View invoice
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {listLoaded && !list.length && <p className="py-4 text-center text-sm text-slate-500">No matching quotations found.</p>}
        {listLoaded && nextCursor && (
          <button className={button} disabled={busy} onClick={() => work(() => loadList(nextCursor))}>
            Load more
          </button>
        )}
      </section>

      {/* Quotation Editor / Detail Section */}
      <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between border-b pb-3 gap-2">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{detail?.number || "New quotation"}</h2>
            {active && (
              <p className="mt-0.5 text-xs text-slate-500">
                Revision {active.revisionNumber} · State: {active.state} · Approval: {active.approvalState}
              </p>
            )}
          </div>
          {snapshot && (
            <div className="flex items-center gap-3">
              <span className="text-lg font-bold text-slate-900">
                {active?.currency} {snapshot.pricingOutput.grandTotal}
              </span>
              <button className="rounded bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50" disabled={busy} onClick={() => work(downloadPdf)}>
                Download sealed PDF
              </button>
            </div>
          )}
        </div>

        {/* Converted to Invoice Banner */}
        {(isConverted || activeInvoiceId) && (
          <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-emerald-900 flex items-center justify-between">
            <div>
              <p className="font-semibold text-sm">✓ Customer Accepted & Converted to Invoice</p>
              <p className="text-xs text-emerald-700 mt-0.5">This quotation was officially verified and converted into an invoice.</p>
            </div>
            {activeInvoiceId && (
              <button className="rounded bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800" disabled={busy} onClick={() => work(() => loadInvoice(activeInvoiceId))}>
                View Converted Invoice
              </button>
            )}
          </div>
        )}

        {/* Customer & Deal Selectors */}
        <div className="grid gap-4 md:grid-cols-2">
          <QuotationReferenceSelect kind="contact" value={contact} businessId={business} token={token} disabled={busy || (!!detail && !detail.currentDraftRevisionId)} onChange={(id) => { setContact(id); setDeal(""); }} />
          <QuotationReferenceSelect kind="deal" value={deal} contactId={contact} businessId={business} token={token} disabled={busy || !contact || (!!detail && !detail.currentDraftRevisionId)} onChange={setDeal} />
          <label className="text-sm font-medium text-slate-700">
            Issue date
            <input className={inputClass} type="date" value={issue} disabled={busy || (!!detail && !detail.currentDraftRevisionId)} onChange={(e) => setIssue(e.target.value)} />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Valid until
            <input className={inputClass} type="date" value={until} disabled={busy || (!!detail && !detail.currentDraftRevisionId)} onChange={(e) => setUntil(e.target.value)} />
          </label>
        </div>

        {snapshot && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            <span className="font-semibold text-slate-900">{snapshot.customerSnapshot.name}</span> · {snapshot.customerSnapshot.email || "No email"} · {snapshot.customerSnapshot.phone || "No phone"} · {snapshot.customerSnapshot.company || "No company"}
            <span className="ml-2 text-slate-500">(Snapshot sealed on save · {active?.currency})</span>
          </div>
        )}

        {/* Line Items */}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Line Items</h3>
          {lines.map((line) => (
            <div key={line.position} className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50/50 p-3 md:grid-cols-4">
              {(["description", "quantity", "unitPrice", "taxRate"] as const).map((field) => (
                <label key={field} className="text-xs font-medium text-slate-700">
                  {field === "unitPrice" ? "Unit price" : field === "taxRate" ? "taxRate (%)" : field.charAt(0).toUpperCase() + field.slice(1)}
                  <input
                    className={inputClass}
                    inputMode={field === "description" ? "text" : "decimal"}
                    value={line[field]}
                    disabled={busy || (!!detail && !detail.currentDraftRevisionId)}
                    onChange={(e) => update(line.position, field, e.target.value)}
                  />
                </label>
              ))}
              {(["percentage", "fixedAmount"] as const).map((field) => (
                <label key={field} className="text-xs font-medium text-slate-700">
                  Line discount {field === "percentage" ? "%" : "fixed"}
                  <input
                    className={inputClass}
                    inputMode="decimal"
                    value={line.discount[field]}
                    disabled={busy || (!!detail && !detail.currentDraftRevisionId)}
                    onChange={(e) =>
                      setLines(
                        lines.map((l) => (l.position === line.position ? { ...l, discount: { ...l.discount, [field]: e.target.value } } : l))
                      )
                    }
                  />
                </label>
              ))}
              <div className="flex items-end">
                <button
                  disabled={busy || lines.length === 1 || (!!detail && !detail.currentDraftRevisionId)}
                  className="text-xs font-medium text-rose-600 underline disabled:opacity-50"
                  onClick={() => setLines(lines.filter((l) => l.position !== line.position))}
                >
                  Remove line
                </button>
              </div>
            </div>
          ))}
          <button
            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            disabled={busy || lines.length >= 100 || (!!detail && !detail.currentDraftRevisionId)}
            onClick={() => setLines([...lines, fresh(String(nextPosition.current++))])}
          >
            Add line
          </button>
        </div>

        {/* Global Discounts, Terms & Notes */}
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">
            Quotation percentage discount
            <input className={inputClass} inputMode="decimal" value={percentage} disabled={busy || (!!detail && !detail.currentDraftRevisionId)} onChange={(e) => setPercentage(e.target.value)} />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Quotation fixed discount
            <input className={inputClass} inputMode="decimal" value={fixedAmount} disabled={busy || (!!detail && !detail.currentDraftRevisionId)} onChange={(e) => setFixedAmount(e.target.value)} />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Terms
            <textarea className={inputClass} rows={2} value={terms} disabled={busy || (!!detail && !detail.currentDraftRevisionId)} onChange={(e) => setTerms(e.target.value)} />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Notes
            <textarea className={inputClass} rows={2} value={notes} disabled={busy || (!!detail && !detail.currentDraftRevisionId)} onChange={(e) => setNotes(e.target.value)} />
          </label>
        </div>

        {/* Server Pricing Breakdown */}
        {snapshot && (
          <div className="rounded-lg bg-slate-900 p-4 text-white">
            <p className="text-xs uppercase tracking-wider text-slate-400 font-medium">Server calculated pricing</p>
            <div className="mt-2 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
              <div>
                <span className="text-slate-400 text-xs">Total Discount</span>
                <p className="font-semibold">{active?.currency} {snapshot.pricingOutput.totalDiscount}</p>
              </div>
              <div>
                <span className="text-slate-400 text-xs">Taxable Base</span>
                <p className="font-semibold">{active?.currency} {snapshot.pricingOutput.taxableBase}</p>
              </div>
              <div>
                <span className="text-slate-400 text-xs">Tax</span>
                <p className="font-semibold">{active?.currency} {snapshot.pricingOutput.tax}</p>
              </div>
              <div>
                <span className="text-slate-400 text-xs">Grand Total</span>
                <p className="text-base font-bold text-emerald-400">{active?.currency} {snapshot.pricingOutput.grandTotal}</p>
              </div>
            </div>
          </div>
        )}

        {/* Manager Approval Banner */}
        {detail?.currentDraftRevisionId && active?.approvalState === "pending" && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4">
            <h4 className="text-sm font-semibold text-amber-900">Manager Approval Required</h4>
            <p className="text-xs text-amber-800 mt-0.5">This quotation discount exceeds the configured threshold. An authorized sales manager or admin must approve before dispatch.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input
                className="flex-1 min-w-[240px] rounded border border-amber-300 bg-white p-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
                placeholder="Manager decision reason / notes (required)..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <button className="rounded bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50" disabled={busy || !reason.trim()} onClick={() => work(() => action("approve"))}>
                Approve
              </button>
              <button className="rounded bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50" disabled={busy || !reason.trim()} onClick={() => work(() => action("reject-approval"))}>
                Reject approval
              </button>
            </div>
          </div>
        )}

        {/* Workflow Actions */}
        <div className="flex flex-wrap items-center gap-3 border-t pt-4">
          {detail && (
            <button className="rounded border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50" disabled={busy} onClick={() => work(duplicate)}>
              Duplicate as new draft
            </button>
          )}

          <button className={button} disabled={busy || (!!detail && !detail.currentDraftRevisionId)} onClick={() => work(() => save())}>
            Save draft
          </button>

          {detail && !detail.currentDraftRevisionId && active?.state !== "accepted" && (
            <button className="rounded bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50" disabled={busy} onClick={() => work(() => save(true))}>
              Create replacement draft
            </button>
          )}

          {detail?.currentDraftRevisionId && (
            <>
              <button
                className="rounded bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                disabled={busy || !active || new Date(active.validUntil) <= new Date() || !["approved", "not_required"].includes(active.approvalState)}
                onClick={() => work(() => action("send"))}
              >
                Send secure quotation
              </button>

              {active?.approvalState !== "pending" && (
                <button className="rounded border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50" disabled={busy || !reason.trim()} onClick={() => work(() => action("approval-request"))}>
                  Request approval
                </button>
              )}

              <button
                className="rounded border border-rose-300 bg-white px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                disabled={busy || !reason.trim()}
                onClick={() =>
                  work(async () => {
                    await request("/quotations/" + detail.id + "/cancel-delivery", "POST", { expectedVersion: detail.version, reason });
                    await load(detail.id);
                  })
                }
              >
                Cancel pending delivery
              </button>
            </>
          )}
        </div>

        {detail?.currentDraftRevisionId && (
          <label className="block text-xs font-medium text-slate-600">
            Approval / cancellation reason
            <input className={inputClass} placeholder="Reason required for approval request or cancellation..." value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
        )}

        {/* Revision & Event Audit History */}
        {detail && (
          <details className="rounded-lg border border-slate-200 p-3 text-xs text-slate-600">
            <summary className="cursor-pointer font-semibold text-slate-800">Immutable revision history ({detail.revisions.length} revisions)</summary>
            {detail.revisions.map((r) => (
              <article key={r.id} className="my-2 rounded border border-slate-200 bg-slate-50 p-2.5">
                <p className="font-semibold text-slate-800">
                  Revision {r.revisionNumber} · State: {r.state} · Approval: {r.approvalState}
                </p>
                {r.snapshots.map((s) => (
                  <div key={s.id} className="mt-1 pl-2 border-l-2 border-slate-300">
                    <p>
                      Snapshot {s.id.slice(0, 8)} · Grand Total: {s.pricingOutput.grandTotal}
                    </p>
                    {s.events.map((e) => (
                      <p key={e.id} className="text-slate-500">
                        {e.event} · {new Date(e.createdAt).toLocaleString()}
                      </p>
                    ))}
                  </div>
                ))}
              </article>
            ))}
          </details>
        )}
      </section>

      {/* Conversion Notice */}
      <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
        Verified customer acceptance automatically creates exactly one unpaid invoice. No manual conversion bypass is available. Replays return the existing invoice; payments are recorded separately.
      </p>

      {/* Customer Invoices and Manual Payments */}
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-bold text-slate-900">Customer invoices and manual payments</h2>
        <p className="text-xs text-slate-500">Finance grants are checked separately. SaaS subscription payments are excluded.</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm font-medium text-slate-700 flex-1 min-w-[240px]">
            Invoice ID
            <input className={inputClass} placeholder="e.g. inv_cmsh..." value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} />
          </label>
          <button className={button} disabled={busy || !invoiceId} onClick={() => work(() => loadInvoice())}>
            Load invoice
          </button>
          <button className="rounded border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50" disabled={busy} onClick={() => work(async () => setReport(await request("/commercial/reports")))}>
            Load commercial report
          </button>
        </div>

        {report && (
          <div className="rounded-lg border border-slate-200 p-3">
            <h4 className="text-xs font-semibold text-slate-800 uppercase tracking-wider mb-2">Commercial Outstanding Invoices</h4>
            <ul className="space-y-1.5 text-sm">
              {report.items.map((r) => (
                <li key={r.invoiceId}>
                  <button className="text-slate-900 underline hover:text-slate-700" disabled={busy} onClick={() => work(() => loadInvoice(r.invoiceId))}>
                    {r.number} · {r.currency} {r.outstandingBalance} outstanding · {r.statusLabel}
                  </button>
                </li>
              ))}
            </ul>
            {report.nextCursor && (
              <button className={`${button} mt-3`} disabled={busy} onClick={() => work(async () => setReport(await request("/commercial/reports?cursor=" + encodeURIComponent(report.nextCursor!))))}>
                Next report page
              </button>
            )}
          </div>
        )}

        {invoice && (
          <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-bold text-slate-900">
                {invoice.number} · <span className="font-semibold text-emerald-700">{invoice.statusLabel}</span>
              </h3>
              <p className="text-xs text-slate-500">
                {invoice.customer.name} {invoice.customer.email ? `(${invoice.customer.email})` : ""}
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
              <div>
                <dt className="text-slate-500">Subtotal</dt>
                <dd className="font-semibold text-slate-800">{invoice.currency} {invoice.amount}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Tax / GST</dt>
                <dd className="font-semibold text-slate-800">{invoice.currency} {invoice.taxAmount}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Total</dt>
                <dd className="font-semibold text-slate-800">{invoice.currency} {invoice.total}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Paid</dt>
                <dd className="font-semibold text-emerald-700">{invoice.currency} {invoice.paidAmount}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Outstanding</dt>
                <dd className="font-semibold text-rose-700">{invoice.currency} {invoice.outstandingBalance}</dd>
              </div>
            </dl>

            {/* Record Payment Controls */}
            <div className="border-t pt-3 space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-800">Record manual payment</h4>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-xs font-medium text-slate-700">
                  Payment amount
                  <input className={inputClass} inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Method
                  <select className={inputClass} value={method} onChange={(e) => setMethod(e.target.value)}>
                    {["bank", "cash", "upi", "card", "other"].map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Reference
                  <input className={inputClass} placeholder="Transaction ref or ID" value={reference} onChange={(e) => setReference(e.target.value)} />
                </label>
              </div>
              <button
                className="rounded bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                disabled={busy || !amount}
                onClick={() =>
                  work(async () => {
                    await request("/commercial/invoices/" + invoice.id + "/payments", "POST", {
                      amount,
                      method,
                      reference: reference || null,
                      notes: reason,
                      paidAt: new Date().toISOString(),
                    });
                    setAmount("");
                    await loadInvoice(invoice.id);
                  })
                }
              >
                Record payment received
              </button>
            </div>

            {/* Payment History */}
            {invoice.history.length > 0 && (
              <div className="border-t pt-2">
                <h5 className="text-xs font-semibold text-slate-700 mb-1">Payment audit trail</h5>
                <ul className="space-y-1 text-xs">
                  {invoice.history.map((entry) => (
                    <li key={entry.id} className="flex items-center justify-between text-slate-700">
                      <span>
                        {entry.reversalOfId ? "Reversal" : "Payment"} {entry.amount} · {new Date(entry.paidAt).toLocaleString()}
                      </span>
                      {entry.paymentId && !entry.reversalOfId && !invoice.history.some((e) => e.reversalOfId === entry.id) && (
                        <button
                          disabled={busy || !reason.trim()}
                          className="text-rose-600 underline disabled:opacity-50"
                          onClick={() =>
                            work(async () => {
                              await request("/commercial/invoices/" + invoice.id + "/payments/" + entry.paymentId + "/reverse", "POST", { reason });
                              await loadInvoice(invoice.id);
                            })
                          }
                        >
                          Reverse with audit reason
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
