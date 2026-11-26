import crypto from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { Prisma } from "@prisma/client";

export const DEFAULT_INTEGRATION_MONTHLY_PRICE = 599; // ₹599 per month per integration
export const GST_RATE = 0.18; // 18% GST
export const INTEGRATION_GRACE_PERIOD_DAYS = 3;
export const INTEGRATION_GRACE_PERIOD_MS = INTEGRATION_GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000;

export interface PricingBreakdown extends Record<string, unknown> {
  monthlyPrice: number;
  subtotal: number;
  gst: number;
  amount: number;
  monthlyPricePaise: number;
  gstPaise: number;
  totalPaise: number;
  currency: string;
}

/**
 * Calculates pricing and GST with exact integer paise precision.
 * Base: ₹599 (59,900 paise) + 18% GST (10,782 paise) = ₹706.82 (70,682 paise).
 */
export function calculatePricing(monthlyPrice: number = DEFAULT_INTEGRATION_MONTHLY_PRICE): PricingBreakdown {
  const safeMonthly = Math.max(0, Math.floor(monthlyPrice));
  const monthlyPricePaise = safeMonthly * 100;
  const gstPaise = Math.round(monthlyPricePaise * GST_RATE);
  const totalPaise = monthlyPricePaise + gstPaise;

  return {
    monthlyPrice: safeMonthly,
    subtotal: safeMonthly,
    gst: Number((gstPaise / 100).toFixed(2)),
    amount: Number((totalPaise / 100).toFixed(2)),
    monthlyPricePaise,
    gstPaise,
    totalPaise,
    currency: "INR",
  };
}

/**
 * Fetches all integration subscriptions for a business workspace with an aggregated monthly summary.
 */
export async function getWorkspaceIntegrationSummary(businessId: string) {
  if (!businessId) throw new Error("businessId is required");

  const subscriptions = await prisma.integrationSubscription.findMany({
    where: { businessId },
    orderBy: { createdAt: "desc" },
  });

  const now = new Date();
  let activeCount = 0;
  let activeSubtotal = 0;

  const enriched = subscriptions.map((sub) => {
    let effectiveStatus = sub.status;
    if (sub.renewalDate && sub.renewalDate < now) {
      const timeSinceRenewal = now.getTime() - sub.renewalDate.getTime();
      if (sub.status === "cancelled") {
        effectiveStatus = "expired";
      } else if (timeSinceRenewal > INTEGRATION_GRACE_PERIOD_MS) {
        effectiveStatus = "expired";
      } else if (sub.status === "active") {
        effectiveStatus = "past_due";
      }
    }

    if (effectiveStatus === "active" || effectiveStatus === "past_due") {
      activeCount++;
      activeSubtotal += sub.monthlyPrice;
    }

    const pricing = calculatePricing(sub.monthlyPrice);
    const meta = sub.metadata as Record<string, any> | undefined;
    return {
      ...sub,
      status: effectiveStatus,
      pricing,
      recurring: meta?.recurring || null,
    };
  });

  const activeSubtotalPaise = Math.round(activeSubtotal * 100);
  const totalGstPaise = Math.round(activeSubtotalPaise * GST_RATE);
  const totalAmountPaise = activeSubtotalPaise + totalGstPaise;

  return {
    businessId,
    subscriptions: enriched,
    summary: {
      totalSubscriptions: enriched.length,
      activeCount,
      monthlySubtotal: activeSubtotal,
      monthlyGst: Number((totalGstPaise / 100).toFixed(2)),
      monthlyTotal: Number((totalAmountPaise / 100).toFixed(2)),
      currency: "INR",
    },
  };
}

/**
 * Initiates or retrieves an integration subscription order for a specific provider.
 * Enforces duplicate prevention and creates a genuine Razorpay order.
 */
export async function createSubscriptionOrder(
  opts: {
    businessId: string;
    provider: string;
    userId?: string;
    monthlyPrice?: number;
  },
  deps?: {
    createRazorpayOrder?: (params: {
      amount: number;
      currency: string;
      receipt: string;
      notes: Record<string, string>;
    }) => Promise<{ id: string }>;
  }
) {
  const { businessId, provider } = opts;
  if (!businessId) throw new Error("businessId is required");
  if (!provider) throw new Error("provider is required");

  const normalizedProvider = provider.trim().toLowerCase();
  const pricing = calculatePricing(opts.monthlyPrice ?? DEFAULT_INTEGRATION_MONTHLY_PRICE);

  // Check existing subscription
  const existing = await prisma.integrationSubscription.findUnique({
    where: {
      businessId_provider: {
        businessId,
        provider: normalizedProvider,
      },
    },
  });

  const now = new Date();

  // 1. Duplicate Prevention: Already active
  if (existing && existing.status === "active") {
    if (!existing.renewalDate || existing.renewalDate > now) {
      throw new Error(`Subscription for '${normalizedProvider}' is already active for this workspace.`);
    }
  }

  // 2. Safe Reactivation: Cancelled but paid period has not yet expired
  if (existing && existing.status === "cancelled" && existing.renewalDate && existing.renewalDate > now) {
    const reactivated = await prisma.integrationSubscription.update({
      where: { id: existing.id },
      data: {
        status: "active",
        autoRenew: true,
        cancelledAt: null,
      },
    });
    return {
      success: true,
      subscription: reactivated,
      reactivatedWithoutCharge: true,
      message: `Subscription reactivated. You are already covered until ${existing.renewalDate.toISOString().split("T")[0]}.`,
    };
  }

  // 3. Prepare order metadata
  const orderMetadata: Prisma.InputJsonValue = {
    pricing: pricing as unknown as Prisma.InputJsonObject,
    initiatedBy: opts.userId || null,
    initiatedAt: now.toISOString(),
  };

  let subscriptionRecord;

  if (existing) {
    // Reuse existing record (safe reactivation after expiration)
    subscriptionRecord = await prisma.integrationSubscription.update({
      where: { id: existing.id },
      data: {
        status: "pending",
        monthlyPrice: pricing.monthlyPrice,
        currency: pricing.currency,
        metadata: orderMetadata,
      },
    });
  } else {
    // Create new pending subscription
    subscriptionRecord = await prisma.integrationSubscription.create({
      data: {
        businessId,
        provider: normalizedProvider,
        status: "pending",
        monthlyPrice: pricing.monthlyPrice,
        currency: pricing.currency,
        metadata: orderMetadata,
      },
    });
  }

  // 4. Create genuine Razorpay order
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  let razorpayOrderId: string;

  if (deps?.createRazorpayOrder) {
    const res = await deps.createRazorpayOrder({
      amount: pricing.totalPaise,
      currency: pricing.currency,
      receipt: `addon_${subscriptionRecord.id.slice(0, 30)}`,
      notes: {
        businessId,
        provider: normalizedProvider,
        subscriptionId: subscriptionRecord.id,
        purpose: "integration_addon",
      },
    });
    razorpayOrderId = res.id;
  } else {
    if (!keyId || !keySecret) {
      throw new Error("Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.");
    }

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const orderRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: pricing.totalPaise,
        currency: pricing.currency,
        receipt: `addon_${subscriptionRecord.id.slice(0, 30)}`,
        notes: {
          businessId,
          provider: normalizedProvider,
          subscriptionId: subscriptionRecord.id,
          purpose: "integration_addon",
        },
      }),
    });

    const orderJson = (await orderRes.json()) as {
      id?: string;
      error?: { description?: string };
    };

    if (!orderRes.ok || !orderJson.id) {
      const desc = orderJson.error?.description || "";
      if (orderRes.status === 401 || desc.toLowerCase().includes("authentication failed")) {
        throw new Error(
          "Payment gateway authentication failed: Razorpay API credentials (KEY_ID / KEY_SECRET) are invalid or unauthorized. Please verify payment gateway configuration."
        );
      }
      throw new Error(desc || "Failed to create Razorpay order for integration add-on");
    }
    razorpayOrderId = orderJson.id;
  }

  return {
    success: true,
    subscription: subscriptionRecord,
    order: {
      orderId: razorpayOrderId,
      amount: pricing.amount,
      amountPaise: pricing.totalPaise,
      currency: pricing.currency,
      subtotal: pricing.subtotal,
      gst: pricing.gst,
      provider: normalizedProvider,
      keyId: keyId || "rzp_test_placeholder",
    },
  };
}

/**
 * Fetches captured payment details directly from Razorpay.
 */
async function fetchRazorpayCapturedPaise(razorpayPaymentId: string): Promise<number | null> {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) return null;

  const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
  try {
    const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}`, {
      headers: { Authorization: `Basic ${auth}` },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { status?: string; amount?: number };
    if (body.status === "captured" && typeof body.amount === "number") {
      return body.amount;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Verifies payment and activates the integration subscription.
 * Idempotent: replay requests with identical razorpayPaymentId return the existing activated state.
 * Requires genuine Razorpay order ID, payment ID, captured amount and HMAC signature.
 */
export async function verifyAndActivateSubscription(
  opts: {
    businessId: string;
    provider: string;
    razorpayPaymentId: string;
    razorpayOrderId: string;
    razorpaySignature: string;
    userId?: string;
  },
  deps?: {
    lookupCapturedPaise?: (razorpayPaymentId: string) => Promise<number | null>;
  }
) {
  const { businessId, provider, razorpayPaymentId, razorpayOrderId, razorpaySignature } = opts;
  if (!businessId) throw new Error("businessId is required");
  if (!provider) throw new Error("provider is required");
  if (!razorpayPaymentId) throw new Error("razorpayPaymentId is required");
  if (!razorpayOrderId) throw new Error("razorpayOrderId is required");
  if (!razorpaySignature) throw new Error("razorpaySignature is required");

  // Reject synthetic order IDs
  if (razorpayOrderId.startsWith("order_addon_")) {
    throw new Error("Synthetic order IDs are rejected. Only genuine Razorpay orders are permitted.");
  }

  const normalizedProvider = provider.trim().toLowerCase();

  // 1. Idempotency Check: Check if this payment ID was already processed
  const existingPayment = await prisma.billingPayment.findUnique({
    where: { razorpayPaymentId },
  });

  if (existingPayment) {
    if (existingPayment.businessId !== businessId) {
      throw new Error("Payment ID already used for another workspace.");
    }
    const existingSub = await prisma.integrationSubscription.findUnique({
      where: { businessId_provider: { businessId, provider: normalizedProvider } },
    });
    if (existingSub && existingSub.status === "active") {
      return {
        success: true,
        subscription: existingSub,
        payment: existingPayment,
        isIdempotentReplay: true,
      };
    }
  }

  // 2. Fetch target subscription
  const subscription = await prisma.integrationSubscription.findUnique({
    where: { businessId_provider: { businessId, provider: normalizedProvider } },
  });

  if (!subscription) {
    throw new Error(`No pending subscription found for '${normalizedProvider}' in this workspace.`);
  }

  const pricing = calculatePricing(subscription.monthlyPrice);

  // 3. Strict Razorpay HMAC Signature Verification
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) {
    throw new Error("Razorpay secret is not configured. Payment verification failed.");
  }

  const body = `${razorpayOrderId}|${razorpayPaymentId}`;
  const generated = crypto.createHmac("sha256", secret).update(body).digest("hex");
  let signatureValid = false;
  try {
    signatureValid = crypto.timingSafeEqual(Buffer.from(generated), Buffer.from(razorpaySignature));
  } catch {
    signatureValid = false;
  }

  if (!signatureValid) {
    throw new Error("Invalid payment signature verification failed.");
  }

  // 4. Verify captured amount from Razorpay
  const capturedPaise = deps?.lookupCapturedPaise
    ? await deps.lookupCapturedPaise(razorpayPaymentId)
    : await fetchRazorpayCapturedPaise(razorpayPaymentId);

  const expectedPaise = pricing.totalPaise; // 70,682 paise
  if (capturedPaise === null && !deps?.lookupCapturedPaise) {
    throw new Error("Could not verify captured payment with Razorpay. Payment may not be captured.");
  }
  if (capturedPaise !== null && capturedPaise !== expectedPaise) {
    throw new Error(
      `Payment amount mismatch: expected ${expectedPaise} paise, but received ${capturedPaise} paise.`
    );
  }

  const now = new Date();
  const renewalDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000); // 30-day billing window

  const updatedMetadata: Prisma.InputJsonValue = {
    ...((subscription.metadata as Record<string, unknown>) || {}),
    pricing: pricing as unknown as Prisma.InputJsonObject,
    lastPayment: {
      paymentId: razorpayPaymentId,
      orderId: razorpayOrderId,
      paidAt: now.toISOString(),
      amount: pricing.amount,
      gst: pricing.gst,
      amountPaise: pricing.totalPaise,
    },
  };

  // 5. Update Subscription to active
  const updatedSubscription = await prisma.integrationSubscription.update({
    where: { id: subscription.id },
    data: {
      status: "active",
      startDate: now,
      renewalDate,
      paymentId: razorpayPaymentId,
      autoRenew: true,
      cancelledAt: null,
      metadata: updatedMetadata,
    },
  });

  // 6. Create BillingPayment record with purpose: "integration_addon"
  let paymentRecord = null;
  try {
    paymentRecord = await prisma.billingPayment.create({
      data: {
        businessId,
        userId: opts.userId || null,
        amount: new Prisma.Decimal(pricing.amount),
        gst: new Prisma.Decimal(pricing.gst),
        currency: pricing.currency,
        razorpayPaymentId,
        razorpayOrderId,
        razorpaySignature,
        status: "paid",
        purpose: "integration_addon",
        billingCycle: "monthly",
        paidAt: now,
        metadata: {
          provider: normalizedProvider,
          integrationSubscriptionId: subscription.id,
          pricing: pricing as unknown as Prisma.InputJsonObject,
        },
      },
    });
  } catch (err: unknown) {
    paymentRecord = await prisma.billingPayment.findUnique({
      where: { razorpayPaymentId },
    });
  }

  // 7. Activate matching Integration record
  await prisma.integration.updateMany({
    where: { businessId, provider: normalizedProvider },
    data: { isActive: true },
  }).catch(() => {});

  // 8. Record SubscriptionEvent
  await prisma.subscriptionEvent.create({
    data: {
      businessId,
      actorUserId: opts.userId || null,
      action: "integration_activated",
      fromPlan: normalizedProvider,
      toPlan: "active",
      metadata: {
        provider: normalizedProvider,
        paymentId: razorpayPaymentId,
        orderId: razorpayOrderId,
        amount: pricing.amount,
        gst: pricing.gst,
        renewalDate: renewalDate.toISOString(),
      },
    },
  }).catch(() => {});

  return {
    success: true,
    subscription: updatedSubscription,
    payment: paymentRecord,
    isIdempotentReplay: false,
  };
}

/**
 * Cancels recurring renewal for an integration subscription.
 * Status becomes 'cancelled', but access is preserved until renewalDate.
 */
export async function cancelSubscription(
  opts: {
    businessId: string;
    provider: string;
    userId?: string;
  },
  deps?: {
    cancelGatewaySubscription?: (subscriptionId: string, cancelAtCycleEnd: boolean) => Promise<unknown>;
  }
) {
  const { businessId, provider } = opts;
  if (!businessId) throw new Error("businessId is required");
  if (!provider) throw new Error("provider is required");

  const normalizedProvider = provider.trim().toLowerCase();

  const subscription = await prisma.integrationSubscription.findUnique({
    where: { businessId_provider: { businessId, provider: normalizedProvider } },
  });

  if (!subscription) {
    throw new Error(`Subscription not found for '${normalizedProvider}'.`);
  }

  if (subscription.status === "cancelled" || subscription.status === "expired") {
    return {
      success: true,
      subscription,
      message: `Subscription is already ${subscription.status}.`,
    };
  }

  // Gateway Cancellation Safety: If an active Razorpay recurring mandate exists,
  // we must synchronize cancellation with Razorpay first.
  const meta = subscription.metadata as Record<string, any> | undefined;
  const rzpSubscriptionId = meta?.recurring?.razorpaySubscriptionId;

  if (rzpSubscriptionId) {
    try {
      if (deps?.cancelGatewaySubscription) {
        await deps.cancelGatewaySubscription(rzpSubscriptionId, true);
      } else {
        const { defaultRazorpayRecurringAdapter } = await import("./billing-recurring.service.js");
        await defaultRazorpayRecurringAdapter.cancelSubscription(rzpSubscriptionId, true);
      }
    } catch (err: unknown) {
      const msg = String((err as Error)?.message || "").toLowerCase();
      const isAlreadyCancelled =
        msg.includes("already cancelled") ||
        msg.includes("already_cancelled") ||
        msg.includes("cannot be cancelled") ||
        msg.includes("completed");
      if (!isAlreadyCancelled) {
        throw new Error(
          `Failed to cancel Razorpay recurring mandate (${rzpSubscriptionId}): ${
            (err as Error)?.message || "Gateway error"
          }`
        );
      }
    }
  }

  const now = new Date();
  const updated = await prisma.integrationSubscription.update({
    where: { id: subscription.id },
    data: {
      status: "cancelled",
      autoRenew: false,
      cancelledAt: now,
      metadata: {
        ...(meta || {}),
        recurring: meta?.recurring
          ? {
              ...(meta.recurring as Record<string, any>),
              autoRenew: false,
              mandateStatus: "cancelled",
              cancelledAt: now.toISOString(),
            }
          : undefined,
      },
    },
  });

  // Log cancellation event in SubscriptionEvent
  await prisma.subscriptionEvent.create({
    data: {
      businessId,
      actorUserId: opts.userId || null,
      action: "integration_cancelled",
      fromPlan: normalizedProvider,
      toPlan: "cancelled",
      metadata: {
        provider: normalizedProvider,
        previousStatus: subscription.status,
        newStatus: "cancelled",
        paidThrough: updated.renewalDate ? updated.renewalDate.toISOString() : null,
        reason: "User requested cancellation; access retained until renewal date",
        gatewaySubscriptionId: rzpSubscriptionId || null,
      },
    },
  }).catch(() => {});

  return {
    success: true,
    subscription: updated,
    message: `Subscription for '${normalizedProvider}' cancelled. Access remains active until ${
      updated.renewalDate ? updated.renewalDate.toISOString().split("T")[0] : "end of billing cycle"
    }.`,
  };
}

/**
 * Sweeps expired integration subscriptions.
 * Enforces renewal deadlines, 3-day grace period, and expiration transitions.
 * Deactivates only the expired integration provider.
 */
export async function sweepExpiredIntegrationSubscriptions(now: Date = new Date()) {
  const candidates = await prisma.integrationSubscription.findMany({
    where: {
      status: { in: ["active", "cancelled", "past_due"] },
      renewalDate: { lt: now },
    },
  });

  let expiredCount = 0;
  let pastDueCount = 0;
  const transitions: Array<{
    businessId: string;
    provider: string;
    previousStatus: string;
    newStatus: string;
    reason: string;
  }> = [];

  for (const sub of candidates) {
    if (!sub.renewalDate) continue;
    const timeSinceRenewal = now.getTime() - sub.renewalDate.getTime();

    // 1. If cancelled and renewalDate has passed -> immediately expire
    if (sub.status === "cancelled") {
      const prevStatus = sub.status;
      await prisma.integrationSubscription.update({
        where: { id: sub.id },
        data: { status: "expired" },
      });

      // Deactivate only this provider's integration for this workspace
      await prisma.integration.updateMany({
        where: { businessId: sub.businessId, provider: sub.provider },
        data: { isActive: false },
      }).catch(() => {});

      await prisma.subscriptionEvent.create({
        data: {
          businessId: sub.businessId,
          action: "integration_expired",
          fromPlan: sub.provider,
          toPlan: "expired",
          metadata: {
            provider: sub.provider,
            previousStatus: prevStatus,
            newStatus: "expired",
            renewalDate: sub.renewalDate.toISOString(),
            reason: "Cancelled billing period elapsed",
          },
        },
      }).catch(() => {});

      expiredCount++;
      transitions.push({
        businessId: sub.businessId,
        provider: sub.provider,
        previousStatus: prevStatus,
        newStatus: "expired",
        reason: "Cancelled billing period elapsed",
      });
      continue;
    }

    // 2. If active and within 3-day grace period -> transition to past_due
    if (sub.status === "active" && timeSinceRenewal <= INTEGRATION_GRACE_PERIOD_MS) {
      const prevStatus = sub.status;
      await prisma.integrationSubscription.update({
        where: { id: sub.id },
        data: { status: "past_due" },
      });

      await prisma.subscriptionEvent.create({
        data: {
          businessId: sub.businessId,
          action: "integration_past_due",
          fromPlan: sub.provider,
          toPlan: "past_due",
          metadata: {
            provider: sub.provider,
            previousStatus: prevStatus,
            newStatus: "past_due",
            renewalDate: sub.renewalDate.toISOString(),
            reason: "Renewal payment pending within 3-day grace period",
          },
        },
      }).catch(() => {});

      pastDueCount++;
      transitions.push({
        businessId: sub.businessId,
        provider: sub.provider,
        previousStatus: prevStatus,
        newStatus: "past_due",
        reason: "Renewal payment pending within 3-day grace period",
      });
      continue;
    }

    // 3. If past grace period (from active or past_due) -> expire and deactivate
    if (timeSinceRenewal > INTEGRATION_GRACE_PERIOD_MS) {
      const prevStatus = sub.status;
      await prisma.integrationSubscription.update({
        where: { id: sub.id },
        data: { status: "expired" },
      });

      // Deactivate only this provider's integration for this workspace
      await prisma.integration.updateMany({
        where: { businessId: sub.businessId, provider: sub.provider },
        data: { isActive: false },
      }).catch(() => {});

      await prisma.subscriptionEvent.create({
        data: {
          businessId: sub.businessId,
          action: "integration_expired",
          fromPlan: sub.provider,
          toPlan: "expired",
          metadata: {
            provider: sub.provider,
            previousStatus: prevStatus,
            newStatus: "expired",
            renewalDate: sub.renewalDate.toISOString(),
            reason: "Renewal payment not received after 3-day grace period",
          },
        },
      }).catch(() => {});

      expiredCount++;
      transitions.push({
        businessId: sub.businessId,
        provider: sub.provider,
        previousStatus: prevStatus,
        newStatus: "expired",
        reason: "Renewal payment not received after 3-day grace period",
      });
    }
  }

  return { expiredCount, pastDueCount, transitions };
}

/**
 * Handles incoming Razorpay webhook events for integration subscriptions idempotently.
 */
export async function handleIntegrationWebhook(payload: Record<string, unknown>, signature?: string) {
  const event = String(payload?.event || "");
  const payloadObj = payload?.payload as Record<string, any> | undefined;
  const entity = payloadObj?.payment?.entity as Record<string, unknown> | undefined;

  if (!entity) {
    return { received: true, ignored: true, reason: "No payment entity found" };
  }

  const paymentId = String(entity.id || "");
  const orderId = String(entity.order_id || "");
  const notes = (entity.notes as Record<string, string>) || {};
  const businessId = notes.businessId;
  const provider = notes.provider;

  if (!businessId || !provider) {
    return { received: true, ignored: true, reason: "Payment is not an integration subscription add-on" };
  }

  if (event === "payment.captured") {
    const result = await verifyAndActivateSubscription({
      businessId,
      provider,
      razorpayPaymentId: paymentId,
      razorpayOrderId: orderId,
      razorpaySignature: signature || "",
    });
    return { received: true, processed: true, result };
  }

  if (event === "payment.failed") {
    await prisma.integrationSubscription.updateMany({
      where: { businessId, provider, status: "pending" },
      data: {
        metadata: {
          lastError: entity.error_description || "Payment failed",
          failedPaymentId: paymentId,
          failedAt: new Date().toISOString(),
        },
      },
    }).catch(() => {});
    return { received: true, processed: true, status: "failed" };
  }

  return { received: true, unhandledEvent: event };
}
