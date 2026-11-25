/**
 * Massive Mentor CRM — Comprehensive Billing Notifications Lifecycle
 * 
 * Delivers customer emails and in-app notifications for:
 * - Payment success & Invoice generation
 * - Payment failure & retry alerts
 * - Subscription renewal approaching (7, 3, 1 days)
 * - Subscription past due (3-day grace period active)
 * - Subscription expired & integration paused
 * - Refund completed & Credit Note generated
 * - Webhook dead-letter critical operational alerts
 */
import { prisma } from "../lib/prisma.js";
import { notifyUser } from "./notification.service.js";
import { notifySuperAdmins } from "./billing-notify.service.js";
import { sendEmail } from "./email.service.js";
import { env } from "../config/env.js";
import {
  ctaButton,
  heading,
  paragraph,
  pText,
  renderEmailLayout,
} from "./email/layout.js";
import { escapeHtml, getLoginUrl } from "./email/brand.js";

export type BillingLifecycleEvent =
  | "payment_success"
  | "payment_failed"
  | "invoice_generated"
  | "renewal_approaching"
  | "subscription_past_due"
  | "subscription_expired"
  | "refund_completed"
  | "refund_failed"
  | "webhook_dead_letter";

export interface BillingNotificationPayload {
  event: BillingLifecycleEvent;
  businessId: string;
  recipientUserId?: string | null;
  paymentId?: string;
  invoiceNumber?: string;
  amount?: number;
  currency?: string;
  planName?: string;
  provider?: string;
  daysRemaining?: number;
  creditNoteNumber?: string;
  reason?: string;
  retryUrl?: string;
}

export async function dispatchBillingNotification(
  payload: BillingNotificationPayload
): Promise<{ success: boolean; delivered: boolean }> {
  const { businessId, event } = payload;

  const business = await prisma.business.findUnique({
    where: { id: businessId },
    include: {
      owner: { select: { id: true, name: true, email: true } },
    },
  });

  const recipientUserId = payload.recipientUserId || business?.owner?.id;
  const recipientEmail = business?.billingEmail || business?.owner?.email;
  const recipientName = business?.owner?.name || "Business Administrator";

  let title = "";
  let message = "";
  let emailSubject = "";
  let ctaLabel = "View Billing";
  let ctaPath = "/dashboard/billing";

  const currency = payload.currency || "INR";
  const formattedAmount = payload.amount !== undefined ? `₹${payload.amount.toLocaleString("en-IN")}` : "";

  switch (event) {
    case "payment_success":
      title = "Payment Successful";
      message = `Your payment of ${formattedAmount} for ${payload.planName || "Massive Mentor CRM"} was received. Invoice ${payload.invoiceNumber || ""} is available.`;
      emailSubject = `Payment Confirmed — Invoice ${payload.invoiceNumber || ""}`;
      ctaLabel = "Download Invoice";
      ctaPath = "/dashboard/billing";
      break;

    case "payment_failed":
      title = "Payment Failed";
      message = `We were unable to process your payment of ${formattedAmount}. Please retry payment to avoid interruption.`;
      emailSubject = `Action Required: Payment Failed for ${business?.name || "Massive Mentor CRM"}`;
      ctaLabel = "Retry Payment";
      ctaPath = "/dashboard/billing";
      break;

    case "invoice_generated":
      title = "New Invoice Available";
      message = `Tax Invoice ${payload.invoiceNumber || ""} has been generated for your recent payment.`;
      emailSubject = `Tax Invoice ${payload.invoiceNumber || ""} — Massive Mentor CRM`;
      ctaLabel = "View Invoice";
      ctaPath = "/dashboard/billing";
      break;

    case "renewal_approaching":
      title = "Subscription Renewal Due";
      message = `Your subscription for ${business?.name || "your workspace"} will renew in ${payload.daysRemaining ?? 3} days.`;
      emailSubject = `Upcoming Subscription Renewal (${payload.daysRemaining ?? 3} days left)`;
      ctaLabel = "Review Plan";
      ctaPath = "/dashboard/billing";
      break;

    case "subscription_past_due":
      title = "Subscription Past Due — Grace Period";
      message = `Your subscription renewal payment is pending. You have 3 days of grace period before services are restricted.`;
      emailSubject = `Urgent: Subscription Past Due (3-day grace period)`;
      ctaLabel = "Complete Renewal";
      ctaPath = "/dashboard/billing";
      break;

    case "subscription_expired":
      title = "Subscription Expired";
      message = `Your subscription for ${payload.provider ? payload.provider + " add-on" : "CRM access"} has expired and integrations are paused.`;
      emailSubject = `Notice: Subscription Expired — Integrations Paused`;
      ctaLabel = "Reactivate Now";
      ctaPath = "/dashboard/billing";
      break;

    case "refund_completed":
      title = "Refund Processed";
      message = `A refund of ${formattedAmount} has been processed. Credit Note ${payload.creditNoteNumber || ""} has been issued.`;
      emailSubject = `Refund Processed — Credit Note ${payload.creditNoteNumber || ""}`;
      ctaLabel = "View Credit Note";
      ctaPath = "/dashboard/billing";
      break;

    case "refund_failed":
      title = "Refund Attempt Failed";
      message = `A refund attempt of ${formattedAmount} failed. Reason: ${payload.reason || "Gateway rejected"}`;
      emailSubject = `Alert: Refund Failed for ${business?.name || "Workspace"}`;
      ctaLabel = "Inspect Dispute";
      ctaPath = "/admin";
      break;

    case "webhook_dead_letter":
      title = "Critical: Webhook Dead-Letter Queue Alert";
      message = `A webhook event permanently failed all retries and was moved to the dead-letter queue. Manual inspection required.`;
      await notifySuperAdmins({
        title,
        message,
        entityType: "RazorpayWebhookEvent",
        entityId: payload.paymentId,
      });
      return { success: true, delivered: true };
  }

  // 1. Deliver in-app notification if recipient user exists
  if (recipientUserId) {
    await notifyUser(recipientUserId, {
      type: "finance",
      title,
      message,
      entityType: "BillingPayment",
      entityId: payload.paymentId,
      businessId,
    }).catch(() => undefined);
  }

  // 2. Deliver transactional email if recipient email is available
  if (recipientEmail) {
    const loginUrl = getLoginUrl(ctaPath);
    const bodyHtml = `
      ${heading(title)}
      ${paragraph(`Hello ${escapeHtml(recipientName)},`)}
      ${paragraph(escapeHtml(message))}
      ${ctaButton(ctaLabel, loginUrl)}
      ${pText("Thank you for choosing Massive Mentor CRM.", { muted: true })}
    `;

    const html = renderEmailLayout({
      preheader: title,
      eyebrow: "Billing & Subscriptions",
      bodyHtml,
    });

    void sendEmail({
      to: recipientEmail,
      subject: emailSubject,
      text: `${title}\n\n${message}\n\nLink: ${loginUrl}\n\n— Massive Mentor CRM`,
      html,
    }).catch(() => undefined);
  }

  return { success: true, delivered: Boolean(recipientUserId || recipientEmail) };
}
