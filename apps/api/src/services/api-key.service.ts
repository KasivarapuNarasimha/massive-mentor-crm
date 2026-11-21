import crypto from "node:crypto";
import { prisma } from "../lib/prisma.js";

export const API_SCOPES = [
  "ai.lead.score",
  "ai.lead.qualify",
  "ai.generate",
  "automation.trigger",
  "automation.read",
  "webhook.manage",
  "usage.read",
] as const;

export type ApiScope = (typeof API_SCOPES)[number];

export function hashApiKey(plaintextKey: string): string {
  return crypto.createHash("sha256").update(plaintextKey.trim()).digest("hex");
}

export function generateSecureKey(): { rawKey: string; keyPrefix: string; keyHash: string } {
  // Generate high-entropy 24 random bytes in base64url format
  const entropy = crypto.randomBytes(24).toString("base64url");
  const rawKey = `mm_live_${entropy}`;
  const keyPrefix = `${rawKey.slice(0, 14)}...${rawKey.slice(-4)}`;
  const keyHash = hashApiKey(rawKey);
  return { rawKey, keyPrefix, keyHash };
}

export interface CreateApiKeyInput {
  businessId: string;
  name: string;
  scopes?: string[];
  ipRestrictions?: string[];
  expiresAt?: Date | null;
  createdByUserId?: string | null;
}

export async function createApiKey(input: CreateApiKeyInput) {
  const { rawKey, keyPrefix, keyHash } = generateSecureKey();
  const validScopes = (input.scopes || ["ai.lead.score", "ai.generate"]).filter((s) =>
    (API_SCOPES as readonly string[]).includes(s)
  );

  const apiKey = await prisma.apiKey.create({
    data: {
      businessId: input.businessId,
      name: input.name.trim() || "Default API Key",
      keyPrefix,
      keyHash,
      scopes: validScopes.length > 0 ? validScopes : ["ai.lead.score", "ai.generate"],
      ipRestrictions: (input.ipRestrictions || []).map((ip) => ip.trim()).filter(Boolean),
      expiresAt: input.expiresAt || null,
      createdByUserId: input.createdByUserId || null,
      status: "active",
    },
    select: {
      id: true,
      businessId: true,
      name: true,
      keyPrefix: true,
      scopes: true,
      status: true,
      ipRestrictions: true,
      expiresAt: true,
      lastUsedAt: true,
      createdAt: true,
    },
  });

  return {
    apiKey,
    rawKey, // NOTE: Returned ONLY ONCE to client
  };
}

export async function listApiKeys(businessId: string) {
  return prisma.apiKey.findMany({
    where: { businessId },
    select: {
      id: true,
      name: true,
      keyPrefix: true,
      scopes: true,
      status: true,
      ipRestrictions: true,
      expiresAt: true,
      lastUsedAt: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function revokeApiKey(businessId: string, apiKeyId: string) {
  const existing = await prisma.apiKey.findFirst({
    where: { id: apiKeyId, businessId },
  });
  if (!existing) {
    throw new Error("API key not found");
  }

  return prisma.apiKey.update({
    where: { id: apiKeyId },
    data: { status: "revoked" },
    select: {
      id: true,
      status: true,
      updatedAt: true,
    },
  });
}

export async function rotateApiKey(businessId: string, apiKeyId: string) {
  const existing = await prisma.apiKey.findFirst({
    where: { id: apiKeyId, businessId },
  });
  if (!existing) {
    throw new Error("API key not found");
  }

  const { rawKey, keyPrefix, keyHash } = generateSecureKey();

  const updated = await prisma.apiKey.update({
    where: { id: apiKeyId },
    data: {
      keyPrefix,
      keyHash,
      status: "active",
      lastUsedAt: null,
    },
    select: {
      id: true,
      name: true,
      keyPrefix: true,
      scopes: true,
      status: true,
      expiresAt: true,
      updatedAt: true,
    },
  });

  return {
    apiKey: updated,
    rawKey,
  };
}

export async function authenticateKey(rawKey: string) {
  if (!rawKey || typeof rawKey !== "string") return null;
  const keyHash = hashApiKey(rawKey);

  const keyRecord = await prisma.apiKey.findUnique({
    where: { keyHash },
    include: {
      business: {
        select: {
          id: true,
          name: true,
          plan: true,
          status: true,
          planStatus: true,
          isLocked: true,
          settings: true,
        },
      },
    },
  });

  if (!keyRecord) return null;
  if (keyRecord.status !== "active") return null;
  if (keyRecord.expiresAt && keyRecord.expiresAt.getTime() < Date.now()) {
    // Auto-mark expired in background
    prisma.apiKey.update({ where: { id: keyRecord.id }, data: { status: "expired" } }).catch(() => {});
    return null;
  }

  // Update lastUsedAt asynchronously
  prisma.apiKey.update({ where: { id: keyRecord.id }, data: { lastUsedAt: new Date() } }).catch(() => {});

  return keyRecord;
}
