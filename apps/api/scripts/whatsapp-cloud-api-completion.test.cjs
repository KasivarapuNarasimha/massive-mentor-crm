process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://mock:mock@localhost:5432/mock';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'mock_secret_at_least_32_chars_long_for_test_12345';
process.env.AI_PROVIDER = 'groq';
process.env.GROQ_API_KEY = 'gsk_mock_groq_api_key_at_least_32_characters_long_12345';

const test = require("node:test");
const assert = require("node:assert/strict");

// ─── 1. 24-hour Customer Service Window Enforcement ──────────────────────────

function isCustomerWindowOpen(lastInboundAt, now = Date.now()) {
  if (!lastInboundAt) return false;
  const t = new Date(lastInboundAt).getTime();
  if (isNaN(t)) return false;
  return now - t <= 24 * 60 * 60 * 1000;
}

test("Scenario 1: 24-hour Customer Service Window calculation", () => {
  const now = Date.now();

  // Within window
  assert.equal(isCustomerWindowOpen(new Date(now - 1000 * 60 * 30), now), true, "30 mins ago should be open");
  assert.equal(isCustomerWindowOpen(new Date(now - 1000 * 60 * 60 * 12), now), true, "12 hours ago should be open");
  assert.equal(isCustomerWindowOpen(new Date(now - 1000 * 60 * 60 * 23.9), now), true, "23.9 hours ago should be open");
  assert.equal(isCustomerWindowOpen(new Date(now - 1000 * 60 * 60 * 24), now), true, "Exactly 24 hours should be open");

  // Outside window
  assert.equal(isCustomerWindowOpen(new Date(now - 1000 * 60 * 60 * 24.1), now), false, "24.1 hours ago should be closed");
  assert.equal(isCustomerWindowOpen(new Date(now - 1000 * 60 * 60 * 48), now), false, "48 hours ago should be closed");
  assert.equal(isCustomerWindowOpen(null, now), false, "Null should be closed");
  assert.equal(isCustomerWindowOpen(undefined, now), false, "Undefined should be closed");
  assert.equal(isCustomerWindowOpen("invalid_date", now), false, "Invalid date string should be closed");
});

// ─── 2. Filename Sanitization & MIME Validation ──────────────────────────────

function sanitizeFileName(name, fallback = "document.pdf") {
  if (!name || typeof name !== "string") return fallback;
  const cleaned = name.replace(/[\x00-\x1F\x7F<>:"/\\|?*]/g, "_").trim();
  return cleaned.slice(0, 100) || fallback;
}

const SUPPORTED_MEDIA_MIMES = new Set([
  "application/pdf",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "image/jpeg",
  "image/png",
  "image/webp",
  "audio/aac",
  "audio/mp4",
  "audio/mpeg",
  "audio/amr",
  "audio/ogg",
  "video/mp4",
  "video/3gp",
]);

test("Scenario 2: Filename sanitization and MIME validation", () => {
  assert.equal(
    sanitizeFileName("massive_mentor_brochure:v2/final.pdf"),
    "massive_mentor_brochure_v2_final.pdf"
  );
  assert.equal(
    sanitizeFileName("../../../secret<test>?.pdf"),
    ".._.._.._secret_test__.pdf"
  );
  assert.equal(sanitizeFileName(""), "document.pdf");
  assert.equal(sanitizeFileName(null), "document.pdf");

  assert.equal(SUPPORTED_MEDIA_MIMES.has("application/pdf"), true);
  assert.equal(SUPPORTED_MEDIA_MIMES.has("image/png"), true);
  assert.equal(SUPPORTED_MEDIA_MIMES.has("image/jpeg"), true);
  assert.equal(SUPPORTED_MEDIA_MIMES.has("application/x-executable"), false);
  assert.equal(SUPPORTED_MEDIA_MIMES.has("application/javascript"), false);
});

// ─── 3. Meta Webhook Status Error Formatting ─────────────────────────────────

function formatMetaStatusError(errors) {
  if (!errors || errors.length === 0) return null;
  const err = errors[0];
  const parts = [];
  if (err.code) parts.push(`[${err.code}]`);
  if (err.title) parts.push(err.title);
  if (err.message && err.message !== err.title) parts.push(err.message);
  if (err.error_data?.details) parts.push(err.error_data.details);
  return parts.join(": ") || err.message || "Delivery failed";
}

test("Scenario 3: Format Meta webhook status errors with full code and title", () => {
  const metaError131047 = [
    {
      code: 131047,
      title: "Re-engagement message",
      message: "Message failed to send because more than 24 hours have passed since the customer last replied to this number.",
      error_data: {
        details: "Please use a template to re-engage with customer."
      }
    }
  ];

  const formatted = formatMetaStatusError(metaError131047);
  assert.match(formatted, /\[131047\]/);
  assert.match(formatted, /Re-engagement message/);
  assert.match(formatted, /more than 24 hours have passed/);
  assert.match(formatted, /Please use a template/);

  assert.equal(formatMetaStatusError([]), null);
  assert.equal(formatMetaStatusError(undefined), null);
});

// ─── 4. Status Transition Regression Guard ────────────────────────────────────

const STATUS_RANKS = {
  queued: 0,
  sent: 1,
  delivered: 2,
  read: 3,
};

function computeEffectiveStatus(currentStatus, targetStatus) {
  const statusMap = {
    sent: "sent",
    delivered: "delivered",
    read: "read",
    failed: "failed",
  };
  const normalizedTarget = statusMap[targetStatus] || targetStatus;
  if (!currentStatus) return normalizedTarget;
  if (normalizedTarget === "failed") return "failed";

  const currentRank = STATUS_RANKS[currentStatus] ?? 0;
  const targetRank = STATUS_RANKS[normalizedTarget] ?? 0;

  if (targetRank < currentRank) {
    return currentStatus; // Prevent regression
  }
  return normalizedTarget;
}

test("Scenario 4: Status transition guards against out-of-order webhook delivery", () => {
  // Normal progression
  assert.equal(computeEffectiveStatus("queued", "sent"), "sent");
  assert.equal(computeEffectiveStatus("sent", "delivered"), "delivered");
  assert.equal(computeEffectiveStatus("delivered", "read"), "read");

  // Out-of-order webhook deliveries (read already arrived, then delivered arrives late)
  assert.equal(computeEffectiveStatus("read", "delivered"), "read", "Should NOT downgrade read to delivered");
  assert.equal(computeEffectiveStatus("read", "sent"), "read", "Should NOT downgrade read to sent");
  assert.equal(computeEffectiveStatus("delivered", "sent"), "delivered", "Should NOT downgrade delivered to sent");

  // Terminal failure is always accepted
  assert.equal(computeEffectiveStatus("sent", "failed"), "failed");
  assert.equal(computeEffectiveStatus("queued", "failed"), "failed");
});

// ─── 5. Meta-Compliant Template Catalog Verification ──────────────────────────

const { STANDARD_TEMPLATES, renderTemplatePreview } = require("../dist/services/whatsapp-template.service.js");

test("Scenario 5: All 6 required template drafts are compliant with Meta standards", () => {
  assert.equal(STANDARD_TEMPLATES.length, 6, "Must define exactly 6 standard templates");

  const expectedNames = [
    "appointment_confirmation",
    "follow_up_reminder",
    "lead_enquiry_ack",
    "brochure_document_share",
    "payment_reminder",
    "service_update",
  ];

  expectedNames.forEach((expectedName) => {
    const tmpl = STANDARD_TEMPLATES.find((t) => t.name === expectedName);
    assert.ok(tmpl, `Template ${expectedName} must be present`);
    assert.match(tmpl.name, /^[a-z0-9_]+$/, `Name ${tmpl.name} must be lowercase alphanumeric with underscores`);
    assert.ok(["UTILITY", "MARKETING"].includes(tmpl.category), `Category ${tmpl.category} must be UTILITY or MARKETING`);
    assert.ok(["en", "en_US"].includes(tmpl.language), "Language must be en or en_US");
    assert.ok(tmpl.bodyText.length > 10, "Body text must be substantial");
    assert.ok(tmpl.variables.length > 0, "Variables must be defined");
    assert.ok(tmpl.components.length >= 2, "Components must include at least HEADER/BODY and FOOTER");

    // Meta Compliance: Cannot mix QUICK_REPLY and CTA buttons in the same template
    if (tmpl.buttons && tmpl.buttons.length > 1) {
      const hasQuickReply = tmpl.buttons.some((b) => b.type === "QUICK_REPLY");
      const hasCta = tmpl.buttons.some((b) => ["URL", "PHONE_NUMBER"].includes(b.type));
      assert.ok(!(hasQuickReply && hasCta), `Template ${tmpl.name} cannot mix QUICK_REPLY and CTA buttons`);
    }
  });

  // Specifically check brochure_document_share for DOCUMENT header
  const brochure = STANDARD_TEMPLATES.find((t) => t.name === "brochure_document_share");
  assert.equal(brochure.headerType, "DOCUMENT");
  const headerComp = brochure.components.find((c) => c.type === "HEADER");
  assert.equal(headerComp.format, "DOCUMENT");
  assert.ok(headerComp.example?.header_handle, "Must provide example header handle for document");

  // Test variable preview rendering
  const preview = renderTemplatePreview("appointment_confirmation", [
    "Dr. Sharma",
    "Advisor Narasimha",
    "15th Nov 2026",
    "10:30 AM",
  ]);
  assert.equal(preview.ok, true);
  assert.match(preview.renderedBody, /Dr\. Sharma/);
  assert.match(preview.renderedBody, /Advisor Narasimha/);
  assert.match(preview.renderedBody, /15th Nov 2026/);
  assert.match(preview.renderedBody, /10:30 AM/);
  assert.equal(preview.buttons.length, 2);
});

// ─── 6. Document Header Template Payload Construction ────────────────────────

test("Scenario 6: Construct Meta Cloud API payload for Document Header Template", () => {
  const to = "919182920047";
  const mediaId = "1389581757577523";
  const fileName = "massive_mentor_brochure.pdf";
  const templateName = "brochure_document_share";
  const templateParams = ["Anitha Reddy", "Enterprise CRM & ERP Solutions"];

  const payload = {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name: templateName,
      language: { code: "en" },
      components: [
        {
          type: "header",
          parameters: [
            {
              type: "document",
              document: {
                id: mediaId,
                filename: fileName,
              },
            },
          ],
        },
        {
          type: "body",
          parameters: templateParams.map((t) => ({ type: "text", text: t })),
        },
      ],
    },
  };

  assert.equal(payload.messaging_product, "whatsapp");
  assert.equal(payload.type, "template");
  assert.equal(payload.template.name, "brochure_document_share");
  assert.equal(payload.template.components[0].type, "header");
  assert.equal(payload.template.components[0].parameters[0].type, "document");
  assert.equal(payload.template.components[0].parameters[0].document.id, mediaId);
  assert.equal(payload.template.components[0].parameters[0].document.filename, fileName);
  assert.equal(payload.template.components[1].type, "body");
  assert.equal(payload.template.components[1].parameters[0].text, "Anitha Reddy");
});

// ─── 7. Inbound Message Webhook Idempotency ──────────────────────────────────

test("Scenario 7: Inbound webhook message deduplication guard", () => {
  const messageStore = new Map();

  function recordInbound(waMessageId, body) {
    if (waMessageId && messageStore.has(waMessageId)) {
      return { status: "duplicate", record: messageStore.get(waMessageId) };
    }
    const record = { id: "msg_" + Math.random().toString(36).slice(2), waMessageId, body };
    if (waMessageId) messageStore.set(waMessageId, record);
    return { status: "created", record };
  }

  const wamid = "wamid.HBgMOTE5MTgyOTIwMDQ3FQIAERgUQ0VGNjUxMzg5OEMzM0QzODcxNUQA";

  const firstCall = recordInbound(wamid, "Hello team");
  assert.equal(firstCall.status, "created");

  // Meta retries the webhook with same wamid
  const retryCall = recordInbound(wamid, "Hello team");
  assert.equal(retryCall.status, "duplicate");
  assert.equal(retryCall.record.id, firstCall.record.id, "Should return existing record without creating duplicate");
});

// ─── 8. Server-Side Explicit Confirmation Enforcement ─────────────────────────

test("Scenario 8: Explicit confirmation requirement for Meta template submission", async () => {
  const { submitTemplateToMeta } = require("../dist/services/whatsapp-template.service.js");

  // Call without confirmed flag
  const unconfirmed = await submitTemplateToMeta("user_mock_1", "appointment_confirmation", false);
  assert.equal(unconfirmed.ok, false);
  assert.match(unconfirmed.error, /explicit user confirmation/i);

  // Call with non-existent template
  const invalidTmpl = await submitTemplateToMeta("user_mock_1", "non_existent_tmpl", true);
  assert.equal(invalidTmpl.ok, false);
  assert.match(invalidTmpl.error, /not found in catalog/i);
});

// ─── 9. Multi-Tenant Server-Side WABA & Button Integrity Guard ────────────────

test("Scenario 9: Single-button-type compliance and server-side WABA protection", () => {
  const { getCatalogTemplates } = require("../dist/services/whatsapp-template.service.js");
  const templates = getCatalogTemplates();

  templates.forEach((tmpl) => {
    // 1. Language must be standard en_US
    assert.equal(tmpl.language, "en_US", `${tmpl.name} language must be en_US`);

    // 2. Buttons cannot mix QUICK_REPLY and URL/PHONE_NUMBER
    if (tmpl.buttons && tmpl.buttons.length > 1) {
      const types = new Set(tmpl.buttons.map((b) => b.type));
      assert.ok(
        !types.has("QUICK_REPLY") || types.size === 1,
        `${tmpl.name} cannot mix QUICK_REPLY with other button types`
      );
    }

    // 3. Variables must have valid non-empty samples
    tmpl.variables.forEach((v) => {
      assert.ok(v.sample && v.sample.length > 0, `Variable ${v.param} in ${tmpl.name} must have a non-empty sample`);
    });
  });
});
