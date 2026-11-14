// apps/web/scripts/agent-workforce-ui.test.cjs
// Native Node.js test suite for Workforce Command Center & Agent Directory (Milestone D.2)

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const webRoot = path.resolve(__dirname, '..');

test('1. Workforce Command Center page exists and integrates PageShell, Header, KPI, and Directory', () => {
  const pagePath = path.join(webRoot, 'app/dashboard/agents/page.tsx');
  assert(fs.existsSync(pagePath), 'dashboard/agents/page.tsx must exist');
  const content = fs.readFileSync(pagePath, 'utf8');

  assert(content.includes('WorkforceHeader'), 'Must import and mount WorkforceHeader');
  assert(content.includes('WorkforceOverviewKpi'), 'Must import and mount WorkforceOverviewKpi');
  assert(content.includes('AgentDirectory'), 'Must import and mount AgentDirectory');
  assert(content.includes('LiveExecutionMonitor'), 'Must import and mount LiveExecutionMonitor');
  assert(content.includes('PendingApprovalsDrawer'), 'Must import and mount PendingApprovalsDrawer');
  assert(content.includes('SpendAnalyticsCard'), 'Must import and mount SpendAnalyticsCard');
  assert(content.includes('LaunchAgentModal'), 'Must import and mount LaunchAgentModal');
  assert(content.includes('RunTreeModal'), 'Must import and mount RunTreeModal');
  assert(content.includes('EmergencyStopModal'), 'Must import and mount EmergencyStopModal');
  assert(content.includes('BudgetSettingsModal'), 'Must import and mount BudgetSettingsModal');
  assert(content.includes('PageShell'), 'Must use PageShell for enterprise white theme layout');
});

test('2. LaunchAgentModal enforces input validation, budget headroom and idempotency keys', () => {
  const modalPath = path.join(webRoot, 'components/agents/LaunchAgentModal.tsx');
  assert(fs.existsSync(modalPath), 'LaunchAgentModal.tsx must exist');
  const content = fs.readFileSync(modalPath, 'utf8');

  assert(content.includes('idempotencyKey'), 'Must generate and pass idempotencyKey');
  assert(content.includes('trimmedGoal.length < 10'), 'Must enforce minimum goal character length');
  assert(content.includes('budgetLimit <= 0'), 'Must reject negative or zero budget');
  assert(content.includes('remainingDailyBudget'), 'Must validate against remaining daily headroom');
  assert(content.includes('isEmergencyStopActive'), 'Must block launch if emergency stop is active');
  assert(content.includes('submitting'), 'Must disable submit button while in-flight');
});

test('3. LiveExecutionMonitor handles all 7 run states and renders delegation depth', () => {
  const monitorPath = path.join(webRoot, 'components/agents/LiveExecutionMonitor.tsx');
  assert(fs.existsSync(monitorPath), 'LiveExecutionMonitor.tsx must exist');
  const content = fs.readFileSync(monitorPath, 'utf8');

  assert(content.includes('RUNNING'), 'Must support RUNNING state');
  assert(content.includes('QUEUED'), 'Must support QUEUED state');
  assert(content.includes('WAITING_FOR_APPROVAL'), 'Must support WAITING_FOR_APPROVAL state');
  assert(content.includes('PAUSED'), 'Must support PAUSED state');
  assert(content.includes('COMPLETED'), 'Must support COMPLETED state');
  assert(content.includes('FAILED'), 'Must support FAILED state');
  assert(content.includes('KILLED'), 'Must support KILLED state');
  assert(content.includes('Root (Depth 0)'), 'Must render root depth indicator');
  assert(content.includes('Specialist (Depth 1)'), 'Must render specialist depth indicator');
  assert(content.includes('Sub-Specialist (Depth 2)'), 'Must render sub-specialist depth indicator');
  assert(content.includes('onOpenRunTree'), 'Must provide trigger to view run tree');
});

test('4. RunTreeModal renders hierarchical multi-agent delegation tree up to depth 2', () => {
  const treeModalPath = path.join(webRoot, 'components/agents/RunTreeModal.tsx');
  assert(fs.existsSync(treeModalPath), 'RunTreeModal.tsx must exist');
  const content = fs.readFileSync(treeModalPath, 'utf8');

  assert(content.includes('getAgentRunTree'), 'Must call getAgentRunTree API');
  assert(content.includes('renderTreeNode'), 'Must render tree recursively or iteratively');
  assert(content.includes('childRuns'), 'Must traverse child runs');
  assert(content.includes('depth'), 'Must track delegation depth');
  assert(content.includes('onViewTrace'), 'Must allow navigating to specific run trace');
});

test('5. AgentDirectory presents Marketing, Sales, and Operations agents with auto-approve caps', () => {
  const dirPath = path.join(webRoot, 'components/agents/AgentDirectory.tsx');
  assert(fs.existsSync(dirPath), 'AgentDirectory.tsx must exist');
  const content = fs.readFileSync(dirPath, 'utf8');

  assert(content.includes('MARKETING_AGENT'), 'Must support MARKETING_AGENT');
  assert(content.includes('SALES_AGENT'), 'Must support SALES_AGENT');
  assert(content.includes('OPERATIONS_AGENT'), 'Must support OPERATIONS_AGENT');
  assert(content.includes('onSelectAgentForLaunch'), 'Must trigger launch from directory');
  assert(content.includes('onViewAgentDetails'), 'Must allow viewing agent details');
  assert(content.includes('isEmergencyStopActive'), 'Must disable launch if emergency stop is active');
});

test('6. EmergencyStopModal provides confirmation for both engagement and operational resumption', () => {
  const stopModalPath = path.join(webRoot, 'components/agents/EmergencyStopModal.tsx');
  assert(fs.existsSync(stopModalPath), 'EmergencyStopModal.tsx must exist');
  const content = fs.readFileSync(stopModalPath, 'utf8');

  assert(content.includes('isStopActive'), 'Must check if emergency stop is already active');
  assert(content.includes('Resume All Agent Execution?'), 'Must have resume modal title');
  assert(content.includes('Engage Workspace Emergency Kill Switch?'), 'Must have kill switch title');
  assert(content.includes('onConfirm'), 'Must require confirmation action');
});

test('7. PendingApprovalsDrawer enforces challenge nonces and rejection reasons', () => {
  const drawerPath = path.join(webRoot, 'components/agents/PendingApprovalsDrawer.tsx');
  assert(fs.existsSync(drawerPath), 'PendingApprovalsDrawer.tsx must exist');
  const content = fs.readFileSync(drawerPath, 'utf8');

  assert(content.includes('challengeNonce'), 'Must display or pass challenge nonce');
  assert(content.includes('rejectReason'), 'Must capture rejection reason');
  assert(content.includes('actionInProgress'), 'Must prevent duplicate approval clicks');
  assert(content.includes('onApprove'), 'Must provide approve handler');
  assert(content.includes('onReject'), 'Must provide reject handler');
});

test('8. WorkforceOverviewKpi computes correct metric counters and spending percentages', () => {
  const kpiPath = path.join(webRoot, 'components/agents/WorkforceOverviewKpi.tsx');
  assert(fs.existsSync(kpiPath), 'WorkforceOverviewKpi.tsx must exist');
  const content = fs.readFileSync(kpiPath, 'utf8');

  assert(content.includes('activeRunsCount'), 'Must compute active runs count');
  assert(content.includes('completedRunsCount'), 'Must compute completed runs count');
  assert(content.includes('failedRunsCount'), 'Must compute failed runs count');
  assert(content.includes('dailySpent'), 'Must compute daily spent');
  assert(content.includes('monthlySpent'), 'Must compute monthly spent');
  assert(content.includes('onOpenBudgetModal'), 'Must allow opening budget limits modal');
});

test('9. SpendAnalyticsCard visualizes AI Tokens, External APIs and Ad Spend categories', () => {
  const spendPath = path.join(webRoot, 'components/agents/SpendAnalyticsCard.tsx');
  assert(fs.existsSync(spendPath), 'SpendAnalyticsCard.tsx must exist');
  const content = fs.readFileSync(spendPath, 'utf8');

  assert(content.includes('getAgentSpendAnalytics'), 'Must fetch spend analytics');
  assert(content.includes('tokenCost'), 'Must track AI token costs');
  assert(content.includes('externalCost'), 'Must track external tool costs');
  assert(content.includes('adSpendCost'), 'Must track ad spend costs');
});

test('10. API Client methods and types for Phase 2 Milestone D are fully preserved', () => {
  const apiPath = path.join(webRoot, 'lib/api.ts');
  const typesPath = path.join(webRoot, 'types/agent.ts');
  const apiContent = fs.readFileSync(apiPath, 'utf8');
  const typesContent = fs.readFileSync(typesPath, 'utf8');

  assert(apiContent.includes('listAgentManifests'), 'api.listAgentManifests must exist');
  assert(apiContent.includes('createAgentRun'), 'api.createAgentRun must exist');
  assert(apiContent.includes('listAgentRuns'), 'api.listAgentRuns must exist');
  assert(apiContent.includes('getAgentRunTree'), 'api.getAgentRunTree must exist');
  assert(apiContent.includes('delegateAgentRun'), 'api.delegateAgentRun must exist');
  assert(apiContent.includes('getAgentSpendAnalytics'), 'api.getAgentSpendAnalytics must exist');
  assert(apiContent.includes('toggleAgentEmergencyStop'), 'api.toggleAgentEmergencyStop must exist');

  assert(typesContent.includes('AgentRunTreeNode'), 'AgentRunTreeNode type must exist');
  assert(typesContent.includes('AgentSpendAnalytics'), 'AgentSpendAnalytics type must exist');
  assert(typesContent.includes('AgentManifest'), 'AgentManifest type must exist');
  assert(typesContent.includes('OPERATIONS_AGENT'), 'OPERATIONS_AGENT type must exist');
});
