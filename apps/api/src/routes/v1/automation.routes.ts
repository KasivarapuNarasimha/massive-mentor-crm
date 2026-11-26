import { Router } from "express";
import { requireApiKey, requireScope, type ApiKeyRequest } from "../../middleware/api-key-auth.js";
import { v1RateLimiter } from "../../middleware/v1-rate-limiter.js";
import {
  triggerAutomation,
  getAutomationExecution,
  listAutomationExecutions,
} from "../../services/v1-automation.service.js";

const router: Router = Router();

router.use(requireApiKey as any);
router.use(v1RateLimiter as any);

/**
 * POST /v1/automations/trigger
 * Triggers an internal Massive Mentor automation via external webhook/API.
 */
router.post("/trigger", requireScope("automation.trigger") as any, async (req: ApiKeyRequest, res) => {
  try {
    const businessId = req.businessId!;
    const { automationKey, idempotencyKey, payload } = req.body || {};

    if (!automationKey || typeof automationKey !== "string") {
      res.status(400).json({
        error: {
          code: "INVALID_REQUEST",
          message: "Field 'automationKey' is required.",
          status: 400,
        },
      });
      return;
    }

    const result = await triggerAutomation(
      {
        automationKey,
        idempotencyKey,
        payload: payload || {},
        triggerSource: "api",
      },
      businessId
    );

    res.status(200).json({
      success: true,
      data: result,
      meta: {
        timestamp: new Date().toISOString(),
        version: "v1",
      },
    });
  } catch (error: any) {
    if (error.message?.includes("Unknown or unauthorized automationKey")) {
      res.status(400).json({
        error: {
          code: "UNAUTHORIZED_AUTOMATION_KEY",
          message: error.message,
          status: 400,
        },
      });
      return;
    }

    res.status(500).json({
      error: {
        code: "AUTOMATION_TRIGGER_ERROR",
        message: error.message || "Failed to trigger automation",
        status: 500,
      },
    });
  }
});

/**
 * GET /v1/automations/executions/:executionId
 * Fetches status, step output, and metrics for a specific execution.
 */
router.get("/executions/:executionId", requireScope("automation.read") as any, async (req: ApiKeyRequest, res) => {
  try {
    const businessId = req.businessId!;
    const executionId = String(req.params.executionId);

    const result = await getAutomationExecution(executionId, businessId);

    if (!result) {
      res.status(404).json({
        error: {
          code: "EXECUTION_NOT_FOUND",
          message: `Automation execution with ID '${executionId}' not found.`,
          status: 404,
        },
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: result,
      meta: {
        timestamp: new Date().toISOString(),
        version: "v1",
      },
    });
  } catch (error: any) {
    res.status(500).json({
      error: {
        code: "EXECUTION_FETCH_ERROR",
        message: error.message || "Failed to fetch execution status",
        status: 500,
      },
    });
  }
});

/**
 * GET /v1/automations/executions
 * Lists recent executions for this tenant.
 */
router.get("/executions", requireScope("automation.read") as any, async (req: ApiKeyRequest, res) => {
  try {
    const businessId = req.businessId!;
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));

    const list = await listAutomationExecutions(businessId, limit);

    res.status(200).json({
      success: true,
      data: list,
      meta: {
        count: list.length,
        timestamp: new Date().toISOString(),
        version: "v1",
      },
    });
  } catch (error: any) {
    res.status(500).json({
      error: {
        code: "EXECUTIONS_LIST_ERROR",
        message: error.message || "Failed to list executions",
        status: 500,
      },
    });
  }
});

export default router;
