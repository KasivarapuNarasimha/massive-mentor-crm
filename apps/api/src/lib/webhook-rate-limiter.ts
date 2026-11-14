/**
 * Distributed Inbound Webhook Rate Limiter
 *
 * Backed by PostgreSQL `rate_limit_buckets` table for atomic, multi-instance
 * rate limiting across PM2 cluster instances and surviving service restarts.
 *
 * Requirements Met:
 * - Tenant and credential-scoped buckets.
 * - Atomic SQL upsert and increment.
 * - Retry-After calculation.
 * - Fail-safe clamped fallback (prevents accidental unlimited access on DB failure).
 */

import { prisma } from "./prisma.js";
import { log } from "./logger.js";

const TABLE = "rate_limit_buckets";
let tableEnsured = false;

async function ensureBucketTable(): Promise<void> {
  if (tableEnsured) return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS ${TABLE} (
        key TEXT PRIMARY KEY,
        total_hits INTEGER NOT NULL DEFAULT 0,
        reset_time TIMESTAMPTZ NOT NULL
      )
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS ${TABLE}_reset_idx ON ${TABLE} (reset_time)
    `);
    tableEnsured = true;
  } catch (err) {
    log.warn("webhookRateLimiter.ensureTableFailed", { error: String(err) });
  }
}

export interface WebhookRateLimitResult {
  allowed: boolean;
  totalHits: number;
  limit: number;
  resetTime: Date;
  retryAfterSeconds: number;
  isFallback: boolean;
}

// Emergency in-memory fallback store if database is unreachable
// Rule: NEVER allow accidental unlimited access
const emergencyFallbackMap = new Map<string, { count: number; windowStart: number }>();
const FALLBACK_MAX_REQUESTS = 10; // Stricter cap during DB degradation

export async function checkWebhookRateLimit(params: {
  businessId: string;
  keyPrefix: string;
  limit?: number; // Default 60 requests per window
  windowMs?: number; // Default 60,000 ms (1 minute)
}): Promise<WebhookRateLimitResult> {
  const { businessId, keyPrefix, limit = 60, windowMs = 60 * 1000 } = params;
  const bucketKey = `wh_limit:${businessId}:${keyPrefix}`;
  const now = Date.now();
  const resetAt = new Date(now + windowMs);

  try {
    await ensureBucketTable();

    // Atomic SQL Upsert & Increment
    const rows = await prisma.$queryRawUnsafe<
      Array<{ total_hits: number; reset_time: Date }>
    >(
      `
      INSERT INTO ${TABLE} (key, total_hits, reset_time)
      VALUES ($1, 1, $2)
      ON CONFLICT (key) DO UPDATE SET
        total_hits = CASE
          WHEN ${TABLE}.reset_time <= NOW() THEN 1
          ELSE ${TABLE}.total_hits + 1
        END,
        reset_time = CASE
          WHEN ${TABLE}.reset_time <= NOW() THEN EXCLUDED.reset_time
          ELSE ${TABLE}.reset_time
        END
      RETURNING total_hits, reset_time
      `,
      bucketKey,
      resetAt
    );

    const row = rows[0];
    const totalHits = Number(row?.total_hits ?? 1);
    const effectiveReset = row?.reset_time ? new Date(row.reset_time) : resetAt;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((effectiveReset.getTime() - now) / 1000)
    );

    const allowed = totalHits <= limit;

    return {
      allowed,
      totalHits,
      limit,
      resetTime: effectiveReset,
      retryAfterSeconds,
      isFallback: false,
    };
  } catch (err) {
    // FAIL-SAFE FALLBACK: Clamped in-memory limiter to avoid unlimited access
    log.error("webhookRateLimiter.databaseErrorUsingFallback", {
      bucketKey,
      error: String(err),
    });

    const fallback = emergencyFallbackMap.get(bucketKey) || {
      count: 0,
      windowStart: now,
    };

    if (now - fallback.windowStart > windowMs) {
      fallback.windowStart = now;
      fallback.count = 1;
    } else {
      fallback.count++;
    }
    emergencyFallbackMap.set(bucketKey, fallback);

    const allowed = fallback.count <= FALLBACK_MAX_REQUESTS;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((fallback.windowStart + windowMs - now) / 1000)
    );

    return {
      allowed,
      totalHits: fallback.count,
      limit: FALLBACK_MAX_REQUESTS,
      resetTime: new Date(fallback.windowStart + windowMs),
      retryAfterSeconds,
      isFallback: true,
    };
  }
}
