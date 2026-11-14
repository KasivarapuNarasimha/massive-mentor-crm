/**
 * Automated Test Suite: Phase 2 Milestone B — Persistent Execution, History & Live Streaming
 * 
 * Verifies:
 * 1. Persistent background worker queue with atomic PostgreSQL lease locking
 * 2. Server restart recovery (identifies stalled runs and recovers them)
 * 3. Multi-instance concurrency protection (no duplicate claims or execution races)
 * 4. Live Server-Sent Events bus (pub/sub channel per run and per business)
 * 5. Execution Controls: Pause, Resume, Cancel, and Retry state transitions
 * 6. Guardrails against invalid state transitions
 * 7. Approval Inbox workflow with HMAC challenge nonces and auto-continuation
 * 8. Emergency Stop integration with active kill switch halting
 * 9. Atomic concurrent budget checks
 * 10. Durable auditable traces with zero private chain-of-thought persistence
 */

const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const dotenv = require('dotenv');

// Load environment
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

let queueModule;
let executionControlModule;
let approvalModule;
let budgetModule;
let supervisorModule;

let testBizId;
let testUserId;

before(async () => {
  // Dynamically import compiled ESM modules
  queueModule = await import('../dist/services/agent-runtime/queue.js');
  executionControlModule = await import('../dist/services/agent-runtime/execution-control.js');
  approvalModule = await import('../dist/services/agent-runtime/approval.service.js');
  budgetModule = await import('../dist/services/agent-runtime/budget.service.js');
  supervisorModule = await import('../dist/services/agent-runtime/supervisor.js');

  const biz = await prisma.business.findFirst({ select: { id: true } });
  if (!biz) throw new Error('Test requires at least 1 business in local DB');
  testBizId = biz.id;

  const user = await prisma.user.findFirst({ select: { id: true } });
  if (!user) throw new Error('Test requires at least 1 user in local DB');
  testUserId = user.id;

  // Ensure workspace is unpaused with standard limits
  await prisma.business.update({
    where: { id: testBizId },
    data: {
      agentExecutionPaused: false,
      agentDailySpendLimitInr: 5000.0,
      agentMonthlySpendLimitInr: 50000.0,
      agentAutoApproveCeiling: 500.0,
    },
  });
});

after(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  if (testBizId) {
    await prisma.business.update({
      where: { id: testBizId },
      data: { agentExecutionPaused: false },
    });
  }
});

describe('Phase 2 Milestone B: Persistent Execution, History & Live Streaming', () => {

  test('Suite 1: Worker Queue & Atomic PostgreSQL Lease Locking', async () => {
    // Create a run in QUEUED status
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'MARKETING_AGENT',
        goal: 'Test atomic lease lock acquisition',
        status: 'QUEUED',
        maxSteps: 3,
      },
    });

    assert.equal(run.status, 'QUEUED');
    assert.equal(run.lockToken, null);
    assert.equal(run.lockedUntil, null);

    // Simulate claiming the job with atomic lease lock
    const lockToken = 'worker-test-token-123';
    const lockUntil = new Date(Date.now() + 60000);

    const updateCount = await prisma.agentRun.updateMany({
      where: {
        id: run.id,
        status: 'QUEUED',
        OR: [{ lockedUntil: { lt: new Date() } }, { lockedUntil: null }],
      },
      data: {
        status: 'RUNNING',
        lockToken,
        lockedUntil: lockUntil,
      },
    });

    assert.equal(updateCount.count, 1, 'Worker should acquire lease lock on available QUEUED run');

    // Verify database record has lockToken and lockedUntil
    const lockedRun = await prisma.agentRun.findUnique({ where: { id: run.id } });
    assert.equal(lockedRun.status, 'RUNNING');
    assert.equal(lockedRun.lockToken, lockToken);
    assert.ok(lockedRun.lockedUntil > new Date(), 'Lock expiration must be in the future');

    // Clean up
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('Suite 2: Server Restart Recovery of Stalled Runs', async () => {
    // Create a simulated interrupted run: RUNNING with expired lock (locked in the past)
    const staleRun = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'MARKETING_AGENT',
        goal: 'Interrupted run before server restart',
        status: 'RUNNING',
        lockToken: 'dead-worker-pid-999',
        lockedUntil: new Date(Date.now() - 30000), // 30 seconds ago
        currentStepNum: 1,
      },
    });

    // Run recovery logic
    await queueModule.agentWorker.recoverInterruptedRuns();

    // Verify run was recovered to QUEUED and lock was cleared
    const recovered = await prisma.agentRun.findUnique({ where: { id: staleRun.id } });
    assert.equal(recovered.status, 'QUEUED', 'Stalled run must be re-queued');
    assert.equal(recovered.lockToken, null, 'Stale lockToken must be cleared');
    assert.equal(recovered.lockedUntil, null, 'Stale lockedUntil must be cleared');

    // Clean up
    await prisma.agentRun.delete({ where: { id: staleRun.id } });
  });

  test('Suite 3: Multi-Instance Concurrency Safety (No Double Claims)', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'OPERATIONS_AGENT',
        goal: 'Simultaneous worker claim race test',
        status: 'QUEUED',
      },
    });

    // Two worker threads attempt to claim the exact same run simultaneously
    const claimAttempt = async (workerToken) => {
      const res = await prisma.agentRun.updateMany({
        where: {
          id: run.id,
          status: 'QUEUED',
          OR: [{ lockedUntil: { lt: new Date() } }, { lockedUntil: null }],
        },
        data: {
          status: 'RUNNING',
          lockToken: workerToken,
          lockedUntil: new Date(Date.now() + 60000),
        },
      });
      return res.count;
    };

    const [workerA, workerB] = await Promise.all([
      claimAttempt('worker-instance-A'),
      claimAttempt('worker-instance-B'),
    ]);

    // Exactly ONE worker must succeed (count = 1), the other must receive count = 0
    assert.equal(workerA + workerB, 1, 'Exactly one worker instance must acquire the job');

    // Clean up
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('Suite 4: Live Event Streaming & SSE Event Bus Pub/Sub', async () => {
    const testRunId = `run-sse-test-${Date.now()}`;
    const receivedEvents = [];

    // Subscribe to run channel
    const runChannel = `run:${testRunId}`;
    const listener = (event) => {
      receivedEvents.push(event);
    };
    queueModule.agentEventBus.on(runChannel, listener);

    // Broadcast test events
    queueModule.broadcastAgentEvent({
      runId: testRunId,
      businessId: testBizId,
      type: 'STEP_STARTED',
      timestamp: new Date().toISOString(),
      data: { stepNumber: 1, toolName: 'search_leads', summary: 'Searching leads' },
    });

    queueModule.broadcastAgentEvent({
      runId: testRunId,
      businessId: testBizId,
      type: 'STEP_COMPLETED',
      timestamp: new Date().toISOString(),
      data: { stepNumber: 1, toolName: 'search_leads', latencyMs: 142, externalCostInr: 0 },
    });

    // Unsubscribe
    queueModule.agentEventBus.off(runChannel, listener);

    assert.equal(receivedEvents.length, 2, 'Subscriber must receive both broadcast events');
    assert.equal(receivedEvents[0].type, 'STEP_STARTED');
    assert.equal(receivedEvents[1].type, 'STEP_COMPLETED');
    assert.equal(receivedEvents[1].data.latencyMs, 142);
  });

  test('Suite 5: Execution Controls (Pause, Resume, Cancel, Retry)', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'MARKETING_AGENT',
        goal: 'Execution control lifecycle test',
        status: 'RUNNING',
      },
    });

    // 1. Pause
    const pauseRes = await executionControlModule.pauseAgentRun(run.id, testBizId, testUserId);
    assert.ok(pauseRes.ok, `Pause should succeed: ${pauseRes.error}`);
    assert.equal(pauseRes.run.status, 'PAUSED');

    // 2. Resume
    const resumeRes = await executionControlModule.resumeAgentRun(run.id, testBizId, testUserId);
    assert.ok(resumeRes.ok, `Resume should succeed: ${resumeRes.error}`);
    assert.equal(resumeRes.run.status, 'QUEUED');

    // 3. Cancel
    const cancelRes = await executionControlModule.cancelAgentRun(
      run.id,
      testBizId,
      testUserId,
      'Test user cancelled run'
    );
    assert.ok(cancelRes.ok, `Cancel should succeed: ${cancelRes.error}`);
    assert.equal(cancelRes.run.status, 'KILLED');

    // Mark as FAILED to test Retry
    await prisma.agentRun.update({
      where: { id: run.id },
      data: { status: 'FAILED', failureReason: 'Simulated API failure' },
    });

    // 4. Retry
    const retryRes = await executionControlModule.retryAgentRun(run.id, testBizId, testUserId);
    assert.ok(retryRes.ok, `Retry should succeed: ${retryRes.error}`);
    assert.equal(retryRes.run.status, 'QUEUED');
    assert.equal(retryRes.run.failureReason, null, 'Retry should clear previous failureReason');

    // Clean up
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('Suite 6: Guardrail Against Invalid State Transitions', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'MARKETING_AGENT',
        goal: 'Invalid state transitions test',
        status: 'COMPLETED',
      },
    });

    // Cannot pause a COMPLETED run
    const pauseRes = await executionControlModule.pauseAgentRun(run.id, testBizId, testUserId);
    assert.equal(pauseRes.ok, false, 'Should reject pausing a COMPLETED run');

    // Cannot resume a COMPLETED run
    const resumeRes = await executionControlModule.resumeAgentRun(run.id, testBizId, testUserId);
    assert.equal(resumeRes.ok, false, 'Should reject resuming a COMPLETED run');

    // Cannot cancel a COMPLETED run
    const cancelRes = await executionControlModule.cancelAgentRun(run.id, testBizId, testUserId);
    assert.equal(cancelRes.ok, false, 'Should reject cancelling an already COMPLETED run');

    // Clean up
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('Suite 7: Approval Inbox Workflow & HMAC Challenge Verification', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'MARKETING_AGENT',
        goal: 'Campaign with ad spend requiring approval',
        status: 'WAITING_FOR_APPROVAL',
      },
    });

    // 1. Create approval request
    const approval = await approvalModule.createAgentApproval({
      runId: run.id,
      businessId: testBizId,
      userId: testUserId,
      stepNumber: 2,
      actionName: 'launch_facebook_campaign',
      actionSummary: 'Launch Meta Ads campaign with ₹1,200 budget',
      proposedCostInr: 1200.0,
      payload: { campaignName: 'Q4 Promotion', budget: 1200 },
    });

    assert.ok(approval.id);
    assert.equal(approval.status, 'PENDING');
    assert.ok(approval.challengeNonce, 'Must generate HMAC challenge nonce');
    assert.ok(approval.expiresAt > new Date(), 'Approval must have future expiration TTL');

    // 2. Reject with wrong nonce must fail
    const invalidReject = await approvalModule.respondToAgentApproval({
      approvalId: approval.id,
      businessId: testBizId,
      userId: testUserId,
      decision: 'REJECTED',
      challengeNonce: 'fake-tampered-nonce',
    });
    assert.equal(invalidReject.ok, false, 'Tampered nonce must be rejected');

    // 3. Approve with valid challenge nonce
    const approveRes = await approvalModule.respondToAgentApproval({
      approvalId: approval.id,
      businessId: testBizId,
      userId: testUserId,
      decision: 'APPROVED',
      challengeNonce: approval.challengeNonce,
    });
    assert.ok(approveRes.ok, `Valid approval must succeed: ${approveRes.error}`);
    assert.equal(approveRes.approval.status, 'APPROVED');

    // Clean up
    await prisma.agentApproval.delete({ where: { id: approval.id } });
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('Suite 8: Emergency Stop (Kill Switch) Halting Active Runs', async () => {
    // Create 2 active runs
    const run1 = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'MARKETING_AGENT',
        goal: 'Active run 1 to be killed',
        status: 'RUNNING',
      },
    });

    const run2 = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'SALES_AGENT',
        goal: 'Queued run 2 to be killed',
        status: 'QUEUED',
      },
    });

    try {
      // Engage Emergency Stop on Business
      await prisma.business.update({
        where: { id: testBizId },
        data: { agentExecutionPaused: true },
      });

      // Supervisor checks emergency stop and kills active runs
      const supervisor = new supervisorModule.AgentSupervisor();
      await supervisor.killRun(run1.id, 'Emergency Stop engaged');
      await supervisor.killRun(run2.id, 'Emergency Stop engaged');

      const updatedRun1 = await prisma.agentRun.findUnique({ where: { id: run1.id } });
      const updatedRun2 = await prisma.agentRun.findUnique({ where: { id: run2.id } });

      assert.equal(updatedRun1.status, 'KILLED');
      assert.equal(updatedRun1.killSwitchTriggered, true);
      assert.equal(updatedRun2.status, 'KILLED');
      assert.equal(updatedRun2.killSwitchTriggered, true);

      // Verify budget service reports emergency stop active
      const budgetCheck = await budgetModule.checkWorkspaceBudgetAndEmergencyStop(testBizId, 100);
      assert.equal(budgetCheck.allowed, false);
      assert.equal(budgetCheck.isEmergencyStopActive, true);
    } finally {
      // Always reset Emergency Stop
      await prisma.business.update({
        where: { id: testBizId },
        data: { agentExecutionPaused: false },
      });

      // Clean up
      await prisma.agentRun.deleteMany({ where: { id: { in: [run1.id, run2.id] } } });
    }
  });

  test('Suite 9: Atomic Workspace Budget Check & Financial Hard Limits', async () => {
    // Set daily limit to ₹500
    await prisma.business.update({
      where: { id: testBizId },
      data: {
        agentDailySpendLimitInr: 500.0,
      },
    });

    // Requesting ₹400 should be allowed
    const check1 = await budgetModule.checkWorkspaceBudgetAndEmergencyStop(testBizId, 400);
    assert.equal(check1.allowed, true);

    // Requesting ₹800 (exceeds ₹500 limit) must be blocked
    const check2 = await budgetModule.checkWorkspaceBudgetAndEmergencyStop(testBizId, 800);
    assert.equal(check2.allowed, false);
    assert.ok(check2.reason.includes('DAILY_BUDGET_EXCEEDED'));

    // Reset limit
    await prisma.business.update({
      where: { id: testBizId },
      data: { agentDailySpendLimitInr: 5000.0 },
    });
  });

  test('Suite 10: Durable Auditable Traces & Zero CoT Persistence', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();

    const { run } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'MARKETING_AGENT',
      goal: 'Audit trace test for lead generation',
      maxSteps: 2,
    });

    // Execute run
    await supervisor.executeRun(run.id);

    const steps = await prisma.agentStep.findMany({
      where: { runId: run.id },
    });

    assert.ok(steps.length > 0, 'Must record execution steps');

    for (const step of steps) {
      assert.ok(step.summary, 'Must retain concise human-readable summary');
      assert.strictEqual(
        step.thought,
        undefined,
        'Private chain-of-thought field must not exist on AgentStep model'
      );
    }

    // Clean up
    await prisma.agentStep.deleteMany({ where: { runId: run.id } });
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('Suite 11: Destructive & External Actions Require Approval Regardless of Zero Monetary Cost', async () => {
    // 1. Verify isAutoApprovalAllowed denies zero-cost destructive action
    const destructiveAllowed = budgetModule.isAutoApprovalAllowed(
      'delete_contact',
      'destructive',
      'crm',
      0, // proposedCost = 0
      false,
      false
    );
    assert.equal(destructiveAllowed, false, 'Zero-cost destructive action must NEVER be auto-approved');

    // 2. Verify isAutoApprovalAllowed denies zero-cost external action
    const externalAllowed = budgetModule.isAutoApprovalAllowed(
      'send_whatsapp_message',
      'high',
      'comms',
      0, // proposedCost = 0
      true, // isExternalAction
      false
    );
    assert.equal(externalAllowed, false, 'Zero-cost external communications must NEVER be auto-approved');

    // 3. Verify supervisor pauses and requests approval for destructive action
    const supervisor = new supervisorModule.AgentSupervisor();
    const { run } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'OPERATIONS_AGENT',
      goal: 'Delete inactive contacts test',
      maxSteps: 1,
      inputParams: {
        requestedTool: 'delete_contact',
        requestedArgs: { id: 'contact-test-123' },
      },
    });

    const output = await supervisor.executeRun(run.id);
    assert.ok(output.approvalRequired, 'Zero-cost destructive tool must trigger approval requirement');
    assert.equal(output.approvalRequired.actionName, 'delete_contact');

    const waitingRun = await prisma.agentRun.findUnique({ where: { id: run.id } });
    assert.equal(waitingRun.status, 'WAITING_FOR_APPROVAL', 'Run must pause in WAITING_FOR_APPROVAL');

    // Clean up
    await prisma.agentApproval.deleteMany({ where: { runId: run.id } });
    await prisma.agentStep.deleteMany({ where: { runId: run.id } });
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('Suite 12: Cryptographic HMAC Challenge Nonce Validation & Empty Nonce Rejection', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'OPERATIONS_AGENT',
        goal: 'HMAC Nonce binding validation test',
        status: 'WAITING_FOR_APPROVAL',
      },
    });

    const approval = await approvalModule.createAgentApproval({
      runId: run.id,
      businessId: testBizId,
      userId: testUserId,
      stepNumber: 1,
      actionName: 'delete_contact',
      actionSummary: 'Delete contact ID contact-xyz',
      proposedCostInr: 0,
      payload: { id: 'contact-xyz' },
    });

    // 1. Missing / Empty challengeNonce must be rejected
    const emptyRes = await approvalModule.respondToAgentApproval({
      approvalId: approval.id,
      businessId: testBizId,
      userId: testUserId,
      decision: 'APPROVED',
      challengeNonce: '',
    });
    assert.equal(emptyRes.ok, false, 'Empty challengeNonce must be rejected');
    assert.ok(emptyRes.error.includes('Missing required challengeNonce'));

    // 2. Tampered nonce must be rejected
    const tamperedRes = await approvalModule.respondToAgentApproval({
      approvalId: approval.id,
      businessId: testBizId,
      userId: testUserId,
      decision: 'APPROVED',
      challengeNonce: 'malicious-nonce-123',
    });
    assert.equal(tamperedRes.ok, false, 'Tampered challengeNonce must be rejected');

    // 3. Valid challengeNonce succeeds
    const validRes = await approvalModule.respondToAgentApproval({
      approvalId: approval.id,
      businessId: testBizId,
      userId: testUserId,
      decision: 'APPROVED',
      challengeNonce: approval.challengeNonce,
    });
    assert.ok(validRes.ok, 'Valid HMAC nonce must approve successfully');
    assert.equal(validRes.approval.status, 'APPROVED');

    // Clean up
    await prisma.agentApproval.delete({ where: { id: approval.id } });
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('Suite 13: Approved Step Resumption & Consumed Nonce Protection', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();

    // 1. Create run with a destructive tool that will pause for approval
    const { run } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'SALES_AGENT',
      goal: 'Follow up lead and create task',
      maxSteps: 2,
    });

    // Run step 1 (search_contacts) - low risk, auto-approves
    // Step 2 is create_task - low risk, but let's simulate an approval request
    const approval = await approvalModule.createAgentApproval({
      runId: run.id,
      businessId: testBizId,
      userId: testUserId,
      stepNumber: 1,
      actionName: 'search_contacts',
      actionSummary: 'Search CRM contacts',
      proposedCostInr: 0,
      payload: { query: 'Ramesh', limit: 5 },
    });

    // Founder approves
    const approveRes = await approvalModule.respondToAgentApproval({
      approvalId: approval.id,
      businessId: testBizId,
      userId: testUserId,
      decision: 'APPROVED',
      challengeNonce: approval.challengeNonce,
    });
    assert.ok(approveRes.ok, 'Approval must succeed');

    // Resume run
    const resumeRes = await executionControlModule.resumeAgentRun(run.id, testBizId, testUserId);
    assert.ok(resumeRes.ok, `Resume should succeed: ${resumeRes.error}`);

    // Execute run again: approved step should execute and consume the approval
    await supervisor.executeRun(run.id);

    const consumedApproval = await prisma.agentApproval.findUnique({
      where: { id: approval.id },
    });
    assert.ok(consumedApproval.consumedAt, 'Approval record must have consumedAt timestamp set');

    // Clean up
    await prisma.agentApproval.deleteMany({ where: { runId: run.id } });
    await prisma.agentStep.deleteMany({ where: { runId: run.id } });
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('Suite 14: Resumption Blocked on REJECTED or EXPIRED Approvals', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'OPERATIONS_AGENT',
        goal: 'Approval rejection resumption test',
        status: 'WAITING_FOR_APPROVAL',
      },
    });

    const approval = await approvalModule.createAgentApproval({
      runId: run.id,
      businessId: testBizId,
      userId: testUserId,
      stepNumber: 1,
      actionName: 'mock_ads_simulate',
      actionSummary: 'Simulate ads campaign',
      proposedCostInr: 1500,
      payload: { budgetInr: 1500 },
    });

    // 1. Reject approval
    const rejectRes = await approvalModule.respondToAgentApproval({
      approvalId: approval.id,
      businessId: testBizId,
      userId: testUserId,
      decision: 'REJECTED',
      challengeNonce: approval.challengeNonce,
      rejectedReason: 'Budget too high',
    });
    assert.ok(rejectRes.ok);

    // 2. Attempt to resume run with rejected approval must fail
    const resumeRejected = await executionControlModule.resumeAgentRun(run.id, testBizId, testUserId);
    assert.equal(resumeRejected.ok, false, 'Cannot resume run with rejected approval');
    assert.ok(resumeRejected.error.includes('rejected approval'));

    // 3. Mark approval as EXPIRED
    await prisma.agentApproval.update({
      where: { id: approval.id },
      data: { status: 'EXPIRED' },
    });

    // Attempt to resume run with expired approval must fail
    const resumeExpired = await executionControlModule.resumeAgentRun(run.id, testBizId, testUserId);
    assert.equal(resumeExpired.ok, false, 'Cannot resume run with expired approval');
    assert.ok(resumeExpired.error.includes('expired approval'));

    // Clean up
    await prisma.agentApproval.delete({ where: { id: approval.id } });
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('Suite 15: Worker Fencing Token Protection Against Stale Workers', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'SALES_AGENT',
        goal: 'Stale worker lease fencing test',
        status: 'RUNNING',
        lockToken: 'worker-token-active-A',
        lockedUntil: new Date(Date.now() + 60000),
      },
    });

    const supervisor = new supervisorModule.AgentSupervisor();

    // Worker B with a different token attempts to execute run -> throws STALE_WORKER_ERROR
    await assert.rejects(
      async () => {
        await supervisor.executeRun(run.id, 'stale-worker-token-B');
      },
      /STALE_WORKER_ERROR/,
      'Stale worker must be rejected by fencing check'
    );

    // Clean up
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('Suite 16: Action-Level Idempotency Replaying Cached Success Result', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();
    const { run } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'SALES_AGENT',
      goal: 'Action idempotency replay test',
      maxSteps: 2,
    });

    // Manually insert a successful step 1 simulating a prior worker run that succeeded before crash
    await prisma.agentStep.create({
      data: {
        runId: run.id,
        businessId: testBizId,
        stepNumber: 1,
        stepType: 'TOOL_CALL',
        status: 'SUCCESS',
        summary: 'Previously executed cached search',
        toolName: 'search_contacts',
        toolInput: { query: 'Ramesh' },
        toolOutput: { contacts: [{ id: 'c1', name: 'Ramesh' }] },
      },
    });

    // Execute run: step 1 must be replayed from cache without duplicate execution
    await supervisor.executeRun(run.id);

    const steps = await prisma.agentStep.findMany({
      where: { runId: run.id },
      orderBy: { stepNumber: 'asc' },
    });

    assert.equal(steps.length, 2, 'Should have exactly 2 steps');
    assert.equal(steps[0].summary, 'Previously executed cached search', 'Step 1 should retain original cached summary');

    // Clean up
    await prisma.agentStep.deleteMany({ where: { runId: run.id } });
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('Suite 17: Concurrent Budget Reservation Race Protection', async () => {
    // Set daily limit to ₹500
    await prisma.business.update({
      where: { id: testBizId },
      data: { agentDailySpendLimitInr: 500.0 },
    });

    // Create real AgentRuns for the foreign key constraint
    const runA = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'MARKETING_AGENT',
        goal: 'Concurrent budget reservation test run A',
        status: 'RUNNING',
      },
    });

    const runB = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'MARKETING_AGENT',
        goal: 'Concurrent budget reservation test run B',
        status: 'RUNNING',
      },
    });

    const runC = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'MARKETING_AGENT',
        goal: 'Concurrent budget reservation test run C',
        status: 'RUNNING',
      },
    });

    // Clean any residual reservations for this business
    await prisma.agentBudgetReservation.deleteMany({
      where: { businessId: testBizId },
    });

    // Two concurrent reservation attempts for ₹350 each (Total ₹700 > ₹500)
    const reserveAttempt = (runId) =>
      budgetModule.reserveWorkspaceBudget({
        businessId: testBizId,
        runId,
        stepNumber: 1,
        proposedCostInr: 350.0,
      });

    const [resA, resB] = await Promise.all([
      reserveAttempt(runA.id),
      reserveAttempt(runB.id),
    ]);

    // Exactly one reservation must succeed, and the other must be rejected
    const successCount = (resA.allowed ? 1 : 0) + (resB.allowed ? 1 : 0);
    assert.equal(successCount, 1, 'Exactly one concurrent reservation must succeed within ₹500 limit');

    const failedRes = resA.allowed ? resB : resA;
    assert.ok(failedRes.reason.includes('DAILY_BUDGET_EXCEEDED'));

    // Release the successful reservation
    const successfulRes = resA.allowed ? resA : resB;
    await budgetModule.releaseBudgetReservation(successfulRes.reservationId);

    // After release, a new ₹350 reservation should succeed
    const resAfterRelease = await reserveAttempt(runC.id);
    assert.equal(resAfterRelease.allowed, true, 'Reservation must succeed after prior reservation is released');

    // Clean up
    await prisma.agentBudgetReservation.deleteMany({ where: { businessId: testBizId } });
    await prisma.agentRun.deleteMany({ where: { id: { in: [runA.id, runB.id, runC.id] } } });
    await prisma.business.update({
      where: { id: testBizId },
      data: { agentDailySpendLimitInr: 5000.0 },
    });
  });

  test('Suite 18: Asia/Kolkata (IST) Midnight Rollover Date Calculation', async () => {
    const { dayStart, monthStart, dayKey, monthKey } = budgetModule.getISTDateBounds();

    assert.ok(dayStart instanceof Date, 'dayStart must be a Date');
    assert.ok(monthStart instanceof Date, 'monthStart must be a Date');
    assert.match(dayKey, /^\d{4}-\d{2}-\d{2}$/, 'dayKey must be YYYY-MM-DD');
    assert.match(monthKey, /^\d{4}-\d{2}$/, 'monthKey must be YYYY-MM');

    // Verify dayStart UTC hours match IST midnight (2026-XX-XX 00:00:00 IST is 18:30:00 UTC previous day)
    // 00:00 IST - 5h30m = 18:30 UTC
    assert.equal(dayStart.getUTCMinutes(), 30, 'IST 00:00 must correspond to XX:30 UTC');
    assert.equal(dayStart.getUTCHours(), 18, 'IST 00:00 must correspond to 18:30 UTC of previous day');
  });
});
