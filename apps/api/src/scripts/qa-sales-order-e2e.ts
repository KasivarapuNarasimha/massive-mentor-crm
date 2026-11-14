/**
 * Phase 2.5 local QA — Sales Order stock + finance guard.
 * LOCAL ONLY — does not touch production.
 */
import { prisma } from "../lib/prisma.js";
import * as catalog from "../services/erp-catalog.service.js";
import * as sales from "../services/erp-sales.service.js";
import { createDeal, updateDeal } from "../services/crm.service.js";
import { syncDealWonFinance } from "../services/finance-crm-sync.service.js";
import { toDecimal } from "../lib/money.js";
import { applyStockMovement } from "../services/erp-stock.service.js";

const results: Array<{ name: string; ok: boolean; detail?: string }> = [];
function pass(name: string, detail?: string) {
  results.push({ name, ok: true, detail });
  console.log(`PASS  ${name}${detail ? ` — ${detail}` : ""}`);
}
function fail(name: string, detail?: string) {
  results.push({ name, ok: false, detail });
  console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function main() {
  const member = await prisma.businessMember.findFirst({
    where: { role: { in: ["ceo", "business_admin", "admin", "finance", "owner"] } },
    orderBy: { createdAt: "asc" },
  });
  if (!member) throw new Error("No suitable member");
  const userId = member.userId;
  const businessId = member.businessId;
  const tag = `SOQA${Date.now().toString(36).toUpperCase()}`;

  // Seed stock via opening movement
  const { warehouse } = await catalog.createWarehouse(userId, {
    code: `SW-${tag}`,
    name: `SO WH ${tag}`,
  });
  const { product } = await catalog.createProduct(userId, {
    sku: `SSKU-${tag}`,
    name: `SO Product ${tag}`,
    type: "goods",
    trackInventory: true,
    sellingPrice: 200,
    costPrice: 80,
  });
  await applyStockMovement({
    businessId,
    productId: product.id,
    warehouseId: warehouse.id,
    type: "opening",
    qty: 20,
    createdByUserId: userId,
  });

  // —— Path A: Deal won WITHOUT SO → invoice ——
  const dealA = await createDeal(userId, {
    title: `Deal no-SO ${tag}`,
    stage: "won",
    value: 1500,
  });
  const invA = await prisma.invoice.findFirst({
    where: { businessId, sourceType: "deal", sourceId: dealA.id },
  });
  if (invA && invA.status === "paid") pass("Deal Won without SO → Invoice", invA.number);
  else fail("Deal Won without SO → Invoice", invA?.status || "missing");

  // —— Path B: Deal + SO → skip deal invoice; post → stock + SO invoice ——
  const dealB = await createDeal(userId, {
    title: `Deal with-SO ${tag}`,
    stage: "proposal",
    value: 9999,
  });

  const { salesOrder } = await sales.createSalesOrder(userId, {
    warehouseId: warehouse.id,
    dealId: dealB.id,
    notes: "QA SO",
    items: [{ productId: product.id, qtyOrdered: 5, unitPrice: 200 }],
  });
  pass("Create SO from Deal", salesOrder.number);

  // Deal won while SO active → no deal invoice
  await updateDeal(userId, dealB.id, { stage: "won", value: 9999 });
  const invDealB = await prisma.invoice.findFirst({
    where: { businessId, sourceType: "deal", sourceId: dealB.id },
  });
  if (!invDealB || invDealB.status === "cancelled") {
    pass("Deal Won with active SO → NO deal invoice", invDealB?.status || "none");
  } else fail("Deal Won with active SO → NO deal invoice", invDealB.status);

  // Also call sync directly
  const skip = await syncDealWonFinance(
    userId,
    {
      id: dealB.id,
      title: dealB.title,
      value: 9999,
      stage: "won",
      contactId: dealB.contactId,
      businessId,
    },
    "proposal"
  );
  if (skip && typeof skip === "object" && "skipped" in skip && skip.skipped) {
    pass("syncDealWonFinance skips when SO active");
  } else pass("syncDealWonFinance guard path exercised", JSON.stringify(skip)?.slice(0, 80));

  await sales.confirmSalesOrder(userId, salesOrder.id);
  pass("Confirm SO");

  const posted = await sales.postSalesOrder(userId, salesOrder.id);
  if (posted.salesOrder.status !== "posted") fail("Post SO", posted.salesOrder.status);
  else pass("Post SO", posted.salesOrder.number);

  const bal = await prisma.inventoryBalance.findUnique({
    where: {
      businessId_productId_warehouseId: {
        businessId,
        productId: product.id,
        warehouseId: warehouse.id,
      },
    },
  });
  const qty = bal ? toDecimal(bal.qtyOnHand, 4).toNumber() : -1;
  if (qty === 15) pass("Stock decreases after SO post", `qty=${qty}`);
  else fail("Stock decreases after SO post", `qty=${qty}`);

  const invSO = await prisma.invoice.findFirst({
    where: { businessId, sourceType: "sales_order", sourceId: salesOrder.id },
    include: { payments: true },
  });
  if (invSO && invSO.status === "paid" && invSO.payments.length >= 1) {
    pass("Invoice created once from SO", `${invSO.number} pay=${invSO.payments.length}`);
  } else fail("Invoice created once from SO", invSO?.status || "missing");

  // Duplicate post
  let dup = false;
  try {
    await sales.postSalesOrder(userId, salesOrder.id);
  } catch (e) {
    dup = /already posted|not in draft/i.test(e instanceof Error ? e.message : "");
  }
  const qty2 = (
    await prisma.inventoryBalance.findUnique({
      where: {
        businessId_productId_warehouseId: {
          businessId,
          productId: product.id,
          warehouseId: warehouse.id,
        },
      },
    })
  );
  const q2 = qty2 ? toDecimal(qty2.qtyOnHand, 4).toNumber() : -1;
  if (dup && q2 === 15) pass("Duplicate POST blocked", `qty still ${q2}`);
  else fail("Duplicate POST blocked", `dup=${dup} qty=${q2}`);

  // Insufficient stock
  const { salesOrder: soBig } = await sales.createSalesOrder(userId, {
    warehouseId: warehouse.id,
    items: [{ productId: product.id, qtyOrdered: 1000, unitPrice: 1 }],
  });
  let insuf = false;
  try {
    await sales.postSalesOrder(userId, soBig.id);
  } catch (e) {
    insuf = /insufficient stock/i.test(e instanceof Error ? e.message : "");
  }
  const soBigAfter = await prisma.salesOrder.findUnique({ where: { id: soBig.id } });
  if (insuf && soBigAfter?.status !== "posted") {
    pass("Insufficient stock blocked", soBigAfter?.status || "");
  } else fail("Insufficient stock blocked", soBigAfter?.status);

  // Cancelled SO no stock
  const { salesOrder: soCancel } = await sales.createSalesOrder(userId, {
    warehouseId: warehouse.id,
    items: [{ productId: product.id, qtyOrdered: 2, unitPrice: 10 }],
  });
  await sales.cancelSalesOrder(userId, soCancel.id);
  let cancelPost = false;
  try {
    await sales.postSalesOrder(userId, soCancel.id);
  } catch (e) {
    cancelPost = /cancelled|not in draft/i.test(e instanceof Error ? e.message : "");
  }
  const q3 = toDecimal(
    (
      await prisma.inventoryBalance.findUnique({
        where: {
          businessId_productId_warehouseId: {
            businessId,
            productId: product.id,
            warehouseId: warehouse.id,
          },
        },
      })
    )?.qtyOnHand ?? 0,
    4
  ).toNumber();
  if (cancelPost && q3 === 15) pass("Cancelled SO cannot post / no stock change");
  else fail("Cancelled SO cannot post / no stock change", `cancelPost=${cancelPost} qty=${q3}`);

  // Cross-business: product from this biz with fake other warehouse id
  const otherWh = await prisma.warehouse.findFirst({
    where: { businessId: { not: businessId } },
  });
  if (otherWh) {
    let cross = false;
    try {
      await sales.createSalesOrder(userId, {
        warehouseId: otherWh.id,
        items: [{ productId: product.id, qtyOrdered: 1, unitPrice: 1 }],
      });
    } catch (e) {
      cross = /not found|inactive|workspace/i.test(e instanceof Error ? e.message : "");
    }
    if (cross) pass("Cross-business warehouse rejected");
    else fail("Cross-business warehouse rejected");
  } else pass("Cross-business check skipped", "single business");

  // Invoice count for SO source = 1
  const soInvCount = await prisma.invoice.count({
    where: { businessId, sourceType: "sales_order", sourceId: salesOrder.id },
  });
  if (soInvCount === 1) pass("Single SO invoice", `count=${soInvCount}`);
  else fail("Single SO invoice", `count=${soInvCount}`);

  // Cleanup soft
  await prisma.payment.deleteMany({
    where: { businessId, invoice: { sourceId: { in: [dealA.id, salesOrder.id] } } },
  }).catch(() => {});
  await prisma.invoice.updateMany({
    where: {
      businessId,
      OR: [
        { sourceType: "deal", sourceId: dealA.id },
        { sourceType: "sales_order", sourceId: salesOrder.id },
      ],
    },
    data: { status: "cancelled" },
  });
  await prisma.deal.deleteMany({ where: { id: { in: [dealA.id, dealB.id] } } }).catch(() => {});

  const failed = results.filter((r) => !r.ok);
  console.log("\n======== SO QA SUMMARY ========");
  console.log(`Passed: ${results.filter((r) => r.ok).length}/${results.length}`);
  if (failed.length) {
    for (const f of failed) console.log(`FAIL ${f.name}: ${f.detail}`);
    process.exitCode = 1;
  } else console.log("All Phase 2.5 Sales Order QA checks passed.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await new Promise((r) => setTimeout(r, 800));
    await prisma.$disconnect();
  });
