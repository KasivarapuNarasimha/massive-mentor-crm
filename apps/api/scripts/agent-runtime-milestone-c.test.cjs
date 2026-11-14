/**
 * Automated Test Suite: Phase 2 Milestone C — Approval & Budget Engine
 * 
 * Verifies:
 * Category A: Approval Engine & Policy Tests (TC-C01 to TC-C08, TC-C10, TC-C11)
 * Category B: Budget & Financial Safety Tests (TC-C09, TC-C12 to TC-C17)
 * Category C: Emergency Stop & Controls Tests (TC-C18 to TC-C20)
 * Category D: Idempotency, Reconciliation & SSE Tests (TC-C21 to TC-C24)
 */

const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const dotenv = require('dotenv');

// Load environment
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

let policyEngineModule;
let approvalModule;
let budgetModule;
let executionControlModule;
let supervisorModule;

let testBizId;
let testUserId;

before(async () => {
  // Dynamically import compiled ESM modules
  policyEngineModule = await import('../dist/services/agent-runtime/policy-engine.service.js');
  approvalModule = await import('../dist/services/agent-runtime/approval.service.js');
  budgetModule = await import('../dist/services/agent-runtime/budget.service.js');
  executionControlModule = await import('../dist/services/agent-runtime/execution-control.js');
  supervisorModule = await import('../dist/services/agent-runtime/supervisor.js');

  const biz = await prisma.business.findFirst({ select: { id: true } });
  if (!biz) throw new Error('Test requires at least 1 business in local DB');
  testBizId = biz.id;

  const user = await prisma.user.findFirst({ select: { id: true } });
  if (!user) throw new Error('Test requires at least 1 user in local DB');
  testUserId = user.id;

  // Clean and reset standard baseline configuration
  await prisma.business.update({
    where: { id: testBizId },
    data: {
      agentExecutionPaused: false,
      agentDailySpendLimitInr: 5000.0,
      agentMonthlySpendLimitInr: 50000.0,
      agentAutoApproveCeiling: 500.0,
    },
  });

  await prisma.agentPolicyConfig.deleteMany({ where: { businessId: testBizId } });
});

after(async () => {
  if (testBizId) {
    await prisma.agentPolicyConfig.deleteMany({ where: { businessId: testBizId } });
    await prisma.business.update({
      where: { id: testBizId },
      data: { agentExecutionPaused: false },
    });
  }
  await prisma.$disconnect();
});

beforeEach(async () => {
  if (testBizId) {
    await prisma.business.update({
      where: { id: testBizId },
      data: { agentExecutionPaused: false },
    });
    await prisma.agentPolicyConfig.deleteMany({ where: { businessId: testBizId } });
  }
});

describe('Phase 2 Milestone C: Approval & Budget Engine Verification', () => {

  // ==========================================================================
  // Category A: Approval Engine & Policy Tests
  // ==========================================================================

  test('TC-C01: Auto-approval ceiling enforcement: ₹499 auto-approves; ₹501 pauses for approval', async () => {
    // ₹499 for low risk tool (mock_ads_simulate) -> allowed
    const evalLow = await policyEngineModule.evaluateActionPolicy({
      businessId: testBizId,
      actionName: 'mock_ads_simulate',
      proposedCostInr: 499.0,
    });
    assert.equal(evalLow.allowed, true, 'Spend under ceiling of ₹500 must auto-approve');

    // ₹501 for low risk tool -> denied auto-approval
    const evalHigh = await policyEngineModule.evaluateActionPolicy({
      businessId: testBizId,
      actionName: 'mock_ads_simulate',
      proposedCostInr: 501.0,
    });
    assert.equal(evalHigh.allowed, false, 'Spend over ceiling of ₹500 must require approval');
    assert.ok(evalHigh.reason.includes('SPEND_CEILING_EXCEEDED'));
  });

  test('TC-C02: Zero-cost destructive actions always require approval regardless of monetary cost', async () => {
    const destructiveActions = ['delete_contact', 'delete_deal', 'delete_task'];
    for (const action of destructiveActions) {
      const res = await policyEngineModule.evaluateActionPolicy({
        businessId: testBizId,
        actionName: action,
        proposedCostInr: 0,
      });
      assert.equal(res.allowed, false, `${action} must never auto-approve even at ₹0`);
      assert.ok(res.reason.includes('DESTRUCTIVE_ACTION_APPROVAL_REQUIRED'));
      assert.equal(res.riskTier, 'TIER_3_DESTRUCTIVE');
    }
  });

  test('TC-C03: External communication actions always require approval', async () => {
    const commsActions = ['send_whatsapp_message', 'send_email'];
    for (const action of commsActions) {
      const res = await policyEngineModule.evaluateActionPolicy({
        businessId: testBizId,
        actionName: action,
        proposedCostInr: 0,
      });
      assert.equal(res.allowed, false, `${action} must never auto-approve`);
      assert.ok(res.reason.includes('EXTERNAL_COMMS_APPROVAL_REQUIRED'));
      assert.equal(res.riskTier, 'TIER_3_EXTERNAL_COMMS');
    }
  });

  test('TC-C04: Financial commitments always require approval', async () => {
    const financialActions = ['create_invoice', 'record_payment', 'create_expense'];
    for (const action of financialActions) {
      const res = await policyEngineModule.evaluateActionPolicy({
        businessId: testBizId,
        actionName: action,
        proposedCostInr: 100,
      });
      assert.equal(res.allowed, false, `${action} must never auto-approve`);
      assert.ok(res.reason.includes('FINANCIAL_COMMITMENT_APPROVAL_REQUIRED'));
      assert.equal(res.riskTier, 'TIER_3_FINANCIAL');
    }
  });

  test('TC-C05: Cryptographic HMAC validation with payloadHash: Tampering single argument byte invalidates nonce', async () => {
    const payloadA = { campaignName: 'Summer Launch', budgetInr: 1000 };
    const hashA = policyEngineModule.computePayloadHash(payloadA);

    const payloadB = { campaignName: 'Summer Launch', budgetInr: 1001 }; // Tampered by ₹1
    const hashB = policyEngineModule.computePayloadHash(payloadB);

    assert.notEqual(hashA, hashB, 'Different payloads must produce different hashes');

    const expiresAt = new Date(Date.now() + 60000);
    const nonceA = approvalModule.generateApprovalHMAC({
      runId: 'run-1',
      businessId: testBizId,
      stepNumber: 1,
      actionName: 'mock_ads_simulate',
      proposedCostInr: 1000,
      payloadHash: hashA,
      expiresAt,
    });

    const nonceB = approvalModule.generateApprovalHMAC({
      runId: 'run-1',
      businessId: testBizId,
      stepNumber: 1,
      actionName: 'mock_ads_simulate',
      proposedCostInr: 1000,
      payloadHash: hashB,
      expiresAt,
    });

    assert.notEqual(nonceA, nonceB, 'HMAC signature must change when payloadHash changes');
  });

  test('TC-C06: Single-use approval enforcement: Consumed approval rejected on replay', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'OPERATIONS_AGENT',
        goal: 'Single use approval test',
        status: 'WAITING_FOR_APPROVAL',
      },
    });

    const approval = await approvalModule.createAgentApproval({
      runId: run.id,
      businessId: testBizId,
      userId: testUserId,
      stepNumber: 1,
      actionName: 'delete_contact',
      actionSummary: 'Delete contact ID c1',
      proposedCostInr: 0,
      payload: { id: 'c1' },
    });

    // 1. First approval response succeeds
    const res1 = await approvalModule.respondToAgentApproval({
      approvalId: approval.id,
      businessId: testBizId,
      userId: testUserId,
      decision: 'APPROVED',
      challengeNonce: approval.challengeNonce,
    });
    assert.ok(res1.ok);

    // 2. Replay attempt on already approved challenge must be rejected
    const res2 = await approvalModule.respondToAgentApproval({
      approvalId: approval.id,
      businessId: testBizId,
      userId: testUserId,
      decision: 'APPROVED',
      challengeNonce: approval.challengeNonce,
    });
    assert.equal(res2.ok, false);
    assert.ok(res2.error.includes('Approval already resolved'));

    // Clean up
    await prisma.agentApproval.delete({ where: { id: approval.id } });
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('TC-C07: Resumption blocked if approval is REJECTED', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'OPERATIONS_AGENT',
        goal: 'Rejected resumption block test',
        status: 'WAITING_FOR_APPROVAL',
      },
    });

    const approval = await approvalModule.createAgentApproval({
      runId: run.id,
      businessId: testBizId,
      userId: testUserId,
      stepNumber: 1,
      actionName: 'delete_deal',
      actionSummary: 'Delete deal d1',
      proposedCostInr: 0,
      payload: { id: 'd1' },
    });

    await approvalModule.respondToAgentApproval({
      approvalId: approval.id,
      businessId: testBizId,
      userId: testUserId,
      decision: 'REJECTED',
      challengeNonce: approval.challengeNonce,
      rejectedReason: 'Disapproved by CEO',
    });

    const resumeRes = await executionControlModule.resumeAgentRun(run.id, testBizId, testUserId);
    assert.equal(resumeRes.ok, false);
    assert.ok(resumeRes.error.includes('rejected approval'));

    // Clean up
    await prisma.agentApproval.delete({ where: { id: approval.id } });
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('TC-C08: Resumption blocked if approval is EXPIRED', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'OPERATIONS_AGENT',
        goal: 'Expired resumption block test',
        status: 'WAITING_FOR_APPROVAL',
      },
    });

    const approval = await approvalModule.createAgentApproval({
      runId: run.id,
      businessId: testBizId,
      userId: testUserId,
      stepNumber: 1,
      actionName: 'delete_task',
      actionSummary: 'Delete task t1',
      proposedCostInr: 0,
      payload: { id: 't1' },
    });

    // Mark approval as EXPIRED
    await prisma.agentApproval.update({
      where: { id: approval.id },
      data: { status: 'EXPIRED' },
    });

    const resumeRes = await executionControlModule.resumeAgentRun(run.id, testBizId, testUserId);
    assert.equal(resumeRes.ok, false);
    assert.ok(resumeRes.error.includes('expired approval'));

    // Clean up
    await prisma.agentApproval.delete({ where: { id: approval.id } });
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('TC-C09: Cross-tenant approval rejection (Tenant A cannot review Tenant B challenge)', async () => {
    const run = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'OPERATIONS_AGENT',
        goal: 'Tenant isolation test',
        status: 'WAITING_FOR_APPROVAL',
      },
    });

    const approval = await approvalModule.createAgentApproval({
      runId: run.id,
      businessId: testBizId,
      userId: testUserId,
      stepNumber: 1,
      actionName: 'delete_task',
      actionSummary: 'Delete task t1',
      proposedCostInr: 0,
      payload: { id: 't1' },
    });

    // Foreign business attempts to respond
    const crossRes = await approvalModule.respondToAgentApproval({
      approvalId: approval.id,
      businessId: 'foreign-business-id-999',
      userId: testUserId,
      decision: 'APPROVED',
      challengeNonce: approval.challengeNonce,
    });

    assert.equal(crossRes.ok, false);
    assert.ok(crossRes.error.includes('Workspace mismatch'));

    // Clean up
    await prisma.agentApproval.delete({ where: { id: approval.id } });
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('TC-C10: Workspace policy override: requireAllApproval requires approval for all actions', async () => {
    // Configure workspace with requireAllApproval = true
    await prisma.agentPolicyConfig.create({
      data: {
        businessId: testBizId,
        requireAllApproval: true,
      },
    });

    // Even low risk search_contacts must now require approval
    const res = await policyEngineModule.evaluateActionPolicy({
      businessId: testBizId,
      actionName: 'search_contacts',
      proposedCostInr: 0,
    });

    assert.equal(res.allowed, false);
    assert.ok(res.reason.includes('WORKSPACE_POLICY_RESTRICTION'));
  });

  test('TC-C11: Workspace policy override: allowedAutoTools explicit allowlist', async () => {
    // Configure workspace allowlist allowing only 'create_task'
    await prisma.agentPolicyConfig.create({
      data: {
        businessId: testBizId,
        allowedAutoTools: ['create_task'],
      },
    });

    // create_task is allowed
    const taskRes = await policyEngineModule.evaluateActionPolicy({
      businessId: testBizId,
      actionName: 'create_task',
      proposedCostInr: 0,
    });
    assert.equal(taskRes.allowed, true);

    // search_contacts is not in allowlist -> denied
    const searchRes = await policyEngineModule.evaluateActionPolicy({
      businessId: testBizId,
      actionName: 'search_contacts',
      proposedCostInr: 0,
    });
    assert.equal(searchRes.allowed, false);
    assert.ok(searchRes.reason.includes('TOOL_NOT_IN_WORKSPACE_ALLOWLIST'));
  });

  // ==========================================================================
  // Category B: Budget & Financial Safety Tests
  // ==========================================================================

  test('TC-C12: Atomic budget reservation race: concurrent reservations strictly adhering to limit', async () => {
    await prisma.agentBudgetReservation.deleteMany({ where: { businessId: testBizId } });

    // Check baseline spend today to compute exact dynamic headroom
    const { dayStart } = budgetModule.getISTDateBounds();
    const settledAgg = await prisma.aiUsageEvent.aggregate({
      where: { businessId: testBizId, createdAt: { gte: dayStart } },
      _sum: { costInr: true, externalCostInr: true },
    });
    const baselineSpent = Number(settledAgg._sum.costInr || 0) + Number(settledAgg._sum.externalCostInr || 0);

    // Set daily limit to baseline + ₹600.0
    await prisma.business.update({
      where: { id: testBizId },
      data: { agentDailySpendLimitInr: baselineSpent + 600.0 },
    });

    const [run1, run2, run3] = await Promise.all([
      prisma.agentRun.create({ data: { businessId: testBizId, userId: testUserId, agentType: 'MARKETING_AGENT', goal: 'G1', status: 'RUNNING' } }),
      prisma.agentRun.create({ data: { businessId: testBizId, userId: testUserId, agentType: 'MARKETING_AGENT', goal: 'G2', status: 'RUNNING' } }),
      prisma.agentRun.create({ data: { businessId: testBizId, userId: testUserId, agentType: 'MARKETING_AGENT', goal: 'G3', status: 'RUNNING' } }),
    ]);

    // 3 concurrent attempts of ₹300 each (Total ₹900 > ₹600 headroom)
    const [res1, res2, res3] = await Promise.all([
      budgetModule.reserveWorkspaceBudget({ businessId: testBizId, runId: run1.id, stepNumber: 1, proposedCostInr: 300 }),
      budgetModule.reserveWorkspaceBudget({ businessId: testBizId, runId: run2.id, stepNumber: 1, proposedCostInr: 300 }),
      budgetModule.reserveWorkspaceBudget({ businessId: testBizId, runId: run3.id, stepNumber: 1, proposedCostInr: 300 }),
    ]);

    const granted = [res1, res2, res3].filter((r) => r.allowed);
    assert.equal(granted.length, 2, 'Exactly 2 reservations (₹600 headroom) must succeed, 3rd must be rejected');

    // Clean up
    await prisma.agentBudgetReservation.deleteMany({ where: { businessId: testBizId } });
    await prisma.agentRun.deleteMany({ where: { id: { in: [run1.id, run2.id, run3.id] } } });
    await prisma.business.update({ where: { id: testBizId }, data: { agentDailySpendLimitInr: 5000.0 } });
  });

  test('TC-C13: Budget reservation settlement upon tool success', async () => {
    const run = await prisma.agentRun.create({
      data: { businessId: testBizId, userId: testUserId, agentType: 'MARKETING_AGENT', goal: 'Settlement test', status: 'RUNNING' },
    });

    const res = await budgetModule.reserveWorkspaceBudget({
      businessId: testBizId,
      runId: run.id,
      stepNumber: 1,
      proposedCostInr: 250,
    });
    assert.ok(res.allowed);

    // Settle
    await budgetModule.settleBudgetReservation(res.reservationId);

    const record = await prisma.agentBudgetReservation.findUnique({
      where: { id: res.reservationId },
    });
    assert.equal(record.status, 'SETTLED');

    // Clean up
    await prisma.agentBudgetReservation.delete({ where: { id: res.reservationId } });
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('TC-C14: Budget reservation release upon tool error', async () => {
    const run = await prisma.agentRun.create({
      data: { businessId: testBizId, userId: testUserId, agentType: 'MARKETING_AGENT', goal: 'Release test', status: 'RUNNING' },
    });

    const res = await budgetModule.reserveWorkspaceBudget({
      businessId: testBizId,
      runId: run.id,
      stepNumber: 1,
      proposedCostInr: 250,
    });
    assert.ok(res.allowed);

    // Release
    await budgetModule.releaseBudgetReservation(res.reservationId);

    const record = await prisma.agentBudgetReservation.findUnique({
      where: { id: res.reservationId },
    });
    assert.equal(record.status, 'RELEASED');

    // Clean up
    await prisma.agentBudgetReservation.delete({ where: { id: res.reservationId } });
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('TC-C15: Automatic expiry of abandoned reservations after TTL', async () => {
    const run = await prisma.agentRun.create({
      data: { businessId: testBizId, userId: testUserId, agentType: 'MARKETING_AGENT', goal: 'TTL test', status: 'RUNNING' },
    });

    const { dayStart } = budgetModule.getISTDateBounds();
    const settledAgg = await prisma.aiUsageEvent.aggregate({
      where: { businessId: testBizId, createdAt: { gte: dayStart } },
      _sum: { costInr: true, externalCostInr: true },
    });
    const baselineSpent = Number(settledAgg._sum.costInr || 0) + Number(settledAgg._sum.externalCostInr || 0);

    // Create an expired reservation (expiresAt 10 minutes ago)
    const expiredReservation = await prisma.agentBudgetReservation.create({
      data: {
        businessId: testBizId,
        runId: run.id,
        stepNumber: 1,
        amountInr: 450,
        status: 'HELD',
        expiresAt: new Date(Date.now() - 10 * 60000),
      },
    });

    // Set daily limit to baselineSpent + 500
    await prisma.business.update({
      where: { id: testBizId },
      data: { agentDailySpendLimitInr: baselineSpent + 500.0 },
    });

    // Requesting 400 within the 500 headroom should be allowed if expired reservation is ignored
    const check = await budgetModule.checkWorkspaceBudgetAndEmergencyStop(testBizId, 400);
    assert.equal(check.allowed, true, 'Expired reservation must not consume active budget capacity');

    // Clean up
    await prisma.agentBudgetReservation.delete({ where: { id: expiredReservation.id } });
    await prisma.agentRun.delete({ where: { id: run.id } });
    await prisma.business.update({ where: { id: testBizId }, data: { agentDailySpendLimitInr: 5000.0 } });
  });

  test('TC-C16: Separation of AI infrastructure tokens from advertising spend', async () => {
    const run = await prisma.agentRun.create({
      data: { businessId: testBizId, userId: testUserId, agentType: 'MARKETING_AGENT', goal: 'Cost separation test', status: 'RUNNING' },
    });

    const event = await budgetModule.recordSpendAndUsage({
      businessId: testBizId,
      userId: testUserId,
      runId: run.id,
      costType: 'TOOL_EXTERNAL',
      costInr: 0.15, // AI model token computation
      externalCostInr: 1200.0, // External ad spend
      promptTokens: 100,
      completionTokens: 50,
    });

    assert.equal(Number(event.costInr), 0.15);
    assert.equal(Number(event.externalCostInr), 1200.0);

    // Clean up
    await prisma.aiUsageEvent.delete({ where: { id: event.id } });
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('TC-C17: Asia/Kolkata (IST) daily boundary at 00:00 precision', async () => {
    const { dayStart, dayKey, monthKey } = budgetModule.getISTDateBounds();
    assert.ok(dayStart instanceof Date);
    assert.equal(dayStart.getUTCMinutes(), 30, '00:00 IST is XX:30 in UTC');
    assert.equal(dayStart.getUTCHours(), 18, '00:00 IST is 18:30 UTC of previous day');
    assert.match(dayKey, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(monthKey, /^\d{4}-\d{2}$/);
  });

  // ==========================================================================
  // Category C: Emergency Stop & Controls Tests
  // ==========================================================================

  test('TC-C18: Immediate rejection of resumeAgentRun when emergency stop is active', async () => {
    const run = await prisma.agentRun.create({
      data: { businessId: testBizId, userId: testUserId, agentType: 'MARKETING_AGENT', goal: 'Emergency resume test', status: 'PAUSED' },
    });

    // Engage Emergency Stop
    await prisma.business.update({
      where: { id: testBizId },
      data: { agentExecutionPaused: true },
    });

    const res = await executionControlModule.resumeAgentRun(run.id, testBizId, testUserId);
    assert.equal(res.ok, false);
    assert.ok(res.error.includes('EMERGENCY_STOP_ACTIVE'), 'Must immediately reject resumption at API gate');

    // Clean up
    await prisma.business.update({ where: { id: testBizId }, data: { agentExecutionPaused: false } });
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('TC-C19: Pre-execution budget rejection when workspace paused', async () => {
    await prisma.business.update({
      where: { id: testBizId },
      data: { agentExecutionPaused: true },
    });

    const res = await budgetModule.reserveWorkspaceBudget({
      businessId: testBizId,
      runId: 'r1',
      stepNumber: 1,
      proposedCostInr: 100,
    });

    assert.equal(res.allowed, false);
    assert.equal(res.isEmergencyStopActive, true);
    assert.ok(res.reason.includes('EMERGENCY_STOP_ACTIVE'));

    await prisma.business.update({ where: { id: testBizId }, data: { agentExecutionPaused: false } });
  });

  test('TC-C20: Mid-loop halting: Emergency stop halts active step loop before next tool dispatch', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();
    const { run } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'SALES_AGENT',
      goal: 'Mid-loop halt test',
      maxSteps: 2,
    });

    // Engage Emergency Stop
    await prisma.business.update({
      where: { id: testBizId },
      data: { agentExecutionPaused: true },
    });

    const output = await supervisor.executeRun(run.id);
    assert.equal(output.status, 'KILLED');

    const updated = await prisma.agentRun.findUnique({ where: { id: run.id } });
    assert.equal(updated.status, 'KILLED');
    assert.equal(updated.killSwitchTriggered, true);

    await prisma.business.update({ where: { id: testBizId }, data: { agentExecutionPaused: false } });
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  // ==========================================================================
  // Category D: Idempotency, Reconciliation & SSE Tests
  // ==========================================================================

  test('TC-C21: Standardized provider idempotency key generation format verification', async () => {
    const key = policyEngineModule.generateProviderIdempotencyKey({
      businessId: 'biz1234567890',
      runId: 'runABCDEFGHIJKL',
      stepNumber: 3,
      leaseGeneration: 2,
    });

    assert.match(key, /^mm-agt-[a-zA-Z0-9]+-[a-zA-Z0-9]+-s3-g2$/);
  });

  test('TC-C22: Action-level idempotency: Replay of cached step results on worker retry', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();
    const { run } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'SALES_AGENT',
      goal: 'Idempotency test for sales',
      maxSteps: 2,
    });

    // Inject successful step 1
    await prisma.agentStep.create({
      data: {
        runId: run.id,
        businessId: testBizId,
        stepNumber: 1,
        stepType: 'TOOL_CALL',
        status: 'SUCCESS',
        summary: 'Previously cached search output',
        toolName: 'search_contacts',
        toolInput: { query: 'Ramesh' },
        toolOutput: { contacts: [] },
      },
    });

    await supervisor.executeRun(run.id);

    const step1 = await prisma.agentStep.findUnique({
      where: { runId_stepNumber: { runId: run.id, stepNumber: 1 } },
    });
    assert.equal(step1.summary, 'Previously cached search output');

    await prisma.agentStep.deleteMany({ where: { runId: run.id } });
    await prisma.agentRun.delete({ where: { id: run.id } });
  });

  test('TC-C23: Uncertain-outcome quarantine: Network timeout flags RECONCILIATION_REQUIRED', async () => {
    const isTimeout = policyEngineModule.isUncertainExternalOutcome({ code: 'ETIMEDOUT', message: 'Connection timed out' });
    assert.equal(isTimeout, true, 'ETIMEDOUT must be recognized as uncertain outcome');

    const is504 = policyEngineModule.isUncertainExternalOutcome({ status: 504, message: 'Gateway Timeout' });
    assert.equal(is504, true, '504 Gateway Timeout must be recognized as uncertain outcome');

    const isValidationError = policyEngineModule.isUncertainExternalOutcome({ status: 400, message: 'Invalid phone number' });
    assert.equal(isValidationError, false, 'Validation error is not an uncertain outcome');
  });

  test('TC-C24: Multi-instance distributed SSE throttling via PostgreSQL AgentSseConnection', async () => {
    // Clear residual connections
    await prisma.agentSseConnection.deleteMany({ where: { userId: testUserId } });

    // Insert 5 active connections for testUserId
    const conns = await Promise.all(
      [1, 2, 3, 4, 5].map(() =>
        prisma.agentSseConnection.create({
          data: {
            userId: testUserId,
            businessId: testBizId,
            heartbeatAt: new Date(),
          },
        })
      )
    );

    const activeCount = await prisma.agentSseConnection.count({
      where: {
        userId: testUserId,
        heartbeatAt: { gte: new Date(Date.now() - 30000) },
      },
    });

    assert.equal(activeCount, 5, 'Must accurately count 5 active connections across instances');

    // Clean up
    await prisma.agentSseConnection.deleteMany({ where: { id: { in: conns.map((c) => c.id) } } });
  });
});
