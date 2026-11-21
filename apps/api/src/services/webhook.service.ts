import crypto from "node:crypto";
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

export function computeWebhookSignature(payloadString: string, secret: string, timestamp: number): string {
  const hmac = crypto.createHmac("sha256", secret);
  hmac.update(`${timestamp}.${payloadString}`);
  return `t=${timestamp},v1=${hmac.digest("hex")}`;
}

export interface CreateEndpointInput {
  businessId: string;
  url: string;
  events?: string[];
  description?: string;
}

export async function createWebhookEndpoint(input: CreateEndpointInput) {
  // Validate URL format
  try {
    const parsed = new URL(input.url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("Webhook URL must use HTTP or HTTPS protocol");
    }
  } catch (err: any) {
    throw new Error(`Invalid webhook URL: ${err.message}`);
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
