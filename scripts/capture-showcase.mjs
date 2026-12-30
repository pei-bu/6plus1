/**
 * 生成文档用的稳定界面截图：先注入三张示例票据，再按固定顺序打开页面，
 * 每次截图前等待入场/号码球动画结束，避免抓到过渡帧或 Toast。
 * 示例票据与 tests/fixtures 中的仿真票一致，不含任何真实购彩者信息。
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";

const PORT = 8793;
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = resolve("docs/screenshots");
mkdirSync(SHOTS, { recursive: true });
const candidates = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].filter(Boolean);
const executablePath = candidates.find((candidate) => existsSync(candidate));
if (!executablePath) throw new Error("未找到 Chrome/Edge，请设置 CHROME_PATH");

function dataUrlOf(file) {
  return `data:image/png;base64,${readFileSync(resolve("tests/fixtures", file)).toString("base64")}`;
}

const now = Date.now();
const tickets = [
  {
    id: "ticket_show_win",
    issue: "2026150",
    multiplier: 1,
    source: "scan",
    createdAt: new Date(now - 26 * 60 * 1000).toISOString(),
    photoThumb: dataUrlOf("ticket-2026150-win.png"),
    lines: [
      { id: "line_win_1", reds: [5, 7, 9, 15, 18, 27], blues: [3] },
      { id: "line_win_2", reds: [5, 7, 9, 10, 15, 18], blues: [3] },
    ],
  },
  {
    id: "ticket_show_multiple",
    issue: "2026151",
    multiplier: 1,
    source: "scan",
    createdAt: new Date(now - 12 * 60 * 1000).toISOString(),
    photoThumb: dataUrlOf("ticket-2026151-multiple.png"),
    lines: [{ id: "line_multi_1", reds: [1, 2, 3, 4, 5, 6, 7], blues: [8, 9] }],
  },
  {
    id: "ticket_show_manual",
    issue: "2026151",
    multiplier: 2,
    source: "manual",
    createdAt: new Date(now - 5 * 60 * 1000).toISOString(),
    lines: [{ id: "line_manual_1", reds: [1, 2, 3, 4, 5, 6], blues: [7] }],
  },
];

const server = spawn(process.execPath, ["server/index.mjs"], {
  env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1" },
  stdio: "ignore",
});
async function waitHealth() {
  for (let i = 0; i < 60; i += 1) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return;
    } catch {
      // ignore
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 250));
  }
  throw new Error("截图服务未启动");
}

let browser;
try {
  await waitHealth();
  browser = await chromium.launch({ executablePath, headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "zh-CN",
    timezoneId: "Asia/Shanghai",
    permissions: ["notifications"],
  });
  const page = await context.newPage();
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.locator(".sync-chip", { hasText: "官方已同步" }).waitFor({ timeout: 15000 });
  await page.locator(".hero-card__issue").waitFor();
  await page.waitForTimeout(650);
  await page.screenshot({ path: join(SHOTS, "01-home-empty.png") });

  // 注入示例票据和“已提醒”标记，避免截图时出现中奖 Toast。
  await page.evaluate(
    async ({ seededTickets, notified }) => {
      await new Promise((resolveOpen, rejectOpen) => {
        const request = indexedDB.open("qiupiaojia", 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
        };
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("kv", "readwrite");
          tx.objectStore("kv").put({ version: 1, tickets: seededTickets, settings: { notifyOnWin: true } }, "app-state");
          tx.oncomplete = () => {
            db.close();
            resolveOpen(undefined);
          };
          tx.onerror = () => rejectOpen(tx.error);
        };
        request.onerror = () => rejectOpen(request.error);
      });
      localStorage.setItem("qiupiaojia.notified.v1", JSON.stringify(notified));
    },
    { seededTickets: tickets, notified: { ticket_show_win: "2026150" } },
  );
  await page.reload({ waitUntil: "networkidle" });
  await page.locator(".winner-banner").waitFor({ timeout: 15000 });
  await page.locator(".sync-chip", { hasText: "官方已同步" }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(SHOTS, "10-home-dashboard.png") });

  const group = (issue) => page.locator(".issue-group").filter({ hasText: `第 ${issue} 期` });

  await page.locator(".bottom-nav .nav-item").nth(1).click();
  await page.locator(".wallet-view").waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(SHOTS, "06-wallet.png") });
  await group("2026150").evaluate((element) => element.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(SHOTS, "06b-wallet-winner.png") });

  await group("2026150").locator(".ticket-card").click();
  await page.locator(".sheet--detail").waitFor();
  await page.waitForTimeout(650);
  await page.screenshot({ path: join(SHOTS, "04-ticket-winner.png") });
  await page.locator(".sheet--detail .icon-button").click();
  await page.locator(".sheet--detail").waitFor({ state: "detached" });

  // 核对页：复式票与中奖单式票
  await page.locator(".wallet-view .round-action").click();
  await page.locator(".scanner").waitFor();
  await page.waitForTimeout(700);
  await page.locator(".scanner input[type=file]").nth(1).setInputFiles(resolve("tests/fixtures/ticket-2026151-multiple.png"));
  await page.locator(".sheet--review").waitFor({ timeout: 60000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(SHOTS, "05-review-multiple.png") });
  await page.locator(".sheet--review .icon-button").click();
  await page.locator(".sheet--review").waitFor({ state: "detached" });

  await page.locator(".wallet-view .round-action").click();
  await page.locator(".scanner").waitFor();
  await page.waitForTimeout(700);
  await page.locator(".scanner input[type=file]").nth(1).setInputFiles(resolve("tests/fixtures/ticket-2026150-win.png"));
  await page.locator(".sheet--review").waitFor({ timeout: 60000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(SHOTS, "03-review.png") });
  await page.locator(".sheet--review .icon-button").click();
  await page.locator(".sheet--review").waitFor({ state: "detached" });

  await page.locator(".bottom-nav").getByRole("button", { name: "开奖", exact: true }).click();
  await page.locator(".draws-view").waitFor();
  await page.waitForTimeout(1100);
  await page.screenshot({ path: join(SHOTS, "07-draws.png") });
  await page.locator(".history-row").first().click();
  await page.locator(".sheet--draw").waitFor();
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(SHOTS, "08-draw-detail.png") });
  await page.locator(".sheet--draw .icon-button").click();
  await page.locator(".sheet--draw").waitFor({ state: "detached" });

  await page.locator(".bottom-nav").getByRole("button", { name: "我的", exact: true }).click();
  await page.locator(".sheet--settings").waitFor();
  await page.waitForTimeout(650);
  await page.screenshot({ path: join(SHOTS, "09-settings.png") });
  await page.locator(".sheet--settings .sheet__body").evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(SHOTS, "09b-settings-bottom.png") });

  console.log("界面截图已更新到 docs/screenshots。");
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
