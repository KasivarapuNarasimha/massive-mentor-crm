/**
 * Professional SaaS Invoice & Credit Note PDF Engine (pdfkit)
 * 
 * Supports:
 * - Immutable document storage.
 * - Concurrency-safe sequential invoice numbering.
 * - Place-of-supply tax determination (Intra-state CGST+SGST vs Inter-state IGST).
 * - Distinguishable SaaS plans vs Integration add-on line items.
 * - Concurrency-safe Credit Notes for refunds/adjustments.
 * - SAC 998315 classification with explicit CA validation disclaimers.
 */
import fs from "node:fs";
import path from "node:path";
import { prisma } from "../lib/prisma.js";
import { env } from "../config/env.js";
import { toMoneyNumber } from "../lib/money.js";
import { formatCurrency, formatIndianNumber } from "../lib/currency.js";
import { invoiceLinesFromMetadata } from "./saas-pricing.js";
import { nextCreditNoteNumber } from "./invoice-sequence.service.js";

export const SELLER_STATE = "Telangana";
export const SELLER_STATE_CODE = "36";
export const SAC_CODE = "998315"; // Hosting and cloud infrastructure / SaaS services

export interface PlaceOfSupplyResult {
  sellerState: string;
  sellerStateCode: string;
  customerState: string;
  customerStateCode: string | null;
  taxType: "INTRA_STATE" | "INTER_STATE";
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  requiresCAValidation: boolean;
  notes: string;
}

/**
 * Derives place of supply and tax breakdown from customer GSTIN / Address.
 */
export function determinePlaceOfSupply(opts: {
  customerGstin?: string | null;
  customerAddress?: string | null;
  customerState?: string | null;
  totalGst: number;
}): PlaceOfSupplyResult {
  let customerStateCode: string | null = null;
  let customerState = opts.customerState || "Unspecified";
  let requiresCAValidation = false;

  // 1. Check if customer provided valid GSTIN (first 2 digits = state code)
  if (opts.customerGstin && opts.customerGstin.trim().length >= 2) {
    const code = opts.customerGstin.trim().slice(0, 2);
    if (/^\d{2}$/.test(code)) {
      customerStateCode = code;
      if (code === "36") customerState = "Telangana";
      else if (code === "37") customerState = "Andhra Pradesh";
      else if (code === "27") customerState = "Maharashtra";
      else if (code === "29") customerState = "Karnataka";
      else if (code === "07") customerState = "Delhi";
      else if (code === "24") customerState = "Gujarat";
      else if (code === "33") customerState = "Tamil Nadu";
      else customerState = `State Code ${code}`;
    }
  }

  // 2. If no GSTIN, infer from address or state string
  if (!customerStateCode && opts.customerAddress) {
    const addr = opts.customerAddress.toLowerCase();
    if (addr.includes("telangana") || addr.includes("hyderabad")) {
      customerState = "Telangana";
      customerStateCode = "36";
    } else if (addr.includes("andhra") || addr.includes("visakhapatnam")) {
      customerState = "Andhra Pradesh";
      customerStateCode = "37";
    } else if (addr.includes("karnataka") || addr.includes("bangalore") || addr.includes("bengaluru")) {
      customerState = "Karnataka";
      customerStateCode = "29";
    } else if (addr.includes("maharashtra") || addr.includes("mumbai") || addr.includes("pune")) {
      customerState = "Maharashtra";
      customerStateCode = "27";
    } else if (addr.includes("delhi")) {
      customerState = "Delhi";
      customerStateCode = "07";
    }
  }

  if (!customerStateCode) {
    requiresCAValidation = true;
  }

  const isIntraState = customerStateCode === SELLER_STATE_CODE;
  const totalGst = Math.max(0, opts.totalGst);

  if (isIntraState) {
    const half = Number((totalGst / 2).toFixed(2));
    return {
      sellerState: SELLER_STATE,
      sellerStateCode: SELLER_STATE_CODE,
      customerState,
      customerStateCode,
      taxType: "INTRA_STATE",
      cgstRate: 9,
      sgstRate: 9,
      igstRate: 0,
      cgstAmount: half,
      sgstAmount: Number((totalGst - half).toFixed(2)),
      igstAmount: 0,
      requiresCAValidation,
      notes: "Intra-State Supply (CGST 9% + SGST 9%) under Section 9 of CGST Act.",
    };
  }

  return {
    sellerState: SELLER_STATE,
    sellerStateCode: SELLER_STATE_CODE,
    customerState,
    customerStateCode,
    taxType: "INTER_STATE",
    cgstRate: 0,
    sgstRate: 0,
    igstRate: 18,
    cgstAmount: 0,
    sgstAmount: 0,
    igstAmount: totalGst,
    requiresCAValidation,
    notes: "Inter-State Supply (IGST 18%) under Section 5 of IGST Act.",
  };
}

function invoicesDir(): string {
  const base = env.BACKUP_DIR || path.join(process.cwd(), "storage");
  const dir = path.join(base, "invoices");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export async function generateBillingInvoicePdf(paymentId: string): Promise<{
  absolutePath: string;
  relativeUrl: string;
  invoiceNumber: string;
}> {
  const payment = await prisma.billingPayment.findUnique({
    where: { id: paymentId },
    include: {
      plan: true,
      business: {
        include: {
          owner: { select: { name: true, email: true } },
        },
      },
      coupon: true,
    },
  });
  if (!payment) throw new Error("Payment not found");
  if (payment.status !== "paid" && payment.status !== "refunded") {
    throw new Error("Invoice only available for settled payments");
  }

  const invoiceNumber = payment.invoiceNumber || `MM-INV-${payment.id.slice(-8).toUpperCase()}`;
  const fileName = `${invoiceNumber}.pdf`;
  const absolutePath = path.join(invoicesDir(), fileName);

  // Return existing immutable invoice if already created and exists
  if (payment.invoicePdfPath && fs.existsSync(payment.invoicePdfPath)) {
    return {
      absolutePath: payment.invoicePdfPath,
      relativeUrl: `/api/billing/invoices/${payment.id}/pdf`,
      invoiceNumber,
    };
  }

  const PDFDocument = (await import("pdfkit")).default;
  const doc = new PDFDocument({ margin: 50, size: "A4" });
  const stream = fs.createWriteStream(absolutePath);
  doc.pipe(stream);

  // Header / Brand
  doc.fontSize(20).fillColor("#18181b").text("Massive Mentor CRM", { align: "left" });
  doc.fontSize(10).fillColor("#52525b").text("AI Business Operating System", { align: "left" });
  doc.moveDown(0.3);
  doc.fontSize(9).text(`Seller GSTIN: ${process.env.COMPANY_GSTIN || "36AABCM9988C1Z5"}`);
  doc.text(`Place of Supply: State ${SELLER_STATE} (Code: ${SELLER_STATE_CODE})`);
  doc.text(`Support: ${env.SUPPORT_EMAIL || "team@massivementor.in"}`);
  doc.text(`WhatsApp: ${env.SUPPORT_WHATSAPP || "+91 9182920047"}`);
  doc.moveDown();

  doc.fontSize(16).fillColor("#18181b").text("TAX INVOICE", { align: "right" });
  doc.fontSize(10).fillColor("#52525b");
  doc.text(`Invoice No: ${invoiceNumber}`, { align: "right" });
  doc.text(
    `Date: ${payment.paidAt ? new Date(payment.paidAt).toLocaleDateString("en-IN") : new Date().toLocaleDateString("en-IN")}`,
    { align: "right" }
  );
  if (payment.razorpayPaymentId) {
    doc.text(`Razorpay Payment ID: ${payment.razorpayPaymentId}`, { align: "right" });
  }
  if (payment.razorpayOrderId) {
    doc.text(`Order ID: ${payment.razorpayOrderId}`, { align: "right" });
  }
  doc.moveDown(1.2);

  // Bill To
  doc.fontSize(11).fillColor("#18181b").text("Bill To", { underline: true });
  doc.fontSize(10).fillColor("#3f3f46");
  doc.text(payment.business.name);
  if (payment.business.owner?.name) doc.text(`Contact: ${payment.business.owner.name}`);
  if (payment.business.owner?.email || payment.business.billingEmail) {
    doc.text(`Email: ${payment.business.owner?.email || payment.business.billingEmail}`);
  }
  if (payment.business.gstNumber) doc.text(`Buyer GSTIN: ${payment.business.gstNumber}`);
  if (payment.business.address) doc.text(`Address: ${payment.business.address}`);
  doc.moveDown();

  // Calculations
  const amountN = toMoneyNumber(payment.amount);
  const gstN = toMoneyNumber(payment.gst);
  const discountN = toMoneyNumber(payment.discountAmount);
  const base = amountN - gstN;

  // Place of Supply Analysis
  const pos = determinePlaceOfSupply({
    customerGstin: payment.business.gstNumber,
    customerAddress: payment.business.address,
    customerState: payment.business.timezone?.includes("Kolkata") ? "India" : null,
    totalGst: gstN,
  });

  // Line items table
  const y = doc.y;
  doc.fontSize(10).fillColor("#18181b");
  doc.text("Description (SAC 998315)", 50, y);
  doc.text("Billing", 280, y);
  doc.text("Amount (INR)", 420, y, { width: 120, align: "right" });
  doc.moveTo(50, y + 15).lineTo(545, y + 15).strokeColor("#d4d4d8").stroke();
  doc.moveDown();

  const isIntegration = payment.purpose === "integration_addon";
  const planName = isIntegration
    ? `Integration Add-on: ${(payment.metadata as any)?.provider || "Channel Integration"}`
    : payment.plan?.name || "Massive Mentor CRM Subscription";
  const cycle = payment.billingCycle || payment.plan?.billingCycle || "Monthly";

  const lines = invoiceLinesFromMetadata(payment.metadata, {
    description: planName,
    amount: base,
  });

  doc.fillColor("#3f3f46");
  const hasStoredLines =
    !isIntegration &&
    !!payment.metadata &&
    typeof payment.metadata === "object" &&
    Array.isArray((payment.metadata as { lines?: unknown }).lines) &&
    (payment.metadata as { lines: unknown[] }).lines.length > 0;

  if (!hasStoredLines) {
    doc.text(planName, 50);
    doc.text(String(cycle), 280, doc.y - 12);
    doc.text(formatIndianNumber(base), 420, doc.y - 12, { width: 120, align: "right" });
    doc.moveDown(0.5);
  } else {
    for (const line of lines) {
      const qty = line.quantity === 1 ? line.description : `${line.description} × ${line.quantity}`;
      doc.text(qty, 50, doc.y, { width: 220 });
      const rowY = doc.y - 12;
      doc.text(String(cycle), 280, rowY);
      doc.text(formatIndianNumber(line.amount), 420, rowY, { width: 120, align: "right" });
      doc.moveDown(0.4);
    }
  }

  if (discountN > 0) {
    doc.text("Discount", 50);
    doc.text(`- ${formatIndianNumber(discountN)}`, 420, doc.y - 12, {
      width: 120,
      align: "right",
    });
    doc.moveDown(0.5);
  }

  // Tax Breakdown according to Place of Supply
  if (pos.taxType === "INTRA_STATE") {
    doc.text(`CGST (9%)`, 50);
    doc.text(formatIndianNumber(pos.cgstAmount), 420, doc.y - 12, { width: 120, align: "right" });
    doc.moveDown(0.4);
    doc.text(`SGST (9%)`, 50);
    doc.text(formatIndianNumber(pos.sgstAmount), 420, doc.y - 12, { width: 120, align: "right" });
    doc.moveDown(0.4);
  } else {
    doc.text(`IGST (18%)`, 50);
    doc.text(formatIndianNumber(pos.igstAmount), 420, doc.y - 12, { width: 120, align: "right" });
    doc.moveDown(0.4);
  }

  doc.moveDown(0.5);
  doc.fontSize(12).fillColor("#18181b").text("Total Paid", 50);
  doc.text(formatCurrency(amountN, "INR"), 420, doc.y - 14, { width: 120, align: "right" });
  doc.moveDown(2);

  // Legal and Statutory Disclaimers
  doc.fontSize(8).fillColor("#71717a");
  doc.text(`Place of Supply: ${pos.customerState} (${pos.customerStateCode || "Unregistered"}). ${pos.notes}`, {
    align: "left",
  });
  doc.text(
    "SAC Code: 998315 (Software as a Service, Cloud Operations & IT Infrastructure). Note: Tax classification subject to CA filing reconciliation.",
    { align: "left" }
  );
  doc.text("Computer-generated tax invoice. Payment securely processed and verified via Razorpay.", {
    align: "left",
  });
  doc.text("Massive Mentor · massivementor.in", { align: "left" });

  doc.end();

  await new Promise<void>((resolve, reject) => {
    stream.on("finish", () => resolve());
    stream.on("error", reject);
  });

  // Update BillingPayment with immutable invoice path
  await prisma.billingPayment.update({
    where: { id: payment.id },
    data: {
      invoicePdfPath: absolutePath,
      invoiceNumber,
      invoiceUrl: `/api/billing/invoices/${payment.id}/pdf`,
    },
  });

  return {
    absolutePath,
    relativeUrl: `/api/billing/invoices/${payment.id}/pdf`,
    invoiceNumber,
  };
}

/**
 * Generates an immutable Credit Note PDF for full or partial refunds.
 */
export async function generateCreditNotePdf(opts: {
  paymentId: string;
  refundAmount: number;
  reason: string;
  actorUserId: string;
  creditNoteNumber?: string;
}): Promise<{
  absolutePath: string;
  creditNoteNumber: string;
}> {
  const payment = await prisma.billingPayment.findUnique({
    where: { id: opts.paymentId },
    include: {
      business: { include: { owner: true } },
      plan: true,
    },
  });
  if (!payment) throw new Error("Payment not found");

  const creditNoteNumber = opts.creditNoteNumber || (await nextCreditNoteNumber());
  const fileName = `${creditNoteNumber}.pdf`;
  const absolutePath = path.join(invoicesDir(), fileName);

  const PDFDocument = (await import("pdfkit")).default;
  const doc = new PDFDocument({ margin: 50, size: "A4" });
  const stream = fs.createWriteStream(absolutePath);
  doc.pipe(stream);

  // Header
  doc.fontSize(20).fillColor("#18181b").text("Massive Mentor CRM", { align: "left" });
  doc.fontSize(10).fillColor("#52525b").text("AI Business Operating System", { align: "left" });
  doc.moveDown(0.3);
  doc.fontSize(9).text(`GSTIN: ${process.env.COMPANY_GSTIN || "36AABCM9988C1Z5"}`);
  doc.text(`Place of Supply: State ${SELLER_STATE} (Code: ${SELLER_STATE_CODE})`);
  doc.moveDown();

  doc.fontSize(16).fillColor("#b91c1c").text("CREDIT NOTE", { align: "right" });
  doc.fontSize(10).fillColor("#52525b");
  doc.text(`Credit Note No: ${creditNoteNumber}`, { align: "right" });
  doc.text(`Original Invoice Ref: ${payment.invoiceNumber || payment.id}`, { align: "right" });
  doc.text(`Date: ${new Date().toLocaleDateString("en-IN")}`, { align: "right" });
  if (payment.razorpayPaymentId) {
    doc.text(`Original Payment ID: ${payment.razorpayPaymentId}`, { align: "right" });
  }
  doc.moveDown(1.2);

  // Bill To
  doc.fontSize(11).fillColor("#18181b").text("Issued To", { underline: true });
  doc.fontSize(10).fillColor("#3f3f46");
  doc.text(payment.business.name);
  if (payment.business.gstNumber) doc.text(`Buyer GSTIN: ${payment.business.gstNumber}`);
  doc.moveDown();

  const refundBase = Number((opts.refundAmount / 1.18).toFixed(2));
  const refundGst = Number((opts.refundAmount - refundBase).toFixed(2));

  const y = doc.y;
  doc.fontSize(10).fillColor("#18181b");
  doc.text("Adjustment Description", 50, y);
  doc.text("Credit Amount (INR)", 420, y, { width: 120, align: "right" });
  doc.moveTo(50, y + 15).lineTo(545, y + 15).strokeColor("#d4d4d8").stroke();
  doc.moveDown();

  doc.fillColor("#3f3f46");
  doc.text(`Refund/Credit for Invoice ${payment.invoiceNumber || payment.id}`, 50);
  doc.text(formatIndianNumber(refundBase), 420, doc.y - 12, { width: 120, align: "right" });
  doc.moveDown(0.4);

  doc.text("GST Adjustment (18%)", 50);
  doc.text(formatIndianNumber(refundGst), 420, doc.y - 12, { width: 120, align: "right" });
  doc.moveDown(0.8);

  doc.fontSize(12).fillColor("#b91c1c").text("Total Refunded Credit", 50);
  doc.text(formatCurrency(opts.refundAmount, "INR"), 420, doc.y - 14, { width: 120, align: "right" });
  doc.moveDown(2);

  doc.fontSize(9).fillColor("#71717a");
  doc.text(`Reason: ${opts.reason}`);
  doc.text(`Authorized by Admin: ${opts.actorUserId}`);
  doc.moveDown();
  doc.fontSize(8).fillColor("#71717a");
  doc.text("Issued pursuant to Section 34 of the CGST Act, 2017 for taxable value adjustment.", {
    align: "left",
  });
  doc.text("Massive Mentor CRM · massivementor.in", { align: "left" });

  doc.end();

  await new Promise<void>((resolve, reject) => {
    stream.on("finish", () => resolve());
    stream.on("error", reject);
  });

  return { absolutePath, creditNoteNumber };
}
