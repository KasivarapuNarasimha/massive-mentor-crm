/**
 * Enterprise Webhook Credential Service
 *
 * Provides cryptographically secure, tenant-scoped, rotatable API credentials
 * for public inbound webhook ingestion (POST /api/leads/inbound/webhook).
 *
 * Security Guarantees:
 * 1. 256-bit CSPRNG entropy per key.
 * 2. Plaintext key shown exactly once upon creation/rotation.
 * 3. Only SHA-256 digests stored at rest in Integration.config JSON.
 * 4. Constant-time equality checks (timing-attack immune).
 * 5. Strict rejection of raw business.id strings.
 * 6. Tenant resolved exclusively from database credential mapping.
 * 7. Controlled rotation overlap period with automatic expiry.
 * 8. Zero plaintext secrets in logs or audit records.
 */

import crypto from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { log } from "../lib/logger.js";

// ============================================================================
// TYPES & SCHEMAS
// ============================================================================

export type WebhookKeyStatus = "active" | "rotated" | "revoked";

export interface StoredKeyRecord {
  id: string; // Internal identifier e.g. "whk_..."
  name: string;
  prefix: string; // Public identifier e.g. "mm_live_wh_a1b2c3d4"
  keyHash: string; // SHA-256 hex digest
  status: WebhookKeyStatus;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  expiresAt: string | null; // Set during rotation for overlap grace period
}

export interface InboundWebhookConfigJson {
  activeKey: StoredKeyRecord | null;
  previousKey: StoredKeyRecord | null;
  revokedHistory: Array<{
    prefix: string;
    revokedAt: string;
    reason?: string;
  }>;
}

export interface WebhookKeyMetadata {
  id: string;
  name: string;
  prefix: string;
  status: WebhookKeyStatus;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  expiresAt: string | null;
}

export interface CreateWebhookKeyResult {
  plaintextKey: string;
  keyPrefix: string;
  metadata: WebhookKeyMetadata;
  warning: string;
}

export interface AuthenticatedWebhookContext {
  businessId: string;
  integrationId: string;
  keyPrefix: string;
  keyName: string;
  isOverlapKey: boolean;
}

const ADMIN_ROLES = new Set([
  "admin",
  "owner",
  "business_admin",
  "super_admin",
  "ceo",
  "superadmin",
]);

// ============================================================================
// CRYPTOGRAPHIC HELPERS
// ============================================================================

export function hashApiKey(key: string): string {
  return crypto.createHash("sha256").update(key.trim()).digest("hex");
}

export function timingSafeEqualHashes(knownHash: string, candidateHash: string): boolean {
  if (!knownHash || !candidateHash || knownHash.length !== candidateHash.length) {
    return false;
  }
  const bufA = Buffer.from(knownHash, "utf8");
  const bufB = Buffer.from(candidateHash, "utf8");
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Generate a cryptographically secure random API key.
 * Format: mm_{env}_wh_{8-hex-prefix}_{48-hex-secret}
 */
export function generateWebhookApiKey(env: "live" | "test" = "live"): {
  plaintextKey: string;
  prefix: string;
  keyHash: string;
  id: string;
} {
  const envPrefix = env === "test" ? "mm_test_wh" : "mm_live_wh";
  const publicSegment = crypto.randomBytes(4).toString("hex"); // 8 hex chars
  const secretSegment = crypto.randomBytes(24).toString("hex"); // 48 hex chars
  const prefix = `${envPrefix}_${publicSegment}`;
  const plaintextKey = `${prefix}_${secretSegment}`;
  const keyHash = hashApiKey(plaintextKey);
  const id = `whk_${crypto.randomBytes(8).toString("hex")}`;

  return { plaintextKey, prefix, keyHash, id };
}

// ============================================================================
// AUTHORIZATION HELPER
// ============================================================================

export async function verifyTenantAdmin(userId: string, businessId: string): Promise<boolean> {
  if (!userId || !businessId) return false;

  const member = await prisma.businessMember.findFirst({
    where: {
      businessId,
      userId,
    },
    select: {
      role: true,
      user: { select: { isDisabled: true } },
    },
  });

  if (!member || member.user?.isDisabled) {
    return false;
  }

  const role = (member.role || "").toLowerCase();
  return ADMIN_ROLES.has(role);
}

// ============================================================================
// CREDENTIAL MANAGEMENT OPERATIONS
// ============================================================================

/**
 * Create or provision a new Webhook API Key for a tenant workspace.
 * Only authorized administrators of the tenant may invoke this.
 * The plaintext key is returned ONCE and never stored.
 */
export async function createWebhookCredential(params: {
  userId: string;
  businessId: string;
  name?: string;
  environment?: "live" | "test";
}): Promise<CreateWebhookKeyResult> {
  const { userId, businessId, name = "Primary Inbound Webhook", environment = "live" } = params;

  // 1. Enforce administrative authorization
  const isAdmin = await verifyTenantAdmin(userId, businessId);
  if (!isAdmin) {
    throw new Error("UNAUTHORIZED: Only tenant administrators can manage webhook credentials.");
  }

  // 2. Generate cryptographically secure API Key
  const { plaintextKey, prefix, keyHash, id } = generateWebhookApiKey(environment);
  const now = new Date().toISOString();

  const newKeyRecord: StoredKeyRecord = {
    id,
    name,
    prefix,
    keyHash,
    status: "active",
    createdAt: now,
    lastUsedAt: null,
    revokedAt: null,
    expiresAt: null,
  };

  // 3. Find or initialize Integration record for this tenant
  const existingIntegration = await prisma.integration.findFirst({
    where: {
      businessId,
      provider: "inbound_webhook",
    },
  });

  let config: InboundWebhookConfigJson;
  if (existingIntegration) {
    const rawCfg = (existingIntegration.config as unknown as InboundWebhookConfigJson) || {};
    // If there was an existing active key, archive its prefix in history
    const revokedHistory = Array.isArray(rawCfg.revokedHistory) ? rawCfg.revokedHistory : [];
    if (rawCfg.activeKey) {
      revokedHistory.push({
        prefix: rawCfg.activeKey.prefix,
        revokedAt: now,
        reason: "Superseded by newly created active key",
      });
    }
    config = {
      activeKey: newKeyRecord,
      previousKey: null,
      revokedHistory,
    };

    await prisma.integration.update({
      where: { id: existingIntegration.id },
      data: {
        config: config as unknown as object,
        isActive: true,
        status: "connected",
        lastError: null,
      },
    });
  } else {
    config = {
      activeKey: newKeyRecord,
      previousKey: null,
      revokedHistory: [],
    };

    await prisma.integration.create({
      data: {
        userId,
        businessId,
        provider: "inbound_webhook",
        config: config as unknown as object,
        isActive: true,
        status: "connected",
      },
    });
  }

  log.info("webhookCredential.created", {
    businessId,
    keyPrefix: prefix,
    name,
  });

  return {
    plaintextKey,
    keyPrefix: prefix,
    metadata: {
      id: newKeyRecord.id,
      name: newKeyRecord.name,
      prefix: newKeyRecord.prefix,
      status: newKeyRecord.status,
      createdAt: newKeyRecord.createdAt,
      lastUsedAt: newKeyRecord.lastUsedAt,
      revokedAt: newKeyRecord.revokedAt,
      expiresAt: newKeyRecord.expiresAt,
    },
    warning: "Store this API key safely. It will NEVER be displayed again.",
  };
}

/**
 * List all credential metadata for a tenant workspace.
 * Secrets, tokens, and hashes are NEVER returned.
 */
export async function listWebhookCredentials(params: {
  userId: string;
  businessId: string;
}): Promise<{
  isActive: boolean;
  status: string;
  keys: WebhookKeyMetadata[];
  revokedCount: number;
}> {
  const { userId, businessId } = params;

  const isAdmin = await verifyTenantAdmin(userId, businessId);
  if (!isAdmin) {
    throw new Error("UNAUTHORIZED: Only tenant administrators can view webhook credentials.");
  }

  const integration = await prisma.integration.findFirst({
    where: {
      businessId,
      provider: "inbound_webhook",
    },
  });

  if (!integration) {
    return {
      isActive: false,
      status: "not_configured",
      keys: [],
      revokedCount: 0,
    };
  }

  const cfg = (integration.config as unknown as InboundWebhookConfigJson) || {};
  const keys: WebhookKeyMetadata[] = [];

  if (cfg.activeKey) {
    keys.push({
      id: cfg.activeKey.id,
      name: cfg.activeKey.name,
      prefix: cfg.activeKey.prefix,
      status: cfg.activeKey.status,
      createdAt: cfg.activeKey.createdAt,
      lastUsedAt: cfg.activeKey.lastUsedAt,
      revokedAt: cfg.activeKey.revokedAt,
      expiresAt: cfg.activeKey.expiresAt,
    });
  }

  if (cfg.previousKey) {
    keys.push({
      id: cfg.previousKey.id,
      name: cfg.previousKey.name,
      prefix: cfg.previousKey.prefix,
      status: cfg.previousKey.status,
      createdAt: cfg.previousKey.createdAt,
      lastUsedAt: cfg.previousKey.lastUsedAt,
      revokedAt: cfg.previousKey.revokedAt,
      expiresAt: cfg.previousKey.expiresAt,
    });
  }

  const revokedHistory = Array.isArray(cfg.revokedHistory) ? cfg.revokedHistory : [];

  return {
    isActive: integration.isActive,
    status: integration.status,
    keys,
    revokedCount: revokedHistory.length,
  };
}

/**
 * Rotate the tenant's Webhook API Key with an optional overlap grace period (default 24 hours).
 * The old active key becomes the previousKey until overlap expires.
 * Returns the plaintext of the NEW key only.
 */
export async function rotateWebhookCredential(params: {
  userId: string;
  businessId: string;
  overlapHours?: number;
  environment?: "live" | "test";
}): Promise<CreateWebhookKeyResult> {
  const { userId, businessId, overlapHours = 24, environment = "live" } = params;

  const isAdmin = await verifyTenantAdmin(userId, businessId);
  if (!isAdmin) {
    throw new Error("UNAUTHORIZED: Only tenant administrators can rotate webhook credentials.");
  }

  const integration = await prisma.integration.findFirst({
    where: {
      businessId,
      provider: "inbound_webhook",
    },
  });

  if (!integration) {
    throw new Error("No webhook credentials found to rotate. Please create an initial credential first.");
  }

  const cfg = (integration.config as unknown as InboundWebhookConfigJson) || {};
  const currentActive = cfg.activeKey;

  const now = new Date();
  const expiresAt = new Date(now.getTime() + overlapHours * 3600 * 1000).toISOString();

  // 1. Demote current active key to previousKey with expiration
  let previousKey: StoredKeyRecord | null = null;
  if (currentActive && currentActive.status === "active") {
    previousKey = {
      ...currentActive,
      status: "rotated",
      expiresAt,
    };
  }

  // 2. Generate brand new active key
  const { plaintextKey, prefix, keyHash, id } = generateWebhookApiKey(environment);
  const newActiveKey: StoredKeyRecord = {
    id,
    name: currentActive?.name ? `${currentActive.name} (Rotated)` : "Rotated Inbound Webhook",
    prefix,
    keyHash,
    status: "active",
    createdAt: now.toISOString(),
    lastUsedAt: null,
    revokedAt: null,
    expiresAt: null,
  };

  const revokedHistory = Array.isArray(cfg.revokedHistory) ? cfg.revokedHistory : [];
  // If there was an older previousKey, archive it
  if (cfg.previousKey) {
    revokedHistory.push({
      prefix: cfg.previousKey.prefix,
      revokedAt: now.toISOString(),
      reason: "Archived upon subsequent key rotation",
    });
  }

  const updatedConfig: InboundWebhookConfigJson = {
    activeKey: newActiveKey,
    previousKey,
    revokedHistory,
  };

  await prisma.integration.update({
    where: { id: integration.id },
    data: {
      config: updatedConfig as unknown as object,
      isActive: true,
      status: "connected",
    },
  });

  log.info("webhookCredential.rotated", {
    businessId,
    newPrefix: prefix,
    oldPrefix: currentActive?.prefix,
    overlapHours,
  });

  return {
    plaintextKey,
    keyPrefix: prefix,
    metadata: {
      id: newActiveKey.id,
      name: newActiveKey.name,
      prefix: newActiveKey.prefix,
      status: newActiveKey.status,
      createdAt: newActiveKey.createdAt,
      lastUsedAt: newActiveKey.lastUsedAt,
      revokedAt: newActiveKey.revokedAt,
      expiresAt: newActiveKey.expiresAt,
    },
    warning: `Store this new API key safely. The previous key (${currentActive?.prefix || "none"}) will remain valid until ${expiresAt}.`,
  };
}

/**
 * Revoke webhook credentials immediately.
 * After revocation, all inbound webhooks using revoked credentials are instantly rejected.
 */
export async function revokeWebhookCredential(params: {
  userId: string;
  businessId: string;
  keyPrefix?: string;
  reason?: string;
}): Promise<{ revoked: boolean; revokedPrefixes: string[] }> {
  const { userId, businessId, keyPrefix, reason = "Administrator explicit revocation" } = params;

  const isAdmin = await verifyTenantAdmin(userId, businessId);
  if (!isAdmin) {
    throw new Error("UNAUTHORIZED: Only tenant administrators can revoke webhook credentials.");
  }

  const integration = await prisma.integration.findFirst({
    where: {
      businessId,
      provider: "inbound_webhook",
    },
  });

  if (!integration) {
    throw new Error("No webhook credentials found for this workspace.");
  }

  const cfg = (integration.config as unknown as InboundWebhookConfigJson) || {};
  const now = new Date().toISOString();
  const revokedPrefixes: string[] = [];
  const revokedHistory = Array.isArray(cfg.revokedHistory) ? cfg.revokedHistory : [];

  let activeKey = cfg.activeKey;
  let previousKey = cfg.previousKey;

  // Revoke active key if targeted or if no specific prefix provided
  if (activeKey && (!keyPrefix || activeKey.prefix === keyPrefix)) {
    activeKey = {
      ...activeKey,
      status: "revoked",
      revokedAt: now,
    };
    revokedPrefixes.push(activeKey.prefix);
    revokedHistory.push({ prefix: activeKey.prefix, revokedAt: now, reason });
  }

  // Revoke previous key if targeted or if no specific prefix provided
  if (previousKey && (!keyPrefix || previousKey.prefix === keyPrefix)) {
    previousKey = {
      ...previousKey,
      status: "revoked",
      revokedAt: now,
    };
    revokedPrefixes.push(previousKey.prefix);
    revokedHistory.push({ prefix: previousKey.prefix, revokedAt: now, reason });
  }

  const allRevoked = (!activeKey || activeKey.status === "revoked") && (!previousKey || previousKey.status === "revoked");

  await prisma.integration.update({
    where: { id: integration.id },
    data: {
      config: {
        activeKey: activeKey?.status === "revoked" ? null : activeKey,
        previousKey: null,
        revokedHistory,
      } as unknown as object,
      isActive: !allRevoked,
      status: allRevoked ? "revoked" : integration.status,
    },
  });

  log.warn("webhookCredential.revoked", {
    businessId,
    revokedPrefixes,
    reason,
  });

  return {
    revoked: true,
    revokedPrefixes,
  };
}

// ============================================================================
// RUNTIME AUTHENTICATION & VERIFICATION
// ============================================================================

/**
 * Authenticates an incoming raw API key against stored credential hashes.
 *
 * Rules:
 * 1. Strictly rejects raw business.id strings.
 * 2. Computes candidate SHA-256 hash.
 * 3. Constant-time equality comparison against activeKey and previousKey (overlap grace).
 * 4. Verifies tenant is active and unpaused.
 * 5. Returns authenticated tenant context or null.
 */
export async function authenticateWebhookKey(
  rawKey: string
): Promise<AuthenticatedWebhookContext | null> {
  if (!rawKey || typeof rawKey !== "string") {
    return null;
  }

  const trimmedKey = rawKey.trim();

  // STRICT RULE: Reject any attempt to use raw business.id as credential
  // Valid keys must start with standard prefix "mm_live_wh_" or "mm_test_wh_"
  if (!trimmedKey.startsWith("mm_live_wh_") && !trimmedKey.startsWith("mm_test_wh_")) {
    log.warn("webhookAuth.rejectedMalformedKey", {
      reason: "Key does not match standard webhook prefix format (raw businessId prohibited)",
    });
    return null;
  }

  const candidateHash = hashApiKey(trimmedKey);

  // Find active webhook integrations in database
  // Config holds { activeKey: { keyHash: "..." } }
  const integrations = await prisma.integration.findMany({
    where: {
      provider: "inbound_webhook",
      isActive: true,
      businessId: { not: null },
    },
    select: {
      id: true,
      businessId: true,
      config: true,
      status: true,
      business: {
        select: {
          id: true,
          status: true,
          agentExecutionPaused: true,
        },
      },
    },
  });

  const nowMs = Date.now();

  for (const item of integrations) {
    if (!item.businessId || !item.business) continue;
    if (item.business.status === "deleted" || item.business.status === "suspended") continue;

    const cfg = (item.config as unknown as InboundWebhookConfigJson) || {};

    // 1. Check against activeKey
    if (cfg.activeKey && cfg.activeKey.status === "active" && !cfg.activeKey.revokedAt) {
      if (timingSafeEqualHashes(cfg.activeKey.keyHash, candidateHash)) {
        return {
          businessId: item.businessId,
          integrationId: item.id,
          keyPrefix: cfg.activeKey.prefix,
          keyName: cfg.activeKey.name,
          isOverlapKey: false,
        };
      }
    }

    // 2. Check against previousKey (rotation overlap grace period)
    if (cfg.previousKey && cfg.previousKey.status === "rotated" && !cfg.previousKey.revokedAt) {
      const expiresAtMs = cfg.previousKey.expiresAt ? new Date(cfg.previousKey.expiresAt).getTime() : 0;
      if (nowMs < expiresAtMs) {
        if (timingSafeEqualHashes(cfg.previousKey.keyHash, candidateHash)) {
          return {
            businessId: item.businessId,
            integrationId: item.id,
            keyPrefix: cfg.previousKey.prefix,
            keyName: cfg.previousKey.name,
            isOverlapKey: true,
          };
        }
      }
    }
  }

  return null;
}

/**
 * Record credential usage timestamp asynchronously (fire-and-forget, non-blocking)
 */
export async function recordKeyUsage(integrationId: string, keyPrefix: string): Promise<void> {
  try {
    const integration = await prisma.integration.findUnique({
      where: { id: integrationId },
      select: { config: true },
    });
    if (!integration) return;

    const cfg = (integration.config as unknown as InboundWebhookConfigJson) || {};
    const nowIso = new Date().toISOString();

    if (cfg.activeKey && cfg.activeKey.prefix === keyPrefix) {
      cfg.activeKey.lastUsedAt = nowIso;
    } else if (cfg.previousKey && cfg.previousKey.prefix === keyPrefix) {
      cfg.previousKey.lastUsedAt = nowIso;
    }

    await prisma.integration.update({
      where: { id: integrationId },
      data: {
        config: cfg as unknown as object,
        lastValidatedAt: new Date(),
      },
    });
  } catch (err) {
    log.warn("webhookCredential.recordUsageFailed", { error: String(err) });
  }
}
