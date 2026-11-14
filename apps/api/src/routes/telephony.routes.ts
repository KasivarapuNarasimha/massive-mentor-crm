/**
 * Telephony Routes
 * Mounts Cloud Telephony API endpoints
 */

import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import {
  getConfig,
  updateConfig,
  testConnection,
  getTeamMembers,
  getAgents,
  updateAgent,
  deleteAgent,
  setAgentStatus,
  initiateCall,
  endCall,
  addCallNote,
  getCallHistory,
  getCallById,
  getAnalytics,
  handleSmartfloWebhook,
  handleAinvoxFlow,
  handleAinvoxCallStatusWebhook,
  handleAinvoxRecordStatusWebhook,
} from "../controllers/telephony.controller.js";

const router: Router = Router();

// -------------------------------------------------------------------------
// Protected Tenant Endpoints (require authentication & active business)
// -------------------------------------------------------------------------
router.get("/config", requireAuth, getConfig);
router.post("/config", requireAuth, updateConfig);
router.post("/test-connection", requireAuth, testConnection);

router.get("/team-members", requireAuth, getTeamMembers);
router.get("/agents", requireAuth, getAgents);
router.post("/agents", requireAuth, updateAgent);
router.delete("/agents/:agentId", requireAuth, deleteAgent);
router.post("/agents/status", requireAuth, setAgentStatus);

router.post("/call/initiate", requireAuth, initiateCall);
router.post("/call/end", requireAuth, endCall);
router.post("/call/:callId/note", requireAuth, addCallNote);
router.get("/call/history", requireAuth, getCallHistory);
router.get("/call/:id", requireAuth, getCallById);

router.get("/analytics", requireAuth, getAnalytics);

// -------------------------------------------------------------------------
// Public Webhook & Call Flow Endpoints (Smartflo & Ainvox)
// -------------------------------------------------------------------------
router.post("/webhooks/smartflo", handleSmartfloWebhook);

// Ainvox Dynamic Call Control Flow
router.post("/ainvox/flow/:sessionToken", handleAinvoxFlow);
router.get("/ainvox/flow/:sessionToken", handleAinvoxFlow);

// Ainvox Webhook Callbacks
router.post("/webhooks/ainvox/call-status", handleAinvoxCallStatusWebhook);
router.post("/webhooks/ainvox/record-status", handleAinvoxRecordStatusWebhook);

export default router;
