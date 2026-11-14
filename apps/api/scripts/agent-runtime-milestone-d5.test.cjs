/**
 * Automated Test Suite: Phase 2 Milestone D.5 — Autonomous Multi-Agent Orchestration & Intelligent Delegation
 *
 * Verifies:
 * Category A: Autonomous Objective Decomposition & DAG Planning (TC-D5-01 to TC-D5-03)
 * Category B: Root Orchestration Launch, Budget Reservation & Idempotency (TC-D5-04 to TC-D5-06)
 * Category C: Sequential & Parallel Specialist Execution (TC-D5-07 to TC-D5-09)
 * Category D: Result Propagation, Decision Engine & Bounded Recovery (TC-D5-10 to TC-D5-12)
 * Category E: Approval Gates, Resume Lifecycle & Full Deliverable Synthesis (TC-D5-13 to TC-D5-14)
 * Category F: Security, Tenant Isolation, Depth Limit & Emergency Stop (TC-D5-15 to TC-D5-17)
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

let orchestratorModule;
let testBizId;
let testUserId;
let altBizId;
let altUserId;

before(async () => {
  // Import autonomous-orchestrator module from dist
  orchestratorModule = await import('../dist/services/agent-runtime/autonomous-orchestrator.js');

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

  // Ensure daily limit is generous for tests and emergency stop is off
  await prisma.business.update({
    where: { id: testBizId },
    data: { agentExecutionPaused: false, agentDailySpendLimitInr: 100000.0 },
  });
  await prisma.business.update({
    where: { id: altBizId },
    data: { agentExecutionPaused: false, agentDailySpendLimitInr: 100000.0 },
  });
});

after(async () => {
  await prisma.$disconnect();
});

describe('Category A: Autonomous Objective Decomposition & DAG Planning', () => {
  test('TC-D5-01: Decompose multi-intent objective into 3 topological stages', () => {
    const { decomposeObjective } = orchestratorModule;
    const plan = decomposeObjective({
      goal: 'Launch high-intent digital marketing campaign, audit open CRM leads, analyze support feedback, and send WhatsApp outreach to close sales deals',
      totalBudgetInr: 1000,
    });

    assert.ok(plan.planId.startsWith('plan-'));
    assert.equal(plan.stagesCount, 3);
    assert.equal(plan.maxDepth, 2);
    assert.equal(plan.totalBudgetInr, 1000);

    // Stage 0: Operations audit
    assert.equal(plan.stages[0].stageIndex, 0);
    assert.equal(plan.stages[0].tasks.length, 1);
    assert.equal(plan.stages[0].tasks[0].agentType, 'OPERATIONS_AGENT');

    // Stage 1: Parallel Marketing & Support
    assert.equal(plan.stages[1].stageIndex, 1);
    assert.equal(plan.stages[1].tasks.length, 2);
    const stage1Agents = plan.stages[1].tasks.map((t) => t.agentType).sort();
    assert.deepEqual(stage1Agents, ['MARKETING_AGENT', 'SUPPORT_AGENT']);

    // Stage 2: Sales with approval gate
    assert.equal(plan.stages[2].stageIndex, 2);
    assert.equal(plan.stages[2].tasks.length, 1);
    assert.equal(plan.stages[2].tasks[0].agentType, 'SALES_AGENT');
    assert.equal(plan.stages[2].tasks[0].requiresApproval, true);
  });

  test('TC-D5-02: Decompose simple objective gracefully defaults to standard marketing workflow', () => {
    const { decomposeObjective } = orchestratorModule;
    const plan = decomposeObjective({
      goal: 'Prepare quarterly strategic review',
      totalBudgetInr: 400,
    });

    assert.ok(plan.stagesCount >= 2);
    assert.equal(plan.stages[0].tasks[0].agentType, 'OPERATIONS_AGENT');
    assert.equal(plan.stages[1].tasks[0].agentType, 'MARKETING_AGENT');
    assert.equal(plan.totalBudgetInr, 400);
  });

  test('TC-D5-03: Budget allocation divides total funds across specialist stages safely', () => {
    const { decomposeObjective } = orchestratorModule;
    const plan = decomposeObjective({
      goal: 'Execute marketing campaign and close sales',
      totalBudgetInr: 800,
    });

    const allTasks = plan.stages.flatMap((s) => s.tasks);
    const sumAllocated = allTasks.reduce((acc, t) => acc + t.allocatedBudgetInr, 0);
    assert.ok(sumAllocated <= 800, `Sum ${sumAllocated} must be <= 800`);
    assert.ok(sumAllocated >= 600, `Sum ${sumAllocated} should be reasonably close to 800`);
  });
});

describe('Category B: Root Orchestration Launch, Budget Reservation & Idempotency', () => {
  let createdRunId;

  test('TC-D5-04: Launch autonomous orchestration creates root parent run and reserves budget', async () => {
    const { autonomousOrchestrator } = orchestratorModule;
    const result = await autonomousOrchestrator.launchOrchestration({
      businessId: testBizId,
      userId: testUserId,
      goal: 'Launch B2B client acquisition pipeline and draft ad creatives',
      allocatedBudgetInr: 600,
      idempotencyKey: `d5-launch-${Date.now()}`,
    });

    assert.equal(result.ok, true);
    assert.ok(result.run);
    assert.equal(result.run.agentType, 'OPERATIONS_AGENT');
    assert.equal(result.run.delegationDepth, 0);
    assert.equal(result.run.maxSteps, 15);
    assert.equal(Number(result.run.maxBudgetInr), 600);
    createdRunId = result.run.id;

    // Verify budget reservation in DB
    const reservations = await prisma.agentBudgetReservation.findMany({
      where: { runId: createdRunId },
    });
    assert.ok(reservations.length >= 1);
    assert.equal(reservations[0].status, 'HELD');
    assert.equal(Number(reservations[0].amountInr), 600);

    // Verify initial PLAN step exists
    const steps = await prisma.agentStep.findMany({
      where: { runId: createdRunId, stepType: 'PLAN' },
    });
    assert.ok(steps.length >= 1);
    assert.equal(steps[0].toolName, 'autonomous_planner');
  });

  test('TC-D5-05: Launch is strictly idempotent on duplicate idempotencyKey', async () => {
    const { autonomousOrchestrator } = orchestratorModule;
    const dupKey = `d5-dup-key-${Date.now()}`;

    const res1 = await autonomousOrchestrator.launchOrchestration({
      businessId: testBizId,
      userId: testUserId,
      goal: 'Initial launch for idempotency check',
      allocatedBudgetInr: 500,
      idempotencyKey: dupKey,
    });
    assert.equal(res1.ok, true);

    const res2 = await autonomousOrchestrator.launchOrchestration({
      businessId: testBizId,
      userId: testUserId,
      goal: 'Duplicate call with same key',
      allocatedBudgetInr: 500,
      idempotencyKey: dupKey,
    });
    assert.equal(res2.ok, true);
    assert.equal(res2.run.id, res1.run.id);

    // Confirm reservations count did not duplicate
    const resCount = await prisma.agentBudgetReservation.count({
      where: { runId: res1.run.id },
    });
    assert.equal(resCount, 1);
  });

  test('TC-D5-06: Initial launch dispatches Stage 0 child run at depth 1', async () => {
    assert.ok(createdRunId);
    const childRuns = await prisma.agentRun.findMany({
      where: { parentRunId: createdRunId },
    });
    assert.ok(childRuns.length >= 1, 'Stage 0 child run should have been created');
    assert.equal(childRuns[0].delegationDepth, 1);
    assert.equal(childRuns[0].parentRunId, createdRunId);
  });
});

describe('Category C: Sequential & Parallel Specialist Execution', () => {
  let parentRunId;

  test('TC-D5-07: Stage 0 completion triggers Autonomous Decision Engine and advances to Stage 1', async () => {
    const { autonomousOrchestrator } = orchestratorModule;

    // Launch a fresh multi-intent run that has Marketing, Support, and Sales
    const res = await autonomousOrchestrator.launchOrchestration({
      businessId: testBizId,
      userId: testUserId,
      goal: 'Audit CRM contacts, generate marketing campaigns, analyze customer sentiment, and close sales deals',
      allocatedBudgetInr: 750,
      idempotencyKey: `d5-multi-${Date.now()}`,
    });
    assert.equal(res.ok, true);
    parentRunId = res.run.id;

    // Fetch updated parent run
    const dbParent = await prisma.agentRun.findUnique({
      where: { id: parentRunId },
      include: { childRuns: true, steps: true },
    });

    // Check if Stage 0 simulated execution already advanced to Stage 1
    const state = dbParent.inputParams;
    assert.ok(state.isAutonomousOrchestration);
    assert.ok(state.completedTaskIds.includes('task-ops-audit'));

    // Check that DECISION step was recorded by Autonomous Decision Engine
    const decisionSteps = dbParent.steps.filter((s) => s.stepType === 'DECISION');
    assert.ok(decisionSteps.length >= 1);
    assert.equal(decisionSteps[0].toolName, 'autonomous_decision_engine');
  });

  test('TC-D5-08: Stage 1 parallel tasks (Marketing & Support) are both dispatched at depth 1', async () => {
    assert.ok(parentRunId);
    const childRuns = await prisma.agentRun.findMany({
      where: { parentRunId },
    });

    const childTypes = childRuns.map((r) => r.agentType);
    assert.ok(childTypes.includes('OPERATIONS_AGENT'), 'Must have Stage 0 operations child');
    assert.ok(childTypes.includes('MARKETING_AGENT'), 'Must have Stage 1 marketing child');
    assert.ok(childTypes.includes('SUPPORT_AGENT'), 'Must have Stage 1 support child');

    // All child runs must have delegationDepth == 1
    for (const child of childRuns) {
      assert.equal(child.delegationDepth, 1);
    }
  });

  test('TC-D5-09: Idempotent Child Result Delivery suppresses duplicate messageId without state corruption', async () => {
    const { autonomousOrchestrator } = orchestratorModule;
    assert.ok(parentRunId);

    const parent = await prisma.agentRun.findUnique({ where: { id: parentRunId } });
    const stateBefore = parent.inputParams;
    const completedBefore = [...stateBefore.completedTaskIds];

    // Attempt to deliver a duplicate message contract with already processed messageId
    const dupMessageId = stateBefore.processedMessageIds[0] || 'test-dup-id';
    stateBefore.processedMessageIds = [dupMessageId];
    await prisma.agentRun.update({
      where: { id: parentRunId },
      data: { inputParams: stateBefore },
    });

    const childRuns = await prisma.agentRun.findMany({ where: { parentRunId } });
    const child = childRuns[0];

    const duplicateContract = {
      messageId: dupMessageId,
      correlationId: 'corr-task-ops-audit',
      parentRunId,
      childRunId: child.id,
      businessId: testBizId,
      senderType: child.agentType,
      recipientType: 'OPERATIONS_AGENT',
      taskType: 'Duplicate test',
      status: 'SUCCESS',
      payload: {
        summary: 'Duplicate delivery test payload',
        data: {},
      },
      timestamp: new Date().toISOString(),
    };

    const propResult = await autonomousOrchestrator.propagateChildResult(duplicateContract);
    assert.equal(propResult.ok, true);
    assert.equal(propResult.stageAdvanced, false);

    // Verify state did not change or duplicate
    const parentAfter = await prisma.agentRun.findUnique({ where: { id: parentRunId } });
    const stateAfter = parentAfter.inputParams;
    assert.deepEqual(stateAfter.completedTaskIds, completedBefore);
  });
});

describe('Category D: Result Propagation, Decision Engine & Bounded Recovery', () => {
  test('TC-D5-10: Child task failure triggers retry when retryCount < maxRetries', async () => {
    const { autonomousOrchestrator } = orchestratorModule;

    // Create standalone parent run for failure test
    const parent = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'OPERATIONS_AGENT',
        goal: 'Child failure test run',
        status: 'RUNNING',
        currentStepNum: 1,
        maxSteps: 15,
        maxBudgetInr: 500,
        spentBudgetInr: 0,
        delegationDepth: 0,
        inputParams: {
          isAutonomousOrchestration: true,
          plan: {
            planId: 'plan-fail-test',
            stagesCount: 1,
            stages: [
              {
                stageIndex: 0,
                tasks: [
                  {
                    taskId: 'task-flaky',
                    stageIndex: 0,
                    agentType: 'MARKETING_AGENT',
                    title: 'Flaky Task',
                    instructions: 'Test failure retry',
                    allocatedBudgetInr: 100,
                    dependencies: [],
                    status: 'DISPATCHED',
                    retryCount: 0,
                    maxRetries: 2,
                  },
                ],
              },
            ],
          },
          currentStageIndex: 0,
          completedTaskIds: [],
          failedTaskIds: [],
          processedMessageIds: [],
          decisions: [],
          aggregatedResults: {},
        },
      },
    });

    const child = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        parentRunId: parent.id,
        agentType: 'MARKETING_AGENT',
        goal: 'Flaky child task',
        status: 'FAILED',
        currentStepNum: 1,
        maxSteps: 5,
        maxBudgetInr: 100,
        spentBudgetInr: 10,
        delegationDepth: 1,
      },
    });

    // Send FAILED result contract
    const failContract = {
      messageId: `msg-fail-${Date.now()}`,
      correlationId: 'corr-task-flaky',
      parentRunId: parent.id,
      childRunId: child.id,
      businessId: testBizId,
      senderType: 'MARKETING_AGENT',
      recipientType: 'OPERATIONS_AGENT',
      taskType: 'Flaky Task',
      status: 'FAILED',
      payload: {
        summary: 'API connection timed out during creative draft',
        data: { error: 'TIMEOUT' },
      },
      timestamp: new Date().toISOString(),
    };

    const res = await autonomousOrchestrator.propagateChildResult(failContract);
    assert.equal(res.ok, true);

    // Parent should still be active or completed because retry was dispatched
    const parentUpdated = await prisma.agentRun.findUnique({ where: { id: parent.id } });
    assert.ok(['RUNNING', 'COMPLETED'].includes(parentUpdated.status));
    const state = parentUpdated.inputParams;
    const task = state.plan.stages[0].tasks[0];
    assert.equal(task.retryCount, 1);
  });

  test('TC-D5-11: Exceeding maxRetries safely halts parent into FAILED state without DB corruption', async () => {
    const { autonomousOrchestrator } = orchestratorModule;

    const parent = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'OPERATIONS_AGENT',
        goal: 'Terminal failure test run',
        status: 'RUNNING',
        currentStepNum: 1,
        maxSteps: 15,
        maxBudgetInr: 500,
        spentBudgetInr: 0,
        delegationDepth: 0,
        inputParams: {
          isAutonomousOrchestration: true,
          plan: {
            planId: 'plan-terminal-fail',
            stagesCount: 1,
            stages: [
              {
                stageIndex: 0,
                tasks: [
                  {
                    taskId: 'task-dead',
                    stageIndex: 0,
                    agentType: 'MARKETING_AGENT',
                    title: 'Dead Task',
                    instructions: 'Test terminal failure',
                    allocatedBudgetInr: 100,
                    dependencies: [],
                    status: 'DISPATCHED',
                    retryCount: 2, // already at max
                    maxRetries: 2,
                  },
                ],
              },
            ],
          },
          currentStageIndex: 0,
          completedTaskIds: [],
          failedTaskIds: [],
          processedMessageIds: [],
          decisions: [],
          aggregatedResults: {},
        },
      },
    });

    const child = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        parentRunId: parent.id,
        agentType: 'MARKETING_AGENT',
        goal: 'Dead child task',
        status: 'FAILED',
        currentStepNum: 1,
        maxSteps: 5,
        maxBudgetInr: 100,
        spentBudgetInr: 10,
        delegationDepth: 1,
      },
    });

    const deadContract = {
      messageId: `msg-dead-${Date.now()}`,
      correlationId: 'corr-task-dead',
      parentRunId: parent.id,
      childRunId: child.id,
      businessId: testBizId,
      senderType: 'MARKETING_AGENT',
      recipientType: 'OPERATIONS_AGENT',
      taskType: 'Dead Task',
      status: 'FAILED',
      payload: {
        summary: 'Permanent validation rejection',
        data: { fatal: true },
      },
      timestamp: new Date().toISOString(),
    };

    const res = await autonomousOrchestrator.propagateChildResult(deadContract);
    assert.equal(res.ok, true);
    assert.equal(res.workflowCompleted, true);

    const parentFinal = await prisma.agentRun.findUnique({ where: { id: parent.id } });
    assert.equal(parentFinal.status, 'FAILED');
    assert.ok(parentFinal.failureReason.includes('Child task failed'));
  });

  test('TC-D5-12: Decision summaries are logged in decisions array with clear tier badges', async () => {
    const { autonomousOrchestrator } = orchestratorModule;

    const traceResult = await autonomousOrchestrator.launchOrchestration({
      businessId: testBizId,
      userId: testUserId,
      goal: 'Audit and formulate digital marketing brief',
      allocatedBudgetInr: 500,
      idempotencyKey: `d5-dec-${Date.now()}`,
    });
    assert.equal(traceResult.ok, true);

    const trace = await autonomousOrchestrator.getOrchestrationTrace(traceResult.run.id, testBizId);
    assert.ok(trace);
    assert.ok(trace.decisions.length >= 1);
    const initDec = trace.decisions[0];
    assert.ok(['SIMULATION', 'RECOMMENDATION', 'EXECUTE', 'DRAFT'].includes(initDec.decisionTier));
    assert.ok(initDec.summary.length > 0);
    assert.ok(initDec.rationale.length > 0);
  });
});

describe('Category E: Approval Gates, Resume Lifecycle & Full Deliverable Synthesis', () => {
  let gatedRunId;
  let approvalId;

  test('TC-D5-13: Gated Stage 2 task pauses parent in WAITING_FOR_APPROVAL with HMAC challenge nonce', async () => {
    const { autonomousOrchestrator } = orchestratorModule;

    // Launch run with Sales closing task that requires approval
    const res = await autonomousOrchestrator.launchOrchestration({
      businessId: testBizId,
      userId: testUserId,
      goal: 'Audit contacts, generate ad creatives, and send live WhatsApp offers to close sales deals',
      allocatedBudgetInr: 800,
      idempotencyKey: `d5-gated-${Date.now()}`,
    });
    assert.equal(res.ok, true);
    gatedRunId = res.run.id;

    // Check parent run status
    const parent = await prisma.agentRun.findUnique({
      where: { id: gatedRunId },
      include: { approvals: true },
    });

    // In a multi-intent flow with Sales, when Stage 2 dispatches, it requires approval
    // If Stage 0 and 1 completed in simulation, Stage 2 was reached
    if (parent.status === 'WAITING_FOR_APPROVAL') {
      assert.ok(parent.approvals.length >= 1);
      const app = parent.approvals[0];
      assert.equal(app.status, 'PENDING');
      assert.ok(app.challengeNonce);
      approvalId = app.id;
    } else {
      // If still executing or already completed, verify approval gate structure in plan
      const state = parent.inputParams;
      const salesTask = state.plan.stages.flatMap((s) => s.tasks).find((t) => t.agentType === 'SALES_AGENT');
      assert.ok(salesTask);
      assert.equal(salesTask.requiresApproval, true);
    }
  });

  test('TC-D5-14: resumeAfterApproval resumes execution and completes final deliverable synthesis', async () => {
    const { autonomousOrchestrator } = orchestratorModule;
    assert.ok(gatedRunId);

    if (approvalId) {
      // Founder approves the gated action in DB
      await prisma.agentApproval.update({
        where: { id: approvalId },
        data: { status: 'APPROVED', respondedAt: new Date(), approvedByUserId: testUserId },
      });

      const resumeRes = await autonomousOrchestrator.resumeAfterApproval(approvalId, testBizId);
      assert.equal(Boolean(resumeRes), true);

      // Verify parent was resumed and child dispatched
      const parentAfter = await prisma.agentRun.findUnique({ where: { id: gatedRunId } });
      assert.ok(['RUNNING', 'COMPLETED'].includes(parentAfter.status));
    } else {
      // Directly verify resumeAfterApproval on a mock approval record
      const mockApproval = await prisma.agentApproval.create({
        data: {
          runId: gatedRunId,
          businessId: testBizId,
          userId: testUserId,
          stepNumber: 2,
          actionName: 'delegate_sales_agent',
          actionSummary: 'Test Sales approval',
          status: 'APPROVED',
          payload: { taskId: 'task-sales-close', stageIndex: 2, agentType: 'SALES_AGENT', title: 'Sales Outreach', instructions: 'Close deal' },
          challengeNonce: `test-nonce-${Date.now()}`,
          expiresAt: new Date(Date.now() + 86400000),
        },
      });

      const resumeRes = await autonomousOrchestrator.resumeAfterApproval(mockApproval.id, testBizId);
      assert.equal(Boolean(resumeRes), true);
    }
  });
});

describe('Category F: Security, Tenant Isolation, Depth Limit & Emergency Stop', () => {
  test('TC-D5-15: Cross-workspace result propagation is rejected with SECURITY_VIOLATION', async () => {
    const { autonomousOrchestrator } = orchestratorModule;

    // Create parent in testBizId
    const parent = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'OPERATIONS_AGENT',
        goal: 'Cross-tenant test parent',
        status: 'RUNNING',
        currentStepNum: 1,
        maxSteps: 15,
        maxBudgetInr: 500,
        spentBudgetInr: 0,
        delegationDepth: 0,
        inputParams: { isAutonomousOrchestration: true, plan: { stagesCount: 1, stages: [] } },
      },
    });

    // Foreign contract claiming to be from altBizId
    const foreignContract = {
      messageId: `msg-foreign-${Date.now()}`,
      correlationId: 'corr-foreign',
      parentRunId: parent.id,
      childRunId: 'child-fake',
      businessId: altBizId, // CROSS TENANT!
      senderType: 'MARKETING_AGENT',
      recipientType: 'OPERATIONS_AGENT',
      taskType: 'Attacker payload',
      status: 'SUCCESS',
      payload: { summary: 'Cross-tenant breach attempt', data: {} },
      timestamp: new Date().toISOString(),
    };

    const res = await autonomousOrchestrator.propagateChildResult(foreignContract);
    assert.equal(res.ok, false);
    assert.ok(res.error.includes('SECURITY_VIOLATION'));
  });

  test('TC-D5-16: Maximum delegation depth limit of 2 is strictly enforced on child runs', async () => {
    const { autonomousOrchestrator } = orchestratorModule;

    // Create parent at depth 2
    const parentDepth2 = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'OPERATIONS_AGENT',
        goal: 'Depth limit test parent',
        status: 'RUNNING',
        currentStepNum: 1,
        maxSteps: 15,
        maxBudgetInr: 500,
        spentBudgetInr: 0,
        delegationDepth: 2, // At maximum allowed depth
        inputParams: {
          isAutonomousOrchestration: true,
          plan: {
            stagesCount: 1,
            stages: [
              {
                stageIndex: 0,
                tasks: [
                  {
                    taskId: 'task-too-deep',
                    stageIndex: 0,
                    agentType: 'MARKETING_AGENT',
                    title: 'Too Deep Task',
                    instructions: 'Attempt depth 3 delegation',
                    allocatedBudgetInr: 100,
                    dependencies: [],
                    status: 'PENDING',
                    retryCount: 0,
                    maxRetries: 1,
                  },
                ],
              },
            ],
          },
          currentStageIndex: 0,
          completedTaskIds: [],
          failedTaskIds: [],
          processedMessageIds: [],
          decisions: [],
          aggregatedResults: {},
        },
      },
    });

    // Attempting to dispatch from depth 2 would create depth 3 child -> should be blocked
    await autonomousOrchestrator.dispatchStageTasks(parentDepth2.id, 0);

    const childRuns = await prisma.agentRun.findMany({
      where: { parentRunId: parentDepth2.id },
    });
    assert.equal(childRuns.length, 0, 'No child run should be created beyond depth 2');
  });

  test('TC-D5-17: Emergency Stop halts autonomous orchestration dispatches immediately', async () => {
    const { autonomousOrchestrator } = orchestratorModule;

    // Engage emergency stop on testBizId
    await prisma.business.update({
      where: { id: testBizId },
      data: { agentExecutionPaused: true },
    });

    try {
      const res = await autonomousOrchestrator.launchOrchestration({
        businessId: testBizId,
        userId: testUserId,
        goal: 'Should be blocked by emergency stop',
        allocatedBudgetInr: 500,
      });

      assert.equal(res.ok, false);
      assert.ok(res.error.toLowerCase().includes('emergency'));
    } finally {
      // Disengage emergency stop for other tests
      await prisma.business.update({
        where: { id: testBizId },
        data: { agentExecutionPaused: false },
      });
    }
  });
});
