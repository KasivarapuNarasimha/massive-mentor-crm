/**
 * Automated Test Suite: Phase 2 Milestone D.4 — Multi-Agent Collaboration Canvas & Orchestration Studio
 *
 * Verifies:
 * Category A: Workflow DAG Validation & Topological Staging (TC-W01 to TC-W10)
 * Category B: Workflow Templates & Workspace Persistence (TC-W11 to TC-W14)
 * Category C: Multi-Agent Orchestration & Budget Reservation (TC-W15 to TC-W17)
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
  // Import orchestrator module from dist
  orchestratorModule = await import('../dist/services/agent-runtime/workflow-orchestrator.js');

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
});

after(async () => {
  await prisma.$disconnect();
});

describe('Category A: Workflow DAG Validation & Topological Staging', () => {
  test('TC-W01: Single node DAG validation produces valid result with depth 0 and 1 stage', () => {
    const { validateWorkflowGraph } = orchestratorModule;
    const result = validateWorkflowGraph({
      nodes: [
        {
          id: 'step-1',
          agentType: 'OPERATIONS_AGENT',
          label: 'Root Step',
          instructions: 'Initial step',
          allocatedBudgetInr: 50,
        },
      ],
      edges: [],
    });

    assert.equal(result.valid, true);
    assert.equal(result.errors.length, 0);
    assert.equal(result.maxDepth, 0);
    assert.equal(result.totalBudgetInr, 50);
    assert.equal(result.stages.length, 1);
    assert.deepEqual(result.stages[0], ['step-1']);
  });

  test('TC-W02: Multi-stage linear pipeline (A -> B -> C) calculates depth 2 and 3 stages', () => {
    const { validateWorkflowGraph } = orchestratorModule;
    const result = validateWorkflowGraph({
      nodes: [
        { id: 'step-1', agentType: 'OPERATIONS_AGENT', label: 'Step 1', instructions: '', allocatedBudgetInr: 20 },
        { id: 'step-2', agentType: 'MARKETING_AGENT', label: 'Step 2', instructions: '', allocatedBudgetInr: 30 },
        { id: 'step-3', agentType: 'SALES_AGENT', label: 'Step 3', instructions: '', allocatedBudgetInr: 40 },
      ],
      edges: [
        { id: 'e1', source: 'step-1', target: 'step-2' },
        { id: 'e2', source: 'step-2', target: 'step-3' },
      ],
    });

    assert.equal(result.valid, true);
    assert.equal(result.maxDepth, 2);
    assert.equal(result.totalBudgetInr, 90);
    assert.equal(result.stages.length, 3);
    assert.deepEqual(result.stages[0], ['step-1']);
    assert.deepEqual(result.stages[1], ['step-2']);
    assert.deepEqual(result.stages[2], ['step-3']);
  });

  test('TC-W03: Parallel branch DAG (A -> [B, C] -> D) groups independent nodes into same stage', () => {
    const { validateWorkflowGraph } = orchestratorModule;
    const result = validateWorkflowGraph({
      nodes: [
        { id: 'A', agentType: 'OPERATIONS_AGENT', label: 'Lead Audit', instructions: '', allocatedBudgetInr: 25 },
        { id: 'B', agentType: 'MARKETING_AGENT', label: 'Email Deck', instructions: '', allocatedBudgetInr: 30 },
        { id: 'C', agentType: 'MARKETING_AGENT', label: 'SMS Copy', instructions: '', allocatedBudgetInr: 30 },
        { id: 'D', agentType: 'SALES_AGENT', label: 'Outreach Closer', instructions: '', allocatedBudgetInr: 40 },
      ],
      edges: [
        { id: 'e1', source: 'A', target: 'B' },
        { id: 'e2', source: 'A', target: 'C' },
        { id: 'e3', source: 'B', target: 'D' },
        { id: 'e4', source: 'C', target: 'D' },
      ],
    });

    assert.equal(result.valid, true);
    assert.equal(result.maxDepth, 2);
    assert.equal(result.stages.length, 3);
    assert.deepEqual(result.stages[0], ['A']);
    // Stage 1 contains B and C in parallel
    assert.equal(result.stages[1].length, 2);
    assert.ok(result.stages[1].includes('B'));
    assert.ok(result.stages[1].includes('C'));
    assert.deepEqual(result.stages[2], ['D']);
  });

  test('TC-W04: Direct self-loop (A -> A) is rejected as invalid cycle', () => {
    const { validateWorkflowGraph } = orchestratorModule;
    const result = validateWorkflowGraph({
      nodes: [
        { id: 'A', agentType: 'OPERATIONS_AGENT', label: 'Self looper', instructions: '', allocatedBudgetInr: 10 },
      ],
      edges: [{ id: 'e1', source: 'A', target: 'A' }],
    });

    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.includes('Self-loop') || e.includes('Circular')));
  });

  test('TC-W05: 2-node cycle (A -> B -> A) is rejected with clear error', () => {
    const { validateWorkflowGraph } = orchestratorModule;
    const result = validateWorkflowGraph({
      nodes: [
        { id: 'A', agentType: 'OPERATIONS_AGENT', label: 'Node A', instructions: '', allocatedBudgetInr: 10 },
        { id: 'B', agentType: 'SALES_AGENT', label: 'Node B', instructions: '', allocatedBudgetInr: 10 },
      ],
      edges: [
        { id: 'e1', source: 'A', target: 'B' },
        { id: 'e2', source: 'B', target: 'A' },
      ],
    });

    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.toLowerCase().includes('circular') || e.toLowerCase().includes('cycle')));
  });

  test('TC-W06: 3-node cycle (A -> B -> C -> A) is rejected', () => {
    const { validateWorkflowGraph } = orchestratorModule;
    const result = validateWorkflowGraph({
      nodes: [
        { id: 'A', agentType: 'OPERATIONS_AGENT', label: 'Node A', instructions: '', allocatedBudgetInr: 10 },
        { id: 'B', agentType: 'MARKETING_AGENT', label: 'Node B', instructions: '', allocatedBudgetInr: 10 },
        { id: 'C', agentType: 'SALES_AGENT', label: 'Node C', instructions: '', allocatedBudgetInr: 10 },
      ],
      edges: [
        { id: 'e1', source: 'A', target: 'B' },
        { id: 'e2', source: 'B', target: 'C' },
        { id: 'e3', source: 'C', target: 'A' },
      ],
    });

    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.toLowerCase().includes('circular') || e.toLowerCase().includes('cycle')));
  });

  test('TC-W07: Delegation depth > 2 (A -> B -> C -> D) is rejected by depth limit guardrail', () => {
    const { validateWorkflowGraph } = orchestratorModule;
    const result = validateWorkflowGraph({
      nodes: [
        { id: 'A', agentType: 'OPERATIONS_AGENT', label: 'Depth 0', instructions: '', allocatedBudgetInr: 10 },
        { id: 'B', agentType: 'MARKETING_AGENT', label: 'Depth 1', instructions: '', allocatedBudgetInr: 10 },
        { id: 'C', agentType: 'SALES_AGENT', label: 'Depth 2', instructions: '', allocatedBudgetInr: 10 },
        { id: 'D', agentType: 'SUPPORT_AGENT', label: 'Depth 3', instructions: '', allocatedBudgetInr: 10 },
      ],
      edges: [
        { id: 'e1', source: 'A', target: 'B' },
        { id: 'e2', source: 'B', target: 'C' },
        { id: 'e3', source: 'C', target: 'D' },
      ],
    });

    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.includes('Maximum delegation depth of 2 exceeded')));
    assert.equal(result.maxDepth, 3);
  });

  test('TC-W08: Edge referencing non-existent node is rejected', () => {
    const { validateWorkflowGraph } = orchestratorModule;
    const result = validateWorkflowGraph({
      nodes: [
        { id: 'A', agentType: 'OPERATIONS_AGENT', label: 'Node A', instructions: '', allocatedBudgetInr: 10 },
      ],
      edges: [{ id: 'e1', source: 'A', target: 'GHOST_NODE' }],
    });

    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.includes('non-existent')));
  });

  test('TC-W09: Zero or negative allocated budget is rejected', () => {
    const { validateWorkflowGraph } = orchestratorModule;
    const result = validateWorkflowGraph({
      nodes: [
        { id: 'A', agentType: 'OPERATIONS_AGENT', label: 'Node A', instructions: '', allocatedBudgetInr: 0 },
      ],
      edges: [],
    });

    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.includes('positive budget allocation')));
  });

  test('TC-W10: Correct budget calculation across all nodes', () => {
    const { validateWorkflowGraph } = orchestratorModule;
    const result = validateWorkflowGraph({
      nodes: [
        { id: 'A', agentType: 'OPERATIONS_AGENT', label: 'Node A', instructions: '', allocatedBudgetInr: 75 },
        { id: 'B', agentType: 'MARKETING_AGENT', label: 'Node B', instructions: '', allocatedBudgetInr: 125 },
      ],
      edges: [{ id: 'e1', source: 'A', target: 'B' }],
    });

    assert.equal(result.valid, true);
    assert.equal(result.totalBudgetInr, 200);
  });
});

describe('Category B: Workflow Templates & Workspace Persistence', () => {
  const customWfId = `test-wf-${Date.now()}`;

  test('TC-W11: getWorkspaceWorkflows returns built-in enterprise templates by default', async () => {
    const { getWorkspaceWorkflows, BUILTIN_WORKFLOW_TEMPLATES } = orchestratorModule;
    const workflows = await getWorkspaceWorkflows(testBizId);

    assert.ok(Array.isArray(workflows));
    assert.ok(workflows.length >= 3);
    const templateIds = workflows.filter((w) => w.isTemplate || w.isBuiltIn).map((w) => w.id);
    for (const t of BUILTIN_WORKFLOW_TEMPLATES) {
      assert.ok(templateIds.includes(t.id), `Expected template ${t.id} to be present`);
    }
  });

  test('TC-W12: saveWorkspaceWorkflow persists custom workflow in workspace settings', async () => {
    const { saveWorkspaceWorkflow, getWorkspaceWorkflows } = orchestratorModule;
    const definition = {
      id: customWfId,
      name: 'Custom E-Commerce Lead Winback',
      description: 'Reactivation flow for churned e-commerce leads',
      nodes: [
        { id: 's1', agentType: 'OPERATIONS_AGENT', label: 'Scan churned leads', instructions: '', allocatedBudgetInr: 30, position: { x: 50, y: 50 } },
        { id: 's2', agentType: 'SALES_AGENT', label: 'Offer WhatsApp discount', instructions: '', allocatedBudgetInr: 45, position: { x: 300, y: 50 } },
      ],
      edges: [{ id: 'e1', source: 's1', target: 's2' }],
      isTemplate: false,
    };

    const res = await saveWorkspaceWorkflow(testBizId, definition);
    assert.equal(res.ok, true);
    assert.ok(res.workflow);
    assert.equal(res.workflow.id, customWfId);
    assert.equal(res.workflow.name, 'Custom E-Commerce Lead Winback');

    const list = await getWorkspaceWorkflows(testBizId);
    const found = list.find((w) => w.id === customWfId);
    assert.ok(found, 'Saved workflow should be present in workspace workflows list');
    assert.equal(found.nodes.length, 2);
  });

  test('TC-W13: Cross-tenant isolation ensures altBiz cannot see testBiz custom workflow', async () => {
    const { getWorkspaceWorkflows } = orchestratorModule;
    const altList = await getWorkspaceWorkflows(altBizId);
    const leaked = altList.find((w) => w.id === customWfId);
    assert.equal(leaked, undefined, 'Workflow from testBiz must NOT leak into altBiz');
  });

  test('TC-W14: deleteWorkspaceWorkflow removes custom workflow but preserves built-in templates', async () => {
    const { deleteWorkspaceWorkflow, getWorkspaceWorkflows, BUILTIN_WORKFLOW_TEMPLATES } = orchestratorModule;
    const res = await deleteWorkspaceWorkflow(testBizId, customWfId);
    assert.equal(res.ok, true);

    const list = await getWorkspaceWorkflows(testBizId);
    const found = list.find((w) => w.id === customWfId);
    assert.equal(found, undefined, 'Deleted workflow must not appear in list');

    // Built-in templates still exist
    const templates = list.filter((w) => w.isTemplate || w.isBuiltIn);
    assert.equal(templates.length, BUILTIN_WORKFLOW_TEMPLATES.length);
  });
});

describe('Category C: Multi-Agent Orchestration & Budget Reservation', () => {
  test('TC-W15: launchOrchestratedWorkflow rejects invalid DAG with cycle', async () => {
    const { launchOrchestratedWorkflow } = orchestratorModule;
    const cyclicWorkflow = {
      id: 'invalid-cyclic',
      name: 'Cyclic Workflow',
      description: '',
      nodes: [
        { id: 'n1', agentType: 'OPERATIONS_AGENT', label: '1', instructions: '', allocatedBudgetInr: 10, position: { x: 50, y: 50 } },
        { id: 'n2', agentType: 'SALES_AGENT', label: '2', instructions: '', allocatedBudgetInr: 10, position: { x: 300, y: 50 } },
      ],
      edges: [
        { id: 'e1', source: 'n1', target: 'n2' },
        { id: 'e2', source: 'n2', target: 'n1' },
      ],
    };

    const res = await launchOrchestratedWorkflow({
      businessId: testBizId,
      userId: testUserId,
      workflow: cyclicWorkflow,
    });

    assert.equal(res.ok, false);
    assert.ok(res.error || res.validationErrors);
  });

  test('TC-W16: launchOrchestratedWorkflow blocks execution when emergency stop is active', async () => {
    const { launchOrchestratedWorkflow, BUILTIN_WORKFLOW_TEMPLATES } = orchestratorModule;
    const template = BUILTIN_WORKFLOW_TEMPLATES[0];

    // Activate emergency stop on testBiz
    await prisma.business.update({
      where: { id: testBizId },
      data: { agentExecutionPaused: true },
    });

    try {
      const res = await launchOrchestratedWorkflow({
        businessId: testBizId,
        userId: testUserId,
        workflow: template,
      });

      assert.equal(res.ok, false);
      assert.ok(res.error.includes('Emergency Stop'));
    } finally {
      // Revert emergency stop
      await prisma.business.update({
        where: { id: testBizId },
        data: { agentExecutionPaused: false },
      });
    }
  });

  test('TC-W17: Successfully launches valid workflow with root run, budget reservation, and audit log', async () => {
    const { launchOrchestratedWorkflow, BUILTIN_WORKFLOW_TEMPLATES } = orchestratorModule;
    const template = BUILTIN_WORKFLOW_TEMPLATES[0]; // Lead reactivation template (₹650 total)

    const idempotencyKey = `d4-test-launch-${Date.now()}`;
    const res = await launchOrchestratedWorkflow({
      businessId: testBizId,
      userId: testUserId,
      workflow: template,
      idempotencyKey,
    });

    assert.equal(res.ok, true);
    assert.ok(res.run);
    assert.ok(res.run.id);
    assert.equal(res.run.agentType, 'OPERATIONS_AGENT');
    assert.equal(Number(res.run.maxBudgetInr), 650);
    assert.equal(res.run.status, 'QUEUED');

    // Verify root AgentRun created in database
    const dbRun = await prisma.agentRun.findUnique({
      where: { id: res.run.id },
      include: { reservations: true },
    });
    assert.ok(dbRun);
    assert.equal(dbRun.agentType, 'OPERATIONS_AGENT');
    assert.equal(dbRun.delegationDepth, 0);
    assert.equal(dbRun.businessId, testBizId);
    assert.equal(Number(dbRun.maxBudgetInr), 650);

    // Verify atomic budget reservation created
    const reservation = dbRun.reservations.find((r) => Number(r.amountInr) === 650);
    assert.ok(reservation, 'Expected budget reservation for 650 INR');
    assert.equal(reservation.status, 'HELD');

    // Verify audit log entry
    const auditLog = await prisma.agentAuditLog.findFirst({
      where: { runId: res.run.id, eventType: 'RUN_STARTED' },
    });
    assert.ok(auditLog, 'Expected RUN_STARTED audit log entry');
  });
});
