import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { resolveWorkspaceContext } from "../middleware/workspace-context.js";
import {
  getCurrentBusiness,
  completeOnboarding,
  updateTourProgress,
  getOnboardingChecklist,
  dismissChecklist,
  reopenChecklist,
  getRevenueTarget,
  updateRevenueTarget,
} from "../controllers/business.controller.js";

const router: Router = Router();

/** Active business + tenant context (ensures default business on first access) */
router.get("/current", requireAuth, getCurrentBusiness);

/** Self-service onboarding wizard persistence (admin only) */
router.put(
  "/onboarding",
  requireAuth,
  requireRole(["owner", "admin", "business_admin", "ceo", "super_admin"]),
  completeOnboarding
);

/** Interactive product tour progress tracking */
router.post("/tour-progress", requireAuth, updateTourProgress);

/** Getting started dashboard checklist */
router.get("/checklist", requireAuth, getOnboardingChecklist);
router.post("/checklist/dismiss", requireAuth, dismissChecklist);
router.post("/checklist/reopen", requireAuth, reopenChecklist);

/** Persistent monthly revenue target (stored in business.settings.revenueTargetMonthly) */
router.get("/revenue-target", requireAuth, resolveWorkspaceContext, getRevenueTarget);
router.put(
  "/revenue-target",
  requireAuth,
  resolveWorkspaceContext,
  requireRole(["owner", "admin", "business_admin", "ceo", "super_admin"]),
  updateRevenueTarget
);

export default router;
