import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import {
  getCurrentBusiness,
  completeOnboarding,
  updateTourProgress,
  getOnboardingChecklist,
  dismissChecklist,
  reopenChecklist,
} from "../controllers/business.controller.js";

const router: Router = Router();

/** Active business + tenant context (ensures default business on first access) */
router.get("/current", requireAuth, getCurrentBusiness);

/** Self-service onboarding wizard persistence */
router.put("/onboarding", requireAuth, completeOnboarding);

/** Interactive product tour progress tracking */
router.post("/tour-progress", requireAuth, updateTourProgress);

/** Getting started dashboard checklist */
router.get("/checklist", requireAuth, getOnboardingChecklist);
router.post("/checklist/dismiss", requireAuth, dismissChecklist);
router.post("/checklist/reopen", requireAuth, reopenChecklist);

export default router;
