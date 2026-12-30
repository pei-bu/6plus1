/**
 * 浏览器真实 OCR 回归：对 4 张不同版式/清晰度的票面逐一拍照识别，
 * 校验期号与每一注红蓝球。运行前请先 npm run build。
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";

const PORT = 8794;
const BASE = `http://127.0.0.1:${PORT}`;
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

const fixtures = [
  {
    file: "sample-ticket-annotated.png",
    label: "官方科普文章中的真实票样（带红色标注、低分辨率）",
    issue: "2021092",
    lines: [
      { reds: [1, 2, 11, 25, 30, 33], blues: [10] },
      { reds: [1, 11, 23, 24, 25, 33], blues: [7] },
    ],
  },
  {
    file: "ticket-2026150-win.png",
    label: "仿真票：2 注单式、已开奖",
    issue: "2026150",
    lines: [
      { reds: [5, 7, 9, 15, 18, 27], blues: [3] },
      { reds: [5, 7, 9, 10, 15, 18], blues: [3] },
    ],
  },
  {
    file: "ticket-2026151-multiple.png",
    label: "仿真票：7 红 2 蓝复式",
    issue: "2026151",
    lines: [{ reds: [1, 2, 3, 4, 5, 6, 7], blues: [8, 9] }],
  },
  {
    file: "ticket-2026151-single.png",
    label: "仿真票：1 注单式、含期号和条码",
    issue: "2026151",
    lines: [{ reds: [1, 2, 3, 4, 5, 6], blues: [7] }],
  },
];

let passed = 0;
function assert(condition, message) {
  if (!condition) throw new Error(`断言失败：${message}`);
  passed += 1;
  console.log(`    ✓ ${message}`);
}

async function waitHealth() {
  for (let i = 0; i < 60; i += 1) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return;
    } catch {
      // ignore
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 250));
  }
  throw new Error("OCR 测试服务未启动");
}

const server = spawn(process.execPath, ["server/index.mjs"], {
  env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1" },
  stdio: "ignore",
});
let browser;
try {
  await waitHealth();
  mkdirSync("docs/screenshots", { recursive: true });
  browser = await chromium.launch({ executablePath, headless: true });
  for (const fixture of fixtures) {
    console.log(`\n▶ ${fixture.label}`);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      locale: "zh-CN",
      timezoneId: "Asia/Shanghai",
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await page.locator(".scan-cta").click();
    await page.locator(".scanner").waitFor();
    // 无摄像头环境会走降级按钮，但隐藏的相册 file input 始终存在。
    const inputs = page.locator(".scanner input[type=file]");
    await page.waitForFunction(() => document.querySelectorAll(".scanner input[type=file]").length === 2);
    const started = Date.now();
    await inputs.nth(1).setInputFiles(resolve("tests/fixtures", fixture.file));
    await page.locator(".sheet--review").waitFor({ timeout: 60000 });
    const elapsed = ((Date.now() - started) / 1000).toFixed(1);
    assert((await page.locator("#review-issue").inputValue()) === fixture.issue, `读到期号 ${fixture.issue}（${elapsed}s）`);
    const lineCount = await page.locator(".review-line").count();
    assert(lineCount === fixture.lines.length, `读出 ${fixture.lines.length} 注`);
    for (let index = 0; index < fixture.lines.length; index += 1) {
      const scope = page.locator(".review-line").nth(index);
      const reds = await scope.locator(".ball--red").evaluateAll((nodes) => nodes.map((node) => Number(node.getAttribute("aria-label").replace(/\D+/g, ""))));
      const blues = await scope.locator(".ball--blue").evaluateAll((nodes) => nodes.map((node) => Number(node.getAttribute("aria-label").replace(/\D+/g, ""))));
      reds.sort((a, b) => a - b);
      blues.sort((a, b) => a - b);
      assert(JSON.stringify(reds) === JSON.stringify(fixture.lines[index].reds), `第 ${index + 1} 注红球：${reds.join(" ")}`);
      assert(JSON.stringify(blues) === JSON.stringify(fixture.lines[index].blues), `第 ${index + 1} 注蓝球：${blues.join(" ")}`);
    }
    assert(errors.length === 0, "识别过程没有未捕获脚本错误");
    await context.close();
  }
  console.log(`\nOCR 票样回归全部通过：${passed} 项断言。`);
} catch (error) {
  console.error("\n✗ OCR 票样回归失败：", error);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
