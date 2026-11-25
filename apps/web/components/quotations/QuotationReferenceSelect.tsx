"use client";
import { useEffect, useState } from "react";
import { API_BASE_URL } from "@/lib/api";

type Option = { id: string; name?: string; title?: string; email?: string | null; phone?: string | null; company?: string | null };

export function QuotationReferenceSelect({
  kind,
  value,
  contactId,
  businessId,
  token,
  disabled,
  onChange,
}: {
  kind: "contact" | "deal";
  value: string;
  contactId?: string;
  businessId: string;
  token: string;
  disabled: boolean;
  onChange: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [options, setOptions] = useState<Option[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setOptions([]);
    setError("");
    if (!businessId || !token || disabled || (kind === "deal" && !contactId)) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ kind, search, ...(contactId ? { contactId } : {}) });
        const response = await fetch(API_BASE_URL + "/quotations/references?" + params, {
          headers: { authorization: "Bearer " + token, "x-business-id": businessId },
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw Error(result.code === "CUSTOMER_UNAVAILABLE" ? "Customer unavailable or inaccessible." : "Customer/deal selection unavailable for this workspace or permission.");
        }
        setOptions(result.data || []);
      } catch (e) {
        if (!controller.signal.aborted) {
          setError(e instanceof Error ? e.message : "Selection unavailable");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [kind, search, contactId, businessId, token, disabled]);

  const selected = options.find((o) => o.id === value);

  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-slate-700">
        {kind === "contact" ? "Customer (Lead / Client)" : "Originating deal"}
        <input
          className="mt-1 w-full rounded border border-slate-300 bg-white p-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          placeholder={kind === "contact" ? "Search customers by name or email..." : "Search deals by title..."}
          value={search}
          disabled={disabled || (kind === "deal" && !contactId)}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <select
        aria-label={kind === "contact" ? "Select customer" : "Select deal"}
        className="w-full rounded border border-slate-300 bg-white p-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
        value={value}
        disabled={disabled || (kind === "deal" && !contactId)}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{kind === "deal" ? "No deal" : "Select customer"}</option>
        {value && !selected && <option value={value}>Current linked {kind}</option>}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name || o.title}
            {o.email ? " · " + o.email : ""}
          </option>
        ))}
      </select>
      {kind === "deal" && !contactId && (
        <p className="text-xs text-slate-500">Select a customer first to view and link originating deals.</p>
      )}
      {loading && (
        <p className="text-xs text-slate-500">Loading {kind === "contact" ? "customers" : "deals"}...</p>
      )}
      {!loading && !error && options.length === 0 && (kind === "contact" || (kind === "deal" && contactId)) && (
        <p className="text-xs text-slate-500">{kind === "contact" ? "No customers found for this workspace." : "No deals found for this customer."}</p>
      )}
      {selected && (
        <p className="text-xs text-slate-600">
          {[selected.name, selected.email, selected.phone, selected.company].filter(Boolean).join(" · ")}
        </p>
      )}
      {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}
