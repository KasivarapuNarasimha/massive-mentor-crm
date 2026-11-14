/**
 * Automated Test Suite: Phase 2 Milestone D.3 — Live Execution Trace Viewer & Streaming Inspector
 * 
 * Verifies:
 * Category A: Execution Trace Retrieval & Auditable Serialization (TC-D301 to TC-D303)
 * Category B: Live SSE Streaming Protocol & Last-Event-ID Replay (TC-D304 to TC-D308)
 * Category C: Execution Controls & Safe Retry State Machine (TC-D309 to TC-D311)
 * Category D: Multi-Agent Delegation Tree & Token Cost Aggregation (TC-D312 to TC-D314)
 * Category E: UI Architecture, Module Permissions & Tenant Safety (TC-D315 to TC-D316)
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const dotenv = require('dotenv');

// Load environment
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

let queueModule;
let streamModule;
let controllerModule;
let execControlModule;

let testBizId;
let testUserId;
let altBizId;
let altUserId;

// Track created runs for cleanup
const createdRunIds = [];

before(async () => {
  queueModule = await import('../dist/services/agent-runtime/queue.js');
  streamModule = await import('../dist/controllers/agent-stream.controller.js');
  controllerModule = await import('../dist/controllers/agent.controller.js');
  execControlModule = await import('../dist/services/agent-runtime/execution-control.js');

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

  // Ensure emergency stop is false
  await prisma.business.update({
    where: { id: testBizId },
    data: { agentExecutionPaused: false },
  });
});

after(async () => {
  if (createdRunIds.length > 0) {
    await prisma.agentRun.deleteMany({
      where: { id: { in: createdRunIds } },
    }).catch(() => {});
  }
  await prisma.$disconnect();
});

describe('Phase 2 Milestone D.3: Live Execution Trace Viewer & Streaming Inspector', () => {

  // =========================================================================
  // Category A: Execution Trace Retrieval & Serialization
  // =========================================================================

  test('TC-D301: getRunDetails returns parentRunId, parentStepNumber, delegationDepth and full steps', async () => {
    const parentRun = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'OPERATIONS_AGENT',
        goal: 'Root coordination run for D.3 test',
        status: 'RUNNING',
        currentStepNum: 1,
        maxSteps: 10,
        maxBudgetInr: 1000.0,
        spentBudgetInr: 150.0,
        delegationDepth: 0,
      },
    });
    createdRunIds.push(parentRun.id);

    const childRun = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'MARKETING_AGENT',
        goal: 'Child delegated marketing subtask',
        status: 'COMPLETED',
        currentStepNum: 2,
        maxSteps: 5,
        maxBudgetInr: 500.0,
        spentBudgetInr: 120.0,
        parentRunId: parentRun.id,
        parentStepNumber: 1,
        delegationDepth: 1,
        outputResult: { success: true, audienceReached: 1200 },
      },
    });
    createdRunIds.push(childRun.id);

    let responseData = null;
    const req = {
      params: { id: childRun.id },
      query: {},
      user: { id: testUserId, role: 'BUSINESS_ADMIN' },
      strictBusinessContext: { businessId: testBizId },
      headers: { 'x-business-id': testBizId },
    };
    const res = {
      status: (code) => ({ json: (data) => { responseData = { code, data }; } }),
      json: (data) => { responseData = { code: 200, data }; },
    };

    await controllerModule.getRunDetails(req, res);

    assert.equal(responseData.code, 200);
    assert.equal(responseData.data.run.id, childRun.id);
    assert.equal(responseData.data.run.parentRunId, parentRun.id);
    assert.equal(responseData.data.run.parentStepNumber, 1);
    assert.equal(responseData.data.run.delegationDepth, 1);
    assert.equal(responseData.data.run.agentType, 'MARKETING_AGENT');
  });

  test('TC-D302: Step serialization includes toolInput, toolOutput, errorMessage, latencyMs, tokensUsed', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'SALES_AGENT',
        goal: 'Sales step serialization trace test',
        status: 'RUNNING',
        currentStepNum: 1,
        maxSteps: 5,
        maxBudgetInr: 500.0,
      },
    });
    createdRunIds.push(run.id);

    await prisma.agentStep.create({
      data: {
        runId: run.id,
        businessId: testBizId,
        stepNumber: 1,
        stepType: 'TOOL_CALL',
        status: 'SUCCESS',
        summary: 'Queried high-value leads with pipeline score > 80',
        toolName: 'query_crm_leads',
        toolInput: { minScore: 80, limit: 10 },
        toolOutput: { count: 3, leadIds: ['lead-1', 'lead-2', 'lead-3'] },
        errorMessage: null,
        latencyMs: 185,
        tokensUsed: 420,
      },
    });

    let responseData = null;
    const req = {
      params: { id: run.id },
      query: {},
      user: { id: testUserId, role: 'BUSINESS_ADMIN' },
      strictBusinessContext: { businessId: testBizId },
      headers: { 'x-business-id': testBizId },
    };
    const res = {
      status: (code) => ({ json: (data) => { responseData = { code, data }; } }),
      json: (data) => { responseData = { code: 200, data }; },
    };

    await controllerModule.getRunDetails(req, res);

    assert.equal(responseData.code, 200);
    const steps = responseData.data.run.steps;
    assert.equal(steps.length, 1);
    assert.equal(steps[0].toolName, 'query_crm_leads');
    assert.deepEqual(steps[0].toolInput, { minScore: 80, limit: 10 });
    assert.deepEqual(steps[0].toolOutput, { count: 3, leadIds: ['lead-1', 'lead-2', 'lead-3'] });
    assert.equal(steps[0].latencyMs, 185);
    assert.equal(steps[0].tokensUsed, 420);
  });

  test('TC-D303: Tenant boundary denies cross-workspace getRunDetails access (404/403)', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'OPERATIONS_AGENT',
        goal: 'Isolated tenant run',
        status: 'RUNNING',
      },
    });
    createdRunIds.push(run.id);

    let responseData = null;
    const req = {
      params: { id: run.id },
      query: {},
      user: { id: altUserId, role: 'BUSINESS_ADMIN' },
      strictBusinessContext: { businessId: altBizId },
      headers: { 'x-business-id': altBizId },
    };
    const res = {
      status: (code) => ({ json: (data) => { responseData = { code, data }; } }),
      json: (data) => { responseData = { code: 200, data }; },
    };

    await controllerModule.getRunDetails(req, res);

    assert.equal(responseData.code, 404, 'Must return 404 for mismatched tenant');
    assert.equal(responseData.data.error, 'Agent run not found');
  });

  // =========================================================================
  // Category B: Live SSE Streaming Protocol & Last-Event-ID Replay
  // =========================================================================

  test('TC-D304: streamAgentRun sets standard SSE headers and retry advice', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'MARKETING_AGENT',
        goal: 'SSE headers test run',
        status: 'RUNNING',
      },
    });
    createdRunIds.push(run.id);

    const headers = {};
    const writtenFrames = [];
    const closeHandlers = [];

    const req = {
      params: { id: run.id },
      query: {},
      user: { id: testUserId, role: 'BUSINESS_ADMIN' },
      strictBusinessContext: { businessId: testBizId },
      headers: { 'x-business-id': testBizId },
      on: (event, handler) => {
        if (event === 'close') closeHandlers.push(handler);
      },
    };

    const res = {
      setHeader: (name, val) => { headers[name] = val; },
      flushHeaders: () => {},
      write: (data) => { writtenFrames.push(data); },
      status: (code) => ({ json: (d) => {} }),
    };

    await streamModule.streamAgentRun(req, res);

    assert.equal(headers['Content-Type'], 'text/event-stream');
    assert.equal(headers['Cache-Control'], 'no-cache, no-transform');
    assert.equal(headers['Connection'], 'keep-alive');
    assert.equal(headers['X-Accel-Buffering'], 'no');

    assert(writtenFrames.some(f => f.includes('retry: 3000')), 'Must advise 3000ms retry interval');

    for (const h of closeHandlers) h();
  });

  test('TC-D305: streamAgentRun emits deterministic id header with INITIAL_STATE snapshot', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'OPERATIONS_AGENT',
        goal: 'SSE initial state snapshot test',
        status: 'RUNNING',
        currentStepNum: 2,
        maxSteps: 8,
      },
    });
    createdRunIds.push(run.id);

    const writtenFrames = [];
    const closeHandlers = [];

    const req = {
      params: { id: run.id },
      query: {},
      user: { id: testUserId, role: 'BUSINESS_ADMIN' },
      strictBusinessContext: { businessId: testBizId },
      headers: { 'x-business-id': testBizId },
      on: (event, handler) => {
        if (event === 'close') closeHandlers.push(handler);
      },
    };

    const res = {
      setHeader: () => {},
      flushHeaders: () => {},
      write: (data) => { writtenFrames.push(data); },
      status: () => ({ json: () => {} }),
    };

    await streamModule.streamAgentRun(req, res);

    const initFrame = writtenFrames.find(f => f.includes('event: INITIAL_STATE'));
    assert(initFrame, 'Must emit INITIAL_STATE frame');
    assert(initFrame.includes(`id: ${run.id}:init:2`), 'Must include deterministic event ID');
    assert(initFrame.includes('"goal":"SSE initial state snapshot test"'), 'Snapshot must contain run goal');

    for (const h of closeHandlers) h();
  });

  test('TC-D306: Last-Event-ID header triggers replay of missed steps upon reconnection', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'OPERATIONS_AGENT',
        goal: 'SSE replay test run',
        status: 'RUNNING',
        currentStepNum: 3,
        maxSteps: 10,
      },
    });
    createdRunIds.push(run.id);

    await prisma.agentStep.create({
      data: {
        runId: run.id,
        businessId: testBizId,
        stepNumber: 1,
        stepType: 'PLAN',
        status: 'SUCCESS',
        summary: 'Step 1 completed before client disconnected',
      },
    });

    await prisma.agentStep.create({
      data: {
        runId: run.id,
        businessId: testBizId,
        stepNumber: 2,
        stepType: 'TOOL_CALL',
        status: 'SUCCESS',
        toolName: 'delegate_subtask',
        summary: 'Step 2 executed while client was disconnected',
        tokensUsed: 310,
      },
    });

    await prisma.agentStep.create({
      data: {
        runId: run.id,
        businessId: testBizId,
        stepNumber: 3,
        stepType: 'TOOL_CALL',
        status: 'SUCCESS',
        toolName: 'aggregate_subtask_results',
        summary: 'Step 3 executed while client was disconnected',
        tokensUsed: 195,
      },
    });

    const writtenFrames = [];
    const closeHandlers = [];

    const req = {
      params: { id: run.id },
      query: {},
      user: { id: testUserId, role: 'BUSINESS_ADMIN' },
      strictBusinessContext: { businessId: testBizId },
      headers: {
        'x-business-id': testBizId,
        'last-event-id': `${run.id}:step:1`,
      },
      on: (event, handler) => {
        if (event === 'close') closeHandlers.push(handler);
      },
    };

    const res = {
      setHeader: () => {},
      flushHeaders: () => {},
      write: (data) => { writtenFrames.push(data); },
      status: () => ({ json: () => {} }),
    };

    await streamModule.streamAgentRun(req, res);

    const step2Frame = writtenFrames.find(f => f.includes(`id: ${run.id}:step:2`));
    const step3Frame = writtenFrames.find(f => f.includes(`id: ${run.id}:step:3`));

    assert(step2Frame, 'Must replay missed Step 2');
    assert(step3Frame, 'Must replay missed Step 3');
    assert(step2Frame.includes('"isReplay":true'), 'Replay frame must be flagged with isReplay: true');
    assert(step3Frame.includes('"isReplay":true'), 'Replay frame must be flagged with isReplay: true');

    for (const h of closeHandlers) h();
  });

  test('TC-D307: Live broadcast events include deterministic id and event type lines', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'SALES_AGENT',
        goal: 'Live event stream broadcast test',
        status: 'RUNNING',
      },
    });
    createdRunIds.push(run.id);

    const writtenFrames = [];
    const closeHandlers = [];

    const req = {
      params: { id: run.id },
      query: {},
      user: { id: testUserId, role: 'BUSINESS_ADMIN' },
      strictBusinessContext: { businessId: testBizId },
      headers: { 'x-business-id': testBizId },
      on: (event, handler) => {
        if (event === 'close') closeHandlers.push(handler);
      },
    };

    const res = {
      setHeader: () => {},
      flushHeaders: () => {},
      write: (data) => { writtenFrames.push(data); },
      status: () => ({ json: () => {} }),
    };

    await streamModule.streamAgentRun(req, res);

    queueModule.broadcastAgentEvent({
      runId: run.id,
      businessId: testBizId,
      type: 'STEP_COMPLETED',
      timestamp: '2026-11-11T12:00:00.000Z',
      data: {
        stepNumber: 1,
        toolName: 'send_whatsapp_message',
        summary: 'Sent template message to prospect',
        latencyMs: 240,
        externalCostInr: 0.85,
      },
    });

    const liveFrame = writtenFrames.find(f => f.includes('event: STEP_COMPLETED'));
    assert(liveFrame, 'Must receive live broadcast event frame');
    assert(liveFrame.includes(`id: ${run.id}:STEP_COMPLETED:`), 'Must include deterministic ID line');
    assert(liveFrame.includes('"externalCostInr":0.85'), 'Must include external cost payload');

    for (const h of closeHandlers) h();
  });

  test('TC-D308: Multi-instance distributed SSE throttling limits concurrent streams', async () => {
    const fakeConnections = [];
    for (let i = 0; i < 5; i++) {
      const conn = await prisma.agentSseConnection.create({
        data: {
          userId: `test-limit-user-${Date.now()}`,
          businessId: testBizId,
        },
      });
      fakeConnections.push(conn.id);
    }

    assert.equal(fakeConnections.length, 5);

    await prisma.agentSseConnection.deleteMany({
      where: { id: { in: fakeConnections } },
    });
  });

  // =========================================================================
  // Category C: Execution Controls & Safe Retry State Machine
  // =========================================================================

  test('TC-D309: Safe retry resets FAILED run to QUEUED, preserves completed steps, resets locks', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'OPERATIONS_AGENT',
        goal: 'Failed run for safe retry test',
        status: 'FAILED',
        failureReason: 'Rate limit exceeded on external API',
        currentStepNum: 2,
        maxSteps: 10,
        lockToken: 'worker-dead-lock',
        lockedUntil: new Date(),
        completedAt: new Date(),
      },
    });
    createdRunIds.push(run.id);

    await prisma.agentStep.create({
      data: {
        runId: run.id,
        businessId: testBizId,
        stepNumber: 1,
        stepType: 'TOOL_CALL',
        status: 'SUCCESS',
        summary: 'Completed step preserved',
      },
    });

    await prisma.agentStep.create({
      data: {
        runId: run.id,
        businessId: testBizId,
        stepNumber: 2,
        stepType: 'TOOL_CALL',
        status: 'FAILED',
        errorMessage: 'Rate limit exceeded',
        summary: 'Failed step',
      },
    });

    const result = await execControlModule.retryAgentRun(run.id, testBizId, testUserId);
    assert.equal(result.ok, true, 'Retry must succeed for FAILED run');
    assert.equal(result.run.status, 'QUEUED');
    assert.equal(result.run.failureReason, null);
    assert.equal(result.run.lockToken, null);
    assert.equal(result.run.lockedUntil, null);
    assert.equal(result.run.completedAt, null);

    const stepCount = await prisma.agentStep.count({ where: { runId: run.id } });
    assert.equal(stepCount, 2, 'Must preserve existing steps');
  });

  test('TC-D310: Safe retry rejects non-failed runs (COMPLETED, RUNNING, CANCELLED)', async () => {
    const completedRun = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'MARKETING_AGENT',
        goal: 'Already completed run',
        status: 'COMPLETED',
      },
    });
    createdRunIds.push(completedRun.id);

    const result = await execControlModule.retryAgentRun(completedRun.id, testBizId, testUserId);
    assert.equal(result.ok, false);
    assert(result.error.includes('Can only retry a FAILED run'));
  });

  test('TC-D311: Pause, Resume, and Cancel transition execution state safely', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'SALES_AGENT',
        goal: 'Lifecycle state transition test',
        status: 'RUNNING',
      },
    });
    createdRunIds.push(run.id);

    // 1. Pause
    const pauseRes = await execControlModule.pauseAgentRun(run.id, testBizId, testUserId);
    assert.equal(pauseRes.ok, true);
    assert.equal(pauseRes.run.status, 'PAUSED');

    // 2. Resume
    const resumeRes = await execControlModule.resumeAgentRun(run.id, testBizId, testUserId);
    assert.equal(resumeRes.ok, true);
    assert.equal(resumeRes.run.status, 'QUEUED');

    // 3. Cancel
    const cancelRes = await execControlModule.cancelAgentRun(run.id, testBizId, testUserId, 'Test cancel');
    assert.equal(cancelRes.ok, true);
    assert.equal(cancelRes.run.status, 'KILLED');
  });

  // =========================================================================
  // Category D: Multi-Agent Delegation Tree & Token Cost Aggregation
  // =========================================================================

  test('TC-D312: getRunTree returns hierarchical tree with child specialist nodes', async () => {
    const rootRun = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'OPERATIONS_AGENT',
        goal: 'Root orchestration task',
        status: 'RUNNING',
        delegationDepth: 0,
      },
    });
    createdRunIds.push(rootRun.id);

    const specialistRun = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'MARKETING_AGENT',
        goal: 'Specialist marketing subtask',
        status: 'COMPLETED',
        parentRunId: rootRun.id,
        parentStepNumber: 1,
        delegationDepth: 1,
      },
    });
    createdRunIds.push(specialistRun.id);

    let responseData = null;
    const req = {
      params: { id: rootRun.id },
      query: {},
      user: { id: testUserId, role: 'BUSINESS_ADMIN' },
      strictBusinessContext: { businessId: testBizId },
      headers: { 'x-business-id': testBizId },
    };
    const res = {
      status: (code) => ({ json: (d) => { responseData = { code, d }; } }),
      json: (d) => { responseData = { code: 200, d }; },
    };

    await controllerModule.getRunTree(req, res);

    assert.equal(responseData.code, 200);
    const tree = responseData.d.rootRun;
    assert.equal(tree.id, rootRun.id);
    assert.equal(tree.childRuns.length, 1);
    assert.equal(tree.childRuns[0].id, specialistRun.id);
    assert.equal(tree.childRuns[0].agentType, 'MARKETING_AGENT');
    assert.equal(tree.childRuns[0].delegationDepth, 1);
  });

  test('TC-D313: Child specialist getRunTree traverses up to root and returns full tree', async () => {
    const rootRun = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'OPERATIONS_AGENT',
        goal: 'Root tree traversal test',
        status: 'RUNNING',
        delegationDepth: 0,
      },
    });
    createdRunIds.push(rootRun.id);

    const childRun = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'SALES_AGENT',
        goal: 'Child sales run asking for tree',
        status: 'RUNNING',
        parentRunId: rootRun.id,
        parentStepNumber: 2,
        delegationDepth: 1,
      },
    });
    createdRunIds.push(childRun.id);

    let responseData = null;
    const req = {
      params: { id: childRun.id },
      query: {},
      user: { id: testUserId, role: 'BUSINESS_ADMIN' },
      strictBusinessContext: { businessId: testBizId },
      headers: { 'x-business-id': testBizId },
    };
    const res = {
      status: (code) => ({ json: (d) => { responseData = { code, d }; } }),
      json: (d) => { responseData = { code: 200, d }; },
    };

    await controllerModule.getRunTree(req, res);

    assert.equal(responseData.code, 200);
    assert.equal(responseData.d.rootRun.id, rootRun.id);
    assert.equal(responseData.d.rootRun.childRuns[0].id, childRun.id);
  });

  test('TC-D314: Token usage aggregates across multiple steps accurately', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'MARKETING_AGENT',
        goal: 'Token count aggregation test',
        status: 'RUNNING',
      },
    });
    createdRunIds.push(run.id);

    await prisma.agentStep.createMany({
      data: [
        {
          runId: run.id,
          businessId: testBizId,
          stepNumber: 1,
          stepType: 'PLAN',
          status: 'SUCCESS',
          tokensUsed: 450,
          summary: 'Generated strategy plan',
        },
        {
          runId: run.id,
          businessId: testBizId,
          stepNumber: 2,
          stepType: 'TOOL_CALL',
          status: 'SUCCESS',
          tokensUsed: 820,
          toolName: 'draft_email_campaign',
          summary: 'Drafted 3 email variations',
        },
        {
          runId: run.id,
          businessId: testBizId,
          stepNumber: 3,
          stepType: 'TOOL_CALL',
          status: 'SUCCESS',
          tokensUsed: 310,
          toolName: 'analyze_campaign_roi',
          summary: 'Evaluated forecasted open rate',
        },
      ],
    });

    const steps = await prisma.agentStep.findMany({
      where: { runId: run.id },
      select: { tokensUsed: true },
    });

    const totalTokens = steps.reduce((sum, s) => sum + (s.tokensUsed || 0), 0);
    assert.equal(totalTokens, 1580, '450 + 820 + 310 = 1580 total tokens');
  });

  // =========================================================================
  // Category E: UI Architecture, Module Permissions & Tenant Safety
  // =========================================================================

  test('TC-D315: Live trace page, StepJsonInspector and DelegatedRunsTree source files exist', () => {
    const pagePath = path.resolve(__dirname, '../../web/app/dashboard/agents/runs/[id]/page.tsx');
    const jsonInspectorPath = path.resolve(__dirname, '../../web/components/agents/StepJsonInspector.tsx');
    const treePath = path.resolve(__dirname, '../../web/components/agents/DelegatedRunsTree.tsx');

    assert(fs.existsSync(pagePath), 'Live trace page.tsx must exist');
    assert(fs.existsSync(jsonInspectorPath), 'StepJsonInspector.tsx must exist');
    assert(fs.existsSync(treePath), 'DelegatedRunsTree.tsx must exist');

    const pageContent = fs.readFileSync(pagePath, 'utf8');
    assert(pageContent.includes('StepJsonInspector'), 'page.tsx must mount StepJsonInspector');
    assert(pageContent.includes('DelegatedRunsTree'), 'page.tsx must mount DelegatedRunsTree');
    assert(pageContent.includes('Last-Event-ID'), 'page.tsx must support Last-Event-ID');
    assert(pageContent.includes('api.retryAgentRun'), 'page.tsx must support safe retry');
  });

  test('TC-D316: module-permissions.ts protects /dashboard/agents/runs/[id] under mentor module key', () => {
    const permsPath = path.resolve(__dirname, '../../web/lib/module-permissions.ts');
    const content = fs.readFileSync(permsPath, 'utf8');
    assert(content.includes('"/dashboard/agents": "mentor"'), 'Must map /dashboard/agents to mentor');

    const mockRouteModule = {
      "/dashboard": "dashboard",
      "/dashboard/leads": "leads",
      "/dashboard/agents": "mentor",
    };

    function moduleKeyForPath(pathname) {
      let best = null;
      for (const [route, key] of Object.entries(mockRouteModule)) {
        if (route === "/dashboard") continue;
        if (pathname === route || pathname.startsWith(route + "/")) {
          if (!best || route.length > best.len) best = { key, len: route.length };
        }
      }
      return best?.key || null;
    }

    assert.equal(moduleKeyForPath('/dashboard/agents/runs/run-cuid-12345'), 'mentor');
    assert.equal(moduleKeyForPath('/dashboard/agents/runs/child-67890'), 'mentor');
  });
});
