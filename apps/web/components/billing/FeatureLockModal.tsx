"use client";

import React, { useState, useMemo, useEffect } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import type { FeatureKey } from "@/lib/plan-entitlements";
import {
  GST_RATE,
  PER_USER_MONTHLY_INR,
  FEATURE_CONTEXT_DETAILS,
  type FeatureContextDetail,
} from "@/lib/plan-entitlements";

type Props = {
  open: boolean;
  feature?: FeatureKey | null;
  featureLabel?: string;
  requiredPlan?: string;
  currentPlan?: string;
  onClose: () => void;
  reason?: "locked" | "limit_reached";
  limitMessage?: string;
};

export function FeatureLockModal({
  open,
  feature = null,
  featureLabel = "Advanced Feature",
  requiredPlan = "Professional",
  currentPlan = "Free",
  onClose,
  reason = "locked",
  limitMessage,
}: Props) {
  const [selectedTier, setSelectedTier] = useState<"starter" | "professional" | "enterprise">("professional");
  const [seats, setSeats] = useState<number>(1);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const contextDetail: FeatureContextDetail | null = useMemo(() => {
    if (feature && FEATURE_CONTEXT_DETAILS[feature]) {
      return FEATURE_CONTEXT_DETAILS[feature];
    }
    return null;
  }, [feature]);

  if (!open || !mounted) return null;

  const unitPrice = selectedTier === "enterprise" ? 0 : PER_USER_MONTHLY_INR[selectedTier];
  const subtotal = seats * unitPrice;
  const gst = Math.round(subtotal * GST_RATE);
  const total = subtotal + gst;

  const handleTierChange = (tier: "starter" | "professional" | "enterprise") => {
    setSelectedTier(tier);
  };

  const handleSeatChange = (delta: number) => {
    setSeats((prev) => {
      const next = prev + delta;
      return Math.max(1, Math.min(500, next));
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100000] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feature-lock-title"
    >
      {/* Light-theme Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity"
        aria-label="Close backdrop"
        onClick={onClose}
      />

      {/* Modern White SaaS Modal Container */}
      <div className="relative w-full max-w-2xl rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl p-4 sm:p-7 my-auto z-10 max-h-[90vh] overflow-y-auto overflow-x-hidden">
        {/* Header Section */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="inline-flex items-center text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-100">
                {contextDetail?.categoryLabel || `${requiredPlan} Plan Feature`}
              </span>
              <span className="inline-flex items-center text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                Current: <strong className="ml-1 text-slate-800 capitalize">{currentPlan}</strong>
              </span>
            </div>
            <h2 id="feature-lock-title" className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              {contextDetail?.title || `Unlock ${featureLabel}`}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors shrink-0"
            aria-label="Close modal"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Included with Professional Section */}
        <div className="mt-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 uppercase tracking-wider mb-1.5">
            <span className="text-blue-600">★</span>
            <span>Included with Professional</span>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            {limitMessage ||
              contextDetail?.shortDesc ||
              `${featureLabel} is available on paid plans. Upgrade your subscription to unlock powerful automation, AI insights, and increased capacity for your team.`}
          </p>

          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700 font-medium">
            {(contextDetail?.highlights || [
              "Complete AI Sales & Follow-up Intelligence (300 actions/day)",
              "Multi-Channel WhatsApp Workflows & Broadcasts",
              "Unlimited Deals & Pipeline Stage Management",
              "Dedicated 25 GB Storage & Business ERP Catalog",
            ]).map((h) => (
              <div key={h} className="flex items-center gap-2">
                <span className="text-blue-600 font-bold shrink-0">✓</span>
                <span>{h}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Plan Selection Cards */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Starter Plan */}
          <button
            type="button"
            onClick={() => handleTierChange("starter")}
            className={`p-3.5 rounded-xl border text-left transition-all relative ${
              selectedTier === "starter"
                ? "border-blue-600 bg-blue-50/60 ring-2 ring-blue-600/20 shadow-sm"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">Starter</span>
              <span className="text-xs font-semibold text-blue-700">₹300/u</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500 leading-normal">
              1,000 leads, 3 pipelines, basic CRM & 50 daily AI actions.
            </p>
          </button>

          {/* Professional Plan */}
          <button
            type="button"
            onClick={() => handleTierChange("professional")}
            className={`p-3.5 rounded-xl border text-left transition-all relative ${
              selectedTier === "professional"
                ? "border-blue-600 bg-blue-50/60 ring-2 ring-blue-600/20 shadow-sm"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold text-slate-900">Professional</span>
              </div>
              <span className="text-xs font-bold text-blue-700">₹600/u</span>
            </div>
            <span className="inline-block mt-0.5 text-[9px] bg-blue-600 text-white font-bold px-1.5 py-0.2 rounded-md uppercase tracking-wider">
              Popular
            </span>
            <p className="mt-1 text-[11px] text-slate-600 leading-normal">
              Full AI Suite (300/day), Automation, WhatsApp, ERP & 25 GB.
            </p>
          </button>

          {/* Enterprise Plan */}
          <button
            type="button"
            onClick={() => handleTierChange("enterprise")}
            className={`p-3.5 rounded-xl border text-left transition-all relative ${
              selectedTier === "enterprise"
                ? "border-blue-600 bg-blue-50/60 ring-2 ring-blue-600/20 shadow-sm"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">Enterprise</span>
              <span className="text-xs font-semibold text-slate-600">Custom</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500 leading-normal">
              Dedicated instance, custom AI models, SLA & enterprise onboarding.
            </p>
          </button>
        </div>

        {/* Dynamic Seat Counter & Billing Calculation (for Starter & Professional) */}
        {selectedTier !== "enterprise" ? (
          <div className="mt-5 p-4 rounded-xl border border-slate-200 bg-slate-50/60">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <label htmlFor="modal-seat-count" className="text-xs font-bold text-slate-900 block">
                  Team User Seats
                </label>
                <span className="text-[11px] text-slate-500">
                  {selectedTier === "professional"
                    ? "₹600 per user / month"
                    : "₹300 per user / month"}
                </span>
              </div>

              {/* Stepper */}
              <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg p-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleSeatChange(-1)}
                  disabled={seats <= 1}
                  className="w-7 h-7 flex items-center justify-center rounded text-slate-600 hover:bg-slate-100 disabled:opacity-30 font-bold"
                  aria-label="Decrease seats"
                >
                  −
                </button>
                <input
                  id="modal-seat-count"
                  type="number"
                  min={1}
                  max={500}
                  value={seats}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    if (!isNaN(val)) setSeats(Math.max(1, Math.min(500, val)));
                  }}
                  className="w-12 text-center text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleSeatChange(1)}
                  disabled={seats >= 500}
                  className="w-7 h-7 flex items-center justify-center rounded text-slate-600 hover:bg-slate-100 disabled:opacity-30 font-bold"
                  aria-label="Increase seats"
                >
                  +
                </button>
              </div>
            </div>

            {/* Real-time Math Summary */}
            <div className="mt-3 pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-slate-600">
                <span>Subtotal ({seats} seats): </span>
                <strong className="text-slate-900 font-mono">₹{subtotal.toLocaleString()}</strong>
                <span className="text-slate-400 mx-1.5">·</span>
                <span>GST (18%): </span>
                <strong className="text-slate-900 font-mono">₹{gst.toLocaleString()}</strong>
              </div>
              <div className="text-sm font-bold text-blue-700">
                <span>Total: </span>
                <span className="text-base font-mono">₹{total.toLocaleString()}</span>
                <span className="text-[11px] font-normal text-slate-500"> / mo</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-5 p-4 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-600 flex items-center justify-between">
            <span>Contact our team for dedicated high-volume seat pricing and SLA.</span>
            <span className="font-semibold text-blue-700">team@massivementor.in</span>
          </div>
        )}

        {/* Clean Light-Theme Plan Comparison Matrix */}
        <div className="mt-5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
            Plan Comparison
          </h4>
          <div className="overflow-x-auto border border-slate-200 rounded-xl text-xs">
            <div className="min-w-[420px]">
              <div className="grid grid-cols-4 bg-slate-50 font-bold text-slate-700 p-2.5 border-b border-slate-200 text-[11px]">
                <div>Feature</div>
                <div className="text-slate-500">Free</div>
                <div className="text-blue-600">Starter</div>
                <div className="text-blue-700 font-bold">Professional</div>
              </div>
              <div className="divide-y divide-slate-100 text-[11px] text-slate-600">
                <div className="grid grid-cols-4 p-2">
                  <div className="font-medium text-slate-900">Leads</div>
                  <div>100</div>
                  <div>1,000</div>
                  <div className="font-semibold text-slate-900">10,000</div>
                </div>
                <div className="grid grid-cols-4 p-2">
                  <div className="font-medium text-slate-900">Contacts</div>
                  <div>100</div>
                  <div>1,000</div>
                  <div className="font-semibold text-slate-900">Unlimited</div>
                </div>
                <div className="grid grid-cols-4 p-2">
                  <div className="font-medium text-slate-900">AI Intelligence</div>
                  <div className="text-slate-400">Locked</div>
                  <div>50 actions/day</div>
                  <div className="font-semibold text-blue-700">300/day + Suite</div>
                </div>
                <div className="grid grid-cols-4 p-2">
                  <div className="font-medium text-slate-900">Automation</div>
                  <div className="text-slate-400">Locked</div>
                  <div>Basic rules</div>
                  <div className="font-semibold text-slate-900">Visual Engine</div>
                </div>
                <div className="grid grid-cols-4 p-2">
                  <div className="font-medium text-slate-900">WhatsApp</div>
                  <div className="text-slate-400">Locked</div>
                  <div>Standard</div>
                  <div className="font-semibold text-slate-900">Bulk Broadcasts</div>
                </div>
                <div className="grid grid-cols-4 p-2">
                  <div className="font-medium text-slate-900">ERP & Products</div>
                  <div>25</div>
                  <div>500</div>
                  <div className="font-semibold text-slate-900">10,000</div>
                </div>
                <div className="grid grid-cols-4 p-2">
                  <div className="font-medium text-slate-900">Storage</div>
                  <div>1 GB</div>
                  <div>5 GB</div>
                  <div className="font-semibold text-slate-900">25 GB</div>
                </div>
                <div className="grid grid-cols-4 p-2">
                  <div className="font-medium text-slate-900">Team Members</div>
                  <div>1 user</div>
                  <div>Up to 5</div>
                  <div className="font-semibold text-slate-900">Dynamic seats</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="mt-6 flex flex-col-reverse sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
          >
            Maybe Later
          </button>

          <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
            <Link
              href="/dashboard/billing"
              onClick={onClose}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline-offset-4 hover:underline"
            >
              Compare All Plans
            </Link>

            {selectedTier === "enterprise" ? (
              <a
                href="mailto:team@massivementor.in?subject=Enterprise%20Plan%20Inquiry"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition-all"
              >
                <span>Contact Sales</span>
                <span>→</span>
              </a>
            ) : (
              <Link
                href={`/dashboard/billing?tier=${selectedTier}&users=${seats}`}
                onClick={onClose}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition-all"
              >
                <span>Upgrade to {selectedTier === "professional" ? "Professional" : "Starter"}</span>
                <span>→</span>
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
