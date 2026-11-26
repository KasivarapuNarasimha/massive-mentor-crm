/**
 * WhatsApp Template Center Preview UX & Variable Resolution Test Suite
 *
 * Validates:
 * 1. Default sample variable mapping when no lead is selected.
 * 2. Real lead variable resolution when a lead is selected.
 * 3. Clearing lead and resetting variables to catalog sample values.
 * 4. Meta template submission payload preserves parameterized bodyText and Meta-compliant example.body_text.
 * 5. Strict separation between preview sample values and runtime dispatch.
 */

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://mock:mock@localhost:5432/mock';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'mock_secret_at_least_32_chars_long_for_test_12345';
process.env.AI_PROVIDER = 'groq';
process.env.GROQ_API_KEY = 'gsk_mock_groq_api_key_at_least_32_characters_long_12345';

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");

describe("WhatsApp Template Center Preview UX & Variable Mapping", () => {
  test("1. Default sample values without lead selected: preserves catalog samples", async () => {
    const { getCatalogTemplates, renderTemplatePreview } = await import(
      "../dist/services/whatsapp-template.service.js"
    );

    const catalog = getCatalogTemplates();
    const ack = catalog.find((t) => t.name === "lead_enquiry_ack");
    assert.ok(ack, "lead_enquiry_ack must exist in catalog");

    // Check variable definitions
    const var1 = ack.variables.find((v) => v.param === "{{1}}");
    const var2 = ack.variables.find((v) => v.param === "{{2}}");
    assert.equal(var1.sample, "Suresh Kumar");
    assert.equal(var2.sample, "AI CRM & WhatsApp Cloud API");

    // Preview without overrides renders samples
    const preview = renderTemplatePreview("lead_enquiry_ack");
    assert.ok(preview.ok);
    assert.ok(preview.renderedBody.includes("Hello Suresh Kumar"));
    assert.ok(preview.renderedBody.includes("regarding AI CRM & WhatsApp Cloud API"));
  });

  test("2. Selected lead preview: resolves actual CRM lead fields deterministically", async () => {
    const { resolveTemplateVariablesForLead } = await import(
      "../dist/services/lead-template-resolver.service.js"
    );

    const lead = {
      id: "lead-c12345",
      name: "Ramesh Chandran",
      company: "Apex Global Logistics",
      email: "ramesh@apexlogistics.in",
      phone: "+91 98450 12345",
      customFields: {
        product: "Enterprise Fleet Automation",
      },
    };

    const vars = resolveTemplateVariablesForLead("lead_enquiry_ack", lead);
    assert.equal(vars.length, 2);

    const nameVar = vars.find((v) => v.param === "{{1}}");
    const prodVar = vars.find((v) => v.param === "{{2}}");

    assert.equal(nameVar.resolvedValue, "Ramesh Chandran");
    assert.equal(nameVar.leadField, "Lead Name (contact.name)");

    assert.equal(prodVar.resolvedValue, "Enterprise Fleet Automation");
    assert.equal(prodVar.leadField, "Product / Service Interest");
  });

  test("3. Selected lead preview for appointment confirmation: maps date, time, and advisor", async () => {
    const { resolveTemplateVariablesForLead } = await import(
      "../dist/services/lead-template-resolver.service.js"
    );

    const appointmentLead = {
      id: "lead-apt-789",
      name: "Sneha Reddy",
      assignedToName: "Kavitha Raman",
      customFields: {
        appointment_date: "2026-11-20",
        appointment_time: "4:30 PM",
      },
    };

    const vars = resolveTemplateVariablesForLead("appointment_confirmation", appointmentLead);
    assert.equal(vars.length, 4);

    assert.equal(vars[0].resolvedValue, "Sneha Reddy");
    assert.equal(vars[1].resolvedValue, "Kavitha Raman");
    assert.ok(vars[2].resolvedValue.includes("20th November 2026"));
    assert.equal(vars[3].resolvedValue, "4:30 PM IST");
  });

  test("4. Reset to sample behavior: recovers default catalog sample values", async () => {
    const { getCatalogTemplates } = await import(
      "../dist/services/whatsapp-template.service.js"
    );

    const catalog = getCatalogTemplates();
    const tmpl = catalog.find((t) => t.name === "appointment_confirmation");

    // Simulate reset logic
    const resetValues = {};
    tmpl.variables.forEach((v) => {
      resetValues[v.param] = v.sample;
    });

    assert.equal(resetValues["{{1}}"], "Priya Sharma");
    assert.equal(resetValues["{{2}}"], "M Ragapushyami");
    assert.equal(resetValues["{{3}}"], "12th November 2026");
    assert.equal(resetValues["{{4}}"], "11:00 AM IST");
  });

  test("5. Meta template submission payload: bodyText remains parameterized, example.body_text is preserved", async () => {
    const { getCatalogTemplates } = await import(
      "../dist/services/whatsapp-template.service.js"
    );

    const catalog = getCatalogTemplates();
    for (const tmpl of catalog) {
      const bodyComp = tmpl.components.find((c) => c.type === "BODY");
      assert.ok(bodyComp, `Template ${tmpl.name} must have BODY component`);

      // Verify template body has parameter placeholders, not hardcoded sample customer names
      if (tmpl.variables.length > 0) {
        assert.ok(
          bodyComp.text.includes("{{1}}"),
          `Template ${tmpl.name} body must contain {{1}} placeholder`
        );
      }

      // Verify example.body_text is present and compliant with Meta Graph API
      if (tmpl.variables.length > 0) {
        assert.ok(bodyComp.example, `Template ${tmpl.name} must have example object for Meta review`);
        assert.ok(
          Array.isArray(bodyComp.example.body_text),
          `Template ${tmpl.name} must have example.body_text array`
        );
        assert.equal(
          bodyComp.example.body_text[0].length,
          tmpl.variables.length,
          `Template ${tmpl.name} example values count must match variable count`
        );
      }
    }
  });

  test("6. Runtime message dispatch strictly ignores preview sample values", async () => {
    const { resolveTemplateVariablesForLead } = await import(
      "../dist/services/lead-template-resolver.service.js"
    );

    const realLead = {
      id: "real-lead-999",
      name: "Actual Customer Name",
      company: "Real Company Ltd",
      customFields: {
        service: "Cloud Data Platform",
      },
    };

    const resolved = resolveTemplateVariablesForLead("lead_enquiry_ack", realLead);
    const resolvedMap = Object.fromEntries(resolved.map((r) => [r.param, r.resolvedValue]));

    // Assert that the preview mock sample "Suresh Kumar" never leaks into runtime lead resolution
    assert.notEqual(resolvedMap["{{1}}"], "Suresh Kumar");
    assert.equal(resolvedMap["{{1}}"], "Actual Customer Name");

    assert.notEqual(resolvedMap["{{2}}"], "AI CRM & WhatsApp Cloud API");
    assert.equal(resolvedMap["{{2}}"], "Cloud Data Platform");
  });

  test("7. lead_enquiry_ack UTILITY-compliant wording verification", async () => {
    const { getCatalogTemplates, renderTemplatePreview } = await import(
      "../dist/services/whatsapp-template.service.js"
    );

    const catalog = getCatalogTemplates();
    const ack = catalog.find((t) => t.name === "lead_enquiry_ack");
    assert.ok(ack, "lead_enquiry_ack must exist");

    // 1. Verify exact bodyText matches UTILITY wording with commercial CTA removed
    const expectedBody =
      "Hello {{1}}, thank you for reaching out to us regarding {{2}}. One of our product specialists will connect with you shortly.";
    assert.equal(ack.bodyText, expectedBody);

    // 2. Verify component body text matches exactly
    const bodyComp = ack.components.find((c) => c.type === "BODY");
    assert.equal(bodyComp.text, expectedBody);

    // 3. Verify removed phrase is absent
    assert.ok(!ack.bodyText.includes("In the meantime, you can explore our solutions"));
    assert.ok(!ack.bodyText.includes("https://massivementor.in"));

    // 4. Verify category, language, header, footer, buttons, variables preserved
    assert.equal(ack.category, "UTILITY");
    assert.equal(ack.language, "en_US");
    assert.equal(ack.headerType, "TEXT");
    assert.equal(ack.headerText, "Welcome to Massive Mentor");
    assert.equal(ack.footerText, "Massive Mentor Support");
    assert.equal(ack.buttons.length, 2);
    assert.equal(ack.buttons[0].text, "Talk to an Agent");
    assert.equal(ack.buttons[1].text, "Request Callback");
    assert.equal(ack.variables.length, 2);
    assert.equal(ack.variables[0].param, "{{1}}");
    assert.equal(ack.variables[1].param, "{{2}}");

    // 5. Verify renderTemplatePreview produces exact expected rendered text
    const preview = renderTemplatePreview("lead_enquiry_ack");
    assert.equal(
      preview.renderedBody,
      "Hello Suresh Kumar, thank you for reaching out to us regarding AI CRM & WhatsApp Cloud API. One of our product specialists will connect with you shortly."
    );
  });

  test("8. Verify all other catalog templates are completely unmodified", async () => {
    const { getCatalogTemplates } = await import(
      "../dist/services/whatsapp-template.service.js"
    );

    const catalog = getCatalogTemplates();
    assert.equal(catalog.length, 6, "Must maintain exactly 6 standard catalog templates");

    const templateNames = catalog.map((t) => t.name);
    assert.deepEqual(templateNames, [
      "appointment_confirmation",
      "follow_up_reminder",
      "lead_enquiry_ack",
      "brochure_document_share",
      "payment_reminder",
      "service_update",
    ]);

    // Check appointment_confirmation
    const apt = catalog.find((t) => t.name === "appointment_confirmation");
    assert.ok(apt.bodyText.includes("appointment with {{2}} has been confirmed for {{3}} at {{4}}"));

    // Check follow_up_reminder
    const flw = catalog.find((t) => t.name === "follow_up_reminder");
    assert.ok(flw.bodyText.includes("quick follow-up regarding our discussion about {{2}}"));

    // Check brochure_document_share
    const brc = catalog.find((t) => t.name === "brochure_document_share");
    assert.ok(brc.bodyText.includes("attached the brochure and product details for {{2}}"));

    // Check payment_reminder
    const pay = catalog.find((t) => t.name === "payment_reminder");
    assert.ok(pay.bodyText.includes("invoice {{2}} for ₹{{3}} is due on {{4}}"));

    // Check service_update
    const srv = catalog.find((t) => t.name === "service_update");
    assert.ok(srv.bodyText.includes("important update regarding {{2}}: {{3}}"));
  });
});
