import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { requireModule } from "../middleware/requireModule.js";
import * as ctrl from "../controllers/erp.controller.js";
import * as reCtrl from "../controllers/real-estate.controller.js";

const router: Router = Router();

const erpDash = requireModule("erp", "finance", "approvals");
const erpOps = requireModule(
  "erp",
  "finance",
  "erp_products",
  "erp_inventory",
  "erp_vendors",
  "erp_purchases",
  "erp_sales"
);

const realEstateOps = requireModule(
  "erp",
  "finance",
  "erp_products",
  "erp_sales",
  "deals",
  "leads",
  "field_sales"
);

router.get("/dashboard", requireAuth, erpDash, ctrl.dashboard);

router.get("/products", requireAuth, erpOps, ctrl.listProducts);
router.post("/products", requireAuth, erpOps, ctrl.createProduct);
router.put("/products/:id", requireAuth, erpOps, ctrl.updateProduct);
router.delete("/products/:id", requireAuth, erpOps, ctrl.deleteProduct);

router.get("/categories", requireAuth, erpOps, ctrl.listCategories);
router.post("/categories", requireAuth, erpOps, ctrl.createCategory);
router.put("/categories/:id", requireAuth, erpOps, ctrl.updateCategory);
router.delete("/categories/:id", requireAuth, erpOps, ctrl.deleteCategory);

router.get("/warehouses", requireAuth, erpOps, ctrl.listWarehouses);
router.post("/warehouses", requireAuth, erpOps, ctrl.createWarehouse);
router.put("/warehouses/:id", requireAuth, erpOps, ctrl.updateWarehouse);

router.get("/inventory", requireAuth, erpOps, ctrl.listInventory);
router.get("/stock-movements", requireAuth, erpOps, ctrl.listStockMovements);
router.post("/stock-movements", requireAuth, erpOps, ctrl.createStockMovement);

router.get("/vendors", requireAuth, erpOps, ctrl.listVendors);
router.post("/vendors", requireAuth, erpOps, ctrl.createVendor);
router.put("/vendors/:id", requireAuth, erpOps, ctrl.updateVendor);
router.delete("/vendors/:id", requireAuth, erpOps, ctrl.deleteVendor);

router.get("/purchase-orders", requireAuth, erpOps, ctrl.listPurchaseOrders);
router.post("/purchase-orders", requireAuth, erpOps, ctrl.createPurchaseOrder);
router.post("/purchase-orders/:id/send", requireAuth, erpOps, ctrl.sendPurchaseOrder);
router.post("/purchase-orders/:id/cancel", requireAuth, erpOps, ctrl.cancelPurchaseOrder);

router.get("/goods-receipts", requireAuth, erpOps, ctrl.listGoodsReceipts);
router.post("/goods-receipts", requireAuth, erpOps, ctrl.createGoodsReceipt);
router.post("/goods-receipts/:id/post", requireAuth, erpOps, ctrl.postGoodsReceipt);

router.get("/purchase-returns", requireAuth, erpOps, ctrl.listPurchaseReturns);
router.post("/purchase-returns", requireAuth, erpOps, ctrl.createPurchaseReturn);
router.post("/purchase-returns/:id/post", requireAuth, erpOps, ctrl.postPurchaseReturn);

router.get("/sales-orders", requireAuth, erpOps, ctrl.listSalesOrders);
router.post("/sales-orders", requireAuth, erpOps, ctrl.createSalesOrder);
router.get("/sales-orders/from-deal/:id", requireAuth, erpOps, ctrl.dealSalesOrderPrefill);
router.get("/sales-orders/:id", requireAuth, erpOps, ctrl.getSalesOrder);
router.put("/sales-orders/:id", requireAuth, erpOps, ctrl.updateSalesOrder);
router.post("/sales-orders/:id/confirm", requireAuth, erpOps, ctrl.confirmSalesOrder);
router.post("/sales-orders/:id/cancel", requireAuth, erpOps, ctrl.cancelSalesOrder);
router.post("/sales-orders/:id/post", requireAuth, erpOps, ctrl.postSalesOrder);

// Real Estate Plot Inventory & Concurrency
router.post("/real-estate/ventures/:warehouseId/bulk-plots", requireAuth, erpOps, reCtrl.generateBulkPlots);
router.get("/real-estate/ventures/:warehouseId/plots", requireAuth, realEstateOps, reCtrl.listVenturePlots);
router.post("/real-estate/plots/:productId/reserve", requireAuth, realEstateOps, reCtrl.reservePlot);
router.post("/real-estate/plots/:productId/release", requireAuth, realEstateOps, reCtrl.releasePlot);
router.post("/real-estate/plots/:productId/book", requireAuth, erpOps, reCtrl.bookPlot);

// Phase 3: Digital Plot Layout Management & Viewer
router.get("/real-estate/ventures/:warehouseId/layout", requireAuth, realEstateOps, reCtrl.getVentureLayout);
router.put("/real-estate/ventures/:warehouseId/layout-config", requireAuth, erpOps, reCtrl.updateLayoutConfig);
router.put("/real-estate/ventures/:warehouseId/plot-coordinates", requireAuth, erpOps, reCtrl.updatePlotCoordinates);
router.post("/real-estate/ventures/:warehouseId/generate-grid-layout", requireAuth, erpOps, reCtrl.generateGridLayout);
router.post(
  "/real-estate/ventures/:warehouseId/upload-layout-image",
  requireAuth,
  erpOps,
  reCtrl.layoutUploadMiddleware,
  reCtrl.uploadLayoutImage
);
router.get("/real-estate/ventures/:warehouseId/layout-image", reCtrl.streamLayoutImage);

export default router;
