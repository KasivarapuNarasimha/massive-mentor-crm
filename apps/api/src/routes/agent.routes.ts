import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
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
  listWorkflows,
  validateWorkflow,
  saveWorkflow,
  deleteWorkflow,
  launchWorkflow,
} from "../controllers/agent-workflow.controller.js";
import {
  launchAutonomousOrchestration,
  propagateChildResultEndpoint,
  getOrchestrationTraceEndpoint,
} from "../controllers/agent-orchestration.controller.js";

const router: Router = Router();

// Manifests (Public to authenticated members)
router.get("/manifests", requireAuth, listAgentManifests);

// Analytics
router.get("/analytics/spend", requireAuth, getSpendAnalytics);

// Runs
router.post("/runs", requireAuth, createRun);
router.get("/runs", requireAuth, listRuns);
router.get("/runs/:id", requireAuth, getRunDetails);
router.get("/runs/:id/tree", requireAuth, getRunTree);
router.get("/runs/:id/stream", requireAuth, streamAgentRun);
router.post("/runs/:id/delegate", requireAuth, delegateSubtask);

// Execution controls
router.post("/runs/:id/pause", requireAuth, pauseRun);
router.post("/runs/:id/resume", requireAuth, resumeRun);
router.post("/runs/:id/cancel", requireAuth, cancelRun);
router.post("/runs/:id/retry", requireAuth, retryRun);

// Approvals (Approval Inbox)
router.get("/approvals", requireAuth, listApprovals);
router.get("/approvals/:id", requireAuth, getApprovalDetails);
router.post("/approvals/:id/respond", requireAuth, respondApproval);

// Multi-Agent Collaboration Workflows (Canvas & Orchestration)
router.get("/workflows", requireAuth, listWorkflows);
router.post("/workflows/validate", requireAuth, validateWorkflow);
router.post("/workflows", requireAuth, saveWorkflow);
router.delete("/workflows/:id", requireAuth, deleteWorkflow);
router.post("/workflows/launch", requireAuth, launchWorkflow);

// Milestone D.5 Autonomous Multi-Agent Orchestration & Result Propagation
router.post("/orchestrate", requireAuth, launchAutonomousOrchestration);
router.post("/runs/:id/child-result", requireAuth, propagateChildResultEndpoint);
router.get("/runs/:id/orchestration", requireAuth, getOrchestrationTraceEndpoint);

// Budget & Emergency Stop
router.get("/budget", requireAuth, getBudgetStatus);
router.put("/budget", requireAuth, updateBudgetPolicy);
router.patch("/budget", requireAuth, updateBudgetPolicy);
router.post("/emergency-stop", requireAuth, toggleEmergencyStop);

export default router;
