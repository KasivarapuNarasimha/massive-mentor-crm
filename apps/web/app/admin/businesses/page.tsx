"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { PORTAL_TOKENS } from "@/lib/portal-config";
import { toast } from "sonner";
import { AdminDataTable, type AdminColumn } from "@/components/admin/AdminDataTable";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { exportCsv, exportExcelHtml, exportPdfPrint } from "@/lib/admin-export";
type Biz = {
  id: string;
  name: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone?: string | null;
  businessType: string;
  signupMethod: string;
  status: string;
  plan: string;
  planStatus: string;
  licenseStatus: string;
  memberCount: number;
  contactCount: number;
  lastActive: string;
  createdAt: string;
  onboardingCompleted: boolean;
  tourCompleted: boolean;
};

type PlatformAnalyticsData = {
  businesses?: number;
  active?: number;
  suspended?: number;
  trials?: number;
  freeUsers?: number;
  paidUsers?: number;
  totalUsers?: number;
  signupsToday?: number;
  signupsThisWeek?: number;
  conversionRate?: number;
  byBusinessType?: Record<string, number>;
  byPlan?: Record<string, number>;
};

type BulkAction =
  | "suspend"
  | "activate"
  | "delete"
  | "change_plan"
  | "assign_license"
  | "send_email"
  | "send_notification"
  | "export";

export default function AdminBusinessesPage() {
  const [rows, setRows] = useState<Biz[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showCreate, setShowCreate] = useState(false);
  const [industryCatalog, setIndustryCatalog] = useState<
    Array<{ slug: string; name: string; description: string | null; category: string | null }>
  >([]);
  const [form, setForm] = useState({
    companyName: "",
    ownerEmail: "",
    ownerName: "",
    ownerMobile: "",
    businessAddress: "",
    gstNumber: "",
    country: "IN",
    timezone: "Asia/Kolkata",
    currency: "INR",
    maxUsers: "5",
    notes: "",
    /** IndustryTemplate slug — required business type */
    templateSlug: "",
  });
  const [confirm, setConfirm] = useState<{
    action: BulkAction;
    title: string;
    message: string;
    danger?: boolean;
  } | null>(null);
  const [bulkPlan, setBulkPlan] = useState("professional");
  const [bulkReason, setBulkReason] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [notifMsg, setNotifMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [analytics, setAnalytics] = useState<PlatformAnalyticsData | null>(null);

  const token = () => localStorage.getItem(PORTAL_TOKENS.admin) || "";

  const load = useCallback(async () => {
    setLoading(true);
    const [res, aRes] = await Promise.all([
      api.platformListBusinesses(token(), { pageSize: 500 }),
      api.platformAnalytics(token()),
    ]);
    if (aRes.success && aRes.data) {
      setAnalytics(aRes.data as PlatformAnalyticsData);
    }
    if (res.success && res.data) {
      setRows(
        (res.data.businesses as Array<Record<string, unknown>>).map((b) => ({
          id: String(b.id),
          name: String(b.name || ""),
          ownerName: String(b.ownerName || (b.owner as { name?: string })?.name || "—"),
          ownerEmail: String(b.ownerEmail || (b.owner as { email?: string })?.email || b.billingEmail || "—"),
          businessType: String(b.businessType || b.templateSlug || "generic"),
          signupMethod: String(b.signupMethod || "email"),
          status: String(b.status || ""),
          plan: String(b.plan || ""),
          planStatus: String(b.planStatus || ""),
          licenseStatus: String(b.licenseStatus || ""),
          memberCount: Number(b.memberCount || 0),
          contactCount: Number(b.contactCount || 0),
          lastActive: b.lastActive ? new Date(String(b.lastActive)).toLocaleDateString() : "—",
          createdAt: b.createdAt ? new Date(String(b.createdAt)).toLocaleDateString() : "—",
          onboardingCompleted: Boolean(b.onboardingCompleted),
          tourCompleted: Boolean(b.tourCompleted),
        }))
      );
    } else toast.error(res.error || "Failed to load");
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    // Same catalog as registration/onboarding (seed IndustryTemplate list)
    void api.getIndustryCatalog().then((res) => {
      if (res.success && res.data?.templates) {
        setIndustryCatalog(res.data.templates);
      }
    });
  }, []);

  const selectedCount = selected.size;
  const selectedNames = useMemo(
    () => rows.filter((r) => selected.has(r.id)).map((r) => r.name),
    [rows, selected]
  );

  const openBulk = (action: BulkAction) => {
    if (!selectedCount) {
      toast.error("Select at least one business");
      return;
    }
    const n = selectedCount;
    const map: Record<BulkAction, { title: string; message: string; danger?: boolean }> = {
      suspend: {
        title: "Bulk Suspend",
        message: `Are you sure you want to suspend ${n} business${n === 1 ? "" : "es"}?`,
        danger: true,
      },
      activate: {
        title: "Bulk Activate",
        message: `Are you sure you want to activate ${n} business${n === 1 ? "" : "es"}?`,
      },
      delete: {
        title: "Bulk Delete",
        message: `Are you sure you want to delete ${n} business${n === 1 ? "" : "es"}? This soft-deletes customer access.`,
        danger: true,
      },
      change_plan: {
        title: "Bulk Change Plan",
        message: `Are you sure you want to change the plan for ${n} business${n === 1 ? "" : "es"}?`,
      },
      assign_license: {
        title: "Bulk Assign License",
        message: `Are you sure you want to assign active licenses to ${n} business${n === 1 ? "" : "es"}?`,
      },
      send_email: {
        title: "Bulk Send Email",
        message: `Queue platform email to ${n} business${n === 1 ? "" : "es"}?`,
      },
      send_notification: {
        title: "Bulk Send Notification",
        message: `Queue notification for ${n} business${n === 1 ? "" : "es"}?`,
      },
      export: {
        title: "Bulk Export",
        message: `Export ${n} selected business${n === 1 ? "" : "es"} to CSV / Excel / PDF?`,
      },
    };
    setConfirm({ action, ...map[action] });
  };

  const runBulk = async () => {
    if (!confirm) return;
    const ids = [...selected];
    setBusy(true);

    if (confirm.action === "export") {
      const data = rows
        .filter((r) => selected.has(r.id))
        .map((r) => ({
          Name: r.name,
          Owner: r.ownerEmail,
          Plan: r.plan,
          Status: r.status,
          License: r.licenseStatus,
          Users: r.memberCount,
          Contacts: r.contactCount,
          Created: r.createdAt,
        }));
      exportCsv("businesses-bulk", data);
      exportExcelHtml("businesses-bulk", data);
      exportPdfPrint("Selected Businesses", data);
      toast.success(`Exported ${data.length} businesses`);
      setConfirm(null);
      setBusy(false);
      return;
    }

    const body: Record<string, unknown> = {
      businessIds: ids,
      action: confirm.action,
    };
    if (confirm.action === "change_plan") body.plan = bulkPlan;
    if (confirm.action === "suspend") body.reason = bulkReason || "Bulk suspend by Super Admin";
    if (confirm.action === "assign_license") body.licenseStatus = "active";
    if (confirm.action === "send_email") {
      body.emailSubject = emailSubject || "Message from Massive Mentor";
      body.emailBody = emailBody || "";
    }
    if (confirm.action === "send_notification") {
      body.notificationMessage = notifMsg || "Notification from Massive Mentor";
    }

    const res = await api.platformBulkAction(body, token());
    if (res.success && res.data) {
      toast.success(`${res.data.success} succeeded · ${res.data.failed} failed`);
      setSelected(new Set());
      await load();
    } else toast.error(res.error || "Bulk action failed");
    setConfirm(null);
    setBusy(false);
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.ownerName.trim()) {
      toast.error("Owner name is required");
      return;
    }
    if (!form.templateSlug.trim()) {
      toast.error("Business type is required");
      return;
    }
    const selectedType = industryCatalog.find((t) => t.slug === form.templateSlug);
    const res = await api.platformCreateBusiness(
      {
        companyName: form.companyName.trim(),
        ownerEmail: form.ownerEmail.trim(),
        ownerName: form.ownerName.trim(),
        ownerMobile: form.ownerMobile.trim() || undefined,
        businessAddress: form.businessAddress.trim() || undefined,
        gstNumber: form.gstNumber.trim() || undefined,
        country: form.country,
        timezone: form.timezone,
        currency: form.currency,
        maxUsers: Number(form.maxUsers) || 5,
        notes: form.notes.trim() || undefined,
        templateSlug: form.templateSlug.trim(),
        industryLabel: selectedType?.name,
      },
      token()
    );
    if (res.success && res.data) {
      const d = res.data as {
        owner?: { temporaryPassword?: string; email?: string };
        trial?: { endDate?: string };
        loginUrl?: string;
      };
      const pwd = d.owner?.temporaryPassword;
      toast.success(
        pwd
          ? `Customer created · temp password: ${pwd}`
          : "Customer workspace created · welcome email queued"
      );
      if (pwd) {
        try {
          // Password alone first line for clean single-field paste; full block below
          const cleanPwd = String(pwd).replace(/\s+/g, "");
          const block = [
            `Login: ${(d.loginUrl || "").trim()}`,
            `Email: ${(d.owner?.email || "").trim()}`,
            `Password:`,
            cleanPwd,
          ].join("\n");
          await navigator.clipboard.writeText(block);
          toast.message("Credentials copied to clipboard");
        } catch {
          /* ignore */
        }
      }
      setShowCreate(false);
      setForm({
        companyName: "",
        ownerEmail: "",
        ownerName: "",
        ownerMobile: "",
        businessAddress: "",
        gstNumber: "",
        country: "IN",
        timezone: "Asia/Kolkata",
        currency: "INR",
        maxUsers: "5",
        notes: "",
        templateSlug: "",
      });
      load();
    } else toast.error(res.error || "Failed");
  };

  const columns: AdminColumn<Biz>[] = [
    {
      key: "name",
      label: "Business Name",
      render: (r) => (
        <Link href={`/admin/businesses/${r.id}`} className="font-semibold text-foreground hover:text-violet-300">
          {r.name}
        </Link>
      ),
    },
    {
      key: "ownerName",
      label: "Customer",
      render: (r) => (
        <div>
          <div className="font-medium text-foreground">{r.ownerName || "—"}</div>
          <div className="text-[11px] text-muted-foreground">{r.ownerEmail}</div>
          {r.ownerPhone && (
            <div className="text-[11px] text-violet-400 font-mono mt-0.5">{r.ownerPhone}</div>
          )}
        </div>
      ),
    },
    {
      key: "businessType",
      label: "Business Type",
      render: (r) => (
        <span className="capitalize px-2 py-0.5 rounded-md bg-muted text-xs font-medium">
          {r.businessType.replace(/_/g, " ")}
        </span>
      ),
    },
    {
      key: "signupMethod",
      label: "Signup Method",
      render: (r) => (
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
            r.signupMethod === "google"
              ? "bg-blue-500/15 text-blue-300 border border-blue-500/30"
              : "bg-violet-500/15 text-violet-300 border border-violet-500/30"
          }`}
        >
          {r.signupMethod === "google" ? "G Google" : "✉ Email"}
        </span>
      ),
    },
    {
      key: "plan",
      label: "Plan",
      render: (r) => (
        <span
          className={`capitalize px-2 py-0.5 rounded-full text-xs font-semibold ${
            r.plan === "free"
              ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
              : r.plan === "starter"
              ? "bg-blue-500/15 text-blue-300 border border-blue-500/30"
              : "bg-purple-500/15 text-purple-300 border border-purple-500/30"
          }`}
        >
          {r.plan}
        </span>
      ),
    },
    {
      key: "status",
      label: "Account Status",
      render: (r) => <StatusBadge value={r.status} />,
    },
    {
      key: "onboardingCompleted",
      label: "Onboarding",
      render: (r) => (
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
            r.onboardingCompleted
              ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
              : "bg-amber-500/15 text-amber-400 border border-amber-500/30"
          }`}
        >
          {r.onboardingCompleted ? "✓ Completed" : "⏳ In Progress"}
        </span>
      ),
    },
    {
      key: "planStatus",
      label: "Subscription",
      render: (r) => <StatusBadge value={r.planStatus} />,
    },
    {
      key: "memberCount",
      label: "Users",
      exportValue: (r) => r.memberCount,
    },
    {
      key: "contactCount",
      label: "Leads",
      exportValue: (r) => r.contactCount,
    },
    { key: "lastActive", label: "Last Active" },
    { key: "createdAt", label: "Signup Date" },
    {
      key: "actions",
      label: "Actions",
      sortable: false,
      filterable: false,
      hideable: false,
      render: (r) => (
        <Link
          href={`/admin/businesses/${r.id}`}
          className="text-xs px-3 py-1.5 rounded-lg bg-violet-500/20 text-violet-200 hover:bg-violet-500/30"
        >
          Manage
        </Link>
      ),
    },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Customer Management</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Multi-select bulk actions · enterprise table controls · never includes demo tenants.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="min-h-11 px-4 py-2 bg-violet-500 text-white rounded-xl text-sm font-semibold"
        >
          {showCreate ? "Close" : "Create business"}
        </button>
      </div>

      {/* SaaS Customer Analytics Cards */}
      {analytics && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          <div className="p-4 rounded-xl border border-border bg-card">
            <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Total Users</div>
            <div className="text-xl font-bold text-foreground mt-1">{analytics.totalUsers ?? 0}</div>
          </div>
          <div className="p-4 rounded-xl border border-border bg-card">
            <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Signups Today</div>
            <div className="text-xl font-bold text-emerald-400 mt-1">+{analytics.signupsToday ?? 0}</div>
          </div>
          <div className="p-4 rounded-xl border border-border bg-card">
            <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">This Week</div>
            <div className="text-xl font-bold text-violet-400 mt-1">+{analytics.signupsThisWeek ?? 0}</div>
          </div>
          <div className="p-4 rounded-xl border border-border bg-card">
            <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Free Users</div>
            <div className="text-xl font-bold text-foreground mt-1">{analytics.freeUsers ?? 0}</div>
          </div>
          <div className="p-4 rounded-xl border border-border bg-card">
            <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Paid Users</div>
            <div className="text-xl font-bold text-purple-400 mt-1">{analytics.paidUsers ?? 0}</div>
          </div>
          <div className="p-4 rounded-xl border border-border bg-card">
            <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Active Tenants</div>
            <div className="text-xl font-bold text-foreground mt-1">{analytics.active ?? 0}</div>
          </div>
          <div className="p-4 rounded-xl border border-border bg-card">
            <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Conversion Rate</div>
            <div className="text-xl font-bold text-emerald-400 mt-1">{analytics.conversionRate ?? 0}%</div>
          </div>
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={create}
          className="bg-card border border-border rounded-2xl p-4 grid sm:grid-cols-2 gap-3"
        >
          <p className="sm:col-span-2 text-xs text-muted-foreground">
            Sales-led onboarding: creates business, owner, 3-day trial, and emails login credentials
            (password is auto-generated). Business type configures dashboards, menus, modules, and
            forms from the industry template catalog (falls back to Generic CRM).
          </p>
          <input
            className="bg-background border border-border rounded-xl px-3 py-2.5 text-sm min-h-11 text-foreground"
            placeholder="Company name *"
            required
            value={form.companyName}
            onChange={(e) => setForm({ ...form, companyName: e.target.value })}
          />
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted-foreground">Business type *</label>
            <select
              className="bg-background border border-border rounded-xl px-3 py-2.5 text-sm min-h-11 text-foreground"
              required
              value={form.templateSlug}
              onChange={(e) => setForm({ ...form, templateSlug: e.target.value })}
            >
              <option value="">Select business type…</option>
              {industryCatalog.map((t) => (
                <option key={t.slug} value={t.slug}>
                  {t.name}
                  {t.category ? ` · ${t.category}` : ""}
                </option>
              ))}
            </select>
            {form.templateSlug ? (
              <p className="text-[11px] text-muted-foreground">
                {industryCatalog.find((t) => t.slug === form.templateSlug)?.description ||
                  "Configures CRM UI for this industry on first login."}
              </p>
            ) : null}
          </div>
          <input
            className="bg-background border border-border rounded-xl px-3 py-2.5 text-sm min-h-11 text-foreground"
            placeholder="Owner name *"
            required
            value={form.ownerName}
            onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
          />
          <input
            className="bg-background border border-border rounded-xl px-3 py-2.5 text-sm min-h-11 text-foreground"
            placeholder="Owner email *"
            type="email"
            required
            value={form.ownerEmail}
            onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })}
          />
          <input
            className="bg-background border border-border rounded-xl px-3 py-2.5 text-sm min-h-11 text-foreground"
            placeholder="Owner mobile"
            value={form.ownerMobile}
            onChange={(e) => setForm({ ...form, ownerMobile: e.target.value })}
          />
          <input
            className="bg-background border border-border rounded-xl px-3 py-2.5 text-sm min-h-11 text-foreground sm:col-span-2"
            placeholder="Business address"
            value={form.businessAddress}
            onChange={(e) => setForm({ ...form, businessAddress: e.target.value })}
          />
          <input
            className="bg-background border border-border rounded-xl px-3 py-2.5 text-sm min-h-11 text-foreground"
            placeholder="GST number (optional)"
            value={form.gstNumber}
            onChange={(e) => setForm({ ...form, gstNumber: e.target.value })}
          />
          <input
            className="bg-background border border-border rounded-xl px-3 py-2.5 text-sm min-h-11 text-foreground"
            placeholder="Country"
            value={form.country}
            onChange={(e) => setForm({ ...form, country: e.target.value })}
          />
          <input
            className="bg-background border border-border rounded-xl px-3 py-2.5 text-sm min-h-11 text-foreground"
            placeholder="Timezone"
            value={form.timezone}
            onChange={(e) => setForm({ ...form, timezone: e.target.value })}
          />
          <select
            className="bg-background border border-border rounded-xl px-3 py-2.5 text-sm min-h-11 text-foreground"
            value={form.currency}
            onChange={(e) => setForm({ ...form, currency: e.target.value })}
          >
            {["INR", "USD", "EUR", "GBP", "AED"].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            className="bg-background border border-border rounded-xl px-3 py-2.5 text-sm min-h-11 text-foreground"
            placeholder="Max users"
            type="number"
            min={1}
            value={form.maxUsers}
            onChange={(e) => setForm({ ...form, maxUsers: e.target.value })}
          />
          <textarea
            className="bg-background border border-border rounded-xl px-3 py-2.5 text-sm text-foreground sm:col-span-2 min-h-[80px]"
            placeholder="Internal notes (optional)"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
          <button type="submit" className="sm:col-span-2 min-h-11 bg-primary text-primary-foreground rounded-xl font-medium">
            Create customer + start 3-day trial
          </button>
        </form>
      )}

      {/* Bulk action bar */}
      <div className="bg-card border border-border rounded-2xl p-3 flex flex-wrap gap-2">
        {(
          [
            ["suspend", "Bulk Suspend"],
            ["activate", "Bulk Activate"],
            ["delete", "Bulk Delete"],
            ["change_plan", "Bulk Change Plan"],
            ["assign_license", "Bulk Assign License"],
            ["send_email", "Bulk Send Email"],
            ["send_notification", "Bulk Notification"],
            ["export", "Bulk Export"],
          ] as const
        ).map(([action, label]) => (
          <button
            key={action}
            type="button"
            onClick={() => openBulk(action)}
            disabled={!selectedCount}
            className="min-h-10 px-3 rounded-xl text-xs font-medium bg-white/10 hover:bg-white/15 disabled:opacity-40"
          >
            {label}
          </button>
        ))}
        <span className="text-xs text-muted-foreground self-center ml-auto">
          {selectedCount ? `${selectedCount} selected` : "Select rows to enable bulk actions"}
        </span>
      </div>

      {loading ? (
        <div className="h-48 bg-card rounded-2xl animate-pulse" />
      ) : (
        <AdminDataTable
          rows={rows}
          columns={columns}
          searchKeys={["name", "ownerEmail", "plan", "status"]}
          selectable
          selectedIds={selected}
          onSelectionChange={setSelected}
          exportName="customers"
          emptyMessage="No customer businesses found."
        />
      )}

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.title || ""}
        message={confirm?.message || ""}
        danger={confirm?.danger}
        busy={busy}
        confirmLabel="Yes, continue"
        onCancel={() => setConfirm(null)}
        onConfirm={runBulk}
      >
        {selectedNames.length > 0 && (
          <div className="text-xs text-muted-foreground max-h-24 overflow-auto">
            {selectedNames.slice(0, 12).join(", ")}
            {selectedNames.length > 12 ? ` +${selectedNames.length - 12} more` : ""}
          </div>
        )}
        {confirm?.action === "change_plan" && (
          <select
            value={bulkPlan}
            onChange={(e) => setBulkPlan(e.target.value)}
            className="w-full mt-2 bg-background border border-border rounded-xl px-3 py-2.5 text-sm text-foreground"
          >
            <option value="trial">Trial</option>
            <option value="basic">Basic</option>
            <option value="professional">Professional</option>
            <option value="enterprise">Enterprise</option>
          </select>
        )}
        {confirm?.action === "suspend" && (
          <input
            value={bulkReason}
            onChange={(e) => setBulkReason(e.target.value)}
            placeholder="Reason (optional)"
            className="w-full mt-2 bg-background border border-border rounded-xl px-3 py-2.5 text-sm text-foreground"
          />
        )}
        {confirm?.action === "send_email" && (
          <div className="space-y-2 mt-2">
            <input
              value={emailSubject}
              onChange={(e) => setEmailSubject(e.target.value)}
              placeholder="Email subject"
              className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-sm text-foreground"
            />
            <textarea
              value={emailBody}
              onChange={(e) => setEmailBody(e.target.value)}
              placeholder="Email body"
              className="w-full bg-background border border-border rounded-xl p-3 text-sm text-foreground min-h-[80px]"
            />
          </div>
        )}
        {confirm?.action === "send_notification" && (
          <textarea
            value={notifMsg}
            onChange={(e) => setNotifMsg(e.target.value)}
            placeholder="Notification message"
            className="w-full mt-2 bg-background border border-border rounded-xl p-3 text-sm text-foreground min-h-[80px]"
          />
        )}
      </ConfirmDialog>
    </div>
  );
}
