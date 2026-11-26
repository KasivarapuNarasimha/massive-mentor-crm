"use client";

import React, { useState, useEffect, useRef } from "react";
import { api } from "@/lib/api";

export interface CrmLeadSummary {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  company?: string | null;
  type?: string | null;
  status?: string | null;
  customFields?: Record<string, unknown> | null;
  tags?: string[] | null;
}

interface LeadSelectorProps {
  token: string | null;
  selectedLead: CrmLeadSummary | null;
  onSelectLead: (lead: CrmLeadSummary | null) => void;
  error?: string | null;
  disabled?: boolean;
}

export function LeadSelector({
  token,
  selectedLead,
  onSelectLead,
  error,
  disabled = false,
}: LeadSelectorProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [results, setResults] = useState<CrmLeadSummary[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Debounced search
  useEffect(() => {
    if (!token) return;
    if (!searchTerm.trim()) {
      // Default: fetch recent 10 leads if dropdown open
      if (isOpen) {
        setIsLoading(true);
        void api
          .getCrmContacts("pageSize=10&type=lead&sortBy=updatedAt&sortDir=desc", token)
          .then((res) => {
            const contacts = (res.data as { contacts?: CrmLeadSummary[] } | undefined)?.contacts;
            if (res.success && contacts) {
              setResults(contacts);
            }
          })
          .catch(() => {})
          .finally(() => setIsLoading(false));
      } else {
        setResults([]);
      }
      return;
    }

    const timer = setTimeout(() => {
      setIsLoading(true);
      const q = encodeURIComponent(searchTerm.trim());
      void api
        .getCrmContacts(`pageSize=15&type=lead&search=${q}`, token)
        .then((res) => {
          const contacts = (res.data as { contacts?: CrmLeadSummary[] } | undefined)?.contacts;
          if (res.success && contacts) {
            setResults(contacts);
          }
        })
        .catch(() => {})
        .finally(() => setIsLoading(false));
    }, 250);

    return () => clearTimeout(timer);
  }, [searchTerm, token, isOpen]);

  // Click outside listener
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="space-y-1.5" ref={dropdownRef}>
      <label className="block text-xs font-semibold text-foreground tracking-tight">
        Select CRM Lead <span className="text-rose-500">*</span>
      </label>

      {/* Selected Lead Card */}
      {selectedLead ? (
        <div
          className={`p-3 rounded-lg border flex items-center justify-between transition-all ${
            error
              ? "border-rose-500 bg-rose-500/5 ring-1 ring-rose-500"
              : "border-primary/30 bg-primary/5 hover:border-primary/50"
          }`}
        >
          <div className="min-w-0 flex-1 pr-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-sm text-foreground truncate">
                {selectedLead.name}
              </span>
              {selectedLead.company && (
                <span className="text-xs text-muted-foreground truncate">
                  · {selectedLead.company}
                </span>
              )}
              {selectedLead.status && (
                <span className="px-1.5 py-0.2 rounded text-[10px] uppercase font-semibold bg-primary/10 text-primary border border-primary/20">
                  {selectedLead.status}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5 truncate">
              {selectedLead.phone && <span>📞 {selectedLead.phone}</span>}
              {selectedLead.email && <span>✉️ {selectedLead.email}</span>}
            </div>
          </div>
          {!disabled && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onSelectLead(null);
                  setSearchTerm("");
                  setIsOpen(true);
                }}
                className="px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground bg-background border border-border rounded hover:bg-muted transition-colors cursor-pointer"
                title="Change Lead"
              >
                Change Lead
              </button>
            </div>
          )}
        </div>
      ) : (
        /* Search Box & Dropdown */
        <div className="relative">
          <div className="relative">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setIsOpen(true);
              }}
              onFocus={() => setIsOpen(true)}
              disabled={disabled}
              placeholder="Search lead by name, phone, email, or company *"
              className={`w-full px-3 py-2 text-sm bg-background border rounded-md focus:outline-none transition-all ${
                error
                  ? "border-rose-500 ring-1 ring-rose-500"
                  : "border-border focus:border-primary focus:ring-1 focus:ring-primary"
              }`}
            />
            {isLoading && (
              <div className="absolute right-3 top-2.5 text-xs text-muted-foreground animate-spin">
                ⏳
              </div>
            )}
          </div>

          {/* Results Dropdown */}
          {isOpen && (
            <div className="absolute z-50 left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-card border border-border rounded-lg shadow-xl divide-y divide-border">
              {results.length > 0 ? (
                results.map((lead) => (
                  <div
                    key={lead.id}
                    onClick={() => {
                      onSelectLead(lead);
                      setIsOpen(false);
                      setSearchTerm("");
                    }}
                    className="p-2.5 hover:bg-muted/60 cursor-pointer transition-colors flex flex-col gap-0.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-foreground">
                        {lead.name}
                      </span>
                      {lead.company && (
                        <span className="text-[11px] text-muted-foreground">
                          {lead.company}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                      {lead.phone && <span>📞 {lead.phone}</span>}
                      {lead.email && <span>✉️ {lead.email}</span>}
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-3 text-center text-xs text-muted-foreground">
                  {isLoading
                    ? "Searching leads..."
                    : searchTerm.trim()
                    ? `No leads found matching "${searchTerm.trim()}"`
                    : "Type to search or select a lead"}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Validation Message */}
      {error && (
        <p className="text-xs text-rose-500 font-medium mt-1 flex items-center gap-1">
          <span>⚠️</span> {error}
        </p>
      )}
    </div>
  );
}
