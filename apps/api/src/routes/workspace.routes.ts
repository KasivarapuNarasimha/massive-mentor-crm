import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { getUserWorkspaces } from "../controllers/workspace.controller.js";

const router: Router = Router();

router.get("/", requireAuth, getUserWorkspaces);

export default router;
