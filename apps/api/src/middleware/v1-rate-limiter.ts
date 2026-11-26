import type { Response, NextFunction } from "express";
import { prisma } from "../lib/prisma.js";
import type { ApiKeyRequest } from "./api-key-auth.js";

interface RateLimitTier {
  perMinute: number;
  perDay: number;
}

const TIER_LIMITS: Record<string, RateLimitTier> = {
  free: { perMinute: 30, perDay: 300 },
  trial: { perMinute: 30, perDay: 300 },
  starter: { perMinute: 60, perDay: 1500 },
  professional: { perMinute: 150, perDay: 10000 },
  enterprise: { perMinute: 500, perDay: 50000 },
};

interface RateBucket {
  minuteCount: number;
  minuteResetAt: number;
  dayCount: number;
  dayResetAt: number;
}

const buckets = new Map<string, RateBucket>();

function getRateLimits(plan?: string | null): RateLimitTier {
  const normalized = (plan || "free").toLowerCase();
  return TIER_LIMITS[normalized] || TIER_LIMITS.free;
}

export function v1RateLimiter(req: ApiKeyRequest, res: Response, next: NextFunction): void {
  const businessId = req.businessId || "anonymous";
  const now = Date.now();
  const limits = getRateLimits(req.business?.plan);

  let bucket = buckets.get(businessId);
  if (!bucket) {
    bucket = {
      minuteCount: 0,
      minuteResetAt: now + 60_000,
      dayCount: 0,
      dayResetAt: now + 86_400_000,
    };
    buckets.set(businessId, bucket);
  }

  // Reset minute window if expired
  if (now > bucket.minuteResetAt) {
    bucket.minuteCount = 0;
    bucket.minuteResetAt = now + 60_000;
  }

  // Reset day window if expired
  if (now > bucket.dayResetAt) {
    bucket.dayCount = 0;
    bucket.dayResetAt = now + 86_400_000;
  }

  bucket.minuteCount++;
  bucket.dayCount++;

  const remainingMinute = Math.max(0, limits.perMinute - bucket.minuteCount);
  const remainingDay = Math.max(0, limits.perDay - bucket.dayCount);

  // Standard rate limit headers
  res.setHeader("X-RateLimit-Limit-Minute", limits.perMinute.toString());
  res.setHeader("X-RateLimit-Remaining-Minute", remainingMinute.toString());
  res.setHeader("X-RateLimit-Limit-Day", limits.perDay.toString());
  res.setHeader("X-RateLimit-Remaining-Day", remainingDay.toString());
  res.setHeader("X-RateLimit-Reset", Math.ceil(bucket.minuteResetAt / 1000).toString());

  // Check rate limit violations
  if (bucket.minuteCount > limits.perMinute) {
    const retryAfter = Math.ceil((bucket.minuteResetAt - now) / 1000);
    res.setHeader("Retry-After", retryAfter.toString());
    res.status(429).json({
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        message: `Too many requests per minute. Your tier allows ${limits.perMinute} requests/minute. Retry after ${retryAfter}s.`,
        status: 429,
        retryAfter,
      },
    });
    return;
  }

  if (bucket.dayCount > limits.perDay) {
    const retryAfter = Math.ceil((bucket.dayResetAt - now) / 1000);
    res.setHeader("Retry-After", retryAfter.toString());
    res.status(429).json({
      error: {
        code: "DAILY_QUOTA_EXCEEDED",
        message: `Daily request quota exceeded. Your tier allows ${limits.perDay} requests/day. Contact support to upgrade.`,
        status: 429,
        retryAfter,
      },
    });
    return;
  }

  // Request duration and logging tracking
  const startTime = Date.now();
  res.on("finish", () => {
    const durationMs = Date.now() - startTime;
    if (req.businessId) {
      prisma.apiUsageLog
        .create({
          data: {
            businessId: req.businessId,
            apiKeyId: req.apiKey?.id || null,
            endpoint: req.originalUrl || req.path,
            method: req.method,
            statusCode: res.statusCode,
            durationMs,
            tokensUsed: (res.locals && res.locals.tokensUsed) ? Number(res.locals.tokensUsed) : 0,
            ip: (req.ip || req.socket.remoteAddress || "").slice(0, 45),
            userAgent: (req.headers["user-agent"] || "").slice(0, 255),
          },
        })
        .catch(() => {});
    }
  });

  next();
}
