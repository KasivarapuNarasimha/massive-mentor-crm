import { Router } from "express";
import healthRoutes from "./health.routes.js";
import aiRoutes from "./ai.routes.js";
import automationRoutes from "./automation.routes.js";

const router: Router = Router();

// Mount public health
router.use("/", healthRoutes);

// Mount AI and automation endpoints
router.use("/ai", aiRoutes);
router.use("/automations", automationRoutes);

export default router;
