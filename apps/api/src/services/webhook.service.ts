import crypto from "node:crypto";
import net from "node:net";
import dns from "node:dns/promises";
import { prisma } from "../lib/prisma.js";

export const WEBHOOK_EVENTS = [
  "lead.created",
  "lead.updated",
  "ai.lead.scored",
  "ai.lead.qualified",
  "automation.started",
  "automation.completed",
  "automation.failed",
] as const;

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export function generateWebhookSecret(): string {
  return `whsec_${crypto.randomBytes(24).toString("hex")}`;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  if (!ip) return true;
  const normalized = ip.startsWith("::ffff:") ? ip.slice(7) : ip;

  if (normalized === "127.0.0.1" || normalized === "::1" || normalized === "0.0.0.0" || normalized === "localhost") {
    return true;
  }

  if (net.isIPv4(normalized)) {
    const parts = normalized.split(".").map(Number);
    const [b0, b1] = parts;
    if (b0 === 127) return true; // Loopback
    if (b0 === 10) return true;  // 10.0.0.0/8
    if (b0 === 172 && b1 >= 16 && b1 <= 31) return true; // 172.16.0.0/12
    if (b0 === 192 && b1 === 168) return true; // 192.168.0.0/16
    if (b0 === 169 && b1 === 254) return true; // Link-local / Cloud metadata (169.254.169.254)
    if (b0 === 0) return true;
    if (b0 === 100 && b1 >= 64 && b1 <= 127) return true; // CGNAT
  }

  if (net.isIPv6(normalized)) {
    const lower = normalized.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80")) return true;
  }

  return false;
}

export async function validateWebhookUrl(urlStr: string, isProduction = process.env.NODE_ENV === "production"): Promise<void> {
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch (err: any) {
    throw new Error(`Invalid webhook URL: ${err.message}`);
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Webhook URL must use HTTP or HTTPS protocol.");
  }

  if (isProduction && parsed.protocol !== "https:") {
    throw new Error("Production webhook destinations must use HTTPS.");
  }

  const hostname = parsed.hostname.toLowerCase();

  // Block localhost and plain loopback/local domains
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname === "0.0.0.0"
  ) {
    throw new Error(`Webhook destination '${hostname}' is an internal/loopback address and is not permitted.`);
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error(`Webhook destination IP '${hostname}' is a private or reserved network address and is not permitted.`);
    }
  } else {
    try {
      const records = await dns.lookup(hostname, { all: true });
      for (const record of records) {
        if (isPrivateOrReservedIp(record.address)) {
          throw new Error(`Webhook destination '${hostname}' resolves to private/internal IP '${record.address}' and is not permitted.`);
        }
      }
    } catch (err: any) {
      if (err.message && err.message.includes("private/internal IP")) throw err;
      throw new Error(`Webhook destination hostname '${hostname}' could not be resolved via DNS.`);
    }
  }
}

export function computeWebhookSignature(payloadString: string, secret: string, timestamp: number): string {
  const hmac = crypto.createHmac("sha256", secret);
  hmac.update(`${timestamp}.${payloadString}`);
  return `t=${timestamp},v1=${hmac.digest("hex")}`;
}

export function verifyWebhookSignature(
  payloadString: string,
  signatureHeader: string,
  secret: string,
  toleranceSeconds = 300
): { valid: boolean; reason?: string } {
  if (!signatureHeader) return { valid: false, reason: "Missing signature header" };

  const parts = signatureHeader.split(",");
  let timestampStr: string | null = null;
  let signatureHex: string | null = null;

  for (const part of parts) {
    const [k, v] = part.split("=");
    if (k === "t") timestampStr = v;
    if (k === "v1") signatureHex = v;
  }

  if (!timestampStr || !signatureHex) {
    return { valid: false, reason: "Malformed signature header format" };
  }

  const timestamp = Number(timestampStr);
  if (isNaN(timestamp)) {
    return { valid: false, reason: "Invalid timestamp in signature" };
  }

  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - timestamp) > toleranceSeconds) {
    return { valid: false, reason: "Signature timestamp expired (possible replay attack)" };
  }

  const expectedHmac = crypto.createHmac("sha256", secret).update(`${timestamp}.${payloadString}`).digest("hex");

  try {
    const a = Buffer.from(signatureHex, "utf8");
    const b = Buffer.from(expectedHmac, "utf8");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { valid: false, reason: "Signature mismatch" };
    }
  } catch {
    return { valid: false, reason: "Cryptographic comparison failure" };
  }

  return { valid: true };
}

export interface CreateEndpointInput {
  businessId: string;
  url: string;
  events?: string[];
  description?: string;
  skipDnsValidation?: boolean;
}

export async function createWebhookEndpoint(input: CreateEndpointInput) {
  // Validate URL format & enforce SSRF protection unless explicitly mock-testing
  if (!input.skipDnsValidation) {
    await validateWebhookUrl(input.url);
  }

  const secret = generateWebhookSecret();
  const validEvents = (input.events || ["lead.created", "ai.lead.scored"]).filter((e) =>
    (WEBHOOK_EVENTS as readonly string[]).includes(e) || e === "*"
  );

  return prisma.webhookEndpoint.create({
    data: {
      businessId: input.businessId,
      url: input.url.trim(),
      secret,
      events: validEvents.length > 0 ? validEvents : ["*"],
      description: input.description?.trim() || null,
      isActive: true,
    },
    select: {
      id: true,
      url: true,
      secret: true,
      events: true,
      isActive: true,
      description: true,
      createdAt: true,
    },
  });
}

export async function rotateWebhookSecret(businessId: string, endpointId: string) {
  const existing = await prisma.webhookEndpoint.findFirst({
    where: { id: endpointId, businessId },
  });
  if (!existing) {
    throw new Error("Webhook endpoint not found");
  }

  const newSecret = generateWebhookSecret();
  return prisma.webhookEndpoint.update({
    where: { id: endpointId },
    data: { secret: newSecret },
    select: {
      id: true,
      url: true,
      secret: true,
      updatedAt: true,
    },
  });
}

export async function listWebhookEndpoints(businessId: string) {
  return prisma.webhookEndpoint.findMany({
    where: { businessId },
    select: {
      id: true,
      url: true,
      secret: true,
      events: true,
      isActive: true,
      failureCount: true,
      description: true,
      createdAt: true,
      updatedAt: true,
      _count: {
        select: { deliveries: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function deleteWebhookEndpoint(businessId: string, endpointId: string) {
  const existing = await prisma.webhookEndpoint.findFirst({
    where: { id: endpointId, businessId },
  });
  if (!existing) {
    throw new Error("Webhook endpoint not found");
  }

  return prisma.webhookEndpoint.delete({
    where: { id: endpointId },
  });
}

export async function listWebhookDeliveries(businessId: string, endpointId?: string, limit = 50) {
  return prisma.webhookDelivery.findMany({
    where: {
      businessId,
      ...(endpointId ? { endpointId } : {}),
    },
    take: limit,
    orderBy: { createdAt: "desc" },
  });
}

export async function dispatchWebhookEvent(
  businessId: string,
  event: WebhookEvent | string,
  payload: Record<string, unknown>
): Promise<number> {
  const endpoints = await prisma.webhookEndpoint.findMany({
    where: {
      businessId,
      isActive: true,
    },
  });

  const matchingEndpoints = endpoints.filter(
    (ep) => ep.events.includes("*") || ep.events.includes(event)
  );

  if (matchingEndpoints.length === 0) return 0;

  const timestamp = Math.floor(Date.now() / 1000);
  const payloadString = JSON.stringify(payload);

  for (const ep of matchingEndpoints) {
    const signature = computeWebhookSignature(payloadString, ep.secret, timestamp);
    const startTime = Date.now();

    // Fire dispatch asynchronously
    (async () => {
      let statusCode: number | null = null;
      let responseBody: string | null = null;
      let status: "success" | "failed" = "failed";
      let errorMsg: string | null = null;

      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);

        const res = await fetch(ep.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "User-Agent": "MassiveMentor-Webhooks/1.0",
            "X-MM-Event": event,
            "X-MM-Timestamp": timestamp.toString(),
            "X-MM-Signature": signature,
          },
          body: payloadString,
          signal: controller.signal,
        });

        clearTimeout(timeout);
        statusCode = res.status;
        const text = await res.text();
        responseBody = text.slice(0, 1000); // capped

        if (res.ok) {
          status = "success";
        } else {
          status = "failed";
          errorMsg = `HTTP ${res.status}`;
        }
      } catch (err: any) {
        status = "failed";
        errorMsg = err.message || "Network request failed";
      } finally {
        const durationMs = Date.now() - startTime;

        await prisma.webhookDelivery.create({
          data: {
            endpointId: ep.id,
            businessId,
            event,
            payload: payload as any,
            statusCode,
            responseBody,
            durationMs,
            status,
            error: errorMsg,
          },
        }).catch(() => {});

        if (status === "failed") {
          await prisma.webhookEndpoint.update({
            where: { id: ep.id },
            data: { failureCount: { increment: 1 } },
          }).catch(() => {});
        }
      }
    })();
  }

  return matchingEndpoints.length;
}

export async function pingTestWebhookEndpoint(businessId: string, endpointId: string) {
  const ep = await prisma.webhookEndpoint.findFirst({
    where: { id: endpointId, businessId },
  });
  if (!ep) throw new Error("Endpoint not found");

  const timestamp = Math.floor(Date.now() / 1000);
  const testPayload = {
    event: "webhook.test_ping",
    timestamp: new Date().toISOString(),
    message: "Test ping from Massive Mentor AI Automation Platform",
    businessId,
    endpointId,
  };
  const payloadString = JSON.stringify(testPayload);
  const signature = computeWebhookSignature(payloadString, ep.secret, timestamp);
  const startTime = Date.now();

  let statusCode: number | null = null;
  let responseBody: string | null = null;
  let status: "success" | "failed" = "failed";
  let errorMsg: string | null = null;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const res = await fetch(ep.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "MassiveMentor-Webhooks/1.0",
        "X-MM-Event": "webhook.test_ping",
        "X-MM-Timestamp": timestamp.toString(),
        "X-MM-Signature": signature,
      },
      body: payloadString,
      signal: controller.signal,
    });

    clearTimeout(timeout);
    statusCode = res.status;
    const text = await res.text();
    responseBody = text.slice(0, 1000);

    if (res.ok) {
      status = "success";
    } else {
      status = "failed";
      errorMsg = `Endpoint returned HTTP status ${res.status}`;
    }
  } catch (err: any) {
    status = "failed";
    errorMsg = err.name === "AbortError" ? "Connection timed out after 8s" : err.message;
  }

  const durationMs = Date.now() - startTime;

  await prisma.webhookDelivery.create({
    data: {
      endpointId: ep.id,
      businessId,
      event: "webhook.test_ping",
      payload: testPayload as any,
      statusCode,
      responseBody,
      durationMs,
      status,
      error: errorMsg,
    },
  }).catch(() => {});

  return {
    success: status === "success",
    statusCode,
    durationMs,
    responseBody,
    error: errorMsg,
  };
}
