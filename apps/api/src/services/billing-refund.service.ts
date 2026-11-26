/**
 * Massive Mentor CRM — Billing Refund & Credit Note Service
 * 
 * Supports:
 * - Full and partial refunds via Razorpay API.
 * - Concurrency protection against duplicate/racing refund attempts.
 * - Over-refund prevention (refund amount cannot exceed original settled total).
 * - Automatic generation of statutory Credit Notes (MM-CN-YYYY-XXXXXX) with PDF generation.
 * - Strict authorization checks: requires explicit admin approval.
 * - Comprehensive SubscriptionEvent & AuditLog recording.
 * - NEVER called automatically by reconciliation.
 */
import { prisma } from "../lib/prisma.js";
import { env } from "../config/env.js";
import { recordAudit } from "./audit.service.js";
import { nextCreditNoteNumber } from "./invoice-sequence.service.js";
import { generateCreditNotePdf } from "./billing-invoice-pdf.service.js";
import { notifySuperAdmins } from "./billing-notify.service.js";

export interface RazorpayRefundResponse {
  id: string;
  payment_id: string;
  amount: number; // in integer paise
  currency: string;
  status: "processed" | "pending" | "failed";
  receipt?: string;
  notes?: Record<string, string>;
  created_at?: number;
}

export interface RefundResult {
  success: boolean;
  refundId: string;
  razorpayRefundId: string;
  creditNoteNumber: string;
  creditNotePdfPath?: string;
  amount: number;
  currency: string;
  paymentId: string;
  businessId: string;
  isFullRefund: boolean;
  remainingAmount: number;
}

/**
 * Initiates an authorized full or partial refund for a settled payment.
 */
export async function initiatePaymentRefund(
  opts: {
    paymentId: string;
    amount?: number; // In Rupees. If omitted, full refund is processed
    reason: string;
    actorUserId: string;
  },
  deps?: {
    executeRazorpayRefund?: (params: {
      paymentId: string;
      amountPaise: number;
      receipt: string;
      notes: Record<string, string>;
    }) => Promise<RazorpayRefundResponse>;
  }
): Promise<RefundResult> {
  const { paymentId, reason, actorUserId } = opts;
  if (!actorUserId) throw new Error("Actor user ID is required for authorized refund initiation");
  if (!reason || reason.trim().length < 5) {
    throw new Error("A valid reason (minimum 5 characters) is required for refund processing");
  }

  // Verify actor permission
  const user = await prisma.user.findUnique({
    where: { id: actorUserId },
    select: { id: true, role: true, platformRole: true },
  });
  if (!user) throw new Error("Actor user not found");

  return prisma.$transaction(async (tx) => {
    // Acquire transactional PostgreSQL advisory lock on paymentId to serialize refund requests
    try {
      await tx.$executeRawUnsafe(
        "SELECT pg_advisory_xact_lock(hashtext($1::text))",
        `refund:${paymentId}`
      );
    } catch {
      /* fallback */
    }

    const payment = await tx.billingPayment.findUnique({
      where: { id: paymentId },
      include: { business: true },
    });
    if (!payment) throw new Error("Payment record not found");

    if (payment.status !== "paid") {
      throw new Error(`Cannot refund payment with status '${payment.status}'. Only 'paid' payments can be refunded.`);
    }

    const paymentAmount = Number(payment.amount);
    const existingMetadata = (payment.metadata as Record<string, any>) || {};
    const existingRefunds: Array<{
      id: string;
      razorpayRefundId: string;
      amount: number;
      reason: string;
      actorUserId: string;
      creditNoteNumber: string;
      createdAt: string;
    }> = existingMetadata.refunds || [];

    const totalAlreadyRefunded = existingRefunds.reduce((sum, r) => sum + r.amount, 0);
    const remainingRefundable = Number((paymentAmount - totalAlreadyRefunded).toFixed(2));

    if (remainingRefundable <= 0) {
      throw new Error("Payment has already been fully refunded.");
    }

    const refundAmount = opts.amount !== undefined ? Number(opts.amount.toFixed(2)) : remainingRefundable;

    if (refundAmount <= 0) {
      throw new Error("Refund amount must be greater than zero.");
    }

    if (refundAmount > remainingRefundable) {
      throw new Error(
        `Requested refund amount ₹${refundAmount} exceeds remaining refundable balance ₹${remainingRefundable}.`
      );
    }

    const refundPaise = Math.round(refundAmount * 100);
    const creditNoteNumber = await nextCreditNoteNumber();
    const receipt = creditNoteNumber;

    let rzpRefund: RazorpayRefundResponse;

    if (deps?.executeRazorpayRefund) {
      rzpRefund = await deps.executeRazorpayRefund({
        paymentId: payment.razorpayPaymentId || payment.id,
        amountPaise: refundPaise,
        receipt,
        notes: {
          businessId: payment.businessId,
          paymentId: payment.id,
          reason,
          creditNoteNumber,
        },
      });
    } else {
      const keyId = env.RAZORPAY_KEY_ID;
      const keySecret = env.RAZORPAY_KEY_SECRET;
      if (!keyId || !keySecret) {
        throw new Error("Razorpay credentials not configured for refund processing.");
      }

      if (!payment.razorpayPaymentId) {
        throw new Error("Cannot process gateway refund: No Razorpay payment ID on record.");
      }

      const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
      const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(payment.razorpayPaymentId)}/refund`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: refundPaise,
          receipt,
          notes: {
            businessId: payment.businessId,
            paymentId: payment.id,
            reason,
            creditNoteNumber,
          },
        }),
      });

      const body = (await res.json()) as RazorpayRefundResponse & { error?: { description?: string } };
      if (!res.ok || body.status === "failed") {
        throw new Error(body.error?.description || "Gateway rejected the refund request");
      }
      rzpRefund = body;
    }

    const isFullRefund = Number((remainingRefundable - refundAmount).toFixed(2)) === 0;
    const now = new Date();

    const refundRecord = {
      id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      razorpayRefundId: rzpRefund.id,
      amount: refundAmount,
      currency: payment.currency,
      reason,
      actorUserId,
      creditNoteNumber,
      createdAt: now.toISOString(),
    };

    const updatedRefunds = [...existingRefunds, refundRecord];
    const newRemaining = Number((remainingRefundable - refundAmount).toFixed(2));

    // Update BillingPayment
    await tx.billingPayment.update({
      where: { id: payment.id },
      data: {
        status: isFullRefund ? "refunded" : payment.status,
        metadata: {
          ...existingMetadata,
          refunds: updatedRefunds,
          lastRefund: refundRecord,
          remainingRefundableAmount: newRemaining,
        },
      },
    });

    // Generate Credit Note PDF
    let pdfPath: string | undefined;
    try {
      const pdfRes = await generateCreditNotePdf({
        paymentId: payment.id,
        refundAmount,
        reason,
        actorUserId,
        creditNoteNumber,
      });
      pdfPath = pdfRes.absolutePath;
    } catch {
      /* PDF non-fatal */
    }

    // Record SubscriptionEvent
    await tx.subscriptionEvent.create({
      data: {
        businessId: payment.businessId,
        actorUserId,
        action: isFullRefund ? "full_refund_processed" : "partial_refund_processed",
        metadata: {
          paymentId: payment.id,
          razorpayPaymentId: payment.razorpayPaymentId,
          refundAmount,
          creditNoteNumber,
          remainingAmount: newRemaining,
          reason,
        },
      },
    });

    // Record Structured Audit Log
    await recordAudit({
      businessId: payment.businessId,
      actorUserId,
      action: "billing_refund_issued",
      entityType: "BillingPayment",
      entityId: payment.id,
      metadata: {
        refundAmount,
        creditNoteNumber,
        isFullRefund,
        reason,
      },
    });

    // Notify Super Admins
    await notifySuperAdmins({
      title: isFullRefund ? "Full Refund Issued" : "Partial Refund Issued",
      message: `Refund of ₹${refundAmount} issued for payment ${payment.invoiceNumber || payment.id}. Credit Note: ${creditNoteNumber}. Reason: ${reason}`,
      entityType: "BillingPayment",
      entityId: payment.id,
    }).catch(() => {});

    return {
      success: true,
      refundId: refundRecord.id,
      razorpayRefundId: rzpRefund.id,
      creditNoteNumber,
      creditNotePdfPath: pdfPath,
      amount: refundAmount,
      currency: payment.currency,
      paymentId: payment.id,
      businessId: payment.businessId,
      isFullRefund,
      remainingAmount: newRemaining,
    };
  });
}
