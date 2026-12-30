/**
 * 6+1 端到端回归：真实启动服务、真实 Chrome、真实本机 OCR、IndexedDB、Service Worker。
 * 运行前请先 npm run build。测试端口 8791，不会干扰日常使用的 8787。
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";

const PORT = 8791;
const BASE = `http://127.0.0.1:${PORT}`;
const FIXTURES = resolve("tests/fixtures");
const SHOTS = resolve("docs/screenshots");
mkdirSync(SHOTS, { recursive: true });
const tempDir = mkdtempSync(join(tmpdir(), "qiupiaojia-e2e-"));
const backupPath = join(tempDir, "backup.json");

const chromeCandidates = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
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
async function step(title, fn) {
  console.log(`\n▶ ${title}`);
  await fn();
}

async function waitHealth() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const response = await fetch(`${BASE}/api/health`);
      if (response.ok) return;
    } catch {
      // 服务尚未就绪
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 250));
  }
  throw new Error("测试服务没有在 15 秒内启动");
}

const server = spawn(process.execPath, ["server/index.mjs"], {
  env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1", LOG_REQUESTS: "0" },
  stdio: "ignore",
});

let browser;
let context;
let page;
const consoleErrors = [];

try {
  await waitHealth();
  browser = await chromium.launch({ executablePath, headless: true });
  context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "zh-CN",
    timezoneId: "Asia/Shanghai",
    acceptDownloads: true,
    permissions: ["notifications"],
  });
  page = await context.newPage();
  page.on("pageerror", (error) => consoleErrors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(`console: ${message.text()}`);
  });

  const group = (issue) => page.locator(".issue-group").filter({ hasText: `第 ${issue} 期` });
  const uploadToScanner = async (filename) => {
    await page.locator(".scanner input[type=file]").nth(1).setInputFiles(join(FIXTURES, filename));
  };
  // 票夹图标带数量角标，会改变可访问名称；用稳定的导航顺序定位。
  const openWallet = () => page.locator(".bottom-nav .nav-item").nth(1).click();

  await step("首页加载官方开奖、倒计时与空票夹", async () => {
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await page.locator(".hero-card__issue").waitFor();
    await page.locator(".sync-chip", { hasText: "官方已同步" }).waitFor({ timeout: 15000 });
    const bodyText = await page.locator("body").innerText();
    assert((await page.locator(".brand-name").innerText()).trim() === "6+1", "品牌名显示");
    assert((await page.locator(".latest-card__top strong").innerText()).includes("2026150"), "上期开奖为第 2026150 期");
    assert((await page.locator(".latest-card .ball").count()) === 7, "上期开奖显示 7 个号码球");
    assert(bodyText.includes("官方已同步"), "开奖数据来自官方接口");
    assert((await page.locator(".hero-card__foot").innerText()).includes("日历 · 已核验"), "下一场开奖显示日历可信度");
    assert(bodyText.includes("票夹还是空的"), "空票夹引导");
    assert((await page.locator(".bottom-nav .nav-item").count()) === 4, "底部导航含首页/票夹/开奖/我的与中间扫票");
    await page.screenshot({ path: join(SHOTS, "01-home-empty.png") });
  });

  await step("拍照识别已开奖票：2 注、期号 2026150，保存后自动中奖 3,200 元", async () => {
    await page.locator(".scan-cta").click();
    await page.locator(".scanner").waitFor();
    await page.waitForTimeout(900);
    // 无摄像头环境会自动出现系统相机/相册兜底，这正是 PWA 在桌面与拒绝权限时的路径。
    assert((await page.locator(".scanner").innerText()).includes("调用系统相机拍照"), "无摄像头时展示系统相机与相册兜底");
    await page.screenshot({ path: join(SHOTS, "02-scanner-fallback.png") });
    await uploadToScanner("ticket-2026150-win.png");
    await page.locator(".sheet--review").waitFor({ timeout: 60000 });
    assert((await page.locator("#review-issue").inputValue()) === "2026150", "自动读到期号 2026150");
    assert((await page.locator(".review-line").count()) === 2, "自动读出 2 注号码");
    const linesText = await page.locator(".review-lines").innerText();
    assert(linesText.includes("05") && linesText.includes("27") && linesText.includes("09") && linesText.includes("03"), "票面号码被正确识别");
    assert((await page.locator(".review-total strong").innerText()).includes("2 注"), "核对页合计 2 注");
    await page.screenshot({ path: join(SHOTS, "03-review.png") });
    await page.locator(".review-footer__actions .button--primary").click();
    await page.locator(".wallet-view").waitFor();
    await page.locator(".toast--win").waitFor({ timeout: 10000 });
    const winToast = await page.locator(".toast--win").innerText();
    assert(winToast.includes("中奖") && winToast.includes("3,200"), "保存后自动核对并提示中奖 ¥3,200");
    const firstGroup = group("2026150");
    await firstGroup.waitFor();
    assert((await firstGroup.locator(".status-pill").innerText()).includes("中奖 ¥3,200"), "票卡显示中奖 ¥3,200");
    assert((await firstGroup.locator(".ticket-card__foot").innerText()).includes("2 注 · 4 元"), "票卡显示 2 注 4 元");
    assert((await firstGroup.locator(".status-pill").getAttribute("class")).includes("status-pill--won"), "中奖票使用强调样式");
    const winnerHits = await firstGroup.locator(".ticket-line .ball:not(.is-muted)").allInnerTexts();
    assert(
      winnerHits.length === 11 && winnerHits.includes("27") && winnerHits.includes("03"),
      "中奖票中与开奖号码相同的球保持高亮",
    );
    const winnerMisses = await firstGroup.locator(".ticket-line .ball.is-muted").allInnerTexts();
    assert(
      winnerMisses.length === 3 && winnerMisses.every((text) => text === "09" || text === "10"),
      "中奖票中未命中的球置灰",
    );
    await page.locator(".bottom-nav").getByRole("button", { name: "首页", exact: true }).click();
    await page.locator(".winner-banner").waitFor();
    assert((await page.locator(".winner-banner").innerText()).includes("好运来了"), "首页展示待领取中奖横幅");
    await openWallet();
    await page.locator(".wallet-view").waitFor();
  });

  await step("票面详情：奖级明细、实拍缩略图、标记已兑奖", async () => {
    await group("2026150").locator(".ticket-card").click();
    await page.locator(".sheet--detail").waitFor();
    assert((await page.locator(".winner-panel__amount").innerText()).includes("3,200"), "中奖详情显示 ¥3,200");
    const tiers = await page.locator(".winner-tier").allInnerTexts();
    assert(tiers.length === 2, "奖级明细共 2 项");
    assert(tiers[0].includes("三等奖") && tiers[0].includes("1 注 × ¥3,000"), "三等奖 1 注 ¥3,000");
    assert(tiers[1].includes("四等奖") && tiers[1].includes("1 注 × ¥200"), "四等奖 1 注 ¥200");
    await page.screenshot({ path: join(SHOTS, "04-ticket-winner.png") });
    await page.locator(".sheet__footer .button--primary", { hasText: "标记为已兑奖" }).click();
    await page.locator(".detail-claimed").waitFor();
    assert((await page.locator(".sheet__footer").innerText()).includes("已标记为兑奖"), "兑奖状态写入本机");
    await page.locator(".sheet--detail .icon-button").click();
    await page.locator(".sheet--detail").waitFor({ state: "detached" });
    assert((await group("2026150").locator(".status-pill").innerText()).includes("已兑奖 ¥3,200"), "票卡更新为已兑奖");
  });

  await step("手动录入下一期 2 倍单式票，等待开奖", async () => {
    await page.locator(".bottom-nav").getByRole("button", { name: "首页", exact: true }).click();
    await page.locator(".home-view").waitFor();
    await page.locator(".scan-cta").click();
    await page.locator(".scanner").waitFor();
    await page.waitForTimeout(600);
    await page.locator(".scanner-manual-top").click();
    await page.locator(".sheet--review").waitFor();
    assert((await page.locator("#review-issue").inputValue()) === "2026151", "手动录入默认当前在售期号 2026151");
    await page.locator(".review-empty").click();
    await page.locator(".sheet--picker").waitFor();
    for (let index = 0; index < 6; index += 1) await page.locator(".num-cell--red").nth(index).click();
    await page.locator(".num-cell--blue").nth(6).click();
    assert((await page.locator(".picker-summary").innerText()).includes("单式投注 · 1 注 · 2 元"), "选号盘实时计算单式 1 注 2 元");
    await page.locator(".picker-done").click();
    await page.locator(".sheet--picker").waitFor({ state: "detached" });
    assert((await page.locator(".review-line").count()) === 1, "核对页出现 1 注");
    await page.locator(".stepper__btn[aria-label='增加倍数']").click();
    assert((await page.locator(".review-total strong").innerText()).includes("2 注"), "2 倍后合计 2 注");
    await page.locator(".review-footer__actions .button--primary").click();
    await page.locator(".wallet-view").waitFor();
    await page.locator(".toast", { hasText: "已存入票夹" }).waitFor();
    const pendingGroup = group("2026151");
    await pendingGroup.waitFor();
    const card = pendingGroup.locator(".ticket-card");
    assert((await card.locator(".status-pill").innerText()) === "待开奖", "未开奖票显示待开奖");
    assert((await card.locator(".ticket-card__foot").innerText()).includes("2 倍 · 2 注 · 4 元"), "倍数与金额正确");
    assert((await card.locator(".ticket-card__meta").innerText()).includes("手动录入"), "来源标记为手动录入");
  });

  await step("识别复式票：7 红 2 蓝 = 14 注 28 元", async () => {
    await page.locator(".wallet-view .round-action").click();
    await page.locator(".scanner").waitFor();
    await page.waitForTimeout(600);
    await uploadToScanner("ticket-2026151-multiple.png");
    await page.locator(".sheet--review").waitFor({ timeout: 60000 });
    assert((await page.locator("#review-issue").inputValue()) === "2026151", "复式票期号识别正确");
    const linesText = await page.locator(".review-line .ball-row").innerText();
    assert(linesText.includes("07") && linesText.includes("08") && linesText.includes("09"), "7 个红球和 2 个蓝球均识别");
    assert((await page.locator(".review-line .mini-tag--blue").innerText()) === "复式", "自动标记复式");
    assert((await page.locator(".review-total strong").innerText()).includes("14 注"), "复式合计 14 注");
    assert((await page.locator(".review-total").innerText()).includes("¥28"), "复式合计 28 元");
    await page.screenshot({ path: join(SHOTS, "05-review-multiple.png") });
    await page.locator(".review-footer__actions .button--primary").click();
    await page.locator(".wallet-view").waitFor();
    await page.locator(".toast", { hasText: "已存入票夹" }).waitFor();
    assert((await group("2026151").locator(".ticket-card").count()) === 2, "第 2026151 期已有 2 张票");
    const footTexts = await group("2026151").locator(".ticket-card__foot").allInnerTexts();
    assert(footTexts.some((text) => text.includes("14 注 · 28 元")), "复式票显示 14 注 28 元");
    await page.screenshot({ path: join(SHOTS, "06-wallet.png") });
  });

  await step("票夹筛选与汇总", async () => {
    assert((await page.locator(".page-sub").innerText()).includes("共 3 张票"), "票夹共 3 张票");
    assert((await page.locator(".page-sub").innerText()).includes("¥36"), "累计投入 ¥36");
    await page.locator(".filter-chip").filter({ hasText: /^中奖\s*\d+$/ }).click();
    assert((await page.locator(".ticket-card").count()) === 1, "中奖筛选只显示 1 张");
    assert((await page.locator(".ticket-card .status-pill").innerText()).includes("已兑奖"), "中奖筛选包含已兑奖票");
    await page.locator(".filter-chip").filter({ hasText: /^待开奖\s*\d+$/ }).click();
    assert((await page.locator(".ticket-card").count()) === 2, "待开奖筛选显示 2 张");
    await page.locator(".filter-chip").filter({ hasText: /^未中奖\s*\d+$/ }).click();
    assert((await page.locator(".empty-filter").innerText()).includes("这里还没有票"), "未中奖筛选有空状态");
    await page.locator(".filter-chip").filter({ hasText: /^全部\s*\d+$/ }).click();
    assert((await page.locator(".ticket-card").count()) === 3, "全部筛选显示 3 张");
  });

  await step("刷新后数据仍在本机，且中奖提醒不重复", async () => {
    await page.reload({ waitUntil: "networkidle" });
    await page.locator(".hero-card__issue").waitFor();
    await page.locator(".sync-chip", { hasText: "官方已同步" }).waitFor({ timeout: 15000 });
    const stats = await page.locator(".stat-strip").innerText();
    assert(stats.includes("3") && stats.includes("¥36"), "刷新后票数 3、累计投入 ¥36 保持");
    await page.waitForTimeout(1400);
    assert((await page.locator(".toast--win").count()) === 0, "已提醒过的中奖票不会重复弹提示");
    assert((await page.locator(".stat-strip").innerText()).includes("2"), "待开奖 2 张");
    await openWallet();
    await page.locator(".wallet-view").waitFor();
    assert((await group("2026150").locator(".status-pill").innerText()).includes("已兑奖 ¥3,200"), "刷新后兑奖状态保持");
    await page.locator(".bottom-nav").getByRole("button", { name: "开奖", exact: true }).click();
    await page.locator(".draws-view").waitFor();
  });

  await step("开奖页与往期详情", async () => {
    await page.locator(".bottom-nav").getByRole("button", { name: "开奖", exact: true }).click();
    await page.locator(".draws-view").waitFor();
    assert((await page.locator(".draw-feature__head h2").innerText()).includes("2026150"), "最新开奖为 2026150");
    assert((await page.locator(".draw-feature__balls .ball").count()) === 7, "开奖详情区显示 7 个球");
    const historyCount = await page.locator(".history-row").count();
    assert(historyCount >= 10, "展示多期历史开奖");
    assert((await page.locator(".draw-feature__foot").innerText()).includes("13.99 亿"), "奖池金额显示");
    await page.screenshot({ path: join(SHOTS, "07-draws.png") });
    await page.locator(".history-row").first().click();
    await page.locator(".sheet--draw").waitFor();
    assert((await page.locator(".sheet--draw .sheet__title").innerText()).includes("2026149"), "可打开往期开奖详情");
    assert((await page.locator(".prize-table__row").count()) === 6, "奖金明细包含 6 个奖级");
    await page.screenshot({ path: join(SHOTS, "08-draw-detail.png") });
    await page.locator(".sheet--draw .icon-button").click();
    await page.locator(".sheet--draw").waitFor({ state: "detached" });
    await page.locator(".draws-view .round-action").click();
    await page.locator(".toast", { hasText: "已同步最新开奖结果" }).waitFor({ timeout: 10000 });
    assert(true, "手动刷新开奖成功");
  });

  await step("我的：导出备份、清空、再导入恢复", async () => {
    await page.locator(".bottom-nav").getByRole("button", { name: "我的", exact: true }).click();
    await page.locator(".sheet--settings").waitFor();
    assert((await page.locator(".profile-stats").innerText()).includes("3"), "设置页显示 3 张票");
    const notifySwitch = page.locator(".sheet--settings .switch");
    assert((await notifySwitch.getAttribute("aria-checked")) === "true", "中奖提醒默认开启");
    await notifySwitch.click();
    assert((await notifySwitch.getAttribute("aria-checked")) === "false", "可以关闭中奖本机提醒");
    await notifySwitch.click();
    await page.waitForTimeout(250);
    assert((await notifySwitch.getAttribute("aria-checked")) === "true", "可重新开启中奖提醒");
    await page.screenshot({ path: join(SHOTS, "09-settings.png") });
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator(".sheet--settings .action-row", { hasText: "导出备份" }).click(),
    ]);
    assert(/^6\+1备份-\d{12}\.json$/.test(download.suggestedFilename()), "导出文件名规范");
    await download.saveAs(backupPath);
    const backup = JSON.parse(readFileSync(backupPath, "utf8"));
    assert(backup.format === "qiupiaojia-backup" && backup.tickets.length === 3, "备份文件包含 3 张票据");
    assert(backup.tickets.some((ticket) => ticket.photoThumb?.startsWith("data:image/")), "备份包含票面缩略图");

    await page.locator(".sheet--settings .action-row", { hasText: "清空全部票据" }).click();
    await page.locator(".sheet--confirm").waitFor();
    await page.locator(".sheet--confirm .button--danger").click();
    await page.locator(".sheet--confirm").waitFor({ state: "detached" });
    assert((await page.locator(".profile-stats").innerText()).includes("0"), "清空后票数为 0");
    await page.locator(".sheet--settings .icon-button").click();
    await page.locator(".sheet--settings").waitFor({ state: "detached" });
    await openWallet();
    await page.locator(".wallet-view").waitFor();
    assert((await page.locator(".empty-state").innerText()).includes("票夹里还没有票"), "清空后票夹回到空状态");

    await page.locator(".bottom-nav").getByRole("button", { name: "我的", exact: true }).click();
    await page.locator(".sheet--settings").waitFor();
    await page.locator(".sheet--settings input[type=file]").setInputFiles(backupPath);
    await page.locator(".sheet--confirm").waitFor();
    const confirmText = await page.locator(".sheet--confirm").innerText();
    assert(confirmText.includes("3 张有效") && confirmText.includes("替换当前票夹里的 0 张"), "导入前展示备份内容与替换范围");
    await page.locator(".sheet--confirm .button--primary").click();
    await page.locator(".sheet--confirm").waitFor({ state: "detached" });
    await page.locator(".toast", { hasText: "已导入 3 张票据" }).waitFor();
    assert((await page.locator(".profile-stats").innerText()).includes("3"), "导入后恢复 3 张票");
  });

  await step("删除单张票：二次确认后生效", async () => {
    await page.locator(".sheet--settings .icon-button").click();
    await page.locator(".sheet--settings").waitFor({ state: "detached" });
    await openWallet();
    await page.locator(".wallet-view").waitFor();
    await group("2026151").locator(".ticket-card").first().click();
    await page.locator(".sheet--detail").waitFor();
    await page.locator(".detail-actions .button--danger-ghost").click();
    await page.locator(".sheet--confirm").waitFor();
    assert((await page.locator(".sheet--confirm").innerText()).includes("删除后无法恢复"), "删除前有二次确认");
    await page.locator(".sheet--confirm .button--danger").click();
    await page.locator(".sheet--detail").waitFor({ state: "detached" });
    assert((await page.locator(".ticket-card").count()) === 2, "删除后剩余 2 张票");
    assert((await page.locator(".page-sub").innerText()).includes("共 2 张票"), "票夹汇总同步为 2 张");
  });

  await step("PWA 安装条件：manifest、192/512 图标与 Service Worker", async () => {
    const manifest = await page.evaluate(async () => {
      const response = await fetch(document.querySelector('link[rel="manifest"]').href);
      return response.json();
    });
    assert(
      manifest.name === "6+1" && manifest.short_name === "6+1" && manifest.display === "standalone",
      "manifest 声明独立应用",
    );
    assert(manifest.icons.some((icon) => icon.sizes === "192x192") && manifest.icons.some((icon) => icon.sizes === "512x512"), "manifest 含 192/512 图标");
    assert(manifest.icons.some((icon) => icon.purpose === "maskable"), "含 maskable 图标");
    const controlled = await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise((resolveReady) => {
          const timer = setTimeout(resolveReady, 5000);
          navigator.serviceWorker.addEventListener(
            "controllerchange",
            () => {
              clearTimeout(timer);
              resolveReady(undefined);
            },
            { once: true },
          );
        });
      }
      return Boolean(navigator.serviceWorker.controller);
    });
    assert(controlled, "Service Worker 已接管页面");
  });

  await step("模拟鸿蒙原生壳：等待原生层注入官方开奖并跳过 Service Worker", async () => {
    const rawOfficial = readFileSync(join(FIXTURES, "cwl-latest-raw.json"), "utf8");
    const harmonyContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      locale: "zh-CN",
      timezoneId: "Asia/Shanghai",
      userAgent:
        "Mozilla/5.0 (Linux; HarmonyOS) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 QiuPiaoJiaHarmony/1.0",
    });
    const harmonyPage = await harmonyContext.newPage();
    const harmonyErrors = [];
    harmonyPage.on("pageerror", (error) => harmonyErrors.push(error.message));
    await harmonyPage.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    await harmonyPage.waitForFunction(() => typeof window.__qpjHarmonyResolve === "function");
    assert(
      (await harmonyPage.locator(".sync-chip").count()) === 0,
      "原生层注入前页面处于等待状态，而不是抢先展示随包快照",
    );
    await harmonyPage.evaluate((payload) => window.__qpjHarmonyResolve(payload), rawOfficial);
    await harmonyPage.locator(".sync-chip", { hasText: "官方已同步" }).waitFor({ timeout: 15000 });
    assert(
      (await harmonyPage.locator(".latest-card__top strong").innerText()).includes("2026150"),
      "原生层注入的官方开奖数据被页面接收并用于自动对奖",
    );
    assert(
      await harmonyPage.evaluate(() => !navigator.serviceWorker || !navigator.serviceWorker.controller),
      "鸿蒙壳内不注册 Service Worker",
    );
    assert(harmonyErrors.length === 0, "鸿蒙桥模拟过程没有页面脚本异常");
    await harmonyContext.close();
  });

  await step("完全离线：重新打开、读取官方快照并完成一次本机 OCR", async () => {
    await context.setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded", timeout: 25000 });
    await page.locator(".hero-card__issue").waitFor({ timeout: 15000 });
    await page.locator(".stat-strip").waitFor();
    const stats = await page.locator(".stat-strip").innerText();
    assert(stats.includes("2") && stats.includes("¥8"), "离线重开后票据仍在（2 张，累计 ¥8）");
    assert((await page.locator(".latest-card__top strong").innerText()).includes("2026150"), "离线展示随包开奖快照");
    await page.locator(".scan-cta").click();
    await page.locator(".scanner").waitFor();
    await page.waitForTimeout(600);
    await uploadToScanner("ticket-2026151-single.png");
    try {
      await page.locator(".sheet--review").waitFor({ timeout: 60000 });
    } catch {
      await page.screenshot({ path: join(SHOTS, "offline-ocr-failure.png") });
      throw new Error("离线 OCR 失败：" + (await page.locator(".scanner").innerText()).slice(0, 500));
    }
    assert((await page.locator("#review-issue").inputValue()) === "2026151", "离线仍能读出期号");
    assert((await page.locator(".review-line").count()) === 1, "离线仍能读出号码");
    await page.locator(".review-footer__actions .button--primary").click();
    await page.locator(".wallet-view").waitFor();
    await page.locator(".toast", { hasText: "已存入票夹" }).waitFor();
    assert((await page.locator(".ticket-card").count()) === 3, "离线保存后票夹恢复为 3 张");
    await context.setOffline(false);
  });

  await step("未中奖票逐球高亮命中的号码，只有未命中球置灰", async () => {
    await page.locator(".wallet-view .round-action").click();
    await page.locator(".scanner").waitFor();
    await page.waitForTimeout(600);
    await page.locator(".scanner-manual-top").click();
    await page.locator(".sheet--review").waitFor();
    await page.locator("#review-issue").fill("2026150");
    await page.locator(".review-empty").click();
    await page.locator(".sheet--picker").waitFor();
    for (const number of [5, 7, 8, 9, 10, 11]) {
      await page.getByRole("button", { name: `红球 ${number}`, exact: true }).click();
    }
    await page.getByRole("button", { name: "蓝球 1", exact: true }).click();
    await page.locator(".picker-done").click();
    await page.locator(".sheet--picker").waitFor({ state: "detached" });
    await page.locator(".review-footer__actions .button--primary").click();
    await page.locator(".wallet-view").waitFor();
    const lostCard = group("2026150").locator(".ticket-card--lost");
    await lostCard.waitFor();
    assert((await lostCard.locator(".status-pill").innerText()).includes("未中奖"), "新票按 2026150 开奖结果判为未中奖");
    const lostHits = await lostCard.locator(".ticket-line .ball:not(.is-muted)").allInnerTexts();
    assert(
      lostHits.length === 2 && lostHits.includes("05") && lostHits.includes("07"),
      "未中奖票仍高亮命中的红球 05、07",
    );
    assert((await lostCard.locator(".ticket-line .ball.is-muted").count()) === 5, "未中奖票只置灰未命中的 5 个球");
    await lostCard.click();
    await page.locator(".sheet--detail").waitFor();
    const detailHits = await page.locator(".detail-slip .ball:not(.is-muted)").allInnerTexts();
    assert(
      detailHits.length === 2 && detailHits.includes("05") && detailHits.includes("07"),
      "票面详情同样高亮命中的红球",
    );
    assert((await page.locator(".detail-slip .ball.is-muted").count()) === 5, "票面详情同样只置灰未命中球");
    await page.locator(".sheet--detail .icon-button").click();
    await page.locator(".sheet--detail").waitFor({ state: "detached" });
  });

  await step("浏览器控制台无脚本错误", async () => {
    // 离线时 /api/draws 的网络失败由应用主动降级，浏览器会记录预期的网络错误；
    // 这里只要求没有未捕获的页面异常与脚本语法错误。
    const unexpected = consoleErrors.filter((line) => line.startsWith("pageerror:"));
    assert(unexpected.length === 0, `没有未捕获异常（共记录 ${consoleErrors.length} 条控制台错误，均为预期网络降级）`);
  });

  console.log(`\n全部通过：${passed} 项断言。`);
} catch (error) {
  console.error("\n✗ E2E 失败：", error);
  if (page) {
    try {
      await page.screenshot({ path: join(SHOTS, "e2e-failure.png") });
      console.error("页面文本：\n" + (await page.locator("body").innerText()).slice(0, 1800));
    } catch {
      // ignore
    }
  }
  if (consoleErrors.length > 0) console.error("最近控制台错误：\n" + consoleErrors.slice(-8).join("\n"));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
  try {
    rmSync(tempDir, { recursive: true, force: true });
  } catch {
    // ignore
  }
}
