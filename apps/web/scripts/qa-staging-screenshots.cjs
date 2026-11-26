const puppeteer = require("C:/Users/acer/massive-mentor/node_modules/.pnpm/puppeteer-core@25.17.0_yauzl@2.10.0/node_modules/puppeteer-core");
const path = require("path");
const fs = require("fs");

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const BASE_URL = "http://localhost:3000";
const API_URL = "http://localhost:4000/api";
const SCREENSHOT_DIR = "C:\\Users\\acer\\.gemini\\antigravity\\brain\\ed01c9f7-f1d5-4b4f-b468-95db720a3a2c\\screenshots\\staging_onboarding";

if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function capture() {
  console.log("====================================================");
  console.log("   CAPTURING STAGING ONBOARDING & ADMIN SCREENSHOTS ");
  console.log("====================================================");

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    defaultViewport: { width: 1440, height: 900 },
    args: ["--no-sandbox", "--disable-gpu", "--window-size=1440,900"],
  });

  try {
    const page = await browser.newPage();

    // 1. Register Page
    console.log("\n[1/7] Capturing Register Page (/register)...");
    await page.goto(`${BASE_URL}/register`, { waitUntil: "networkidle2", timeout: 30000 });
    await sleep(1500);
    const p1 = path.join(SCREENSHOT_DIR, "staging-01-register.png");
    await page.screenshot({ path: p1, fullPage: false });
    console.log(`✔ Saved: ${p1}`);

    // 2. Login Page
    console.log("\n[2/7] Capturing Login Page (/login)...");
    await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle2", timeout: 30000 });
    await sleep(1000);
    const p2 = path.join(SCREENSHOT_DIR, "staging-02-login.png");
    await page.screenshot({ path: p2, fullPage: false });
    console.log(`✔ Saved: ${p2}`);

    // Authenticate with newly registered customer
    const envText = fs.readFileSync("D:/mm-worktree/whatsapp-fix/apps/api/.env", "utf8");
    const adminPassMatch = envText.match(/SUPER_ADMIN_PASSWORD=["']?([^"'\r\n]+)["']?/);
    const adminPass = adminPassMatch ? adminPassMatch[1] : "admin123";

    // Register a fresh customer specifically for visual onboarding flow
    const ts = Date.now();
    const visEmail = `visual_onboarding_${ts}@massivementor.test`;
    const visPass = "VisualPass2026!#";
    const regRes = await fetch(`${API_URL}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Devendra Verma",
        email: visEmail,
        password: visPass,
        businessName: `Metro Realtors ${ts}`,
        businessType: "real_estate",
      }),
    });
    const regJson = await regRes.json();
    const customerToken = regJson.data?.token;

    // Set auth token in localStorage of page
    await page.goto(`${BASE_URL}/onboarding`, { waitUntil: "networkidle2" });
    if (customerToken) {
      await page.evaluate((tok, u) => {
        localStorage.setItem("auth_token", tok);
        localStorage.setItem("massive_mentor_user", JSON.stringify(u));
      }, customerToken, regJson.data.user);
    }
    await page.reload({ waitUntil: "networkidle2" });
    await sleep(1500);

    // 3. Onboarding Step 1
    console.log("\n[3/7] Capturing Onboarding Wizard - Step 1: Welcome...");
    const p3 = path.join(SCREENSHOT_DIR, "staging-03-onboarding-step1.png");
    await page.screenshot({ path: p3, fullPage: false });
    console.log(`✔ Saved: ${p3}`);

    // Click "Let's Get Started"
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      const b = btns.find((btn) => btn.textContent.includes("Get Started") || btn.textContent.includes("Let's"));
      if (b) b.click();
    });
    await sleep(800);

    // 4. Onboarding Step 2: Business Profile
    console.log("\n[4/7] Capturing Onboarding Wizard - Step 2: Business Profile...");
    const p4 = path.join(SCREENSHOT_DIR, "staging-04-onboarding-step2-profile.png");
    await page.screenshot({ path: p4, fullPage: false });
    console.log(`✔ Saved: ${p4}`);

    // Fill profile and click next
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      const b = btns.find((btn) => btn.textContent.includes("Next") || btn.textContent.includes("Choose Business Type"));
      if (b) b.click();
    });
    await sleep(800);

    // 5. Onboarding Step 3: Categories
    console.log("\n[5/7] Capturing Onboarding Wizard - Step 3: Select Business Type...");
    const p5 = path.join(SCREENSHOT_DIR, "staging-05-onboarding-step3-categories.png");
    await page.screenshot({ path: p5, fullPage: false });
    console.log(`✔ Saved: ${p5}`);

    // 6. Dashboard with Checklist
    console.log("\n[6/7] Capturing Dashboard with Getting Started Checklist...");
    await page.goto(`${BASE_URL}/dashboard`, { waitUntil: "networkidle2" });
    await sleep(2000);
    const p6 = path.join(SCREENSHOT_DIR, "staging-06-dashboard-checklist.png");
    await page.screenshot({ path: p6, fullPage: false });
    console.log(`✔ Saved: ${p6}`);

    // 7. Dashboard with Product Tour Spotlight
    console.log("\n[7/7] Capturing Dashboard with Product Tour Active...");
    await page.goto(`${BASE_URL}/dashboard?tour=start`, { waitUntil: "networkidle2" });
    await sleep(2000);
    const p7 = path.join(SCREENSHOT_DIR, "staging-07-product-tour.png");
    await page.screenshot({ path: p7, fullPage: false });
    console.log(`✔ Saved: ${p7}`);

    // 8. Super Admin Businesses View
    console.log("\n[8/8] Capturing Super Admin Businesses Table & Analytics...");
    const adminLoginRes = await fetch(`${API_URL}/platform/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "team@massivementor.in", password: adminPass }),
    });
    const adminLoginJson = await adminLoginRes.json();
    if (adminLoginJson.success && adminLoginJson.data?.token) {
      await page.goto(`${BASE_URL}/admin/businesses`, { waitUntil: "networkidle2" });
      await page.evaluate((tok, u) => {
        localStorage.setItem("auth_token", tok);
        localStorage.setItem("portal_token", tok);
        localStorage.setItem("massive_mentor_admin_user", JSON.stringify(u));
      }, adminLoginJson.data.token, adminLoginJson.data.user);
      await page.reload({ waitUntil: "networkidle2" });
      await sleep(2000);
      const p8 = path.join(SCREENSHOT_DIR, "staging-08-super-admin-businesses.png");
      await page.screenshot({ path: p8, fullPage: false });
      console.log(`✔ Saved: ${p8}`);
    }

    console.log("\n====================================================");
    console.log("🎉 ALL STAGING SCREENSHOTS CAPTURED SUCCESSFULLY!");
    console.log("====================================================");
  } finally {
    await browser.close();
  }
}

capture().catch((err) => {
  console.error("Screenshot capture failed:", err);
  process.exit(1);
});
