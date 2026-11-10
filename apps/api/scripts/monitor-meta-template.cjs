/**
 * Monitor Meta WhatsApp Template Status
 *
 * Dedicated read-only monitor for:
 * Template: lead_enquiry_ack (Meta ID: 1434921021600818)
 *
 * Rules:
 * - Read-only check against Meta Graph API.
 * - Detects transitions: PENDING -> APPROVED or PENDING -> REJECTED.
 * - Captures exact rejected_reason if rejected.
 * - Records status history in state file.
 * - Never submits or modifies templates.
 * - Never sends WhatsApp messages.
 */

const fs = require('node:fs');
const path = require('node:path');

const TARGET_TEMPLATE_ID = '1434921021600818';
const TARGET_TEMPLATE_NAME = 'lead_enquiry_ack';
const ADMIN_USER_ID = 'cmrsulxw701i5l5a6f574w5jp'; // massivementor1@gmail.com
const STATE_FILE = path.join(__dirname, '..', 'storage', 'meta-template-lead-enquiry-ack.status.json');
const LOG_FILE = path.join(__dirname, '..', 'storage', 'meta-template-alerts.log');

async function checkTemplateStatus() {
  const { listTemplatesFromMeta } = await import('../dist/services/whatsapp-template.service.js');
  const res = await listTemplatesFromMeta(ADMIN_USER_ID);

  if (!res.ok) {
    console.error(`[Meta Template Monitor] Sync failed: ${res.error}`);
    return { ok: false, error: res.error };
  }

  const tmpl = res.metaTemplates?.find(
    (t) => t.id === TARGET_TEMPLATE_ID || t.name.toLowerCase() === TARGET_TEMPLATE_NAME.toLowerCase()
  );

  if (!tmpl) {
    console.warn(`[Meta Template Monitor] Template ${TARGET_TEMPLATE_NAME} (ID: ${TARGET_TEMPLATE_ID}) not found on Meta WABA.`);
    return { ok: false, error: 'Template not found on Meta WABA' };
  }

  let previousState = null;
  try {
    if (fs.existsSync(STATE_FILE)) {
      previousState = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    }
  } catch (err) {
    // Ignore corrupt state file
  }

  const currentState = {
    id: tmpl.id,
    name: tmpl.name,
    category: tmpl.category,
    language: tmpl.language,
    status: tmpl.status.toUpperCase(),
    rejectedReason: tmpl.rejected_reason || 'NONE',
    qualityScore: tmpl.quality_score?.score || 'UNKNOWN',
    lastCheckedAt: new Date().toISOString(),
    previousStatus: previousState?.status || null,
  };

  const statusChanged = previousState && previousState.status !== currentState.status;

  // Persist current state
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(currentState, null, 2), 'utf8');

  // Log report
  const logLine = `[${currentState.lastCheckedAt}] id=${currentState.id} name=${currentState.name} status=${currentState.status} prevStatus=${currentState.previousStatus || 'INIT'} rejectedReason=${currentState.rejectedReason} quality=${currentState.qualityScore}\n`;
  fs.appendFileSync(LOG_FILE, logLine, 'utf8');

  console.log(JSON.stringify({
    ok: true,
    targetTemplate: TARGET_TEMPLATE_NAME,
    metaId: TARGET_TEMPLATE_ID,
    status: currentState.status,
    previousStatus: currentState.previousStatus,
    statusChanged: Boolean(statusChanged),
    rejectedReason: currentState.rejectedReason,
    qualityScore: currentState.qualityScore,
    checkedAt: currentState.lastCheckedAt,
    alert: statusChanged ? `STATUS_CHANGED_TO_${currentState.status}` : null
  }, null, 2));

  return { ok: true, state: currentState, statusChanged };
}

if (require.main === module) {
  checkTemplateStatus()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Meta Template Monitor] Fatal error:', err);
      process.exit(1);
    });
}

module.exports = { checkTemplateStatus };
