"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Script from "next/script";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { api, type IntegrationSubscriptionsSummary } from "@/lib/api";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/currency";
import { PageShell } from "@/components/ui/PageShell";
import { usePlan } from "@/lib/plan-context";
import {
  COMPARISON_ROWS,
  DEMO_MAILTO,
  PLAN_FEATURE_LISTS,
  PLAN_PRICING_META,
  SALES_EMAIL,
  SALES_MAILTO,
  SETUP_FEE_INR,
  displayPlanName,
  isEnterprisePlan,
  isProfessionalPlan,
  perUserUnit,
  planCycle,
  planFamily,
  quotePlanDisplay,
  sortPlanFamilies,
  type BillingCycleFilter,
} from "@/lib/plan-entitlements";

type Plan = {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  billingCycle: string;
  price: number;
  currency: string;
  maxUsers: number;
  storageGb?: number;
  features?: string[] | unknown;
};

type Overview = {
  access: {
    allowed: boolean;
    isTrial: boolean;
    trialDaysRemaining: number | null;
    planStatus: string;
    trialEndsAt?: string | null;
    subscriptionEndsAt?: string | null;
  };
  business: {
    id?: string;
    name: string;
    plan: string;
    planStatus: string;
    isTrial: boolean;
    isLocked: boolean;
    trialStartDate?: string | null;
    trialEndsAt?: string | null;
    trialDays?: number | null;
    subscriptionEndsAt?: string | null;
    renewalDate?: string | null;
    renewalDaysRemaining?: number | null;
    maxUsers?: number;
    setupFeePaid?: boolean;
    createdAt?: string | null;
    currentPlan?: {
      name?: string;
      code?: string;
      billingCycle?: string;
      maxUsers?: number;
      storageGb?: number;
    } | null;
  };
  plans: Plan[];
  pricing?: {
    setupFee?: number;
    gstRate?: number;
    annualDiscountPct?: number;
  };
  contract?: {
    pricingVersion?: string | null;
    renewalBase?: number | null;
    userCount?: number | null;
    planCode?: string | null;
    setupFeePaid?: boolean;
  } | null;
  payments: Array<{
    id: string;
    amount: number;
    gst: number;
    status: string;
    invoiceNumber?: string | null;
    invoiceUrl?: string | null;
    createdAt: string;
    plan?: { name: string; code?: string } | null;
  }>;
  timeline?: Array<{ at: string; type: string; label: string; status: string }>;
  usage?: {
    maxUsers?: number;
    members?: number;
    contacts?: number;
    deals?: number;
  };
  razorpayKeyId?: string | null;
  razorpayEnabled?: boolean;
};

type CheckoutConfirm = {
  plan: Plan;
  purpose: string;
  userCount: number;
  unitPrice: number;
  subscriptionBase: number;
  setupFee: number;
  discountAmount: number;
  prorationCredit: number;
  gst: number;
  total: number;
  amountPaise: number;
};

type ServerCheckoutPreview = {
  purpose: string;
  userCount: number;
  unitPrice: number;
  subscriptionBase: number;
  setupFee: number;
  discountAmount: number;
  prorationCredit: number;
  gst: number;
  total: number;
  amountPaise: number;
};

type PaySuccess = {
  planName: string;
  amount: number;
  currency: string;
  invoiceNumber?: string | null;
  paymentId: string;
};

type PayFailure = {
  reason: string;
  planCode?: string;
  purpose?: string;
};

type UiMode = "main" | "success" | "failure";

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => {
      open: () => void;
      on?: (event: string, cb: (resp: { error?: { description?: string } }) => void) => void;
    };
  }
}

function IconCheck({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor" aria-hidden>
      <path
        fillRule="evenodd"
        d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function IconCross({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor" aria-hidden>
      <path
        fillRule="evenodd"
        d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function PlanIcon({
  family,
  className = "h-7 w-7",
}: {
  family: "starter" | "professional" | "enterprise";
  className?: string;
}) {
  if (family === "professional") {
    return (
      <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.75}
          d="M13 10V3L4 14h7v7l9-11h-7z"
        />
      </svg>
    );
  }
  if (family === "enterprise") {
    return (
      <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.75}
          d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
        />
      </svg>
    );
  }
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.75}
        d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
      />
    </svg>
  );
}

function ProgressBar({
  label,
  used,
  total,
  unit,
  tone = "violet",
}: {
  label: string;
  used: number;
  total: number;
  unit?: string;
  tone?: "violet" | "sky" | "amber";
}) {
  const pct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;
  // tone kept for API compat; fill uses primary / warning semantic only
  const bar =
    tone === "amber"
      ? "bg-amber-500"
      : "bg-primary";
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="font-medium text-foreground">{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {used}
          {unit ? ` ${unit}` : ""} / {total}
          {unit ? ` ${unit}` : ""}
        </span>
      </div>
      <div
        className="h-2 rounded-full bg-muted overflow-hidden border border-border"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${label}: ${used} of ${total}${unit ? " " + unit : ""}`}
      >
        <div
          className={`h-full rounded-full ${bar} transition-all duration-300 ease-out`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-[11px] text-muted-foreground">{pct}% used</p>
    </div>
  );
}

function familyOf(code: string, name: string): "starter" | "professional" | "enterprise" {
  if (isProfessionalPlan(code, name)) return "professional";
  if (isEnterprisePlan(code, name)) return "enterprise";
  return "starter";
}

export default function BillingPage() {
  const { token, user } = useAuth();
  const { refresh: refreshPlan } = usePlan();
  const [data, setData] = useState<Overview | null>(null);
  const [integrationSummary, setIntegrationSummary] = useState<IntegrationSubscriptionsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [coupon, setCoupon] = useState("");
  const [cycle, setCycle] = useState<BillingCycleFilter>("monthly");
  const [userCounts, setUserCounts] = useState<{ starter: number | ""; professional: number | "" }>({
    starter: 3,
    professional: 10,
  });
  const [confirm, setConfirm] = useState<CheckoutConfirm | null>(null);
  const [enableAutoPay, setEnableAutoPay] = useState(false);
  const [mandateData, setMandateData] = useState<{
    saasRecurring: {
      razorpaySubscriptionId?: string;
      planKey?: string;
      quantity?: number;
      mandateStatus?: string;
      authorizedAt?: string;
      renewalDate?: string;
    } | null;
    plan?: string | null;
    planStatus?: string | null;
    subscriptionEndsAt?: string | null;
    autoRenew?: boolean;
    addons?: Array<{
      provider: string;
      status: string;
      autoRenew: boolean;
      renewalDate: string | null;
      recurring: Record<string, unknown> | null;
    }>;
  } | null>(null);
  const [cancellingMandate, setCancellingMandate] = useState(false);
  const [uiMode, setUiMode] = useState<UiMode>("main");
  const [success, setSuccess] = useState<PaySuccess | null>(null);
  const [failure, setFailure] = useState<PayFailure | null>(null);
  const plansRef = useRef<HTMLElement | null>(null);
  const confirmTitleId = useId();
  const failTitleId = useId();
  const successTitleId = useId();

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    const [res, subRes, mandateRes] = await Promise.all([
      api.get<Overview>("/billing/overview", token),
      api.getIntegrationSubscriptions(token),
      api.getRecurringMandateStatus(token),
    ]);
    if (res.success && res.data) {
      setData(res.data);
      const currentCycle =
        planCycle(res.data.business?.plan, res.data.business?.currentPlan?.billingCycle) || null;
      if (currentCycle) setCycle(currentCycle);
    } else toast.error(res.error || "Failed to load billing");
    if (subRes.success && subRes.data?.summary) {
      setIntegrationSummary(subRes.data.summary);
    }
    if (mandateRes.success && mandateRes.data) {
      setMandateData(mandateRes.data);
    }
    setLoading(false);
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tierParam = params.get("tier");
      const usersParam = params.get("users");
      if (usersParam) {
        const u = parseInt(usersParam, 10);
        if (!isNaN(u) && u >= 1) {
          if (tierParam === "starter") {
            setUserCounts((prev) => ({ ...prev, starter: Math.min(500, u) }));
          } else {
            setUserCounts((prev) => ({ ...prev, professional: Math.min(500, u) }));
          }
        }
      }
    }
  }, []);

  // Focus trap helpers for modals
  useEffect(() => {
    if (!confirm && uiMode === "main") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (confirm) setConfirm(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirm, uiMode]);

  const pollUntilActive = async (paymentId: string) => {
    for (let i = 0; i < 15; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const st = await api.get<{
        activated: boolean;
        status: string;
        invoiceNumber?: string | null;
      }>(`/billing/payments/${paymentId}/status`, token!);
      if (st.success && st.data?.activated) return st.data;
    }
    return null;
  };

  const runCheckout = async (
    planCode: string,
    opts?: {
      purpose?: string;
      previousPaymentId?: string;
      couponCode?: string;
      userCount?: number;
      shownAmountPaise?: number;
    }
  ) => {
    if (!token) return;
    if (!data?.razorpayEnabled) {
      toast.error("Online payments are not configured. Contact sales.");
      return;
    }
    const planMeta = (data.plans || []).find((p) => p.code === planCode);
    setBusyCode(planCode);
    const orderRes = await api.post<{
      keyId: string;
      orderId: string;
      amount: number;
      currency: string;
      paymentId: string;
      plan: {
        name: string;
        total: number;
        gst?: number;
        setupFee?: number;
        subscriptionBase?: number;
        unitPrice?: number;
        userCount?: number;
        couponDiscount?: number;
        prorationCredit?: number;
      };
      prefill: { name: string; email: string };
    }>(
      "/billing/checkout/order",
      {
        planCode,
        purpose: opts?.purpose || "checkout",
        previousPaymentId: opts?.previousPaymentId,
        couponCode: coupon || opts?.couponCode,
        userCount: opts?.userCount,
      },
      token
    );

    if (!orderRes.success || !orderRes.data) {
      setFailure({
        reason: orderRes.error || "Could not start checkout",
        planCode,
        purpose: opts?.purpose,
      });
      setUiMode("failure");
      setBusyCode(null);
      setConfirm(null);
      return;
    }

    const o = orderRes.data;
    if (
      opts?.shownAmountPaise != null &&
      (o.amount !== opts.shownAmountPaise || o.plan.total == null)
    ) {
      setConfirm((current) =>
        current
          ? {
              ...current,
              userCount: o.plan.userCount ?? current.userCount,
              unitPrice: o.plan.unitPrice ?? current.unitPrice,
              subscriptionBase: o.plan.subscriptionBase ?? current.subscriptionBase,
              setupFee: o.plan.setupFee ?? current.setupFee,
              discountAmount: o.plan.couponDiscount ?? current.discountAmount,
              prorationCredit: o.plan.prorationCredit ?? current.prorationCredit,
              gst: o.plan.gst ?? current.gst,
              total: o.plan.total,
              amountPaise: o.amount,
            }
          : current
      );
      toast.message("The payable amount was recalculated. Review the server total before continuing.");
      setBusyCode(null);
      return;
    }
    if (!window.Razorpay) {
      setFailure({
        reason: "Razorpay SDK not loaded. Refresh and try again.",
        planCode,
        purpose: opts?.purpose,
      });
      setUiMode("failure");
      setBusyCode(null);
      setConfirm(null);
      return;
    }

    setConfirm(null);

    const rzp = new window.Razorpay({
      key: o.keyId,
      amount: o.amount,
      currency: o.currency,
      name: "Massive Mentor CRM",
      description: o.plan.name,
      order_id: o.orderId,
      prefill: o.prefill,
      theme: { color: "#7c3aed" },
      handler: async (response: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }) => {
        const verify = await api.post<{
          activated?: boolean;
          status?: string;
          message?: string;
          invoiceNumber?: string | null;
        }>(
          "/billing/checkout/verify",
          {
            ...response,
            paymentId: o.paymentId,
          },
          token
        );
        if (!verify.success) {
          setFailure({
            reason: verify.error || "Payment verification failed",
            planCode,
            purpose: opts?.purpose,
          });
          setUiMode("failure");
          setBusyCode(null);
          return;
        }

        const showSuccess = (invoiceNumber?: string | null) => {
          setSuccess({
            planName: o.plan.name || planMeta?.name || planCode,
            amount: o.plan.total ?? o.amount / 100,
            currency: o.currency || "INR",
            invoiceNumber: invoiceNumber || null,
            paymentId: o.paymentId,
          });
          setUiMode("success");
          setBusyCode(null);
          void load();
          void refreshPlan();
          void import("@/lib/data-events").then(({ emitDataChanged }) => {
            emitDataChanged({ module: "billing", action: "update" });
          });
        };

        if (verify.data?.activated) {
          showSuccess(verify.data?.invoiceNumber);
          return;
        }
        toast.message(verify.data?.message || "Confirming payment with bank…");
        const activated = await pollUntilActive(o.paymentId);
        if (activated) {
          showSuccess(activated.invoiceNumber);
        } else {
          // Payment likely succeeded; activation pending webhook
          showSuccess(null);
          toast.message("Activation may take a minute if webhook is delayed.");
        }
      },
      modal: {
        ondismiss: () => {
          setBusyCode(null);
        },
      },
    });

    rzp.on?.("payment.failed", (resp) => {
      setFailure({
        reason: resp?.error?.description || "Payment was declined or cancelled.",
        planCode,
        purpose: opts?.purpose,
      });
      setUiMode("failure");
      setBusyCode(null);
    });

    rzp.open();
  };

  const runMandateCheckout = async (planCode: string, userCount: number) => {
    if (!token) return;
    if (!data?.razorpayEnabled) {
      toast.error("Online payments are not configured. Contact sales.");
      return;
    }
    if (!window.Razorpay) {
      setFailure({
        reason: "Razorpay SDK not loaded. Refresh and try again.",
        planCode,
      });
      setUiMode("failure");
      setBusyCode(null);
      setConfirm(null);
      return;
    }

    setBusyCode(planCode);
    const mandateRes = await api.createRecurringMandate(
      {
        type: "saas_subscription",
        planCode,
        userCount,
      },
      token
    );

    if (!mandateRes.success || !mandateRes.data) {
      setFailure({
        reason: mandateRes.error || "Could not initialize recurring mandate",
        planCode,
      });
      setUiMode("failure");
      setBusyCode(null);
      setConfirm(null);
      return;
    }

    const mandate = mandateRes.data;
    setConfirm(null);

    const rzp = new window.Razorpay({
      key: mandate.keyId,
      subscription_id: mandate.subscriptionId,
      name: "Massive Mentor CRM",
      description: `${mandate.planName} AutoPay Mandate`,
      prefill: {
        name: user?.name || "",
        email: user?.email || "",
      },
      theme: { color: "#7c3aed" },
      handler: async (response: {
        razorpay_payment_id: string;
        razorpay_subscription_id: string;
        razorpay_signature: string;
      }) => {
        setBusyCode(planCode);
        const verify = await api.verifyRecurringMandate(
          {
            razorpaySubscriptionId: response.razorpay_subscription_id,
            razorpayPaymentId: response.razorpay_payment_id,
            razorpaySignature: response.razorpay_signature,
          },
          token
        );

        if (verify.success) {
          setSuccess({
            planName: mandate.planName,
            amount: verify.data?.amount ?? mandate.totalMonthlyRupees ?? mandate.totalMonthlyPaise / 100,
            currency: "INR",
            invoiceNumber: verify.data?.invoiceNumber || null,
            paymentId: response.razorpay_payment_id,
          });
          setUiMode("success");
          setBusyCode(null);
          void load();
          void refreshPlan();
          void import("@/lib/data-events").then(({ emitDataChanged }) => {
            emitDataChanged({ module: "billing", action: "update" });
          });
        } else {
          setFailure({
            reason: verify.error || "Recurring mandate verification failed",
            planCode,
          });
          setUiMode("failure");
          setBusyCode(null);
        }
      },
      modal: {
        ondismiss: () => setBusyCode(null),
      },
    });

    rzp.open();
  };

  const handleCancelSaasMandate = async () => {
    if (!token) return;
    const ok = window.confirm(
      "Are you sure you want to cancel AutoPay? Your subscription will remain active until the end of the current billing cycle, but will not renew automatically."
    );
    if (!ok) return;

    setCancellingMandate(true);
    const res = await api.cancelRecurringMandate({ type: "saas_subscription" }, token);
    if (res.success) {
      toast.success("AutoPay cancelled. Access remains active through current billing period.");
      void load();
      void refreshPlan();
    } else {
      toast.error(res.error || "Failed to cancel AutoPay");
    }
    setCancellingMandate(false);
  };

  const openServerPreview = async (plan: Plan, purpose: string, userCount: number) => {
    if (!token) return;
    if (isEnterprisePlan(plan.code, plan.name)) return;
    const family = familyOf(plan.code, plan.name);
    if (family === "enterprise") return;
    setBusyCode(plan.code);
    const preview = await api.post<ServerCheckoutPreview>(
      "/billing/checkout/preview",
      {
        planCode: plan.code,
        purpose,
        userCount,
        couponCode: coupon || undefined,
      },
      token
    );
    setBusyCode(null);
    if (!preview.success || !preview.data) {
      toast.error(preview.error || "Could not calculate the payable amount");
      return;
    }
    const priced = preview.data;
    setEnableAutoPay(false);
    setConfirm({
      plan,
      purpose: priced.purpose || purpose,
      userCount: priced.userCount,
      unitPrice: priced.unitPrice,
      subscriptionBase: priced.subscriptionBase,
      setupFee: priced.setupFee,
      discountAmount: priced.discountAmount,
      prorationCredit: priced.prorationCredit,
      gst: priced.gst,
      total: priced.total,
      amountPaise: priced.amountPaise,
    });
  };

  const downloadInvoice = async (paymentId: string, invoiceNumber?: string | null) => {
    if (!token) return;
    const r = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api"}/billing/invoices/${paymentId}/pdf`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!r.ok) {
      toast.error("Invoice PDF not ready yet. Try again shortly.");
      return;
    }
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${invoiceNumber || paymentId}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const scrollToPlans = () => {
    plansRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const biz = data?.business;
  const access = data?.access;
  const hasActivePaidSub =
    (!access?.isTrial && biz?.plan !== "trial" && biz?.plan !== "free") ||
    (data?.payments || []).some((p) => p.status === "paid" || p.status === "captured");

  const filteredPlans = useMemo(() => {
    const list = (data?.plans || []).filter(
      (p) => String(p.billingCycle).toLowerCase() === cycle
    );
    return sortPlanFamilies(list);
  }, [data?.plans, cycle]);

  const currentFamily = planFamily(biz?.plan);
  const currentCycle = planCycle(biz?.plan, biz?.currentPlan?.billingCycle);

  const trialDaysLeft =
    access?.isTrial && access.trialDaysRemaining != null
      ? Math.min(access.trialDaysRemaining, biz?.trialDays || 3)
      : access?.trialDaysRemaining;

  const storageGb =
    biz?.currentPlan?.storageGb ||
    (currentFamily === "enterprise" ? 500 : currentFamily === "professional" ? 50 : 5);
  const maxUsers = biz?.currentPlan?.maxUsers || biz?.maxUsers || data?.usage?.maxUsers || 5;
  const members = data?.usage?.members ?? 0;
  // Approximate storage used from contacts/deals (display only — no backend change)
  const storageUsedApprox = Math.min(
    storageGb,
    Math.round(((data?.usage?.contacts || 0) + (data?.usage?.deals || 0)) / 500) || 0
  );

  const displayPlanTitle = access?.isTrial
    ? "Free Trial"
    : currentFamily === "unknown"
      ? biz?.plan || "—"
      : currentFamily.charAt(0).toUpperCase() + currentFamily.slice(1);

  const statusLabel = access?.isTrial
    ? "Trial"
    : biz?.isLocked
      ? "Locked"
      : biz?.planStatus === "active"
        ? "Active"
        : biz?.planStatus || "—";

  const statusTone =
    biz?.isLocked || biz?.planStatus === "expired"
      ? "text-red-300 bg-red-500/10 border-red-500/30"
      : access?.isTrial
        ? "text-sky-700 dark:text-sky-800 bg-sky-50 border-sky-200 dark:text-sky-200 dark:bg-sky-500/10 dark:border-sky-500/30"
        : "text-emerald-300 bg-emerald-500/10 border-emerald-500/30";

  const renewalDisplay = biz?.renewalDate
    ? new Date(biz.renewalDate).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : biz?.subscriptionEndsAt
      ? new Date(biz.subscriptionEndsAt).toLocaleDateString(undefined, {
          day: "numeric",
          month: "short",
          year: "numeric",
        })
      : biz?.trialEndsAt
        ? new Date(biz.trialEndsAt).toLocaleDateString(undefined, {
            day: "numeric",
            month: "short",
            year: "numeric",
          })
        : "—";

  const heroUpgradeTarget =
    currentFamily === "enterprise"
      ? null
      : currentFamily === "professional"
        ? "Enterprise"
        : "Professional";

  // Visual timeline nodes
  const visualTimeline = useMemo(() => {
    const nodes: { label: string; date?: string | null; state: "done" | "current" | "upcoming" }[] =
      [];
    nodes.push({
      label: "Customer Created",
      date: biz?.createdAt || null,
      state: "done",
    });
    if (access?.isTrial || biz?.trialStartDate || biz?.trialEndsAt) {
      nodes.push({
        label: "Trial Started",
        date: biz?.trialStartDate || null,
        state: "done",
      });
      nodes.push({
        label: "Trial Ends",
        date: biz?.trialEndsAt || null,
        state: access?.isTrial ? "current" : "done",
      });
    }
    const hasPaid = (data?.payments || []).some((p) => p.status === "paid");
    if (hasPaid || (!access?.isTrial && biz?.planStatus === "active")) {
      nodes.push({
        label: "Subscription Activated",
        date:
          (data?.payments || []).find((p) => p.status === "paid")?.createdAt || null,
        state: access?.isTrial ? "upcoming" : "done",
      });
    } else {
      nodes.push({
        label: "Subscription Activated",
        date: null,
        state: "upcoming",
      });
    }
    nodes.push({
      label: "Next Renewal",
      date: biz?.renewalDate || biz?.subscriptionEndsAt || null,
      state:
        !access?.isTrial && (biz?.renewalDate || biz?.subscriptionEndsAt)
          ? "current"
          : "upcoming",
    });
    return nodes;
  }, [access?.isTrial, biz, data?.payments]);

  if (loading && !data) {
    return (
      <PageShell wide>
        <div className="space-y-5 animate-pulse" aria-busy="true" aria-label="Loading billing">
          <div className="h-44 rounded-lg bg-card border border-border" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-96 rounded-lg bg-card border border-border" />
            ))}
          </div>
        </div>
      </PageShell>
    );
  }

  // ── Success screen ──────────────────────────────────────────
  if (uiMode === "success" && success) {
    return (
      <PageShell wide>
        <div className="mx-auto max-w-lg py-10 sm:py-16 mm-success-pop text-center">
          <div
            className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/40"
            aria-hidden
          >
            <span className="text-4xl">🎉</span>
          </div>
          <h1
            id={successTitleId}
            className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground"
          >
            Subscription Activated
          </h1>
          <p className="mt-3 text-sm sm:text-base text-muted-foreground leading-relaxed">
            Thank you for choosing Massive Mentor CRM. Your workspace is unlocked and ready.
          </p>
          <dl className="mt-8 rounded-lg border border-border bg-card/70 text-left divide-y divide-border">
            {[
              { k: "Plan", v: success.planName },
              {
                k: "Amount",
                v: formatCurrency(success.amount, success.currency),
              },
              { k: "Invoice Number", v: success.invoiceNumber || "Generating…" },
              { k: "Payment ID", v: success.paymentId },
            ].map((row) => (
              <div key={row.k} className="flex justify-between gap-4 px-5 py-3.5 text-sm">
                <dt className="text-muted-foreground">{row.k}</dt>
                <dd className="font-medium text-foreground text-right break-all">{row.v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-8 flex flex-col sm:flex-row gap-3">
            <Link
              href="/dashboard"
              className="flex-1 min-h-9 inline-flex items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground  focus-ring button-active"
            >
              Go to Dashboard
            </Link>
            <button
              type="button"
              onClick={() => void downloadInvoice(success.paymentId, success.invoiceNumber)}
              className="flex-1 min-h-9 rounded-lg border border-border bg-card text-sm font-semibold text-foreground hover:bg-muted focus-ring button-active"
            >
              Download Invoice
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setUiMode("main");
              setSuccess(null);
              void load();
            }}
            className="mt-4 text-sm text-muted-foreground underline-offset-2 hover:underline focus-ring rounded"
          >
            Back to Billing
          </button>
        </div>
      </PageShell>
    );
  }

  // ── Failure screen ──────────────────────────────────────────
  if (uiMode === "failure" && failure) {
    return (
      <PageShell wide>
        <div className="mx-auto max-w-lg py-10 sm:py-16 mm-fade-up text-center">
          <div
            className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-red-500/10 border border-red-500/30"
            aria-hidden
          >
            <svg className="h-10 w-10 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.75}
                d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
              />
            </svg>
          </div>
          <h1 id={failTitleId} className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
            Payment unsuccessful
          </h1>
          <p className="mt-3 text-sm text-muted-foreground leading-relaxed" role="alert">
            {failure.reason || "Something went wrong while processing your payment."}
          </p>
          <div className="mt-8 flex flex-col sm:flex-row gap-3">
            {failure.planCode && (
              <button
                type="button"
                onClick={() => {
                  setUiMode("main");
                  const p = (data?.plans || []).find((x) => x.code === failure.planCode);
                  if (p) {
                    const family = familyOf(p.code, p.name);
                    const rawCount = family === "professional" ? userCounts.professional : userCounts.starter;
                    const count = typeof rawCount === "number" && rawCount >= 1 ? rawCount : 1;
                    void openServerPreview(p, failure.purpose || "checkout", count);
                  }
                  else setFailure(null);
                }}
                className="flex-1 min-h-9 rounded-lg bg-primary text-sm font-semibold text-primary-foreground focus-ring button-active"
              >
                Retry payment
              </button>
            )}
            <a
              href={`mailto:${SALES_EMAIL}?subject=${encodeURIComponent("Billing support")}`}
              className="flex-1 min-h-9 inline-flex items-center justify-center rounded-lg border border-border bg-card text-sm font-semibold text-foreground hover:bg-muted focus-ring"
            >
              Contact Support
            </a>
          </div>
          <button
            type="button"
            onClick={() => {
              setUiMode("main");
              setFailure(null);
            }}
            className="mt-4 text-sm text-muted-foreground underline-offset-2 hover:underline focus-ring rounded"
          >
            Back to Billing
          </button>
        </div>
      </PageShell>
    );
  }

  // ── Main billing UI ─────────────────────────────────────────
  return (
    <PageShell wide>
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />

      {/* Hero */}
      <section
        className="mm-fade-up mm-card p-4 sm:p-5 mb-5"
        aria-labelledby="billing-hero-title"
      >
        <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <p className="mm-section-label">
              Massive Mentor CRM
            </p>
            <h1
              id="billing-hero-title"
              className="mt-1 mm-page-title"
            >
              {displayPlanTitle} Plan
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span
                className={`mm-badge ${statusTone}`}
              >
                {biz?.isLocked ? "⚠" : "✓"} {statusLabel}
              </span>
              {mandateData?.saasRecurring?.mandateStatus === "active" && (
                <span className="mm-badge text-violet-700 bg-violet-500/10 border-violet-500/30 dark:text-violet-300">
                  AutoPay Active
                </span>
              )}
              {mandateData?.saasRecurring?.mandateStatus === "cancelled" && (
                <span className="mm-badge text-amber-700 bg-amber-500/10 border-amber-500/30 dark:text-amber-300">
                  AutoPay Cancelled (Access through period)
                </span>
              )}
              {access?.isTrial && trialDaysLeft != null && (
                <span className="mm-badge-warning">
                  {trialDaysLeft} day{trialDaysLeft === 1 ? "" : "s"} trial remaining
                </span>
              )}
              <span className="mm-badge">
                Renewal {renewalDisplay}
              </span>
              {mandateData?.saasRecurring?.mandateStatus === "active" && (
                <button
                  type="button"
                  disabled={cancellingMandate}
                  onClick={() => void handleCancelSaasMandate()}
                  className="text-xs text-muted-foreground hover:text-red-500 underline ml-2 transition-colors"
                >
                  {cancellingMandate ? "Cancelling AutoPay…" : "Cancel AutoPay"}
                </button>
              )}
            </div>
            <p className="mt-3 max-w-xl mm-secondary leading-relaxed">
              Manage your subscription, compare packages, and upgrade when your team is ready to
              scale. A new subscription uses the per-user prices below. An existing subscription
              keeps its current price, seats, and invoices.
            </p>
            {data?.contract?.pricingVersion === "legacy" && data.contract.renewalBase != null && (
              <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-2">
                <p className="text-sm text-muted-foreground">
                  Current price {formatCurrency(data.contract.renewalBase, "INR")} + 18% GST. Renewal does not add the setup fee.
                </p>
                <button
                  type="button"
                  className="mm-btn mm-btn-secondary"
                  onClick={() => {
                    const code = data?.contract?.planCode || biz?.currentPlan?.code || "";
                    const plan = (data?.plans || []).find((item) => item.code === code);
                    if (!plan || data?.contract?.renewalBase == null) return;
                    void openServerPreview(plan, "renewal", data.contract.userCount || 1);
                  }}
                >
                  Renew at current price
                </button>
              </div>
            )}
          </div>
          <div className="flex flex-col sm:flex-row lg:flex-col gap-2 shrink-0">
            {heroUpgradeTarget && (
              <button
                type="button"
                onClick={scrollToPlans}
                className="mm-btn mm-btn-primary"
              >
                Upgrade to {heroUpgradeTarget}
              </button>
            )}
            <button
              type="button"
              onClick={scrollToPlans}
              className="mm-btn mm-btn-secondary"
            >
              View all plans
            </button>
          </div>
        </div>

        {/* Usage progress */}
        <div className="relative mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-lg border border-border bg-background-secondary p-4">
          <ProgressBar label="Users" used={members} total={maxUsers} tone="violet" />
          <ProgressBar
            label="Storage"
            used={storageUsedApprox}
            total={storageGb}
            unit="GB"
            tone="sky"
          />
        </div>
      </section>

      {/* Cycle toggle */}
      <section
        ref={plansRef}
        className="mb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4"
        aria-labelledby="plans-heading"
      >
        <div>
          <h2 id="plans-heading" className="text-xl font-semibold tracking-tight text-foreground">
            Choose your plan
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Prices are per user. Annual billing is 12 × the monthly rate, with no extra discount.
            One-time setup, onboarding and technical training is {formatCurrency(SETUP_FEE_INR, "INR")}, charged once (18% GST applies to subscription only).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="inline-flex rounded-full border border-border bg-card/90 p-1 shadow-inner"
            role="tablist"
            aria-label="Billing cycle"
          >
            {(["monthly", "annual"] as const).map((c) => {
              const active = cycle === c;
              return (
                <button
                  key={c}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCycle(c)}
                  className={[
                    "mm-toggle-thumb min-h-9 min-w-[7.5rem] rounded-full px-5 text-sm font-semibold capitalize focus-ring",
                    active
                      ? "bg-primary text-primary-foreground "
                      : "text-muted-foreground hover:text-foreground",
                  ].join(" ")}
                >
                  {c === "annual" ? "Annual" : "Monthly"}
                </button>
              );
            })}
          </div>
          <label className="sr-only" htmlFor="coupon-input">
            Coupon code
          </label>
          <input
            id="coupon-input"
            value={coupon}
            onChange={(e) => setCoupon(e.target.value.toUpperCase())}
            placeholder="Coupon code"
            className="bg-background/80 border border-border rounded-md px-3 py-2.5 text-sm min-h-9 w-40 focus-ring"
            autoComplete="off"
          />
        </div>
      </section>

      {/* Pricing cards */}
      <section
        className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 xl:gap-4 mb-6 items-stretch"
        aria-label="Subscription plans"
      >
        {filteredPlans.length === 0 && (
          <div className="col-span-full rounded-lg border border-border bg-card/50 p-12 text-center text-muted-foreground">
            No {cycle} plans available right now.
          </div>
        )}
        {filteredPlans.map((p) => {
          const family = familyOf(p.code, p.name);
          const title = displayPlanName(p.code, p.name);
          const features =
            PLAN_FEATURE_LISTS[family] || PLAN_FEATURE_LISTS.starter;
          const meta = PLAN_PRICING_META[family];
          const popular = family === "professional";
          const enterprise = family === "enterprise";
          const isCurrent =
            !access?.isTrial &&
            currentFamily === family &&
            (!currentCycle || currentCycle === cycle);
          const purpose =
            biz?.isTrial || biz?.planStatus === "trial" ? "checkout" : "upgrade";
          const rawUsers =
            family === "professional" ? userCounts.professional : userCounts.starter;
          const isValidUserCount =
            typeof rawUsers === "number" &&
            Number.isInteger(rawUsers) &&
            rawUsers >= 1 &&
            rawUsers <= 500;
          const selectedUsers = rawUsers;
          const unitPrice =
            family === "enterprise" ? 0 : perUserUnit(family, cycle);
          const hasSetupFee = !biz?.setupFeePaid && !hasActivePaidSub && purpose === "checkout";
          const offer =
            family === "enterprise" || !isValidUserCount
              ? null
              : quotePlanDisplay({
                  tier: family,
                  cycle,
                  userCount: rawUsers,
                  setupFeePaid: !!biz?.setupFeePaid,
                  purpose,
                  existingPaidSubscription: !!hasActivePaidSub,
                });

          let ctaLabel = "Subscribe";
          if (isCurrent) ctaLabel = "Current Plan";
          else if (enterprise) ctaLabel = "Contact Sales";
          else if (!access?.isTrial && currentFamily === "starter" && family === "professional")
            ctaLabel = "Upgrade";
          else if (!access?.isTrial && currentFamily !== "unknown") ctaLabel = "Switch plan";

          const busy = busyCode === p.code;

          return (
            <article
              key={p.id}
              className={[
                "mm-card-hover relative flex flex-col mm-card p-4 sm:p-5 min-w-0",
                popular
                  ? "border-primary xl:z-[1]"
                  : enterprise
                    ? "border-amber-300 dark:border-amber-500/30"
                    : "",
              ].join(" ")}
            >
              {/* Badges / ribbons */}
              {isCurrent && (
                <div className="absolute -right-px top-5 overflow-hidden z-[2]">
                  <span className="block bg-emerald-600 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white shadow-sm rounded-l-md">
                    Current Plan
                  </span>
                </div>
              )}
              {popular && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 z-[2]">
                  <span className="mm-badge-primary font-semibold uppercase tracking-wide whitespace-nowrap">
                    Most Popular
                  </span>
                </div>
              )}
              {!popular && !enterprise && (
                <div className="absolute top-4 right-4 max-w-[45%]">
                  <span className="mm-badge-primary text-[10px] font-semibold uppercase tracking-wide">
                    {meta.badge}
                  </span>
                </div>
              )}
              {enterprise && (
                <div className="absolute top-5 right-5 max-w-[50%]">
                  <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-200">
                    {meta.badge}
                  </span>
                </div>
              )}

              <div
                className={[
                  "mb-4 flex h-14 w-14 items-center justify-center rounded-lg border",
                  popular
                    ? "border-primary/40 bg-accent text-primary"
                    : enterprise
                      ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
                      : "border-border bg-muted/80 text-muted-foreground",
                ].join(" ")}
              >
                <PlanIcon family={family} />
              </div>

              <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
                {cycle === "annual" ? "Billed annually" : "Billed monthly"}
              </p>
              <h3 className="mt-1 text-2xl sm:text-[1.75rem] font-semibold tracking-tight text-foreground">
                {title}
              </h3>
              {enterprise && p.description && (
                <p className="mt-2 text-sm text-muted-foreground leading-relaxed line-clamp-2">
                  {p.description}
                </p>
              )}

              {/* Price block */}
              <div className="mt-6">
                {enterprise ? (
                  <div>
                    <span className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground">
                      Custom Pricing
                    </span>
                    <p className="mt-1 text-sm text-muted-foreground">Tailored for your organization</p>
                  </div>
                ) : (
                  <>
                    <div className="flex items-baseline gap-1.5 flex-wrap">
                      <span className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground tabular-nums">
                        {formatCurrency(unitPrice, p.currency)}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        / user / {cycle === "annual" ? "year" : "month"}
                      </span>
                    </div>
                    {isValidUserCount && offer && (
                      <p className="mt-1 text-sm text-foreground tabular-nums">
                        {selectedUsers} × {formatCurrency(offer.unitPrice, p.currency)} ={" "}
                        {formatCurrency(offer.subscriptionBase, p.currency)}
                        <span className="text-muted-foreground">
                          {" "}
                          / {cycle === "annual" ? "year" : "month"}
                        </span>
                      </p>
                    )}
                    <p className="mt-1 text-xs text-muted-foreground">
                      + 18% GST (subscription)
                      {hasSetupFee
                        ? ` · one-time setup ${formatCurrency(SETUP_FEE_INR, p.currency)}`
                        : " · setup fee already paid"}
                    </p>
                  </>
                )}
              </div>

              {!enterprise && (
                <div className="mt-4 space-y-2 rounded-lg border border-border bg-background/50 p-3.5">
                  <label className="flex flex-col gap-1 text-sm" htmlFor={`users-${p.code}`}>
                    <span className="text-muted-foreground">Users</span>
                    <input
                      id={`users-${p.code}`}
                      type="number"
                      min={1}
                      max={500}
                      inputMode="numeric"
                      placeholder="Enter number of users"
                      value={selectedUsers === "" ? "" : selectedUsers}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        if (raw === "") {
                          setUserCounts((prev) =>
                            family === "professional"
                              ? { ...prev, professional: "" }
                              : { ...prev, starter: "" }
                          );
                          return;
                        }
                        const num = Number(raw);
                        if (!Number.isNaN(num)) {
                          const next = Math.max(1, Math.min(500, Math.floor(num)));
                          setUserCounts((prev) =>
                            family === "professional"
                              ? { ...prev, professional: next }
                              : { ...prev, starter: next }
                          );
                        }
                      }}
                      className="bg-background border border-border rounded-md px-3 py-2 text-sm min-h-9 w-full sm:w-52 focus-ring"
                    />
                  </label>
                  <p className="text-xs text-muted-foreground">
                    {formatCurrency(meta.perUserMonthly || 0, p.currency)} per user / month
                    {cycle === "annual" ? " × 12, billed yearly" : ""}. No annual discount.
                  </p>
                </div>
              )}

              {enterprise ? (
                <div className="mt-6 rounded-lg border border-amber-500/20 bg-amber-50 dark:bg-amber-950/20 p-4 space-y-2 flex-1">
                  <p className="text-sm font-semibold text-amber-800 dark:text-amber-100">
                    Need more than 10 Users?
                  </p>
                  <p className="text-sm text-muted-foreground">Need White Label CRM?</p>
                  <p className="text-sm text-muted-foreground">Need Custom AI?</p>
                  <p className="text-sm text-muted-foreground">Need API Integration?</p>
                  <p className="text-sm text-muted-foreground">Need Dedicated Infrastructure?</p>
                  <p className="text-base font-semibold text-foreground pt-2">Let&apos;s Talk</p>
                  <div className="flex flex-col gap-2 pt-3">
                    <a
                      href={DEMO_MAILTO}
                      className="min-h-9 inline-flex items-center justify-center rounded-lg bg-amber-600 text-sm font-semibold text-foreground  hover:bg-amber-500 focus-ring button-active"
                    >
                      Schedule Demo
                    </a>
                    <a
                      href={SALES_MAILTO}
                      className="min-h-9 inline-flex items-center justify-center rounded-lg border border-amber-500/40 bg-transparent text-sm font-semibold text-amber-800 dark:text-amber-100 hover:bg-amber-500/10 focus-ring"
                    >
                      Contact Sales
                    </a>
                  </div>
                </div>
              ) : (
                <>
                  <ul className="mt-6 space-y-2.5 flex-1" aria-label={`${title} features`}>
                    {features.map((f) => (
                      <li key={f.label} className="flex items-start gap-2.5 text-sm text-muted-foreground">
                        <IconCheck
                          className={`h-4 w-4 shrink-0 mt-0.5 ${popular ? "text-primary" : "text-emerald-600"}`}
                        />
                        <span>{f.label}</span>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    disabled={isCurrent || busy || !isValidUserCount}
                    onClick={() => {
                      if (isValidUserCount && typeof selectedUsers === "number") {
                        void openServerPreview(p, purpose, selectedUsers);
                      }
                    }}
                    aria-busy={busy}
                    title={
                      !isValidUserCount && !isCurrent
                        ? "Enter number of users to continue"
                        : undefined
                    }
                    className={[
                      "mt-8 min-h-9 rounded-lg text-sm font-semibold transition-all focus-ring button-active disabled:cursor-not-allowed",
                      isCurrent
                        ? "border border-border bg-muted/50 text-muted-foreground"
                        : !isValidUserCount
                          ? "border border-border bg-muted/50 text-muted-foreground cursor-not-allowed opacity-60"
                          : popular
                            ? "bg-primary text-primary-foreground hover:bg-primary-hover"
                            : "bg-primary text-primary-foreground hover:bg-primary-hover",
                      busy ? "opacity-70" : "",
                    ].join(" ")}
                  >
                    {busy ? (
                      <span className="inline-flex items-center gap-2">
                        <span className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                        Opening checkout…
                      </span>
                    ) : (
                      ctaLabel
                    )}
                  </button>
                </>
              )}
            </article>
          );
        })}
      </section>

      {/* Feature comparison */}
      <section className="mb-6" aria-labelledby="compare-heading">
        <h2 id="compare-heading" className="text-xl font-semibold tracking-tight text-foreground mb-1">
          Feature comparison
        </h2>
        <p className="text-sm text-muted-foreground mb-5">
          See exactly what unlocks when you upgrade.
        </p>
        <div className="rounded-lg border border-border overflow-hidden bg-card/40">
          <div className="overflow-x-auto table-scroll">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-border bg-background/60">
                  <th
                    scope="col"
                    className="p-4 text-left font-medium text-muted-foreground sticky left-0 bg-background/95"
                  >
                    Feature
                  </th>
                  {(["Starter", "Professional", "Enterprise"] as const).map((col) => (
                    <th
                      key={col}
                      scope="col"
                      className={`p-4 text-center font-semibold ${
                        col === "Professional" ? "text-primary" : "text-foreground"
                      }`}
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row, i) => (
                  <tr
                    key={row.label}
                    className={i % 2 === 0 ? "bg-card/20" : "bg-transparent"}
                  >
                    <th
                      scope="row"
                      className="p-3.5 text-left font-medium text-muted-foreground sticky left-0 bg-background/90"
                    >
                      {row.label}
                    </th>
                    {(
                      [
                        ["starter", row.starter],
                        ["professional", row.professional],
                        ["enterprise", row.enterprise],
                      ] as const
                    ).map(([key, ok]) => (
                      <td key={key} className="p-3.5 text-center">
                        {ok ? (
                          <span className="inline-flex items-center justify-center gap-1 text-emerald-400 font-medium">
                            <IconCheck className="h-4 w-4" />
                            <span className="sr-only">Included</span>
                            <span className="hidden sm:inline text-xs" aria-hidden>
                              Included
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-center gap-1 text-muted-foreground">
                            <IconCross className="h-4 w-4" />
                            <span className="sr-only">Not included</span>
                            <span className="hidden sm:inline text-xs" aria-hidden>
                              Not included
                            </span>
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Billing timeline */}
      <section className="mb-6" aria-labelledby="timeline-heading">
        <h2 id="timeline-heading" className="text-xl font-semibold tracking-tight text-foreground mb-5">
          Billing timeline
        </h2>
        <ol className="relative space-y-0 pl-2">
          {visualTimeline.map((node, i) => (
            <li key={node.label} className="flex gap-4">
              <div className="flex flex-col items-center">
                <span
                  className={[
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-xs font-bold",
                    node.state === "done"
                      ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                      : node.state === "current"
                        ? "border-primary bg-accent text-primary ring-1 ring-primary/20"
                        : "border-border bg-card text-muted-foreground",
                  ].join(" ")}
                  aria-hidden
                >
                  {node.state === "done" ? "✓" : i + 1}
                </span>
                {i < visualTimeline.length - 1 && (
                  <span
                    className="w-px flex-1 min-h-[1.75rem] bg-border"
                    aria-hidden
                  />
                )}
              </div>
              <div className="pb-6 pt-1.5 min-w-0">
                <p
                  className={[
                    "text-sm font-semibold",
                    node.state === "upcoming" ? "text-muted-foreground" : "text-foreground",
                  ].join(" ")}
                >
                  {node.label}
                </p>
                {node.date && (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {new Date(node.date).toLocaleString()}
                  </p>
                )}
                {!node.date && node.state === "upcoming" && (
                  <p className="mt-0.5 text-xs text-muted-foreground">Pending</p>
                )}
              </div>
            </li>
          ))}
        </ol>

        {data?.timeline && data.timeline.length > 0 && (
          <div className="mt-2 rounded-lg border border-border bg-card/40 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">
              Recent events
            </h3>
            <ul className="space-y-2 text-sm text-muted-foreground max-h-48 overflow-y-auto">
              {data.timeline.slice(0, 12).map((t, i) => (
                <li key={i} className="flex flex-col sm:flex-row sm:gap-3 border-l border-border pl-3">
                  <span className="text-xs text-muted-foreground sm:w-40 shrink-0">
                    {new Date(t.at).toLocaleString()}
                  </span>
                  <span>{t.label}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Integration Add-ons section */}
      <section className="mb-10" aria-labelledby="integrations-addon-heading">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <div>
            <h2 id="integrations-addon-heading" className="text-xl font-semibold tracking-tight text-foreground">
              Integration Add-ons
            </h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              Independent communication channels and third-party integrations (₹599/mo + 18% GST each).
            </p>
          </div>
          <Link
            href="/dashboard/integrations?tab=billing"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
          >
            Manage Integration Add-ons →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
          <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
            <div className="text-xs font-medium text-muted-foreground">Active Add-on Channels</div>
            <div className="text-2xl font-bold text-foreground mt-1">
              {integrationSummary ? integrationSummary.activeCount : 0}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">
              {integrationSummary && integrationSummary.activeCount > 0 ? "Active subscriptions" : "No active add-ons"}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
            <div className="text-xs font-medium text-muted-foreground">Monthly Subtotal</div>
            <div className="text-2xl font-bold text-foreground mt-1">
              ₹{integrationSummary ? Number(integrationSummary.monthlySubtotal).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00"}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">₹599.00 / integration</div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
            <div className="text-xs font-medium text-muted-foreground">GST (18%)</div>
            <div className="text-2xl font-bold text-foreground mt-1">
              ₹{integrationSummary ? Number(integrationSummary.monthlyGst).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00"}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">Statutory tax</div>
          </div>

          <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 shadow-sm">
            <div className="text-xs font-medium text-primary">Monthly Add-ons Total</div>
            <div className="text-2xl font-bold text-foreground mt-1">
              ₹{integrationSummary ? Number(integrationSummary.monthlyTotal).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00"}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">Separate tenant billing</div>
          </div>
        </div>

        {integrationSummary && integrationSummary.activeCount === 0 && (
          <div className="rounded-xl border border-dashed border-border bg-card/40 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="text-xs text-muted-foreground">
              Unlock automatic WhatsApp Business, Gmail, and coming social channels in the Integration Marketplace.
            </div>
            <Link
              href="/dashboard/integrations?tab=marketplace"
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 shrink-0"
            >
              Explore Marketplace
            </Link>
          </div>
        )}
      </section>

      {/* Payment history */}
      <section className="mb-10" aria-labelledby="payments-heading">
        <h2 id="payments-heading" className="text-xl font-semibold tracking-tight text-foreground mb-4">
          Payment history
        </h2>
        {(data?.payments || []).length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-card/30 px-6 py-14 text-center">
            <div
              className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-lg bg-muted/80 border border-border"
              aria-hidden
            >
              <svg className="h-8 w-8 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z"
                />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-foreground">No payments yet</h3>
            <p className="mt-2 text-sm text-muted-foreground max-w-sm mx-auto leading-relaxed">
              When you subscribe, invoices and payment receipts will appear here for easy
              download and audit.
            </p>
            <button
              type="button"
              onClick={scrollToPlans}
              className="mt-6 min-h-9 px-5 rounded-md bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary-hover focus-ring button-active"
            >
              Browse plans
            </button>
          </div>
        ) : (
          <div className="rounded-lg border border-border bg-card/60 overflow-hidden">
            <div className="overflow-x-auto desktop-only-table">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground border-b border-border bg-background/40">
                    <th className="p-3.5 font-medium">Date</th>
                    <th className="p-3.5 font-medium">Invoice</th>
                    <th className="p-3.5 font-medium">Plan</th>
                    <th className="p-3.5 font-medium">Amount</th>
                    <th className="p-3.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.payments || []).map((pay) => (
                    <tr
                      key={pay.id}
                      className="border-b border-border/50 hover:bg-muted/20 transition-colors"
                    >
                      <td className="p-3.5 whitespace-nowrap">
                        {new Date(pay.createdAt).toLocaleString()}
                      </td>
                      <td className="p-3.5 font-mono text-xs text-muted-foreground">
                        {pay.invoiceNumber || "—"}
                      </td>
                      <td className="p-3.5">{pay.plan?.name || "—"}</td>
                      <td className="p-3.5 tabular-nums">
                        {formatCurrency(pay.amount, "INR")}
                      </td>
                      <td className="p-3.5 capitalize">
                        <span
                          className={
                            pay.status === "paid"
                              ? "text-emerald-400"
                              : pay.status === "failed"
                                ? "text-red-400"
                                : "text-muted-foreground"
                          }
                        >
                          {pay.status}
                        </span>
                        {pay.status === "paid" && (
                          <button
                            type="button"
                            className="ml-2 text-xs text-primary underline focus-ring rounded"
                            onClick={() => void downloadInvoice(pay.id, pay.invoiceNumber)}
                          >
                            PDF
                          </button>
                        )}
                        {(pay.status === "failed" || pay.status === "cancelled") && (
                          <button
                            type="button"
                            className="ml-2 text-xs text-amber-400 underline focus-ring rounded"
                            onClick={() => {
                              const code =
                                data?.plans?.find((x) => x.name === pay.plan?.name)?.code ||
                                filteredPlans[0]?.code ||
                                "";
                              const p = (data?.plans || []).find((x) => x.code === code);
                              if (p) {
                                const family = familyOf(p.code, p.name);
                                const rawCount =
                                  family === "professional" ? userCounts.professional : userCounts.starter;
                                const count =
                                  typeof rawCount === "number" && rawCount >= 1 ? rawCount : 1;
                                void openServerPreview(p, "retry", count);
                              }
                            }}
                          >
                            Retry
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mobile-card-list p-3 space-y-3">
              {(data?.payments || []).map((pay) => (
                <div
                  key={pay.id}
                  className="rounded-md border border-border bg-background/50 p-4 text-sm"
                >
                  <div className="flex justify-between gap-2">
                    <span className="font-medium text-foreground">{pay.plan?.name || "Payment"}</span>
                    <span className="tabular-nums text-foreground">
                      {formatCurrency(pay.amount, "INR")}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {new Date(pay.createdAt).toLocaleString()} · {pay.status}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {user?.email && (
        <p className="text-xs text-muted-foreground pb-4">Signed in as {user.email}</p>
      )}

      {/* Checkout confirmation modal */}
      {confirm && (
        <div
          className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby={confirmTitleId}
        >
          <button
            type="button"
            className="absolute inset-0 bg-black/40 "
            aria-label="Close confirmation"
            onClick={() => !busyCode && setConfirm(null)}
          />
          <div className="relative w-full sm:max-w-md rounded-t-lg sm:rounded-lg border border-border bg-card shadow-2xl p-6 sm:p-8 mm-fade-up">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Confirm checkout
            </p>
            <h2 id={confirmTitleId} className="mt-2 text-xl font-semibold text-foreground tracking-tight">
              {displayPlanName(confirm.plan.code, confirm.plan.name)}{" "}
              {cycle === "annual" ? "Annual" : "Monthly"}
            </h2>
            <p className="mt-3 text-3xl font-bold text-foreground tabular-nums">
              {formatCurrency(confirm.total, confirm.plan.currency)}
              <span className="text-sm font-normal text-muted-foreground"> payable</span>
            </p>
            <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
              <li className="flex justify-between gap-3">
                <span>
                  Subscription · {confirm.userCount} × {formatCurrency(confirm.unitPrice, confirm.plan.currency)}
                </span>
                <span className="tabular-nums text-foreground">
                  {formatCurrency(confirm.subscriptionBase, confirm.plan.currency)}
                </span>
              </li>
              <li className="flex justify-between gap-3">
                <span>Setup fee</span>
                <span className="tabular-nums text-foreground">
                  {formatCurrency(confirm.setupFee, confirm.plan.currency)}
                </span>
              </li>
              <li className="flex justify-between gap-3">
                <span>Discount</span>
                <span className="tabular-nums text-foreground">
                  {confirm.discountAmount > 0
                    ? `−${formatCurrency(confirm.discountAmount, confirm.plan.currency)}`
                    : formatCurrency(0, confirm.plan.currency)}
                </span>
              </li>
              <li className="flex justify-between gap-3">
                <span>Proration credit</span>
                <span className="tabular-nums text-foreground">
                  {confirm.prorationCredit > 0
                    ? `−${formatCurrency(confirm.prorationCredit, confirm.plan.currency)}`
                    : formatCurrency(0, confirm.plan.currency)}
                </span>
              </li>
              <li className="flex justify-between gap-3">
                <span>GST 18% (subscription)</span>
                <span className="tabular-nums text-foreground">
                  {formatCurrency(confirm.gst, confirm.plan.currency)}
                </span>
              </li>
              <li className="flex justify-between gap-3 border-t border-border pt-1 font-medium">
                <span>Final payable</span>
                <span className="tabular-nums text-foreground">
                  {formatCurrency(confirm.total, confirm.plan.currency)}
                </span>
              </li>
            </ul>
            <p className="mt-1 text-xs text-muted-foreground">
              Calculated by the server. 18% GST applies to the subscription amount. Setup fee is ₹30,000 without GST and is never charged again once paid.
            </p>
            <div className="mt-5 rounded-md border border-border bg-background/50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                Included
              </p>
              <ul className="space-y-1.5 text-sm text-muted-foreground">
                {(PLAN_FEATURE_LISTS[familyOf(confirm.plan.code, confirm.plan.name)] || [])
                  .slice(0, 6)
                  .map((f) => (
                    <li key={f.label} className="flex items-center gap-2">
                      <IconCheck className="h-3.5 w-3.5 text-emerald-400" />
                      {f.label}
                    </li>
                  ))}
              </ul>
            </div>
            {/* AutoPay / Recurring Mandate Option */}
            <div className="mt-4 rounded-lg border border-border/80 bg-muted/40 p-3.5 space-y-2">
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={enableAutoPay}
                  onChange={(e) => setEnableAutoPay(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-border text-primary focus:ring-primary"
                />
                <div className="text-xs">
                  <span className="font-semibold text-foreground">
                    Enable AutoPay – Monthly Automatic Renewal
                  </span>
                  <p className="text-muted-foreground mt-0.5 leading-relaxed">
                    Authorizes monthly automatic renewal via Razorpay Mandate. 24-hour advance pre-debit notice before each charge. Cancel anytime with 1 click.
                  </p>
                  {confirm.total > 15000 && enableAutoPay && (
                    <p className="mt-1.5 text-amber-600 dark:text-amber-400 font-medium">
                      Note: Per RBI e-mandate rules, recurring charges exceeding ₹15,000 require OTP step-up authentication.
                    </p>
                  )}
                </div>
              </label>
            </div>

            <p className="mt-4 text-sm text-muted-foreground">
              {enableAutoPay
                ? "Continue to set up Razorpay AutoPay mandate?"
                : "Continue to secure Razorpay checkout?"}
            </p>
            <div className="mt-6 flex flex-col-reverse sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={!!busyCode}
                onClick={() => setConfirm(null)}
                className="flex-1 min-h-9 rounded-md border border-border text-sm font-medium text-muted-foreground hover:bg-muted focus-ring disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!!busyCode}
                onClick={() => {
                  if (enableAutoPay) {
                    void runMandateCheckout(confirm.plan.code, confirm.userCount);
                  } else {
                    void runCheckout(confirm.plan.code, {
                      purpose: confirm.purpose,
                      userCount: confirm.userCount,
                      shownAmountPaise: confirm.amountPaise,
                    });
                  }
                }}
                className="flex-1 min-h-9 rounded-md bg-primary text-sm font-semibold text-primary-foreground focus-ring button-active disabled:opacity-70"
              >
                {busyCode ? "Please wait…" : enableAutoPay ? "Authorize AutoPay" : "Continue"}
              </button>
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}
