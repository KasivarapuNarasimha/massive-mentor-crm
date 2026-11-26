import { Router } from "express";

const router: Router = Router();

router.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    platform: "Massive Mentor AI Automation Platform",
    version: "1.0.0",
    service: "public-api-v1",
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    docs: "https://api.massivementor.in/v1/docs",
  });
});

export default router;
