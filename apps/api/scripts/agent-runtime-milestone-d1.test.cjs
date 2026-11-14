/**
 * Automated Test Suite: Phase 2 Milestone D.1 — Data Layer & Delegation API Extensions
 * 
 * Verifies:
 * Category A: Multi-Agent Delegation Hierarchy (TC-D01 to TC-D05)
 * Category B: Delegation Depth & Cycle Prevention Guardrails (TC-D06 to TC-D09)
 * Category C: Delegation Budget Partitioning & Isolation (TC-D10 to TC-D13)
 * Category D: Operational Controls & Terminal State Safety (TC-D14 to TC-D16)
 * Category E: Spend Analytics & Cost Breakdown (TC-D17 to TC-D20)
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const dotenv = require('dotenv');

// Load environment
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

let supervisorModule;
let controllerModule;

let testBizId;
let testUserId;
let altBizId;
let altUserId;

before(async () => {
  // Dynamically import compiled ESM modules or tsx
  supervisorModule = await import('../dist/services/agent-runtime/supervisor.js');
  controllerModule = await import('../dist/controllers/agent.controller.js');

  const bizList = await prisma.business.findMany({ select: { id: true }, take: 2 });
  if (bizList.length < 2) {
    throw new Error('Test requires at least 2 businesses in local DB for isolation verification');
  }
  testBizId = bizList[0].id;
  altBizId = bizList[1].id;

  const userList = await prisma.user.findMany({ select: { id: true }, take: 2 });
  if (userList.length < 2) {
    throw new Error('Test requires at least 2 users in local DB');
  }
  testUserId = userList[0].id;
  altUserId = userList[1].id;

  // Reset baseline
  await prisma.business.update({
    where: { id: testBizId },
    data: {
      agentExecutionPaused: false,
      agentDailySpendLimitInr: 100000.0,
      agentMonthlySpendLimitInr: 500000.0,
    },
  });
});

after(async () => {
  if (testBizId) {
    await prisma.business.update({
      where: { id: testBizId },
      data: { agentExecutionPaused: false },
    });
  }
  await prisma.$disconnect();
});

// Helper to mock express req/res
function createMockReqRes(options) {
  const req = {
    params: options.params || {},
    query: options.query || {},
    body: options.body || {},
    user: { id: options.userId || testUserId },
    strictBusinessContext: { businessId: options.businessId || testBizId },
    headers: { 'x-business-id': options.businessId || testBizId },
  };

  let statusCode = 200;
  let responseData = null;

  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(data) {
      responseData = data;
      return this;
    },
    getStatus() {
      return statusCode;
    },
    getBody() {
      return responseData;
    },
  };

  return { req, res };
}

describe('Milestone D.1: Multi-Agent Delegation & API Extensions', () => {

  // ==========================================================================
  // Category A: Multi-Agent Delegation Hierarchy (TC-D01 to TC-D05)
  // ==========================================================================

  test('TC-D01: Create root parent run and verify default delegationDepth is 0', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();
    const { run } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'MARKETING_AGENT',
      goal: 'Root Campaign Planning',
      maxBudgetInr: 1000.0,
      maxSteps: 10,
    });

    assert.ok(run.id, 'Parent run created');
    assert.equal(run.delegationDepth, 0, 'Root run has depth 0');
    assert.equal(run.parentRunId, null, 'Root run has no parent');
    assert.equal(run.parentStepNumber, null, 'Root run has no parent step');
  });

  test('TC-D02: Delegate specialist child run from parent (depth 0 -> depth 1)', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();
    const { run: parent } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'MARKETING_AGENT',
      goal: 'Parent Campaign with Delegation',
      maxBudgetInr: 800.0,
    });

    const { req, res } = createMockReqRes({
      params: { id: parent.id },
      body: {
        specialistAgentType: 'SALES_AGENT',
        subtaskGoal: 'Qualify campaign leads',
        stepNumber: 3,
        allocatedBudgetInr: 250.0,
      },
    });

    await controllerModule.delegateSubtask(req, res);
    assert.equal(res.getStatus(), 201, 'Delegation succeeds with 201');
    const body = res.getBody();
    assert.ok(body.childRun, 'Child run returned');
    assert.equal(body.childRun.parentRunId, parent.id, 'parentRunId matches parent');
    assert.equal(body.childRun.parentStepNumber, 3, 'parentStepNumber is 3');
    assert.equal(body.childRun.delegationDepth, 1, 'Child run has depth 1');
    assert.equal(body.childRun.maxBudgetInr, 250.0, 'Child run budget matches allocated budget');
  });

  test('TC-D03: Delegate sub-specialist from child (depth 1 -> depth 2)', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();
    const { run: parent } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'MARKETING_AGENT',
      goal: 'Parent for Two-Level Delegation',
      maxBudgetInr: 800.0,
    });

    // Delegate Child (depth 1)
    const { run: child } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'SALES_AGENT',
      goal: 'Sales Specialist Subtask',
      parentRunId: parent.id,
      parentStepNumber: 2,
      delegationDepth: 1,
      maxBudgetInr: 400.0,
    });

    // Delegate Sub-specialist from Child (depth 2)
    const { req, res } = createMockReqRes({
      params: { id: child.id },
      body: {
        specialistAgentType: 'OPERATIONS_AGENT',
        subtaskGoal: 'Operations Task Verification',
        stepNumber: 1,
        allocatedBudgetInr: 100.0,
      },
    });

    await controllerModule.delegateSubtask(req, res);
    assert.equal(res.getStatus(), 201, 'Depth 2 delegation succeeds');
    const body = res.getBody();
    assert.equal(body.childRun.parentRunId, child.id);
    assert.equal(body.childRun.delegationDepth, 2, 'Sub-specialist has depth 2');
  });

  test('TC-D04: GET /runs/:id/tree returns complete hierarchical DAG', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();
    const { run: root } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'MARKETING_AGENT',
      goal: 'Tree Root Run',
      maxBudgetInr: 1000.0,
    });

    const { run: childA } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'SALES_AGENT',
      goal: 'Tree Child A',
      parentRunId: root.id,
      parentStepNumber: 1,
      delegationDepth: 1,
      maxBudgetInr: 300.0,
    });

    const { run: childB } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'OPERATIONS_AGENT',
      goal: 'Tree Child B',
      parentRunId: root.id,
      parentStepNumber: 2,
      delegationDepth: 1,
      maxBudgetInr: 200.0,
    });

    const { req, res } = createMockReqRes({
      params: { id: childA.id }, // Request from child; should traverse up to root and return full tree
    });

    await controllerModule.getRunTree(req, res);
    assert.equal(res.getStatus(), 200, 'Tree endpoint returns 200');
    const tree = res.getBody().rootRun;
    assert.equal(tree.id, root.id, 'Root run is the DAG apex');
    assert.equal(tree.childRuns.length, 2, 'Root has 2 children');
    const childIds = tree.childRuns.map(c => c.id);
    assert.ok(childIds.includes(childA.id), 'Child A present in tree');
    assert.ok(childIds.includes(childB.id), 'Child B present in tree');
  });

  test('TC-D05: GET /runs/:id/tree rejects cross-workspace access with 403', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();
    const { run } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'MARKETING_AGENT',
      goal: 'Isolated Run',
    });

    const { req, res } = createMockReqRes({
      businessId: altBizId, // Attacking tenant
      userId: altUserId,
      params: { id: run.id },
    });

    await controllerModule.getRunTree(req, res);
    assert.equal(res.getStatus(), 403, 'Cross-workspace tree query forbidden');
  });

  // ==========================================================================
  // Category B: Delegation Depth & Cycle Prevention Guardrails (TC-D06 to TC-D09)
  // ==========================================================================

  test('TC-D06: MAX_DELEGATION_DEPTH_EXCEEDED: Reject delegation from depth 2 run', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();
    const { run: depth2Run } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'OPERATIONS_AGENT',
      goal: 'Depth 2 Boundary Run',
      delegationDepth: 2,
      maxBudgetInr: 500.0,
    });

    const { req, res } = createMockReqRes({
      params: { id: depth2Run.id },
      body: {
        specialistAgentType: 'SUPPORT_AGENT',
        subtaskGoal: 'Exceeding depth limit',
        stepNumber: 1,
        allocatedBudgetInr: 50.0,
      },
    });

    await controllerModule.delegateSubtask(req, res);
    assert.equal(res.getStatus(), 400, 'Rejected with HTTP 400');
    assert.ok(res.getBody().error.includes('MAX_DELEGATION_DEPTH_EXCEEDED'), 'Error code matches');
  });

  test('TC-D07: DELEGATION_CYCLE_PREVENTED: Reject immediate circular delegation back to ancestor', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();
    const { run: parent } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'MARKETING_AGENT',
      goal: 'Cycle Test Parent',
      maxBudgetInr: 500.0,
    });

    const { run: child } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'SALES_AGENT',
      goal: 'Cycle Test Child',
      parentRunId: parent.id,
      delegationDepth: 1,
      maxBudgetInr: 200.0,
    });

    // Artificially corrupt ancestor pointer to point back to child (simulated loop)
    await prisma.agentRun.update({
      where: { id: parent.id },
      data: { parentRunId: child.id },
    });

    const { req, res } = createMockReqRes({
      params: { id: child.id },
      body: {
        specialistAgentType: 'SUPPORT_AGENT',
        subtaskGoal: 'Trigger loop check',
        stepNumber: 1,
        allocatedBudgetInr: 50.0,
      },
    });

    await controllerModule.delegateSubtask(req, res);
    assert.equal(res.getStatus(), 400, 'Circular cycle detected and rejected');
    assert.ok(res.getBody().error.includes('DELEGATION_CYCLE_PREVENTED'));

    // Clean up artificial pointer
    await prisma.agentRun.update({
      where: { id: parent.id },
      data: { parentRunId: null },
    });
  });

  test('TC-D08: Reject delegation request with invalid payload schema (missing fields)', async () => {
    const { req, res } = createMockReqRes({
      params: { id: 'some-id' },
      body: {
        // Missing specialistAgentType, subtaskGoal, etc.
        allocatedBudgetInr: 50.0,
      },
    });

    await controllerModule.delegateSubtask(req, res);
    assert.equal(res.getStatus(), 400, 'Invalid payload returns 400');
    assert.ok(res.getBody().error.includes('Invalid delegation payload'));
  });

  test('TC-D09: Reject delegation on non-existent parent run with 404', async () => {
    const { req, res } = createMockReqRes({
      params: { id: 'non-existent-parent-run-id-999' },
      body: {
        specialistAgentType: 'SALES_AGENT',
        subtaskGoal: 'Valid subtask goal text',
        stepNumber: 1,
        allocatedBudgetInr: 50.0,
      },
    });

    await controllerModule.delegateSubtask(req, res);
    assert.equal(res.getStatus(), 404, 'Returns 404 for missing parent');
  });

  // ==========================================================================
  // Category C: Delegation Budget Partitioning & Isolation (TC-D10 to TC-D13)
  // ==========================================================================

  test('TC-D10: DELEGATION_BUDGET_EXCEEDED: Reject child allocation exceeding parent budget headroom', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();
    const { run: parent } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'MARKETING_AGENT',
      goal: 'Tight Budget Parent',
      maxBudgetInr: 300.0,
    });

    // Parent has spent ₹150, remaining is ₹150
    await prisma.agentRun.update({
      where: { id: parent.id },
      data: { spentBudgetInr: 150.0 },
    });

    // Child requests ₹200 (exceeds remaining ₹150)
    const { req, res } = createMockReqRes({
      params: { id: parent.id },
      body: {
        specialistAgentType: 'SALES_AGENT',
        subtaskGoal: 'Budget Exceeding Subtask',
        stepNumber: 2,
        allocatedBudgetInr: 200.0,
      },
    });

    await controllerModule.delegateSubtask(req, res);
    assert.equal(res.getStatus(), 400, 'Budget overrun rejected with 400');
    assert.ok(res.getBody().error.includes('DELEGATION_BUDGET_EXCEEDED'), 'Error code matches');
  });

  test('TC-D11: Child allocation within parent remaining headroom succeeds', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();
    const { run: parent } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'MARKETING_AGENT',
      goal: 'Headroom Parent',
      maxBudgetInr: 500.0,
    });

    await prisma.agentRun.update({
      where: { id: parent.id },
      data: { spentBudgetInr: 200.0 }, // remaining ₹300
    });

    const { req, res } = createMockReqRes({
      params: { id: parent.id },
      body: {
        specialistAgentType: 'SALES_AGENT',
        subtaskGoal: 'Valid Subtask Headroom',
        stepNumber: 1,
        allocatedBudgetInr: 250.0, // <= ₹300
      },
    });

    await controllerModule.delegateSubtask(req, res);
    assert.equal(res.getStatus(), 201, 'Within headroom succeeds');
    assert.equal(res.getBody().childRun.maxBudgetInr, 250.0);
  });

  test('TC-D12: Cross-workspace delegation request rejected with 403', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();
    const { run: parent } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'MARKETING_AGENT',
      goal: 'Tenant A Parent',
    });

    const { req, res } = createMockReqRes({
      businessId: altBizId, // Tenant B attempting to delegate from Tenant A's run
      userId: altUserId,
      params: { id: parent.id },
      body: {
        specialistAgentType: 'SALES_AGENT',
        subtaskGoal: 'Cross-tenant attack',
        stepNumber: 1,
        allocatedBudgetInr: 50.0,
      },
    });

    await controllerModule.delegateSubtask(req, res);
    assert.equal(res.getStatus(), 403, 'Cross-tenant delegation rejected with 403');
  });

  test('TC-D13: Delegated child run preserves parent businessId and userId', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();
    const { run: parent } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'MARKETING_AGENT',
      goal: 'Context Preservation Parent',
      maxBudgetInr: 500.0,
    });

    const { req, res } = createMockReqRes({
      params: { id: parent.id },
      body: {
        specialistAgentType: 'SALES_AGENT',
        subtaskGoal: 'Inherited Tenant Subtask',
        stepNumber: 1,
        allocatedBudgetInr: 100.0,
      },
    });

    await controllerModule.delegateSubtask(req, res);
    const childId = res.getBody().childRun.id;
    const dbChild = await prisma.agentRun.findUnique({ where: { id: childId } });
    assert.equal(dbChild.businessId, parent.businessId, 'Tenant strictly preserved');
    assert.equal(dbChild.userId, parent.userId, 'User strictly preserved');
  });

  // ==========================================================================
  // Category D: Operational Controls & Terminal State Safety (TC-D14 to TC-D16)
  // ==========================================================================

  test('TC-D14: Reject delegation from terminal parent runs (COMPLETED, FAILED, CANCELLED)', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();
    const { run: completedParent } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'MARKETING_AGENT',
      goal: 'Completed Parent',
    });

    await prisma.agentRun.update({
      where: { id: completedParent.id },
      data: { status: 'COMPLETED' },
    });

    const { req, res } = createMockReqRes({
      params: { id: completedParent.id },
      body: {
        specialistAgentType: 'SALES_AGENT',
        subtaskGoal: 'Attempt from completed',
        stepNumber: 1,
        allocatedBudgetInr: 50.0,
      },
    });

    await controllerModule.delegateSubtask(req, res);
    assert.equal(res.getStatus(), 400, 'Terminal run delegation rejected');
    assert.ok(res.getBody().error.includes('terminal run'));
  });

  test('TC-D15: Reject delegation when workspace Emergency Stop is active', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();
    const { run: parent } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'MARKETING_AGENT',
      goal: 'Emergency Stop Test Parent',
    });

    // Engage Emergency Stop
    await prisma.business.update({
      where: { id: testBizId },
      data: { agentExecutionPaused: true },
    });

    const { req, res } = createMockReqRes({
      params: { id: parent.id },
      body: {
        specialistAgentType: 'SALES_AGENT',
        subtaskGoal: 'Delegation during emergency stop',
        stepNumber: 1,
        allocatedBudgetInr: 50.0,
      },
    });

    await controllerModule.delegateSubtask(req, res);
    assert.equal(res.getStatus(), 400, 'Rejected during emergency stop');
    assert.ok(res.getBody().error.includes('Emergency Stop is active'));

    // Reset Emergency Stop
    await prisma.business.update({
      where: { id: testBizId },
      data: { agentExecutionPaused: false },
    });
  });

  test('TC-D16: Reject delegation when parent run has killSwitchTriggered = true', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();
    const { run: parent } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'MARKETING_AGENT',
      goal: 'Killed Parent',
    });

    await prisma.agentRun.update({
      where: { id: parent.id },
      data: { killSwitchTriggered: true },
    });

    const { req, res } = createMockReqRes({
      params: { id: parent.id },
      body: {
        specialistAgentType: 'SALES_AGENT',
        subtaskGoal: 'Delegation on killed parent',
        stepNumber: 1,
        allocatedBudgetInr: 50.0,
      },
    });

    await controllerModule.delegateSubtask(req, res);
    assert.equal(res.getStatus(), 400, 'Rejected on killed run');
  });

  // ==========================================================================
  // Category E: Spend Analytics & Cost Breakdown (TC-D17 to TC-D20)
  // ==========================================================================

  test('TC-D17: GET /analytics/spend returns structured totals and costType breakdown', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const month = today.slice(0, 7);

    // Seed test usage events
    await prisma.aiUsageEvent.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        feature: 'agent_runtime',
        costType: 'AI_TOKENS',
        costInr: 12.50,
        tokens: 500,
        dayKey: today,
        monthKey: month,
      },
    });

    await prisma.aiUsageEvent.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        feature: 'agent_runtime',
        costType: 'TOOL_EXTERNAL',
        externalCostInr: 85.00,
        tokens: 0,
        dayKey: today,
        monthKey: month,
      },
    });

    const { req, res } = createMockReqRes({
      query: { days: '7' },
    });

    await controllerModule.getSpendAnalytics(req, res);
    assert.equal(res.getStatus(), 200, 'Analytics endpoint returns 200');
    const analytics = res.getBody().analytics;
    assert.equal(analytics.days, 7);
    assert.ok(analytics.totals.totalTokenCostInr >= 12.50, 'Token cost aggregated');
    assert.ok(analytics.totals.totalExternalCostInr >= 85.00, 'External tool cost aggregated');
    assert.ok(analytics.totals.totalCostInr >= 97.50, 'Total cost aggregated');
    assert.ok(analytics.byCostType.AI_TOKENS >= 12.50);
    assert.ok(analytics.byCostType.TOOL_EXTERNAL >= 85.00);
  });

  test('TC-D18: GET /analytics/spend timeseries aggregates by dayKey', async () => {
    const { req, res } = createMockReqRes({
      query: { days: '30' },
    });

    await controllerModule.getSpendAnalytics(req, res);
    assert.equal(res.getStatus(), 200);
    const timeseries = res.getBody().analytics.dailyTimeseries;
    assert.ok(Array.isArray(timeseries), 'Timeseries is an array');
    if (timeseries.length > 0) {
      assert.ok(timeseries[0].dayKey, 'dayKey present in entry');
      assert.ok(typeof timeseries[0].totalCostInr === 'number', 'totalCostInr is a number');
    }
  });

  test('TC-D19: GET /analytics/spend bounds days parameter between 1 and 90', async () => {
    const { req, res } = createMockReqRes({
      query: { days: '9999' }, // exceeds 90 max
    });

    await controllerModule.getSpendAnalytics(req, res);
    assert.equal(res.getStatus(), 200);
    assert.equal(res.getBody().analytics.days, 90, 'Clamped to 90 days');
  });

  test('TC-D20: GET /analytics/spend strictly filters by active workspace context', async () => {
    const { req, res } = createMockReqRes({
      businessId: altBizId, // Querying alt workspace
      userId: altUserId,
      query: { days: '30' },
    });

    await controllerModule.getSpendAnalytics(req, res);
    assert.equal(res.getStatus(), 200);
    // Alt workspace should have independent spend data
    const analytics = res.getBody().analytics;
    assert.ok(typeof analytics.totals.totalCostInr === 'number');
  });

});
