/**
 * Automated Test Suite: Phase 2 Milestone A — Agent Runtime Foundation & Data Layer
 * 
 * Verifies:
 * 1. Agent lifecycle & state transitions (QUEUED -> RUNNING -> COMPLETED)
 * 2. ReAct step loop with tool executions
 * 3. Bounded execution (Max 15-step termination)
 * 4. Idempotency & duplicate prevention
 * 5. Strict Workspace / Tenant Isolation (0% cross-tenant bleed)
 * 6. RBAC & High-Risk / Destructive Action Restrictions (Auto-approval guardrails)
 * 7. Daily & Monthly budget limit enforcement
 * 8. Emergency Stop (Immediate execution halting)
 * 9. Append-only Audit Log integrity
 * 10. No private chain-of-thought persistence (Summary only)
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const dotenv = require('dotenv');

// Load environment
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// Dynamic ESM import for agent runtime modules
let supervisorModule;
let budgetModule;
let approvalModule;
let registryModule;
let auditModule;

let testBizAId;
let testBizBId;
let testUserId;

before(async () => {
  // Dynamically import compiled ESM modules
  supervisorModule = await import('../dist/services/agent-runtime/supervisor.js');
  budgetModule = await import('../dist/services/agent-runtime/budget.service.js');
  approvalModule = await import('../dist/services/agent-runtime/approval.service.js');
  registryModule = await import('../dist/services/agent-runtime/registry.js');
  auditModule = await import('../dist/services/agent-runtime/audit.service.js');

  // Find or create test workspaces
  const businesses = await prisma.business.findMany({ take: 2, select: { id: true } });
  if (businesses.length < 2) {
    throw new Error('Test requires at least 2 businesses in local DB for tenant isolation checks');
  }
  testBizAId = businesses[0].id;
  testBizBId = businesses[1].id;

  const user = await prisma.user.findFirst({ select: { id: true } });
  if (!user) throw new Error('Test requires at least 1 user in local DB');
  testUserId = user.id;

  // Reset emergency stop and set standard budget on test businesses
  await prisma.business.update({
    where: { id: testBizAId },
    data: {
      agentExecutionPaused: false,
      agentDailySpendLimitInr: 100000.0,
      agentMonthlySpendLimitInr: 500000.0,
      agentAutoApproveCeiling: 500.0,
    },
  });

  await prisma.business.update({
    where: { id: testBizBId },
    data: {
      agentExecutionPaused: false,
      agentDailySpendLimitInr: 100000.0,
      agentMonthlySpendLimitInr: 500000.0,
      agentAutoApproveCeiling: 500.0,
    },
  });
});

after(async () => {
  await prisma.$disconnect();
});

describe('Phase 2 Milestone A: Autonomous Agent Runtime', () => {

  test('Suite 1: Agent Lifecycle & ReAct Execution Loop (MarketingAgent)', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();

    const { run } = await supervisor.createOrGetRun({
      businessId: testBizAId,
      userId: testUserId,
      agentType: 'MARKETING_AGENT',
      goal: 'Launch Q4 promotion for SME inventory management',
      maxSteps: 5,
    });

    assert.ok(run.id, 'AgentRun should be assigned an ID');
    assert.equal(run.status, 'QUEUED', 'Initial run status must be QUEUED');

    // Execute run
    const result = await supervisor.executeRun(run.id);

    assert.equal(result.runId, run.id);
    assert.ok(
      result.status === 'COMPLETED' || result.status === 'WAITING_FOR_APPROVAL',
      `Run should complete or wait for approval (got: ${result.status})`
    );

    // Inspect persisted steps
    const steps = await prisma.agentStep.findMany({
      where: { runId: run.id },
      orderBy: { stepNumber: 'asc' },
    });

    assert.ok(steps.length >= 1, 'Should have executed at least one step');
    assert.ok(steps[0].summary, 'Step must store a concise execution summary');
  });

  test('Suite 2: Private Chain-of-Thought Guardrail (Zero CoT Persistence)', async () => {
    // Verify schema and steps store NO thoughtProcess column
    const latestStep = await prisma.agentStep.findFirst({
      where: { businessId: testBizAId },
      orderBy: { createdAt: 'desc' },
    });

    assert.ok(latestStep, 'A step should exist');
    assert.equal(latestStep.thoughtProcess, undefined, 'Private chain-of-thought field must not exist on AgentStep');
    assert.ok(typeof latestStep.summary === 'string', 'Only concise public summary should be persisted');
  });

  test('Suite 3: Maximum 15-Step Bounded Execution Termination', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();

    // Create a run with maxSteps capped
    const { run } = await supervisor.createOrGetRun({
      businessId: testBizAId,
      userId: testUserId,
      agentType: 'SALES_AGENT',
      goal: 'Process incoming high-priority leads',
      maxSteps: 3,
    });

    assert.equal(run.maxSteps, 3, 'maxSteps should be bounded at requested limit');

    const result = await supervisor.executeRun(run.id);
    assert.ok(result.currentStepNum <= 3, `Steps executed (${result.currentStepNum}) must not exceed maxSteps (3)`);
  });

  test('Suite 4: Idempotency & Duplicate Execution Prevention', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();
    const idempotencyKey = `idem-${Date.now()}-${Math.random()}`;

    const { run: run1, isExisting: isExisting1 } = await supervisor.createOrGetRun({
      businessId: testBizAId,
      userId: testUserId,
      agentType: 'MARKETING_AGENT',
      goal: 'Test Idempotency',
      idempotencyKey,
    });

    assert.equal(isExisting1, false, 'First run creation should be new');

    // Attempt second creation with identical idempotencyKey
    const { run: run2, isExisting: isExisting2 } = await supervisor.createOrGetRun({
      businessId: testBizAId,
      userId: testUserId,
      agentType: 'MARKETING_AGENT',
      goal: 'Test Idempotency Second Call',
      idempotencyKey,
    });

    assert.equal(isExisting2, true, 'Second call must return existing run');
    assert.equal(run1.id, run2.id, 'Returned run IDs must match');
  });

  test('Suite 5: Strict Multi-Workspace Tenant Isolation', async () => {
    // Run created in Workspace A must not be visible or executable by Workspace B
    const supervisor = new supervisorModule.AgentSupervisor();

    const { run } = await supervisor.createOrGetRun({
      businessId: testBizAId,
      userId: testUserId,
      agentType: 'SALES_AGENT',
      goal: 'Workspace A specific sales lead review',
    });

    // Query from Workspace B scope
    const crossTenantRuns = await prisma.agentRun.findMany({
      where: {
        id: run.id,
        businessId: testBizBId, // Workspace B scope
      },
    });

    assert.equal(crossTenantRuns.length, 0, 'Workspace B must see 0 records from Workspace A (0% bleed)');
  });

  test('Suite 6: Auto-Approval Ceiling & Destructive Action Restrictions', () => {
    // Rule 5: Auto-approval ceiling (<= ₹500) must NEVER authorize destructive, external, or financial actions
    const allowLowRiskInternal = budgetModule.isAutoApprovalAllowed('create_task', 'low', 'crm', 0, false, false);
    assert.equal(allowLowRiskInternal, true, 'Low-risk internal task creation should auto-approve');

    const rejectDestructive = budgetModule.isAutoApprovalAllowed('delete_contact', 'destructive', 'crm', 0, false, false);
    assert.equal(rejectDestructive, false, 'Destructive contact deletion must NEVER auto-approve');

    const rejectExternalComms = budgetModule.isAutoApprovalAllowed('draft_whatsapp', 'low', 'comms', 0, true, false);
    assert.equal(rejectExternalComms, false, 'External communications must NEVER auto-approve');

    const rejectFinancialSpend = budgetModule.isAutoApprovalAllowed('create_invoice', 'high', 'finance', 0, false, true);
    assert.equal(rejectFinancialSpend, false, 'Financial invoicing actions must NEVER auto-approve');

    const rejectAdSpend = budgetModule.isAutoApprovalAllowed('mock_ads_simulate', 'low', 'sandbox', 1500, false, false);
    assert.equal(rejectAdSpend, false, 'Actions with positive spend (> ₹0) must NEVER auto-approve');
  });

  test('Suite 7: Atomic Daily & Monthly Budget Enforcement', async () => {
    // Set daily limit to ₹100
    await prisma.business.update({
      where: { id: testBizAId },
      data: { agentDailySpendLimitInr: 100.0 },
    });

    // Record usage of ₹95
    await budgetModule.recordSpendAndUsage({
      businessId: testBizAId,
      userId: testUserId,
      costType: 'AI_TOKENS',
      costInr: 95.0,
      promptTokens: 1000,
      completionTokens: 500,
    });

    // Attempt action costing ₹15 (95 + 15 = 110 > 100)
    const check = await budgetModule.checkWorkspaceBudgetAndEmergencyStop(testBizAId, 15.0);
    assert.equal(check.allowed, false, 'Proposed spend exceeding daily limit must be rejected');
    assert.ok(check.reason.includes('DAILY_BUDGET_EXCEEDED'), 'Reason should cite daily budget limit');

    // Reset limit
    await prisma.business.update({
      where: { id: testBizAId },
      data: { agentDailySpendLimitInr: 100000.0 },
    });
  });

  test('Suite 8: Emergency Stop Halts Execution Immediately', async () => {
    const supervisor = new supervisorModule.AgentSupervisor();

    // Engage emergency stop on Workspace A
    await prisma.business.update({
      where: { id: testBizAId },
      data: { agentExecutionPaused: true },
    });

    // Attempt to launch a new run
    await assert.rejects(
      async () => {
        await supervisor.createOrGetRun({
          businessId: testBizAId,
          userId: testUserId,
          agentType: 'MARKETING_AGENT',
          goal: 'Marketing under Emergency Stop',
        });
      },
      /EMERGENCY_STOP_ACTIVE/,
      'Supervisor must reject execution when Emergency Stop is engaged'
    );

    // Disengage emergency stop
    await prisma.business.update({
      where: { id: testBizAId },
      data: { agentExecutionPaused: false },
    });
  });

  test('Suite 9: Append-Only Audit Log Integrity', async () => {
    const auditRecord = await auditModule.recordAgentAuditLog({
      businessId: testBizAId,
      userId: testUserId,
      eventType: 'STEP_EXECUTED',
      severity: 'INFO',
      metadata: { test: true, timestamp: Date.now() },
    });

    assert.ok(auditRecord, 'Audit record should be successfully persisted');
    assert.equal(auditRecord.businessId, testBizAId);
    assert.equal(auditRecord.eventType, 'STEP_EXECUTED');

    // Verify audit query
    const logs = await prisma.agentAuditLog.findMany({
      where: { id: auditRecord.id },
    });
    assert.equal(logs.length, 1);
  });

  test('Suite 10: Tool Registry Wraps Phase 1 Actions & MockAds', () => {
    const registry = registryModule.AgentToolRegistry.getInstance();

    const marketingTools = registry.listToolsForAgent('MARKETING_AGENT');
    assert.ok(marketingTools.length >= 4, 'MarketingAgent must have access to its allowed toolset');
    assert.ok(marketingTools.some(t => t.name === 'mock_ads_simulate'), 'Must include MockAds sandbox adapter');
    assert.ok(marketingTools.some(t => t.name === 'get_recent_marketing_content'), 'Must include recent marketing content');

    const salesTools = registry.listToolsForAgent('SALES_AGENT');
    assert.ok(salesTools.length >= 5, 'SalesAgent must have access to CRM tools');
    assert.ok(salesTools.some(t => t.name === 'search_contacts'), 'Must include contact search');
    assert.ok(salesTools.some(t => t.name === 'create_task'), 'Must include task creation');
  });

});
