import { Router } from "express";
import {
  getIntegrations,
  configureIntegration,
  toggleIntegrationHandler,
  sendWhatsApp,
  listWhatsAppHistory,
  sendGmailHandler,
  createCalendarEventHandler,
  validateWhatsAppHandler,
  testWhatsAppConnectionHandler,
  getWhatsAppModeHandler,
  setWhatsAppPreferredModeHandler,
  confirmBasicWhatsAppHandler,
} from "../controllers/integration.controller.js";
import {
  createWebhookCredentialHandler,
  listWebhookCredentialsHandler,
  rotateWebhookCredentialHandler,
  revokeWebhookCredentialHandler,
} from "../controllers/webhook-credential.controller.js";
import { requireAuth } from "../middleware/auth.js";

const router: Router = Router();

// WhatsApp webhook GET+POST are mounted in index.ts BEFORE requireBillingAccess
// so they are fully public (no JWT / billing). Do not re-register them here.

router.get("/", requireAuth, getIntegrations);
router.post("/configure", requireAuth, configureIntegration);
router.post("/toggle", requireAuth, toggleIntegrationHandler);
router.get("/whatsapp/mode", requireAuth, getWhatsAppModeHandler);
router.post("/whatsapp/preferred-mode", requireAuth, setWhatsAppPreferredModeHandler);
router.post("/whatsapp/basic/confirm", requireAuth, confirmBasicWhatsAppHandler);
router.post("/whatsapp/validate", requireAuth, validateWhatsAppHandler);
router.post("/whatsapp/test-connection", requireAuth, testWhatsAppConnectionHandler);
router.post("/whatsapp/send", requireAuth, sendWhatsApp);
router.get("/whatsapp/history", requireAuth, listWhatsAppHistory);
router.post("/gmail/send", requireAuth, sendGmailHandler);
router.post("/calendar/event", requireAuth, createCalendarEventHandler);

// Inbound Webhook API Key Management (Tenant Admin Only)
router.get("/webhook/credentials", requireAuth, listWebhookCredentialsHandler);
router.post("/webhook/credentials", requireAuth, createWebhookCredentialHandler);
router.post("/webhook/credentials/rotate", requireAuth, rotateWebhookCredentialHandler);
router.post("/webhook/credentials/revoke", requireAuth, revokeWebhookCredentialHandler);

export default router;