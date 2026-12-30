/**
 * 真实取景回归：用 Chromium 虚拟摄像头播放一张 Y4M 测试票，
 * 验证 getUserMedia → 取景框 → 快门截帧 → 本机 OCR → 核对页 的完整链路。
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";

const PORT = 8792;
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = resolve("docs/screenshots");
mkdirSync(SHOTS, { recursive: true });
const y4m = resolve("tests/fixtures/fake-camera-ticket.y4m");
if (!existsSync(y4m)) {
  throw new Error("缺少 fake-camera-ticket.y4m，请先运行：python tests/fixtures/make-fake-camera.py");
}
const chromeCandidates = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);
const executablePath = chromeCandidates.find((candidate) => existsSync(candidate));
if (!executablePath) throw new Error("未找到 Chrome/Edge，请通过 CHROME_PATH 指定");

let passed = 0;
function assert(condition, message) {
  if (!condition) throw new Error(`断言失败：${message}`);
  passed += 1;
  console.log(`  ✓ ${message}`);
}

async function waitHealth() {
  for (let i = 0; i < 60; i += 1) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return;
    } catch {
      // 等待
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 250));
  }
  throw new Error("测试服务未启动");
}

const server = spawn(process.execPath, ["server/index.mjs"], {
  env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1" },
  stdio: "ignore",
});
let browser;
let page;
const pageErrors = [];

try {
  await waitHealth();
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-video-capture=${y4m}`,
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "zh-CN",
    timezoneId: "Asia/Shanghai",
    permissions: ["camera"],
  });
  page = await context.newPage();
  page.on("pageerror", (error) => pageErrors.push(error.message));

  console.log("▶ 虚拟摄像头实时取景与快门识别");
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.locator(".scan-cta").click();
  await page.locator(".scanner--live").waitFor({ timeout: 15000 });
  await page.waitForTimeout(1600);
  const video = await page.evaluate(() => {
    const element = document.querySelector(".scanner__video");
    return { width: element.videoWidth, height: element.videoHeight, ready: element.readyState, paused: element.paused };
  });
  assert(video.width === 720 && video.height === 960, "前置摄像头画面已接入（720×960）");
  assert(video.ready >= 2 && !video.paused, "视频正在播放");
  assert((await page.locator(".scanner__frame").count()) === 1, "取景框与四角标记显示");
  assert((await page.locator(".scanner-shutter").isVisible()), "快门按钮可见");
  assert((await page.locator(".scanner").innerText()).includes("保持票面平整"), "取景提示可见");
  await page.screenshot({ path: join(SHOTS, "02b-scanner-live.png") });

  await page.locator(".scanner-shutter").click();
  await page.locator(".sheet--review").waitFor({ timeout: 60000 });
  await page.waitForTimeout(500);
  assert((await page.locator("#review-issue").inputValue()) === "2026150", "从实时取景帧读出期号 2026150");
  assert((await page.locator(".review-line").count()) === 2, "从实时取景帧读出 2 注");
  const text = await page.locator(".review-lines").innerText();
  assert(text.includes("05") && text.includes("27") && text.includes("09") && text.includes("03"), "实时取景号码识别正确");
  await page.screenshot({ path: join(SHOTS, "03b-camera-review.png") });
  assert(pageErrors.length === 0, "取景与识别期间没有未捕获异常");
  console.log(`\n摄像头链路全部通过：${passed} 项断言。`);
} catch (error) {
  console.error("\n✗ 摄像头回归失败：", error);
  if (page) {
    try {
      await page.screenshot({ path: join(SHOTS, "camera-test-failure.png") });
      console.error("页面文本：\n" + (await page.locator("body").innerText()).slice(0, 1000));
    } catch {
      // ignore
    }
  }
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
