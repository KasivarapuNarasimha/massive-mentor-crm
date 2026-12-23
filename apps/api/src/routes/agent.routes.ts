import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { resolveWorkspaceContext } from "../middleware/workspace-context.js";
import {
  createRun,
  listRuns,
  getRunDetails,
  pauseRun,
  resumeRun,
  cancelRun,
  retryRun,
  listApprovals,
  getApprovalDetails,
  respondApproval,
  getBudgetStatus,
  updateBudgetPolicy,
  toggleEmergencyStop,
  listAgentManifests,
  delegateSubtask,
  getRunTree,
  getSpendAnalytics,
} from "../controllers/agent.controller.js";
import { streamAgentRun } from "../controllers/agent-stream.controller.js";
import {
  listChatConversationsHandler,
  createChatConversationHandler,
  getChatConversationHandler,
  sendChatMessageHandler,
  updateChatPlanHandler,
  launchChatMissionHandler,
} from "../controllers/agent-chat.controller.js";
import {
  listWorkflows,
  validateWorkflow,
  saveWorkflow,
  deleteWorkflow,
  launchWorkflow,
  listSchedulesHandler,
  createScheduleHandler,
  updateScheduleHandler,
  pauseScheduleHandler,
  resumeScheduleHandler,
  deleteScheduleHandler,
} from "../controllers/agent-workflow.controller.js";
import {
  launchAutonomousOrchestration,
  propagateChildResultEndpoint,
  getOrchestrationTraceEndpoint,
} from "../controllers/agent-orchestration.controller.js";

const router: Router = Router();
const requireFounderOrAdmin = requireRole(["owner", "admin", "business_admin", "ceo", "super_admin"]);

// Manifests (Public to authenticated members)
router.get("/manifests", requireAuth, listAgentManifests);

// Analytics
router.get("/analytics/spend", requireAuth, resolveWorkspaceContext, getSpendAnalytics);

// Runs
router.post("/runs", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, createRun);
router.get("/runs", requireAuth, resolveWorkspaceContext, listRuns);
router.get("/runs/:id", requireAuth, resolveWorkspaceContext, getRunDetails);
router.get("/runs/:id/tree", requireAuth, resolveWorkspaceContext, getRunTree);
router.get("/runs/:id/stream", requireAuth, resolveWorkspaceContext, streamAgentRun);
router.post("/runs/:id/delegate", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, delegateSubtask);

// Execution controls
router.post("/runs/:id/pause", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, pauseRun);
router.post("/runs/:id/resume", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, resumeRun);
router.post("/runs/:id/cancel", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, cancelRun);
router.post("/runs/:id/retry", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, retryRun);

// Approvals (Approval Inbox)
router.get("/approvals", requireAuth, resolveWorkspaceContext, listApprovals);
router.get("/approvals/:id", requireAuth, resolveWorkspaceContext, getApprovalDetails);
router.post("/approvals/:id/respond", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, respondApproval);

// Multi-Agent Collaboration Workflows (Canvas & Orchestration)
router.get("/workflows", requireAuth, resolveWorkspaceContext, listWorkflows);
router.post("/workflows/validate", requireAuth, resolveWorkspaceContext, validateWorkflow);
router.post("/workflows", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, saveWorkflow);
router.delete("/workflows/:id", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, deleteWorkflow);
router.post("/workflows/launch", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, launchWorkflow);

// Persistent AI Workflow Schedules & Triggers
router.get("/schedules", requireAuth, resolveWorkspaceContext, listSchedulesHandler);
router.post("/schedules", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, createScheduleHandler);
router.put("/schedules/:id", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, updateScheduleHandler);
router.post("/schedules/:id/pause", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, pauseScheduleHandler);
router.post("/schedules/:id/resume", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, resumeScheduleHandler);
router.delete("/schedules/:id", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, deleteScheduleHandler);

// Milestone D.5 Autonomous Multi-Agent Orchestration & Result Propagation
router.post("/orchestrate", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, launchAutonomousOrchestration);
router.post("/runs/:id/child-result", requireAuth, resolveWorkspaceContext, propagateChildResultEndpoint);
router.get("/runs/:id/orchestration", requireAuth, resolveWorkspaceContext, getOrchestrationTraceEndpoint);

// Budget & Emergency Stop
router.get("/budget", requireAuth, resolveWorkspaceContext, getBudgetStatus);
router.put("/budget", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, updateBudgetPolicy);
router.patch("/budget", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, updateBudgetPolicy);
router.post("/emergency-stop", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, toggleEmergencyStop);

// Conversational AI Workforce Command Center
router.get("/chat/conversations", requireAuth, resolveWorkspaceContext, listChatConversationsHandler);
router.post("/chat/conversations", requireAuth, resolveWorkspaceContext, createChatConversationHandler);
router.get("/chat/conversations/:id", requireAuth, resolveWorkspaceContext, getChatConversationHandler);
router.post("/chat/conversations/:id/message", requireAuth, resolveWorkspaceContext, sendChatMessageHandler);
router.put("/chat/conversations/:id/plan", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, updateChatPlanHandler);
router.post("/chat/conversations/:id/launch", requireAuth, resolveWorkspaceContext, requireFounderOrAdmin, launchChatMissionHandler);

export default router;
