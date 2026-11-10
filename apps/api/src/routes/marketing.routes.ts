import { Router } from "express";
import { generateMarketing, getMarketingHistory } from "../controllers/marketing.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { requireAiQuota } from "../middleware/aiQuota.js";

const router: Router = Router();

// Endpoint for generating all Marketing AI content
router.post("/generate", requireAuth, requireAiQuota("other"), generateMarketing);

// Endpoint for listing persistent marketing history scoped to active business
router.get("/history", requireAuth, getMarketingHistory);

export default router;
