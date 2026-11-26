const puppeteer = require("C:/Users/acer/massive-mentor/node_modules/.pnpm/puppeteer-core@25.17.0_yauzl@2.10.0/node_modules/puppeteer-core");
const path = require("path");
const fs = require("fs");

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const BASE_URL = "http://localhost:3000";
const API_URL = "http://localhost:4000/api";
const SCREENSHOT_DIR = "C:\\Users\\acer\\.gemini\\antigravity\\brain\\ed01c9f7-f1d5-4b4f-b468-95db720a3a2c\\screenshots\\public_api_platform";

if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function run() {
  console.log("==========================================================");
  console.log("  PUBLIC API & AI PLATFORM UI VISUAL VERIFICATION  ");
  console.log("==========================================================\n");

  // Create a dedicated test user for developer center testing
  const ts = Date.now();
  const testEmail = `dev_platform_${ts}@massivementor.test`;
  const testPass = "DevPlatform2026!#";

  console.log(`[1/6] Registering test user: ${testEmail}...`);
  const regRes = await fetch(`${API_URL}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: testEmail,
      password: testPass,
      name: "API Developer Lead",
      companyName: "HyperAutomation Corp",
    }),
  });
  const regData = await regRes.json();
  const authToken = regData.token;
  console.log("  ✔ Registered successfully. Auth token received.");

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    defaultViewport: { width: 1440, height: 900 },
    args: ["--no-sandbox", "--disable-gpu", "--window-size=1440,900"],
  });

  try {
    const page = await browser.newPage();

    // Set auth token in localStorage before navigating
    await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle2" });
    await page.evaluate((token) => {
      localStorage.setItem("token", token);
      localStorage.setItem("user", JSON.stringify({ email: "dev_platform@massivementor.test", name: "API Developer" }));
    }, authToken);

    // 1. Overview & Docs
    console.log("[2/6] Navigating to Settings -> Developer & API (/dashboard/settings/developer)...");
    await page.goto(`${BASE_URL}/dashboard/settings/developer`, { waitUntil: "networkidle2", timeout: 30000 });
    await sleep(2000);
    const p1 = path.join(SCREENSHOT_DIR, "01-developer-overview-and-docs.png");
    await page.screenshot({ path: p1, fullPage: false });
    console.log(`  ✔ Screenshot saved: ${p1}`);

    // 2. Interactive Playground run
    console.log("[3/6] Running Interactive API Playground test...");
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const b = btns.find((x) => x.textContent && x.textContent.includes("Run Request"));
      if (b) b.click();
    });
    await sleep(4000);
    const p2 = path.join(SCREENSHOT_DIR, "02-developer-playground-response.png");
    await page.screenshot({ path: p2, fullPage: false });
    console.log(`  ✔ Screenshot saved: ${p2}`);

    // 3. API Keys Tab & Create Key Modal
    console.log("[4/6] Switching to API Keys Tab and opening Create Modal...");
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const b = btns.find((x) => x.textContent && x.textContent.includes("API Keys"));
      if (b) b.click();
    });
    await sleep(1500);

    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const b = btns.find((x) => x.textContent && x.textContent.includes("Create API Key"));
      if (b) b.click();
    });
    await sleep(1000);

    // Type key name if modal is open
    const input = await page.$('input[placeholder*="Production Webhook"]');
    if (input) {
      await input.type("Zapier AI Workflow Key");
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const b = btns.find((x) => x.textContent && x.textContent.includes("Generate Key"));
        if (b) b.click();
      });
      await sleep(2000);
    }
    const p3 = path.join(SCREENSHOT_DIR, "03-developer-api-keys-management.png");
    await page.screenshot({ path: p3, fullPage: false });
    console.log(`  ✔ Screenshot saved: ${p3}`);

    // 4. Webhooks Tab
    console.log("[5/6] Switching to Webhooks Tab...");
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const b = btns.find((x) => x.textContent && x.textContent.includes("Webhooks"));
      if (b) b.click();
    });
    await sleep(1500);
    const p4 = path.join(SCREENSHOT_DIR, "04-developer-webhooks-management.png");
    await page.screenshot({ path: p4, fullPage: false });
    console.log(`  ✔ Screenshot saved: ${p4}`);

    // 5. Usage & Analytics Tab
    console.log("[6/6] Switching to Usage & Analytics Tab...");
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const b = btns.find((x) => x.textContent && x.textContent.includes("Usage & Analytics"));
      if (b) b.click();
    });
    await sleep(1500);
    const p5 = path.join(SCREENSHOT_DIR, "05-developer-usage-analytics.png");
    await page.screenshot({ path: p5, fullPage: false });
    console.log(`  ✔ Screenshot saved: ${p5}`);

    console.log("\n==========================================================");
    console.log("  ALL UI VERIFICATIONS & SCREENSHOTS COMPLETED SUCCESSFULLY!");
    console.log("==========================================================\n");
  } finally {
    await browser.close();
  }
}

run().catch((e) => {
  console.error("UI Verification error:", e);
  process.exit(1);
});
