/**
 * Client-side module permission helpers (mirrors API catalog keys).
 * Source of truth remains the API / portal.modules list.
 */

export const ROUTE_MODULE: Record<string, string> = {
  "/dashboard": "dashboard",
  "/dashboard/leads": "leads",
  "/dashboard/dialer": "dialer",
  "/dashboard/assignments": "leads",
  "/dashboard/media": "media",
  "/dashboard/whatsapp": "whatsapp",
  "/dashboard/communication/chat": "team_chat",
  "/dashboard/team-chat": "team_chat",
  "/dashboard/clients": "clients",
  "/dashboard/deals": "deals",
  "/dashboard/quotations": "quotations",
  "/dashboard/dialer": "dialer",
  "/dashboard/revenue": "reports",
  "/dashboard/agents": "mentor",
  "/dashboard/agents/approvals": "mentor",
  "/dashboard/agents/runs": "mentor",
  "/dashboard/agents/workflows": "mentor",
  "/dashboard/ai-autonomous": "mentor",
  "/dashboard/ai-autonomous/activity": "mentor",
  "/dashboard/ai-autonomous/missions": "mentor",
  "/dashboard/ai-autonomous/agents": "mentor",
  "/dashboard/ai-autonomous/teams": "mentor",
  "/dashboard/ai-autonomous/workflows": "mentor",
  "/dashboard/ai-autonomous/communication": "mentor",
  "/dashboard/ai-autonomous/runs": "mentor",
  "/dashboard/ai-autonomous/approvals": "mentor",
  "/dashboard/ai-autonomous/schedules": "mentor",
  "/dashboard/ai-autonomous/analytics": "mentor",
  "/dashboard/ai-autonomous/budget": "mentor",
  "/dashboard/ai-autonomous/history": "mentor",
  "/dashboard/ai-autonomous/builder": "mentor",
  "/dashboard/ai-autonomous/models": "mentor",
  "/dashboard/ai-autonomous/tools": "mentor",
  "/dashboard/ai-autonomous/policies": "mentor",
  "/dashboard/tasks": "tasks",
  "/dashboard/meetings": "meetings",
  "/dashboard/notes": "notes",
  "/dashboard/documents": "documents",
  "/dashboard/reports": "reports",
  "/dashboard/ai-sales": "ai_sales",
  "/dashboard/mentor": "mentor",
  "/dashboard/marketing": "marketing",
  "/dashboard/swot": "swot",
  "/dashboard/roadmap": "roadmap",
  "/dashboard/health": "health",
  "/dashboard/finance": "finance",
  "/dashboard/erp": "erp",
  "/dashboard/erp/products": "erp_products",
  "/dashboard/erp/inventory": "erp_inventory",
  "/dashboard/erp/warehouses": "erp_inventory",
  "/dashboard/erp/vendors": "erp_vendors",
  "/dashboard/erp/purchases": "erp_purchases",
  "/dashboard/erp/sales-orders": "erp_sales",
  "/dashboard/field-sales": "field_sales",
  "/dashboard/integrations": "integrations",
  "/dashboard/approvals": "approvals",
  "/dashboard/activity": "activity",
  "/dashboard/team": "team",
  "/dashboard/team-chat": "team_chat",
  "/dashboard/billing": "billing",
  "/dashboard/security": "settings",
  "/dashboard/backups": "backups",
  "/dashboard/profile": "profile",
  "/dashboard/settings/appearance": "appearance",
  "/dashboard/settings/custom-fields": "settings",
  "/dashboard/settings/telephony": "dialer",
  "/dashboard/settings/telephony/browser-dialer-poc": "dialer",
  "/dashboard/settings/developer": "settings",
};

/** Longest-prefix module for a path */
export function moduleKeyForPath(pathname: string): string | null {
  const path = (pathname || "").split("?")[0] || "";
  if (path.startsWith("/dashboard/settings/appearance")) return "appearance";
  if (path.startsWith("/dashboard/settings/custom-fields")) return "settings";
  if (path.startsWith("/dashboard/settings/telephony")) return "dialer";
  if (path.startsWith("/dashboard/team-chat")) return "team_chat";
  if (path === "/dashboard" || path === "/dashboard/") return "dashboard";
  let best: { key: string; len: number } | null = null;
  for (const [route, key] of Object.entries(ROUTE_MODULE)) {
    if (route === "/dashboard") continue;
    if (path === route || path.startsWith(route + "/")) {
      if (!best || route.length > best.len) best = { key, len: route.length };
    }
  }
  return best?.key || null;
}

/**
 * @param modules - null/undefined = portal not loaded yet
 * @param opts.loaded - when true, empty modules fail closed (except profile/appearance)
 * @param opts.role - active portal role for executive/admin privileges
 */
export function canAccessPath(
  pathname: string,
  modules: string[] | null | undefined,
  opts?: { loaded?: boolean; role?: string }
): boolean {
  const loaded = opts?.loaded === true;
  // Not loaded yet — allow render shell; ModuleGate should wait
  if (modules === null || modules === undefined) {
    return !loaded;
  }
  const key = moduleKeyForPath(pathname);
  // Personal / settings customization surfaces always allowed once authenticated
  if (key === "profile" || key === "appearance") return true;
  if (pathname.startsWith("/dashboard/settings/custom-fields")) return true;
  if (pathname.startsWith("/dashboard/settings/telephony")) {
    return modules.includes("dialer") || modules.includes("settings");
  }

  // Administrators have intrinsic access to team chat and management surfaces
  const normalizedRole = (opts?.role || "").trim().toLowerCase();
  const isAdminRole = ["business_admin", "super_admin", "owner", "ceo", "admin"].includes(normalizedRole);
  if (isAdminRole && (key === "team_chat" || key === "dashboard")) {
    return true;
  }

  // Unknown CRM path after load → deny (prevents accidental exposure)
  if (!key) return !loaded;
  // Explicit empty grant list (should still include always-on from API)
  if (modules.length === 0) return false;
  if (modules.includes(key)) return true;

  // Quotations accessible when granted in modules
  if (key === "quotations" && (modules.includes("quotations") || (isAdminRole && modules.includes("quotations")))) {
    return true;
  }

  // Team Chat accessible via explicit grant, parent team module, or admin role
  if (key === "team_chat") {
    return (
      modules.includes("team_chat") ||
      modules.includes("team") ||
      isAdminRole
    );
  }

  // Trust portal.modules from API (already includes legacy auto-grants + business allowlist).
  // Do not re-open WhatsApp/ERP via client-side umbrellas — that defeats Super Admin OFF.
  if (key === "media") {
    return modules.includes("media");
  }
  if (key === "whatsapp") {
    return modules.includes("whatsapp");
  }
  if (key === "erp") {
    return modules.includes("erp");
  }
  // ERP submodules: explicit grant or parent erp key
  if (
    key === "erp_products" ||
    key === "erp_inventory" ||
    key === "erp_vendors" ||
    key === "erp_purchases" ||
    key === "erp_sales"
  ) {
    return modules.includes(key) || modules.includes("erp");
  }
  return false;
}

export function filterNavByModules<T extends { href: string }>(
  items: T[],
  modules: string[] | null | undefined,
  role?: string
): T[] {
  // Until portal loads, hide non-personal nav (fail closed for UX security)
  if (modules === null || modules === undefined) {
    return items.filter((item) => {
      const k = moduleKeyForPath(item.href);
      return k === "profile" || k === "appearance" || item.href === "/dashboard";
    });
  }
  return items.filter((item) => canAccessPath(item.href, modules, { loaded: true, role }));
}

export function includeGrantedNavItem<T extends { href: string }>(
  items: T[],
  entry: T | undefined,
  modules: string[] | null | undefined,
  role?: string
): T[] {
  // Respect workspace-level disablement and user permissions: modules must explicitly include "quotations"
  if (!entry || !modules || !modules.includes("quotations")) return items;
  if (items.some((item) => item.href === entry.href)) return items;
  return [...items, entry];
}
