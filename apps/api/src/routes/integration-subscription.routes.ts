import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { resolveWorkspaceContext } from "../middleware/workspace-context.js";
import {
  getSubscriptions,
  createOrder,
  verifyPayment,
  cancelSub,
  handleWebhook,
} from "../controllers/integration-subscription.controller.js";

const router: Router = Router();

// Public webhook route (processed idempotently via payload signature / metadata)
router.post("/webhook", handleWebhook);

// Protected workspace-scoped subscription routes
router.use(requireAuth);
router.use(resolveWorkspaceContext);

router.get("/", getSubscriptions);
router.post("/order", createOrder);
router.post("/verify", verifyPayment);
router.post("/cancel", cancelSub);

export default router;
