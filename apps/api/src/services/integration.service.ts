/**
 * Multi-tenant integrations (WhatsApp Cloud API is fully self-service per business).
 * No platform-wide hardcoded Meta tokens — each tenant stores its own credentials.
 */
import crypto from "node:crypto";
import { prisma } from "../lib/prisma.js";
import {
  decryptConfigSecrets,
  encryptConfigSecrets,
} from "../lib/secret-crypto.js";
import {
  normalizePhoneNumberId,
  normalizeWhatsAppAccessToken,
} from "./whatsapp-token.util.js";
import { getUserBusinessId } from "./field-engine.service.js";
import { recordAudit } from "./audit.service.js";

export type IntegrationProvider = "whatsapp" | "gmail" | "google_calendar";

/** Public connection status for UI */
export type WhatsAppConnectionStatus =
  | "connected"
  | "verification_pending"
  | "invalid_token"
  | "not_connected";

export const WHATSAPP_CALLBACK_URL =
  process.env.WHATSAPP_WEBHOOK_PUBLIC_URL ||
  "https://api.massivementor.in/api/integrations/whatsapp/webhook";

function deriveWhatsAppStatus(opts: {
  configured: boolean;
  status: string | null | undefined;
  hasVerifyToken: boolean;
  webhookVerifiedAt?: string | null;
  lastError?: string | null;
}): WhatsAppConnectionStatus {
  const s = (opts.status || "").toLowerCase();
  if (s === "invalid_token" || s === "error") return "invalid_token";
  if (!opts.configured) return "not_connected";
  if (s === "connected" && opts.webhookVerifiedAt) return "connected";
  if (s === "connected" || s === "verification_pending") {
    // Meta Graph OK but client may still need to complete webhook in Meta console
    if (!opts.hasVerifyToken || !opts.webhookVerifiedAt) return "verification_pending";
    return "connected";
  }
  if (opts.configured) return "verification_pending";
  return "not_connected";
}

/**
 * Resolve WhatsApp integration for any member of the tenant.
 * Prefer business-scoped row; fall back to any active member connection on that business.
 */
export async function getWhatsAppIntegrationForTenant(userId: string, allowInactive = false) {
  const businessId = await getUserBusinessId(userId);

  if (businessId) {
    const byBiz = await prisma.integration.findFirst({
      where: {
        provider: "whatsapp",
        businessId,
        ...(allowInactive ? {} : { isActive: true }),
      },
      orderBy: { updatedAt: "desc" },
    });
    if (byBiz) {
      return {
        ...byBiz,
        config: decryptConfigSecrets((byBiz.config || {}) as Record<string, unknown>),
      };
    }

    // Legacy: user-owned integration on a member of this business
    const memberIds = (
      await prisma.businessMember.findMany({
        where: { businessId },
        select: { userId: true },
      })
    ).map((m) => m.userId);
    if (memberIds.length) {
      const legacy = await prisma.integration.findFirst({
        where: {
          provider: "whatsapp",
          userId: { in: memberIds },
          ...(allowInactive ? {} : { isActive: true }),
        },
        orderBy: { updatedAt: "desc" },
      });
      if (legacy) {
        return {
          ...legacy,
          config: decryptConfigSecrets((legacy.config || {}) as Record<string, unknown>),
        };
      }
    }
  }

  // Solo / no business yet — user-scoped
  return getIntegration(userId, "whatsapp");
}

export async function getIntegration(userId: string, provider: string) {
  const row = await prisma.integration.findUnique({
    where: { userId_provider: { userId, provider } },
  });
  if (!row) return null;
  return {
    ...row,
    config: decryptConfigSecrets((row.config || {}) as Record<string, unknown>),
  };
}

export async function listIntegrations(userId: string) {
  const providers: IntegrationProvider[] = ["whatsapp", "gmail", "google_calendar"];
  const businessId = await getUserBusinessId(userId);

  const rows = await Promise.all(
    providers.map(async (provider) => {
      const int =
        provider === "whatsapp"
          ? await getWhatsAppIntegrationForTenant(userId)
          : await getIntegration(userId, provider);
      const cfg = (int?.config || {}) as Record<string, unknown>;
      const configured = isProviderConfigured(provider, cfg);
      const envVerifyToken = process.env.WHATSAPP_VERIFY_TOKEN
        ? String(process.env.WHATSAPP_VERIFY_TOKEN).trim()
        : null;
      const hasVerifyToken = !!cfg.verifyToken || !!envVerifyToken;
      const effectiveVerifyToken = cfg.verifyToken ? String(cfg.verifyToken) : envVerifyToken;
      const webhookVerifiedAt = (cfg.webhookVerifiedAt as string) || null;

      let status = int?.status || (configured ? "connected" : "not_connected");
      let connectionStatus: WhatsAppConnectionStatus | string = status;
      if (provider === "whatsapp") {
        connectionStatus = deriveWhatsAppStatus({
          configured,
          status,
          hasVerifyToken,
          webhookVerifiedAt,
          lastError: int?.lastError,
        });
        status = connectionStatus;
      }

      const base = {
        provider,
        isActive: int?.isActive ?? (provider === "whatsapp" ? true : false),
        configured,
        status,
        connectionStatus: provider === "whatsapp" ? connectionStatus : status,
        lastValidatedAt: int?.lastValidatedAt || null,
        lastError: int?.lastError || null,
        businessId: int?.businessId || businessId || null,
        webhook: provider === "whatsapp"
          ? {
              callbackUrl: WHATSAPP_CALLBACK_URL,
              verifyToken: effectiveVerifyToken,
              hasVerifyToken,
              webhookVerifiedAt,
              lastWebhookReceivedAt: cfg.lastWebhookReceivedAt
                ? String(cfg.lastWebhookReceivedAt)
                : null,
              status: webhookVerifiedAt
                ? "verified"
                : configured
                  ? "not_verified"
                  : "not_verified",
            }
          : null,
        configPreview: maskConfig(provider, cfg),
        mvp: provider === "whatsapp",
      };

      // Basic Mode is the default onboarding experience; expose effective mode for UI.
      if (provider === "whatsapp") {
        try {
          const { resolveWhatsAppMode } = await import("./whatsapp-mode.service.js");
          const modeInfo = await resolveWhatsAppMode(userId);
          return {
            ...base,
            preferredMode: modeInfo.preferredMode,
            effectiveMode: modeInfo.mode,
            modeLabel: modeInfo.label,
            modeDescription: modeInfo.description,
            enterpriseConnected: modeInfo.enterpriseConnected,
          };
        } catch {
          return {
            ...base,
            preferredMode: "basic",
            effectiveMode: "basic",
            modeLabel: "Basic Mode",
            modeDescription: "No setup required. Messages will open in WhatsApp.",
            enterpriseConnected: false,
          };
        }
      }

      return base;
    })
  );
  return rows;
}

function isProviderConfigured(provider: string, cfg: Record<string, unknown>): boolean {
  if (provider === "whatsapp") {
    return !!(cfg.accessToken && cfg.phoneNumberId);
  }
  if (provider === "gmail") {
    return !!(cfg.accessToken || cfg.refreshToken || cfg.clientId);
  }
  if (provider === "google_calendar") {
    return !!(cfg.accessToken || cfg.refreshToken || cfg.clientId);
  }
  return Object.keys(cfg).length > 0;
}

function maskConfig(provider: string, cfg: Record<string, unknown>) {
  if (provider === "whatsapp") {
    const token = String(cfg.accessToken || "");
    const preferred =
      String(cfg.preferredMode || "basic").toLowerCase() === "enterprise"
        ? "enterprise"
        : "basic";
    return {
      hasAccessToken: !!token,
      accessTokenPreview: token ? `${token.slice(0, 6)}…${token.slice(-4)}` : null,
      phoneNumberId: cfg.phoneNumberId ? String(cfg.phoneNumberId) : null,
      hasVerifyToken: !!cfg.verifyToken || !!process.env.WHATSAPP_VERIFY_TOKEN,
      hasAppSecret: !!cfg.appSecret,
      // Safe to return verify token to the tenant that owns it (needed for Meta setup)
      verifyToken: cfg.verifyToken
        ? String(cfg.verifyToken)
        : process.env.WHATSAPP_VERIFY_TOKEN
          ? String(process.env.WHATSAPP_VERIFY_TOKEN).trim()
          : null,
      apiVersion: (cfg.apiVersion as string) || "v19.0",
      displayName: cfg.displayName ? String(cfg.displayName) : null,
      phoneDisplay: cfg.phoneDisplay ? String(cfg.phoneDisplay) : null,
      wabaName: cfg.wabaName ? String(cfg.wabaName) : null,
      wabaId: cfg.wabaId ? String(cfg.wabaId) : null,
      appId: cfg.appId ? String(cfg.appId) : null,
      configId: cfg.configId ? String(cfg.configId) : null,
      isCoexistence: !!cfg.isCoexistence,
      coexistenceOnboardedAt: cfg.coexistenceOnboardedAt
        ? String(cfg.coexistenceOnboardedAt)
        : null,
      webhookSubscribed: !!cfg.webhookSubscribed,
      qualityRating: cfg.qualityRating ? String(cfg.qualityRating) : null,
      webhookVerifiedAt: cfg.webhookVerifiedAt ? String(cfg.webhookVerifiedAt) : null,
      lastWebhookReceivedAt: cfg.lastWebhookReceivedAt
        ? String(cfg.lastWebhookReceivedAt)
        : null,
      preferredMode: preferred,
    };
  }
  if (provider === "google_calendar") {
    return {
      hasAccessToken: !!cfg.accessToken,
      hasRefreshToken: !!cfg.refreshToken,
      email: cfg.email ? String(cfg.email) : null,
      expiryDate: cfg.expiryDate ? Number(cfg.expiryDate) : null,
      scopes: cfg.scopes ? String(cfg.scopes) : null,
    };
  }
  return { configuredKeys: Object.keys(cfg) };
}

export async function upsertIntegration(
  userId: string,
  provider: string,
  config: Record<string, unknown>,
  opts?: {
    isActive?: boolean;
    status?: string;
    lastError?: string | null;
    lastValidatedAt?: Date | null;
    businessId?: string | null;
  }
) {
  const existing = await getIntegration(userId, provider);
  const prev = (existing?.config || {}) as Record<string, unknown>;
  const merged = { ...prev, ...config };
  for (const key of Object.keys(merged)) {
    if (merged[key] === "" || merged[key] === undefined) {
      if (prev[key] !== undefined) merged[key] = prev[key];
      else delete merged[key];
    }
  }

  const encryptedConfig = encryptConfigSecrets(merged);
  const businessId =
    opts?.businessId !== undefined
      ? opts.businessId
      : existing?.businessId || (await getUserBusinessId(userId));

  const row = await prisma.integration.upsert({
    where: { userId_provider: { userId, provider } },
    create: {
      userId,
      businessId: businessId || null,
      provider,
      config: encryptedConfig as object,
      isActive: opts?.isActive ?? true,
      status: opts?.status || "not_connected",
      lastError: opts?.lastError ?? null,
      lastValidatedAt: opts?.lastValidatedAt ?? null,
    },
    update: {
      config: encryptedConfig as object,
      isActive: opts?.isActive ?? true,
      ...(businessId ? { businessId } : {}),
      ...(opts?.status !== undefined ? { status: opts.status } : {}),
      ...(opts?.lastError !== undefined ? { lastError: opts.lastError } : {}),
      ...(opts?.lastValidatedAt !== undefined ? { lastValidatedAt: opts.lastValidatedAt } : {}),
    },
  });
  return {
    ...row,
    config: decryptConfigSecrets((row.config || {}) as Record<string, unknown>),
  };
}

export async function toggleIntegration(userId: string, provider: string, isActive: boolean) {
  return prisma.integration.updateMany({
    where: { userId, provider },
    data: { isActive },
  });
}

export type WhatsAppValidateResult = {
  ok: boolean;
  displayName?: string;
  phoneDisplay?: string;
  wabaName?: string;
  wabaId?: string;
  qualityRating?: string;
  error?: string;
};

export async function validateWhatsAppCredentials(opts: {
  accessToken: string;
  phoneNumberId: string;
  wabaId?: string;
  apiVersion?: string;
}): Promise<WhatsAppValidateResult> {
  const accessToken = normalizeWhatsAppAccessToken(opts.accessToken);
  const phoneNumberId = normalizePhoneNumberId(opts.phoneNumberId);
  const apiVersion = (opts.apiVersion || "v19.0").trim().replace(/^\//, "") || "v19.0";
  let wabaId = opts.wabaId ? String(opts.wabaId).trim() : undefined;

  if (!accessToken) {
    return {
      ok: false,
      error:
        "Access token is empty or could not be decrypted. Paste a permanent System User token from Meta (starts with EAA…), without the word Bearer.",
    };
  }
  if (!phoneNumberId) {
    return { ok: false, error: "Phone Number ID is required" };
  }
  if (/\s/.test(accessToken) || accessToken.includes("Bearer")) {
    return {
      ok: false,
      error:
        "Access token format invalid. Paste only the raw token (EAA…), not “Bearer EAA…” and no spaces/newlines.",
    };
  }

  // 1. Query Phone Number node using valid supported fields
  // NOTE: In Meta Graph API, Phone Number node DOES NOT support whatsapp_business_account field
  const phoneFields = [
    "id",
    "display_phone_number",
    "verified_name",
    "quality_rating",
    "code_verification_status",
  ].join(",");
  const phoneUrl = `https://graph.facebook.com/${apiVersion}/${phoneNumberId}?fields=${encodeURIComponent(phoneFields)}`;

  try {
    const res = await fetch(phoneUrl, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    });
    const json = (await res.json().catch(() => ({}))) as {
      id?: string;
      display_phone_number?: string;
      verified_name?: string;
      quality_rating?: string;
      code_verification_status?: string;
      error?: { message?: string; type?: string; code?: number };
    };

    if (!res.ok) {
      let msg = json.error?.message || `Meta API error ${res.status}`;
      if (/application has been deleted/i.test(msg)) {
        msg = "Meta WhatsApp Cloud API Error: The Meta Application associated with your token has been deleted or deactivated in Meta Business Suite. Please create a permanent System User Token under an active Meta App and update CRM Settings -> Integrations -> WhatsApp.";
      } else if (/cannot parse access token|invalid oauth/i.test(msg)) {
        msg = `${msg}. Fix: use a permanent System User token from Meta (starts with EAA). Do not prefix with Bearer.`;
      } else if (json.error?.code === 100 && /does not exist/i.test(msg)) {
        msg = `Phone Number ID ${phoneNumberId} does not exist or is not accessible with this token. Check Phone Number ID in Meta WhatsApp -> API Setup.`;
      }
      return { ok: false, error: msg };
    }

    let wabaName: string | undefined;

    // 2. Query WABA details directly on WABA node if wabaId provided
    if (wabaId) {
      try {
        const wabaFields = ["id", "name", "currency", "timezone_id"].join(",");
        const wabaUrl = `https://graph.facebook.com/${apiVersion}/${wabaId}?fields=${encodeURIComponent(wabaFields)}`;
        const wabaRes = await fetch(wabaUrl, {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: "application/json",
          },
        });
        if (wabaRes.ok) {
          const wabaJson = (await wabaRes.json().catch(() => ({}))) as { id?: string; name?: string };
          if (wabaJson.name) wabaName = wabaJson.name;
          if (wabaJson.id) wabaId = wabaJson.id;
        }
      } catch {
        // Non-blocking WABA metadata enrichment
      }
    }

    return {
      ok: true,
      displayName: json.verified_name || json.display_phone_number || phoneNumberId,
      phoneDisplay: json.display_phone_number || undefined,
      wabaName: wabaName || undefined,
      wabaId: wabaId || undefined,
      qualityRating: json.quality_rating || undefined,
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Network error validating credentials" };
  }
}

/** Test Connection using already-saved tenant credentials. */
export async function testWhatsAppConnection(
  userId: string
): Promise<WhatsAppValidateResult & { connectionStatus?: string }> {
  const int = await getWhatsAppIntegrationForTenant(userId, true);
  const cfg = (int?.config || {}) as Record<string, unknown>;
  const accessToken = normalizeWhatsAppAccessToken(String(cfg.accessToken || ""));
  const phoneNumberId = normalizePhoneNumberId(String(cfg.phoneNumberId || ""));
  const wabaId = String(cfg.wabaId || "");
  const apiVersion = String(cfg.apiVersion || "v19.0");

  if (!accessToken || !phoneNumberId) {
    return {
      ok: false,
      error: "No saved WhatsApp credentials. Enter Access Token and Phone Number ID, then Save first.",
      connectionStatus: "not_connected",
    };
  }

  const result = await validateWhatsAppCredentials({ accessToken, phoneNumberId, wabaId, apiVersion });
  if (result.ok) {
    await upsertIntegration(
      userId,
      "whatsapp",
      {
        displayName: result.displayName,
        phoneDisplay: result.phoneDisplay,
        wabaName: result.wabaName || cfg.wabaName,
        wabaId: result.wabaId || wabaId || cfg.wabaId,
        qualityRating: result.qualityRating,
      },
      {
        status: cfg.webhookVerifiedAt ? "connected" : "verification_pending",
        lastError: null,
        lastValidatedAt: new Date(),
        isActive: true,
        businessId: int?.businessId || (await getUserBusinessId(userId)),
      }
    );
    return {
      ...result,
      connectionStatus: cfg.webhookVerifiedAt ? "connected" : "verification_pending",
    };
  }

  await upsertIntegration(
    userId,
    "whatsapp",
    {},
    {
      status: "invalid_token",
      lastError: result.error || "Test connection failed",
      isActive: false,
      businessId: int?.businessId || (await getUserBusinessId(userId)),
    }
  );
  return { ...result, connectionStatus: "invalid_token" };
}

export function generateWhatsAppVerifyToken(): string {
  return `mm_wa_${crypto.randomBytes(16).toString("hex")}`;
}

/**
 * Self-service connect: validate Meta credentials, store per tenant, return webhook setup.
 * Never uses platform-global WhatsApp tokens for tenant traffic.
 */
export async function configureAndValidateWhatsApp(
  userId: string,
  config: {
    accessToken?: string;
    phoneNumberId?: string;
    wabaId?: string;
    verifyToken?: string;
    appSecret?: string;
    apiVersion?: string;
  }
) {
  const businessId = await getUserBusinessId(userId);
  const existing = await getWhatsAppIntegrationForTenant(userId, true);
  const prev = (existing?.config || {}) as Record<string, unknown>;
  const accessToken = normalizeWhatsAppAccessToken(
    (config.accessToken || prev.accessToken || "") as string
  );
  const phoneNumberId = normalizePhoneNumberId(
    (config.phoneNumberId || prev.phoneNumberId || "") as string
  );
  const wabaId = String(config.wabaId || prev.wabaId || "").trim();
  const apiVersion = String(config.apiVersion || prev.apiVersion || "v19.0").trim() || "v19.0";

  let verifyToken =
    config.verifyToken !== undefined
      ? String(config.verifyToken || "").trim()
      : String(prev.verifyToken || "").trim();
  if (!verifyToken) {
    verifyToken = generateWhatsAppVerifyToken();
  }

  // Meta App Secret for X-Hub-Signature-256 (optional on first save if platform env set)
  const appSecret =
    config.appSecret !== undefined
      ? String(config.appSecret || "").trim()
      : String(prev.appSecret || "").trim();

  if (!accessToken || !phoneNumberId) {
    throw new Error(
      "Access Token and Phone Number ID are required. Paste a permanent System User token from your Meta Business account."
    );
  }

  // Enforce unique phone_number_id across tenants (one WABA number → one CRM workspace)
  if (businessId) {
    const conflict = await findIntegrationByPhoneNumberId(phoneNumberId);
    if (conflict && conflict.businessId && conflict.businessId !== businessId) {
      throw new Error(
        "This Phone Number ID is already connected to another Massive Mentor workspace. Disconnect it there first, or use a different WhatsApp number."
      );
    }
  }

  const validation = await validateWhatsAppCredentials({ accessToken, phoneNumberId, wabaId, apiVersion });
  if (!validation.ok) {
    await upsertIntegration(
      userId,
      "whatsapp",
      { accessToken, phoneNumberId, wabaId: wabaId || prev.wabaId || null, verifyToken, appSecret, apiVersion },
      {
        status: "invalid_token",
        lastError: validation.error || "Validation failed",
        isActive: false,
        businessId,
      }
    );
    throw new Error(validation.error || "WhatsApp credential validation failed");
  }

  // Graph credentials OK — webhook subscription still pending until Meta completes GET verify
  const row = await upsertIntegration(
    userId,
    "whatsapp",
    {
      accessToken,
      phoneNumberId,
      verifyToken,
      appSecret: appSecret || prev.appSecret || null,
      apiVersion,
      displayName: validation.displayName,
      phoneDisplay: validation.phoneDisplay || null,
      wabaName: validation.wabaName || prev.wabaName || null,
      wabaId: validation.wabaId || wabaId || prev.wabaId || null,
      qualityRating: validation.qualityRating || null,
      // Preserve webhook activity timestamps
      webhookVerifiedAt: prev.webhookVerifiedAt || null,
      lastWebhookReceivedAt: prev.lastWebhookReceivedAt || null,
    },
    {
      status: prev.webhookVerifiedAt ? "connected" : "verification_pending",
      lastError: null,
      lastValidatedAt: new Date(),
      isActive: true,
      businessId,
    }
  );

  const cfgOut = row.config as Record<string, unknown>;
  const connectionStatus = deriveWhatsAppStatus({
    configured: true,
    status: row.status,
    hasVerifyToken: true,
    webhookVerifiedAt: cfgOut.webhookVerifiedAt as string | undefined,
  });

  return {
    integration: {
      provider: "whatsapp",
      status: connectionStatus,
      connectionStatus,
      isActive: true,
      displayName: validation.displayName,
      phoneDisplay: validation.phoneDisplay,
      wabaName: validation.wabaName,
      lastValidatedAt: row.lastValidatedAt,
      businessId: row.businessId,
      webhook: {
        callbackUrl: WHATSAPP_CALLBACK_URL,
        verifyToken,
        status: cfgOut.webhookVerifiedAt ? "verified" : "not_verified",
        lastWebhookReceivedAt: cfgOut.lastWebhookReceivedAt || null,
      },
      configPreview: maskConfig("whatsapp", {
        accessToken,
        phoneNumberId,
        verifyToken,
        apiVersion,
        displayName: validation.displayName,
        phoneDisplay: validation.phoneDisplay,
        wabaName: validation.wabaName,
        wabaId: validation.wabaId,
        qualityRating: validation.qualityRating,
        webhookVerifiedAt: cfgOut.webhookVerifiedAt,
        lastWebhookReceivedAt: cfgOut.lastWebhookReceivedAt,
      }),
    },
  };
}

/** Touch lastWebhookReceivedAt for tenant (POST events from Meta). */
export async function touchWhatsAppWebhookActivity(opts: {
  userId: string;
  businessId?: string | null;
}): Promise<void> {
  const int =
    opts.businessId
      ? await prisma.integration.findFirst({
          where: { provider: "whatsapp", businessId: opts.businessId },
          orderBy: { updatedAt: "desc" },
        })
      : await prisma.integration.findUnique({
          where: { userId_provider: { userId: opts.userId, provider: "whatsapp" } },
        });
  if (!int) return;
  const cfg = decryptConfigSecrets((int.config || {}) as Record<string, unknown>);
  const next = {
    ...cfg,
    lastWebhookReceivedAt: new Date().toISOString(),
    // Receiving events implies Meta already completed verification
    webhookVerifiedAt: cfg.webhookVerifiedAt || new Date().toISOString(),
  };
  await prisma.integration.update({
    where: { id: int.id },
    data: {
      config: encryptConfigSecrets(next) as object,
      status: "connected",
      lastError: null,
    },
  });
}

/** Used by webhook routing — no secrets returned */
export async function findIntegrationByPhoneNumberId(phoneNumberId: string) {
  const id = normalizePhoneNumberId(phoneNumberId);
  if (!id) return null;
  const rows = await prisma.integration.findMany({
    where: { provider: "whatsapp" },
    select: { id: true, userId: true, businessId: true, config: true, isActive: true, status: true },
    take: 2000,
  });
  for (const row of rows) {
    const cfg = decryptConfigSecrets((row.config || {}) as Record<string, unknown>);
    if (normalizePhoneNumberId(String(cfg.phoneNumberId || "")) === id) {
      return {
        ...row,
        config: cfg,
      };
    }
  }
  return null;
}

/** Mark tenant webhook verified after successful Meta GET challenge */
export async function markWhatsAppWebhookVerified(opts: {
  userId: string;
  businessId?: string | null;
}): Promise<void> {
  const int =
    opts.businessId
      ? await prisma.integration.findFirst({
          where: { provider: "whatsapp", businessId: opts.businessId },
          orderBy: { updatedAt: "desc" },
        })
      : await prisma.integration.findUnique({
          where: { userId_provider: { userId: opts.userId, provider: "whatsapp" } },
        });
  if (!int) return;
  const cfg = decryptConfigSecrets((int.config || {}) as Record<string, unknown>);
  const next = {
    ...cfg,
    webhookVerifiedAt: new Date().toISOString(),
  };
  await prisma.integration.update({
    where: { id: int.id },
    data: {
      config: encryptConfigSecrets(next) as object,
      status: "connected",
      lastError: null,
    },
  });
}

export async function sendWhatsAppMessage(
  userId: string,
  to: string,
  message: string,
  opts?: { contactId?: string; templateName?: string; templateLanguage?: string; templateParams?: string[] }
) {
  const { resolveWhatsAppMode, prepareBasicWhatsAppOpen, normalizeWhatsAppPhone } = await import(
    "./whatsapp-mode.service.js"
  );

  // 1. Mandatory Customer Opt-in Consent Verification (Tenant-scoped & Auditable)
  if (opts?.contactId) {
    const businessId = await getUserBusinessId(userId);
    const contact = await prisma.contact.findFirst({
      where: {
        id: opts.contactId,
        ...(businessId ? { businessId } : { userId }),
      },
      select: { id: true, businessId: true, customFields: true },
    });
    if (!contact) {
      throw new Error(
        "CONTACT_NOT_FOUND: Target CRM contact does not exist or does not belong to your workspace."
      );
    }
    const custom = (contact.customFields || {}) as Record<string, unknown>;
    const hasExplicitConsent =
      custom.explicitConsent === true ||
      custom.whatsappConsent === true ||
      custom.optIn === true;
    if (!hasExplicitConsent) {
      throw new Error(
        "CONSENT_REQUIRED: Customer messaging consent is absent or unverified for this contact. A generic opt-in tag alone does not authorize sending; explicit auditable consent evidence (explicitConsent: true) must be recorded."
      );
    }
  }

  // 2. Recipient Phone Number Normalization
  const cleanPhone = normalizeWhatsAppPhone(to);
  if (!cleanPhone) {
    throw new Error(
      "INVALID_PHONE: Recipient phone number is invalid. Indian mobile numbers must be 10 digits starting with 6–9, or valid E.164 format."
    );
  }

  const modeInfo = await resolveWhatsAppMode(userId);

  // Render template vars when contact known
  let body = message || "";
  if (opts?.contactId) {
    try {
      const { buildContactTemplateVars, renderTemplate } = await import(
        "./template-vars.service.js"
      );
      const businessId = await getUserBusinessId(userId);
      const vars = await buildContactTemplateVars({
        contactId: opts.contactId,
        actorUserId: userId,
        businessId,
      });
      body = renderTemplate(body, vars) || body;
    } catch {
      /* keep raw body */
    }
  }

  if (modeInfo.mode === "basic") {
    // Templates require Cloud API — ignore templateName in basic mode
    const basic = await prepareBasicWhatsAppOpen(userId, {
      contactId: opts?.contactId,
      to: cleanPhone,
      message: body || "Hello",
    });
    return {
      success: true,
      mode: "basic" as const,
      status: "pending_customer_send",
      basic,
      uiHint: "Opening WhatsApp...",
    };
  }

  const { sendWhatsAppCloudMessage } = await import("./whatsapp.service.js");
  try {
    const lang =
      opts?.templateLanguage ||
      (opts?.templateName === "appointment_confirmation" ? "en_US" : undefined);

    let lastInboundAt: Date | null | undefined = undefined;
    if (!opts?.templateName) {
      const businessId = await getUserBusinessId(userId);
      const digits = to.replace(/\D/g, "");
      const last10 = digits.slice(-10);
      const conv = await prisma.whatsAppConversation.findFirst({
        where: {
          ...(businessId ? { businessId } : {}),
          OR: [{ phone: digits }, { phone: { endsWith: last10 } }],
        },
        select: { lastInboundAt: true },
      });
      lastInboundAt = conv?.lastInboundAt || null;
    }

    const record = await sendWhatsAppCloudMessage({
      userId,
      to: cleanPhone,
      body,
      contactId: opts?.contactId,
      templateName: opts?.templateName,
      templateLanguage: lang,
      templateParams: opts?.templateParams,
      lastInboundAt,
    });
    return {
      success: true,
      mode: "enterprise" as const,
      messageId: record.waMessageId || record.id,
      status: record.status,
      record,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/customer service window|outside the 24-hour/i.test(msg)) {
      throw err;
    }
    // Invalid / missing Cloud credentials → never hard-fail; open Basic Mode
    const { isCloudApiCredentialError } = await import("./whatsapp-mode.service.js");
    if (isCloudApiCredentialError(msg)) {
      const basic = await prepareBasicWhatsAppOpen(userId, {
        contactId: opts?.contactId,
        to: cleanPhone,
        message: body || "Hello",
      });
      return {
        success: true,
        mode: "basic" as const,
        status: "pending_customer_send",
        basic,
        uiHint: "Opening WhatsApp...",
        fallbackFromEnterprise: true,
      };
    }
    // Any enterprise send failure → Basic handoff (user can still message)
    try {
      const basic = await prepareBasicWhatsAppOpen(userId, {
        contactId: opts?.contactId,
        to: cleanPhone,
        message: body || "Hello",
      });
      return {
        success: true,
        mode: "basic" as const,
        status: "pending_customer_send",
        basic,
        uiHint: "Opening WhatsApp...",
        fallbackFromEnterprise: true,
        enterpriseError: msg,
      };
    } catch {
      throw err;
    }
  }
}

export async function sendGmail(_userId: string, _to: string, _subject: string, _body: string) {
  throw new Error(
    "Gmail is not enabled in this release. WhatsApp is the supported messaging integration."
  );
}

export async function createCalendarEvent(
  userId: string,
  event: { title: string; start: string; end?: string; attendees?: string[]; description?: string; createMeetLink?: boolean }
) {
  const { createGoogleCalendarEvent } = await import("./google-calendar.service.js");
  const end =
    event.end ||
    new Date(new Date(event.start).getTime() + 30 * 60 * 1000).toISOString();
  return createGoogleCalendarEvent(userId, {
    title: event.title,
    description: event.description,
    start: event.start,
    end,
    attendees: event.attendees,
    createMeetLink: event.createMeetLink,
  });
}

export async function updateCalendarEvent(
  userId: string,
  eventId: string,
  event: { title?: string; start?: string; end?: string; attendees?: string[]; description?: string; createMeetLink?: boolean }
) {
  const { updateGoogleCalendarEvent } = await import("./google-calendar.service.js");
  return updateGoogleCalendarEvent(userId, eventId, {
    title: event.title,
    description: event.description,
    start: event.start,
    end: event.end,
    attendees: event.attendees,
    createMeetLink: event.createMeetLink,
  });
}

/**
 * Safely filters a list of WABA phone numbers for the target business number.
 * Strict rules:
 * - Never falls back to phoneNumbers[0] or an arbitrary number.
 * - If target is missing or list is empty, returns an explicit error.
 */
export function filterTargetPhoneNumber(
  phoneNumbers: Array<{
    id: string;
    displayPhoneNumber: string;
    verifiedName?: string | null;
    qualityRating?: string | null;
    status?: string | null;
  }>,
  targetNumber = "9346713281"
): { matchedNumber: {
  id: string;
  displayPhoneNumber: string;
  verifiedName: string | null;
  qualityRating: string | null;
} | null; error?: string } {
  if (!phoneNumbers || phoneNumbers.length === 0) {
    return {
      matchedNumber: null,
      error: "No phone numbers found in WhatsApp Business Account.",
    };
  }

  const targetDigits = targetNumber.replace(/\D/g, "").slice(-10);
  const matches = phoneNumbers.filter((p) =>
    p.displayPhoneNumber.replace(/\D/g, "").endsWith(targetDigits)
  );

  if (matches.length === 0) {
    return {
      matchedNumber: null,
      error: `Target phone number (+91 ${targetDigits}) was not found in WhatsApp Business Account. Found ${phoneNumbers.length} other number(s). Refusing to select any non-matching phone number.`,
    };
  }

  if (matches.length > 1) {
    return {
      matchedNumber: null,
      error: `Ambiguity detected: found ${matches.length} matching phone records for (+91 ${targetDigits}) in WABA. Refusing to guess. Exactly one matching phone record required.`,
    };
  }

  const matched = matches[0];
  return {
    matchedNumber: {
      id: matched.id,
      displayPhoneNumber: matched.displayPhoneNumber,
      verifiedName: matched.verifiedName || null,
      qualityRating: matched.qualityRating || null,
    },
  };
}

/**
 * Validates that a raw phone string ends with the target 10 digits (9346713281).
 */
export function verifyTargetPhoneNumber(
  rawPhone: string | null | undefined,
  expectedTarget = "9346713281"
): { isValid: boolean; normalizedDigits: string; error?: string } {
  if (!rawPhone || typeof rawPhone !== "string") {
    return {
      isValid: false,
      normalizedDigits: "",
      error: "Phone number is missing or empty.",
    };
  }
  const normalizedDigits = rawPhone.replace(/\D/g, "");
  const targetDigits = expectedTarget.replace(/\D/g, "").slice(-10);
  if (!normalizedDigits.endsWith(targetDigits)) {
    return {
      isValid: false,
      normalizedDigits,
      error: `Phone number security mismatch: Meta returned '${rawPhone}' (digits: '${normalizedDigits}'), but expected +91 ${targetDigits}.`,
    };
  }
  return { isValid: true, normalizedDigits };
}

/**
 * Discover registered phone numbers for a Meta WhatsApp Business Account (WABA).
 * Does NOT register or modify phone numbers.
 */
export async function discoverWabaPhoneNumbers(opts: {
  accessToken: string;
  wabaId: string;
  apiVersion?: string;
  targetNumber?: string;
}): Promise<{
  ok: boolean;
  phoneNumbers?: Array<{
    id: string;
    displayPhoneNumber: string;
    verifiedName: string | null;
    qualityRating: string | null;
    status: string | null;
  }>;
  matchedNumber?: {
    id: string;
    displayPhoneNumber: string;
    verifiedName: string | null;
    qualityRating: string | null;
  } | null;
  error?: string;
}> {
  const accessToken = normalizeWhatsAppAccessToken(opts.accessToken);
  const wabaId = (opts.wabaId || "").trim();
  const apiVersion = (opts.apiVersion || "v19.0").trim().replace(/^\//, "") || "v19.0";
  if (!accessToken || !wabaId) {
    return { ok: false, error: "Access token and WABA ID are required" };
  }

  try {
    const url = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(
      wabaId
    )}/phone_numbers?fields=id,display_phone_number,verified_name,quality_rating,code_verification_status`;
    const res = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
    });
    const json = (await res.json().catch(() => ({}))) as {
      data?: Array<{
        id: string;
        display_phone_number?: string;
        verified_name?: string;
        quality_rating?: string;
        code_verification_status?: string;
      }>;
      error?: { message?: string; code?: number };
    };

    if (!res.ok || !json.data) {
      return {
        ok: false,
        error: json.error?.message || `Failed to fetch phone numbers from Meta (${res.status})`,
      };
    }

    const phoneNumbers = json.data.map((p) => ({
      id: p.id,
      displayPhoneNumber: p.display_phone_number || "",
      verifiedName: p.verified_name || null,
      qualityRating: p.quality_rating || null,
      status: p.code_verification_status || null,
    }));

    const targetDigits = (opts.targetNumber || "9346713281").replace(/\D/g, "").slice(-10);
    const filterRes = filterTargetPhoneNumber(phoneNumbers, targetDigits);
    if (!filterRes.matchedNumber) {
      return {
        ok: false,
        phoneNumbers,
        error: filterRes.error,
      };
    }

    return { ok: true, phoneNumbers, matchedNumber: filterRes.matchedNumber };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Network error discovering phone numbers",
    };
  }
}

/**
 * Subscribe a WABA to our app's webhooks.
 * Required so inbound messages and Coexistence echoes are sent to our webhook URL.
 */
export async function subscribeWabaToApp(opts: {
  accessToken: string;
  wabaId: string;
  apiVersion?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const accessToken = normalizeWhatsAppAccessToken(opts.accessToken);
  const wabaId = (opts.wabaId || "").trim();
  const apiVersion = (opts.apiVersion || "v19.0").trim().replace(/^\//, "") || "v19.0";
  if (!accessToken || !wabaId) return { ok: false, error: "Access token and WABA ID required" };

  try {
    const url = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(wabaId)}/subscribed_apps`;
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
    });
    const json = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      error?: { message?: string };
    };
    if (!res.ok || !json.success) {
      return {
        ok: false,
        error: json.error?.message || `Webhook subscription failed (${res.status})`,
      };
    }
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Failed to subscribe WABA to app webhooks",
    };
  }
}

/**
 * Meta WhatsApp Embedded Signup Code Exchange with Coexistence Support.
 *
 * Exclusively uses OAuth code exchange + phone discovery + webhook subscription.
 * NEVER calls the destructive phone registration endpoint.
 */
export async function exchangeEmbeddedSignupCode(
  userId: string,
  opts: {
    code: string;
    wabaId?: string;
    phoneNumberId?: string;
    appId?: string;
    appSecret?: string;
    configId?: string;
    apiVersion?: string;
  }
): Promise<{
  ok: boolean;
  integration?: unknown;
  coexistenceActive?: boolean;
  error?: string;
  details?: Record<string, unknown>;
}> {
  const businessId = await getUserBusinessId(userId);
  const existing = await getWhatsAppIntegrationForTenant(userId);
  const prev = (existing?.config || {}) as Record<string, unknown>;

  const appId = String(
    opts.appId ||
    prev.appId ||
    process.env.META_APP_ID ||
    process.env.FACEBOOK_APP_ID ||
    ""
  ).trim();
  const appSecret = String(
    opts.appSecret ||
    prev.appSecret ||
    process.env.WHATSAPP_APP_SECRET ||
    process.env.META_APP_SECRET ||
    ""
  ).trim();
  const configId = String(opts.configId || prev.configId || "").trim();
  const apiVersion = String(opts.apiVersion || prev.apiVersion || "v19.0").trim().replace(/^\//, "") || "v19.0";
  const code = String(opts.code || "").trim();

  if (!code) {
    return { ok: false, error: "Meta authorization code is required" };
  }

  // Strict WABA security guard: only allow authorized MassiveMentor WABA ID 504485812741065
  const AUTHORIZED_WABA_ID = "504485812741065";
  const TARGET_PHONE_DIGITS = "9346713281";

  const wabaId = String(opts.wabaId || prev.wabaId || AUTHORIZED_WABA_ID).trim();
  if (wabaId !== AUTHORIZED_WABA_ID) {
    return {
      ok: false,
      error: `Security verification failed: WABA ID '${wabaId}' does not match the authorized MassiveMentor WABA ID (${AUTHORIZED_WABA_ID}). Aborting connection without saving credentials.`,
    };
  }

  if (!appId || !appSecret) {
    return {
      ok: false,
      error:
        "Meta App ID and App Secret are required to exchange the Embedded Signup code. Please save them in the form.",
    };
  }

  // 1) Exchange OAuth authorization code for User Access Token
  const tokenUrl = `https://graph.facebook.com/${apiVersion}/oauth/access_token?client_id=${encodeURIComponent(
    appId
  )}&client_secret=${encodeURIComponent(appSecret)}&code=${encodeURIComponent(code)}`;

  let userToken = "";
  try {
    const res = await fetch(tokenUrl, { method: "GET", headers: { Accept: "application/json" } });
    const json = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      error?: { message?: string; type?: string; code?: number };
    };
    if (!res.ok || !json.access_token) {
      return {
        ok: false,
        error: json.error?.message || `OAuth token exchange failed (${res.status})`,
      };
    }
    userToken = json.access_token;
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Network error exchanging OAuth authorization code",
    };
  }

  // 2) Exchange short-lived token for Long-Lived System / Business Token
  let longLivedToken = userToken;
  try {
    const longLivedUrl = `https://graph.facebook.com/${apiVersion}/oauth/access_token?grant_type=fb_exchange_token&client_id=${encodeURIComponent(
      appId
    )}&client_secret=${encodeURIComponent(appSecret)}&fb_exchange_token=${encodeURIComponent(userToken)}`;
    const llRes = await fetch(longLivedUrl, { method: "GET", headers: { Accept: "application/json" } });
    const llJson = (await llRes.json().catch(() => ({}))) as { access_token?: string };
    if (llRes.ok && llJson.access_token) {
      longLivedToken = llJson.access_token;
    }
  } catch {
    /* fallback to short-lived token */
  }

  // 3) Resolve Phone Number ID with strict target matching
  let phoneNumberId = String(opts.phoneNumberId || prev.phoneNumberId || "").trim();

  // If phoneNumberId is not yet known, discover from WABA with strict matching
  let phoneDiscovery: Awaited<ReturnType<typeof discoverWabaPhoneNumbers>> | null = null;
  if (!phoneNumberId) {
    phoneDiscovery = await discoverWabaPhoneNumbers({
      accessToken: longLivedToken,
      wabaId,
      apiVersion,
      targetNumber: TARGET_PHONE_DIGITS,
    });
    if (!phoneDiscovery.ok || !phoneDiscovery.matchedNumber) {
      return {
        ok: false,
        error:
          phoneDiscovery?.error ||
          `Target phone number (+91 ${TARGET_PHONE_DIGITS}) was not found in WhatsApp Business Account ${wabaId}. Aborting connection without saving credentials.`,
      };
    }
    phoneNumberId = phoneDiscovery.matchedNumber.id;
  }

  // 4) Validate Phone Number ID credentials without migrating or deregistering
  if (!phoneNumberId) {
    return {
      ok: false,
      error: `Phone Number ID could not be identified for target number +91 ${TARGET_PHONE_DIGITS}. Aborting connection without saving credentials.`,
    };
  }

  // Check tenant isolation: ensure phoneNumberId is not registered to another workspace
  if (businessId) {
    const conflict = await findIntegrationByPhoneNumberId(phoneNumberId);
    if (conflict && conflict.businessId && conflict.businessId !== businessId) {
      return {
        ok: false,
        error: "This Phone Number ID is already registered to another Massive Mentor workspace.",
      };
    }
  }

  const validation = await validateWhatsAppCredentials({
    accessToken: longLivedToken,
    phoneNumberId,
    apiVersion,
  });

  if (!validation.ok) {
    return {
      ok: false,
      error: `Failed to validate WhatsApp credentials with Meta: ${validation.error || "Unknown validation error"}. Aborting connection without saving credentials.`,
    };
  }

  // 5) Strictly verify the actual phone number returned by Meta matches target +91 93467 13281
  const rawReturnedPhone =
    validation.phoneDisplay || phoneDiscovery?.matchedNumber?.displayPhoneNumber || "";
  const phoneCheck = verifyTargetPhoneNumber(rawReturnedPhone, TARGET_PHONE_DIGITS);
  if (!phoneCheck.isValid) {
    return {
      ok: false,
      error: `Phone number security mismatch: Meta returned '${rawReturnedPhone || "unknown"}', but the authorized business number is +91 93467 13281. Aborting connection without saving credentials.`,
    };
  }

  // 6) Subscribe WABA to app webhooks ONLY AFTER phone number and WABA are strictly verified
  let webhookSubscribed = false;
  let webhookSubError: string | null = null;
  const subRes = await subscribeWabaToApp({ accessToken: longLivedToken, wabaId, apiVersion });
  webhookSubscribed = subRes.ok;
  webhookSubError = subRes.error || null;

  const verifyToken = prev.verifyToken ? String(prev.verifyToken) : generateWhatsAppVerifyToken();

  // 6) Store in Integration table with AES-256-GCM encryption
  const nextConfig = {
    ...prev,
    accessToken: longLivedToken,
    phoneNumberId: phoneNumberId || prev.phoneNumberId || null,
    wabaId: wabaId || prev.wabaId || null,
    appId,
    appSecret,
    configId: configId || prev.configId || null,
    apiVersion,
    verifyToken,
    displayName: validation.displayName || prev.displayName || null,
    phoneDisplay:
      validation.phoneDisplay ||
      phoneDiscovery?.matchedNumber?.displayPhoneNumber ||
      prev.phoneDisplay ||
      null,
    wabaName: validation.wabaName || prev.wabaName || null,
    qualityRating:
      validation.qualityRating ||
      phoneDiscovery?.matchedNumber?.qualityRating ||
      prev.qualityRating ||
      null,
    isCoexistence: true,
    coexistenceOnboardedAt: new Date().toISOString(),
    webhookSubscribed,
    webhookSubError,
    preferredMode: "enterprise",
  };

  const saved = await upsertIntegration(userId, "whatsapp", nextConfig, {
    isActive: true,
    status: validation.ok && phoneNumberId ? "connected" : "verification_pending",
    lastError: validation.error || webhookSubError || null,
    lastValidatedAt: validation.ok ? new Date() : null,
    businessId,
  });

  await recordAudit({
    businessId,
    actorUserId: userId,
    action: "whatsapp_embedded_signup_coexistence",
    entityType: "integration",
    entityId: saved.id,
    metadata: {
      wabaId,
      phoneNumberId,
      webhookSubscribed,
      isCoexistence: true,
      matchedPhone: phoneDiscovery?.matchedNumber?.displayPhoneNumber || null,
    },
  });

  return {
    ok: true,
    coexistenceActive: true,
    integration: {
      provider: "whatsapp",
      status: saved.status,
      connectionStatus: saved.status,
      phoneNumberId,
      wabaId,
      phoneDisplay: nextConfig.phoneDisplay,
      displayName: nextConfig.displayName,
      isCoexistence: true,
      webhookSubscribed,
    },
    details: {
      wabaId,
      phoneNumberId,
      phoneDisplay: nextConfig.phoneDisplay,
      webhookSubscribed,
      webhookSubError,
    },
  };
}

/**
 * Run safe diagnostics for WhatsApp connection, token validity, WABA permissions,
 * and Coexistence state without disrupting the live mobile app.
 */
export async function getWhatsAppDiagnostics(userId: string) {
  const int = await getWhatsAppIntegrationForTenant(userId);
  if (!int) {
    return {
      status: "not_connected",
      configured: false,
      checks: [
        { name: "Integration Record", passed: false, detail: "No WhatsApp integration record found" },
      ],
    };
  }
  const cfg = (int.config || {}) as Record<string, unknown>;
  const token = normalizeWhatsAppAccessToken(String(cfg.accessToken || ""));
  const phoneId = normalizePhoneNumberId(String(cfg.phoneNumberId || ""));
  const wabaId = String(cfg.wabaId || "504485812741065").trim();
  const apiVersion = String(cfg.apiVersion || "v19.0");

  const checks: Array<{ name: string; passed: boolean; detail: string; warning?: boolean }> = [];

  // 1. Configured credentials
  checks.push({
    name: "Credentials Present",
    passed: !!(token && (phoneId || wabaId)),
    detail:
      token && phoneId
        ? `Token present (encrypted), Phone Number ID: ${phoneId}`
        : token && wabaId
          ? `Token present (encrypted), WABA ID: ${wabaId}`
          : "Missing Access Token or Phone Number ID",
  });

  // 2. Token & Phone validity
  if (token && phoneId) {
    const val = await validateWhatsAppCredentials({ accessToken: token, phoneNumberId: phoneId, apiVersion });
    checks.push({
      name: "Meta Graph API Phone Access",
      passed: val.ok,
      detail: val.ok
        ? `Verified: ${val.displayName || phoneId} (${val.phoneDisplay || ""}) · Quality: ${val.qualityRating || "UNKNOWN"}`
        : `Validation failed: ${val.error || "Invalid token"}`,
    });
  }

  // 3. WABA subscription
  if (token && wabaId) {
    const sub = await subscribeWabaToApp({ accessToken: token, wabaId, apiVersion });
    checks.push({
      name: "WABA Webhook Subscription",
      passed: sub.ok,
      detail: sub.ok
        ? `WABA ${wabaId} successfully subscribed to app webhooks`
        : `Subscription check: ${sub.error}`,
      warning: !sub.ok,
    });
  }

  // 4. Coexistence flag
  const isCoex = !!cfg.isCoexistence;
  checks.push({
    name: "Coexistence Mode",
    passed: isCoex,
    detail: isCoex
      ? "Coexistence active (WhatsApp Business App preserved)"
      : token && phoneId
        ? "Standard Cloud API mode (Direct credentials)"
        : "Not onboarded yet — Coexistence pending Embedded Signup",
    warning: !isCoex,
  });

  // 5. Inbound Webhook Activity
  const lastWebhook = cfg.lastWebhookReceivedAt ? String(cfg.lastWebhookReceivedAt) : null;
  checks.push({
    name: "Inbound Webhook Activity",
    passed: !!lastWebhook,
    detail: lastWebhook
      ? `Last event received: ${new Date(lastWebhook).toLocaleString()}`
      : "No webhook events received yet",
    warning: !lastWebhook,
  });

  return {
    status: int.status,
    configured: isProviderConfigured("whatsapp", cfg),
    isCoexistence: isCoex,
    wabaId,
    phoneNumberId: phoneId,
    phoneDisplay: cfg.phoneDisplay || null,
    checks,
  };
}
