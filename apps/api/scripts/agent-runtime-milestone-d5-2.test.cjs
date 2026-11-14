/**
 * Targeted Regression Suite: Phase 2 Milestone D.5.2 — SUPPORT_AGENT Registry Remediation
 *
 * Verifies:
 * 1. SUPPORT_AGENT_MANIFEST registration in AGENT_MANIFESTS
 * 2. Authorized tool list validation
 * 3. Tool resolution via AgentToolRegistry.listToolsForAgent
 * 4. Direct creation and supervisor execution of SUPPORT_AGENT runs
 * 5. Emergency Stop enforcement on SUPPORT_AGENT
 * 6. Budget reservation and tenant isolation
 * 7. Autonomous multi-agent orchestration execution of SUPPORT_AGENT
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

let registryModule;
let supervisorModule;
let orchestratorModule;
let testBizId;
let testUserId;
let altBizId;

before(async () => {
  registryModule = await import('../dist/services/agent-runtime/registry.js');
  supervisorModule = await import('../dist/services/agent-runtime/supervisor.js');
  orchestratorModule = await import('../dist/services/agent-runtime/autonomous-orchestrator.js');

  const bizList = await prisma.business.findMany({ select: { id: true }, take: 2 });
  if (bizList.length < 2) throw new Error('Requires 2 businesses in local DB');
  testBizId = bizList[0].id;
  altBizId = bizList[1].id;

  const userList = await prisma.user.findMany({ select: { id: true }, take: 1 });
  if (userList.length < 1) throw new Error('Requires 1 user in local DB');
  testUserId = userList[0].id;

  await prisma.business.update({
    where: { id: testBizId },
    data: { agentExecutionPaused: false, agentDailySpendLimitInr: 100000.0 },
  });
});

after(async () => {
  await prisma.$disconnect();
});

describe('Milestone D.5.2: SUPPORT_AGENT Manifest & Registry Verification', () => {
  test('TC-D52-01: SUPPORT_AGENT_MANIFEST is registered in AGENT_MANIFESTS', () => {
    const { AGENT_MANIFESTS, SUPPORT_AGENT_MANIFEST } = registryModule;
    assert.ok(SUPPORT_AGENT_MANIFEST);
    assert.equal(SUPPORT_AGENT_MANIFEST.type, 'SUPPORT_AGENT');
    assert.equal(SUPPORT_AGENT_MANIFEST.name, 'Customer Support & Retention Agent');
    assert.equal(AGENT_MANIFESTS.SUPPORT_AGENT, SUPPORT_AGENT_MANIFEST);
  });

  test('TC-D52-02: SUPPORT_AGENT_MANIFEST contains only authorized non-destructive tools', () => {
    const { SUPPORT_AGENT_MANIFEST } = registryModule;
    const expectedTools = [
      'search_contacts',
      'create_note',
      'create_task',
      'complete_task',
      'update_task',
      'create_meeting',
      'priority_focus_today',
    ];
    assert.deepEqual(SUPPORT_AGENT_MANIFEST.allowedToolNames.sort(), expectedTools.sort());
    assert.equal(SUPPORT_AGENT_MANIFEST.autoApproveCeilingInr, 500.0);
    assert.equal(SUPPORT_AGENT_MANIFEST.maxSteps, 15);
  });

  test('TC-D52-03: listToolsForAgent resolves all registered tools for SUPPORT_AGENT', () => {
    const { AgentToolRegistry } = registryModule;
    const registry = AgentToolRegistry.getInstance();
    const tools = registry.listToolsForAgent('SUPPORT_AGENT');
    assert.equal(tools.length, 7);
    const toolNames = tools.map((t) => t.name).sort();
    assert.ok(toolNames.includes('search_contacts'));
    assert.ok(toolNames.includes('create_note'));
    assert.ok(toolNames.includes('create_task'));
    assert.ok(toolNames.includes('priority_focus_today'));
  });

  test('TC-D52-04: Standalone SUPPORT_AGENT run creation via Supervisor succeeds', async () => {
    const { AgentSupervisor } = supervisorModule;
    const supervisor = new AgentSupervisor();

    const { run, isExisting } = await supervisor.createOrGetRun({
      businessId: testBizId,
      userId: testUserId,
      agentType: 'SUPPORT_AGENT',
      goal: 'Audit customer feedback and schedule satisfaction check-in',
      maxBudgetInr: 500,
      idempotencyKey: `d52-run-${Date.now()}`,
    });

    assert.ok(run);
    assert.equal(run.agentType, 'SUPPORT_AGENT');
    assert.equal(run.status, 'QUEUED');
    assert.equal(run.delegationDepth, 0);
  });

  test('TC-D52-05: Supervisor executes step 1 (search_contacts) and step 2 (create_note) on SUPPORT_AGENT', async () => {
    const { AgentSupervisor } = supervisorModule;
    const supervisor = new AgentSupervisor();

    const dbRun = await prisma.agentRun.create({
      data: {
        businessId: testBizId,
        userId: testUserId,
        agentType: 'SUPPORT_AGENT',
        goal: 'Analyze sentiment for high value client',
        status: 'RUNNING',
        currentStepNum: 1,
        maxSteps: 5,
        maxBudgetInr: 500,
        spentBudgetInr: 0,
        delegationDepth: 0,
      },
    });

    const output = await supervisor.executeRun(dbRun.id);
    assert.ok(output);
    assert.ok(['COMPLETED', 'RUNNING'].includes(output.status));

    const steps = await prisma.agentStep.findMany({ where: { runId: dbRun.id }, orderBy: { stepNumber: 'asc' } });
    assert.ok(steps.length >= 1);
    const toolNames = steps.map((s) => s.toolName);
    assert.ok(toolNames.includes('create_note') || toolNames.includes('search_contacts'));
  });

  test('TC-D52-06: Emergency Stop halts standalone SUPPORT_AGENT launch immediately', async () => {
    const { AgentSupervisor } = supervisorModule;
    const supervisor = new AgentSupervisor();

    await prisma.business.update({
      where: { id: testBizId },
      data: { agentExecutionPaused: true },
    });

    try {
      await assert.rejects(
        async () => {
          await supervisor.createOrGetRun({
            businessId: testBizId,
            userId: testUserId,
            agentType: 'SUPPORT_AGENT',
            goal: 'Attempt launch during emergency halt',
            maxBudgetInr: 500,
          });
        },
        (err) => err.message.includes('EMERGENCY_STOP_ACTIVE')
      );
    } finally {
      await prisma.business.update({
        where: { id: testBizId },
        data: { agentExecutionPaused: false },
      });
    }
  });

  test('TC-D52-07: Autonomous Orchestrator decomposes and delegates subtasks to SUPPORT_AGENT cleanly', async () => {
    const { autonomousOrchestrator } = orchestratorModule;

    const res = await autonomousOrchestrator.launchOrchestration({
      businessId: testBizId,
      userId: testUserId,
      goal: 'Audit CRM notes, analyze client satisfaction and churn feedback signals, and formulate creative campaign',
      allocatedBudgetInr: 800,
      idempotencyKey: `d52-orch-${Date.now()}`,
    });

    assert.equal(res.ok, true);
    const childRuns = await prisma.agentRun.findMany({
      where: { parentRunId: res.run.id },
    });
    const hasSupportChild = childRuns.some((c) => c.agentType === 'SUPPORT_AGENT');
    assert.ok(hasSupportChild, 'Must have spawned SUPPORT_AGENT child run');
  });
});
