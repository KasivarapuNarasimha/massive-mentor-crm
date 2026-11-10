const path = require("path");
const fs = require("fs");
const http = require("http");
const { spawn } = require("child_process");
const dotenv = require("dotenv");
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const jwt = require("jsonwebtoken");
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const ARTIFACT_DIR = "C:/Users/acer/.gemini/antigravity/brain/ed01c9f7-f1d5-4b4f-b468-95db720a3a2c";

function createCdpSession(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 1;
  const pending = new Map();

  ws.onmessage = (event) => {
    const res = JSON.parse(event.data);
    if (res.id && pending.has(res.id)) {
      const { resolve, reject } = pending.get(res.id);
      pending.delete(res.id);
      if (res.error) reject(new Error(res.error.message));
      else resolve(res.result);
    }
  };

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const reqId = id++;
      pending.set(reqId, { resolve, reject });
      ws.send(JSON.stringify({ id: reqId, method, params }));
    });

  return new Promise((resolve, reject) => {
    ws.onopen = () => resolve({ send, close: () => ws.close() });
    ws.onerror = (err) => reject(err);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log("Preparing authenticated session data...");

  // 1. Get demo user and active business
  let user = await prisma.user.findFirst({
    where: { email: "demo@massivementor.in" },
    include: { businessMembers: { include: { business: true } } },
  });

  if (!user) {
    user = await prisma.user.findFirst({
      include: { businessMembers: { include: { business: true } } },
    });
  }

  const businessId = user.businessMembers[0]?.businessId;
  if (!businessId) {
    throw new Error("No active business found for demo user");
  }

  // Issue authentic customer portal JWT
  const token = jwt.sign(
    {
      userId: user.id,
      portal: "customer",
      tv: user.tokenVersion ?? 0,
    },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );

  // Validate session against /api/auth/me
  const meRes = await new Promise((resolve, reject) => {
    http.get(
      "http://localhost:4000/api/auth/me",
      { headers: { Authorization: "Bearer " + token } },
      (res) => {
        let b = "";
        res.on("data", (c) => (b += c));
        res.on("end", () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(b) });
          } catch (e) {
            reject(e);
          }
        });
      }
    ).on("error", reject);
  });

  if (meRes.status !== 200 || !meRes.body.success) {
    throw new Error(`Failed to authenticate /api/auth/me: ${JSON.stringify(meRes.body)}`);
  }

  const userData = meRes.body.data.user;
  console.log("Authenticated as:", userData.email, "role:", userData.role, "businessId:", businessId);

  // 2. Seed structured cards in chat messages if not already seeded
  const chatCount = await prisma.chatMessage.count({ where: { userId: user.id } });
  if (chatCount === 0) {
    await prisma.chatMessage.create({
      data: {
        userId: user.id,
        role: "user",
        content: "Show overdue invoices",
      },
    });

    const sampleEnvelope = {
      version: 1,
      kind: "command_result",
      summary: "Found 2 overdue invoices requiring immediate attention.",
      status: "completed",
      cards: [
        {
          title: "list_overdue_invoices",
          subtitle: "Found 2 overdue invoice(s)",
          fields: [
            { label: "INV-2026-089", value: "Apex Technologies · ₹45,000 · due 5 days ago" },
            { label: "INV-2026-092", value: "Skyline Logistics · ₹1,20,000 · due 12 days ago" },
          ],
          actions: [
            { label: "Open Finance", href: "/dashboard/finance" },
            { label: "Send WhatsApp Reminder", command: "Send reminder to Apex Technologies" },
          ],
        },
      ],
      choices: [
        { id: "c1", label: "Send WhatsApp Payment Link", field: "action" },
        { id: "c2", label: "Schedule Follow-up Call", field: "action" },
      ],
    };

    await prisma.chatMessage.create({
      data: {
        userId: user.id,
        role: "assistant",
        content: JSON.stringify(sampleEnvelope),
      },
    });
  }

  // 3. Ensure sample marketing content exists
  const mktCount = await prisma.marketingContent.count({ where: { businessId } });
  if (mktCount === 0) {
    await prisma.marketingContent.create({
      data: {
        userId: user.id,
        businessId,
        businessName: "Massive Mentor Enterprise",
        industry: "Enterprise SaaS & ERP",
        location: "Hyderabad & Global",
        targetAudience: "Founders, Agency Owners & Enterprise Sales Leaders",
        goal: "Drive 100 enterprise demo requests for unified CRM + ERP platform",
        reelIdeas: [
          "5 Ways Spreadsheets Are Silently Killing Your Revenue — Skit showing a sales rep lost in 12 tabs",
          "How Massive Mentor Replaces 5 Subscriptions — Rapid UI walkthrough showing CRM, ERP, and AI in one tab",
          "Automated Lead Assignment in Action — Visual pipeline demo with instant push notification",
        ],
        adCopies: {
          facebook: [
            "Tired of paying for 5 disconnected SaaS tools? Massive Mentor unifies CRM, ERP, finance, and AI growth automation in one platform. Book your personalized demo today.",
          ],
          instagram: [
            "Stop losing deals to slow follow-ups. Massive Mentor's AI growth engine qualifies and assigns leads in under 60 seconds. Link in bio to see it live.",
          ],
        },
        hashtags: [
          "#MassiveMentor",
          "#EnterpriseCRM",
          "#SaaSIndia",
          "#BusinessAutomation",
          "#AIinBusiness",
        ],
        marketingPlan: {
          overview: "A 30-day multi-channel B2B customer acquisition campaign focusing on founder-led content and high-intent inbound.",
          weeks: [
            {
              week: 1,
              focus: "Brand Awareness & Foundation",
              channels: ["LinkedIn", "Instagram"],
              tasks: ["Publish founder story reel", "Set up Google Search campaign"],
              kpis: ["Reach: 25,000", "50 Inbound Visits"],
            },
          ],
        },
        aiModel: "groq-llama-3.3-70b",
      },
    });
  }

  // 4. Launch Headless Chrome
  const chromePath = "C:/Program Files/Google/Chrome/Application/chrome.exe";
  const chromeProc = spawn(chromePath, [
    "--headless=new",
    "--remote-debugging-port=9232",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--window-size=1440,960",
    "about:blank",
  ]);

  await sleep(2000);

  const getJson = (url) =>
    new Promise((resolve, reject) => {
      http.get(url, (res) => {
        let raw = "";
        res.on("data", (c) => (raw += c));
        res.on("end", () => resolve(JSON.parse(raw)));
      }).on("error", reject);
    });

  const targets = await getJson("http://localhost:9232/json");
  const pageTarget = targets.find((t) => t.type === "page" && !t.url.startsWith("chrome-extension:"));
  if (!pageTarget) throw new Error("No valid page target found");

  const cdp = await createCdpSession(pageTarget.webSocketDebuggerUrl);
  console.log("Connected to CDP on target:", pageTarget.url);

  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");

  // Inject session into new documents
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `
      localStorage.setItem("massive_mentor_token", ${JSON.stringify(token)});
      localStorage.setItem("massive_mentor_user", ${JSON.stringify(JSON.stringify(userData))});
      localStorage.setItem("massive_mentor_active_business", ${JSON.stringify(businessId)});
    `,
  });

  // Step 1: AI Mentor Dashboard
  console.log("Navigating to /dashboard/mentor...");
  await cdp.send("Page.navigate", { url: "http://localhost:3000/dashboard/mentor" });
  await sleep(4500);

  const mentorStatus = await cdp.send("Runtime.evaluate", {
    expression: "document.title + ' | ' + window.location.pathname",
  });
  console.log("Mentor page status:", mentorStatus.result.value);

  const mentorScreenshot = await cdp.send("Page.captureScreenshot", { format: "png" });
  const mentorPath = path.join(ARTIFACT_DIR, "dashboard-mentor-phase1.png");
  fs.writeFileSync(mentorPath, Buffer.from(mentorScreenshot.data, "base64"));
  console.log("Saved dashboard-mentor-phase1.png, size:", Buffer.from(mentorScreenshot.data, "base64").length);

  // Step 2: Marketing AI Dashboard
  console.log("Navigating to /dashboard/marketing...");
  await cdp.send("Page.navigate", { url: "http://localhost:3000/dashboard/marketing" });
  await sleep(4000);

  const mktStatus = await cdp.send("Runtime.evaluate", {
    expression: "document.title + ' | ' + window.location.pathname",
  });
  console.log("Marketing page status:", mktStatus.result.value);

  const mktScreenshot = await cdp.send("Page.captureScreenshot", { format: "png" });
  const mktPath = path.join(ARTIFACT_DIR, "dashboard-marketing-phase1.png");
  fs.writeFileSync(mktPath, Buffer.from(mktScreenshot.data, "base64"));
  console.log("Saved dashboard-marketing-phase1.png, size:", Buffer.from(mktScreenshot.data, "base64").length);

  // Step 3: Open Campaign History Drawer
  console.log("Opening Campaign History Drawer...");
  await cdp.send("Runtime.evaluate", {
    expression: `
      const buttons = Array.from(document.querySelectorAll('button'));
      const histBtn = buttons.find(b => b.textContent.includes('Campaign History') || b.textContent.includes('History'));
      if (histBtn) histBtn.click();
    `,
  });
  await sleep(2500);

  const drawerScreenshot = await cdp.send("Page.captureScreenshot", { format: "png" });
  const drawerPath = path.join(ARTIFACT_DIR, "dashboard-marketing-history-drawer.png");
  fs.writeFileSync(drawerPath, Buffer.from(drawerScreenshot.data, "base64"));
  console.log("Saved dashboard-marketing-history-drawer.png, size:", Buffer.from(drawerScreenshot.data, "base64").length);

  cdp.close();
  chromeProc.kill();
  console.log("All screenshots captured successfully.");
}

main()
  .catch((e) => {
    console.error("Screenshot error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
