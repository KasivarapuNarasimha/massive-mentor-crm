/**
 * Local QA for product edit + inventory-sensitive field protection.
 * Creates temp goods product, optional stock movement, asserts update rules, cleans up.
 */
import { prisma } from "../lib/prisma.js";
import * as catalog from "../services/erp-catalog.service.js";
import { applyStockMovement } from "../services/erp-stock.service.js";
import { assertErpAccess } from "../services/erp-access.service.js";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(`ASSERT: ${msg}`);
}

async function main() {
  const membership = await prisma.businessMember.findFirst({
    where: { role: { in: ["business_admin", "owner", "ceo", "admin"] } },
    orderBy: { createdAt: "asc" },
  });
  if (!membership) throw new Error("No business admin membership for QA");
  const userId = membership.userId;
  const { businessId } = await assertErpAccess(userId);
  console.log("qa_user", userId, "business", businessId);

  let warehouse = await prisma.warehouse.findFirst({
    where: { businessId, isActive: true },
  });
  if (!warehouse) {
    warehouse = await prisma.warehouse.create({
      data: { businessId, code: "QA-MAIN", name: "QA Warehouse", isDefault: true },
    });
  }

  const sku = `QA-EDIT-${Date.now()}`;
  const { product } = await catalog.createProduct(userId, {
    sku,
    name: "QA Edit Product",
    unit: "pcs",
    type: "goods",
    trackInventory: true,
    sellingPrice: 10,
    costPrice: 5,
  });
  console.log("created", product.id, product.sku);

  const listed = await catalog.listProducts(userId);
  const row = listed.products.find((p) => p.id === product.id);
  assert(row, "listed product");
  assert((row as { _count?: { movements: number } })._count?.movements === 0, "movement count 0");

  const updated = await catalog.updateProduct(userId, product.id, {
    name: "QA Edit Product Renamed",
    sellingPrice: 12,
    costPrice: 6,
    unit: "box",
  });
  assert(updated.product.name === "QA Edit Product Renamed", "name updated");
  assert(String(updated.product.sellingPrice) === "12" || Number(updated.product.sellingPrice) === 12, "sell updated");
  console.log("PASS safe field update without movements");

  // type/track still allowed before movements
  const flipped = await catalog.updateProduct(userId, product.id, {
    type: "goods",
    trackInventory: false,
  });
  assert(flipped.product.trackInventory === false, "track off allowed before movements");
  await catalog.updateProduct(userId, product.id, { trackInventory: true });
  console.log("PASS trackInventory toggle before movements");

  await applyStockMovement({
    businessId,
    productId: product.id,
    warehouseId: warehouse.id,
    type: "opening",
    qty: 1,
    createdByUserId: userId,
  });
  console.log("opening movement recorded");

  const listed2 = await catalog.listProducts(userId);
  const row2 = listed2.products.find((p) => p.id === product.id) as
    | { _count?: { movements: number } }
    | undefined;
  assert((row2?._count?.movements ?? 0) >= 1, "movement count >= 1");

  let blockedType = false;
  try {
    await catalog.updateProduct(userId, product.id, { type: "service" });
  } catch (e) {
    blockedType = e instanceof Error && /type cannot be changed after stock movements/i.test(e.message);
    console.log("type_block_msg", e instanceof Error ? e.message : e);
  }
  assert(blockedType, "type change blocked after movements");

  let blockedTrack = false;
  try {
    await catalog.updateProduct(userId, product.id, { trackInventory: false });
  } catch (e) {
    blockedTrack =
      e instanceof Error &&
      /Track Inventory cannot be changed after stock movements/i.test(e.message);
    console.log("track_block_msg", e instanceof Error ? e.message : e);
  }
  assert(blockedTrack, "trackInventory change blocked after movements");

  // Non-sensitive fields still editable
  const after = await catalog.updateProduct(userId, product.id, {
    name: "QA Edit After Movement",
    sellingPrice: 15,
  });
  assert(after.product.name === "QA Edit After Movement", "name still editable");
  assert(after.product.type === "goods", "type unchanged");
  assert(after.product.trackInventory === true, "track unchanged");
  console.log("PASS safe fields still editable after movements");

  // Cleanup: soft-delete product (movements remain but product deletedAt set)
  await catalog.deleteProduct(userId, product.id);
  console.log("CLEANUP_OK");
  console.log("ALL_PASS");
}

main()
  .catch((e) => {
    console.error("FAIL", e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
