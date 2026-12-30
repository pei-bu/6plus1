/**
 * 原创应用图标：暖纸底 + 扫描取景框 + 红蓝两颗号码球。
 * 使用本机 Chrome/Edge 栅格化，可重复生成所有尺寸。
 */
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const candidates = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);
const executablePath = candidates.find((candidate) => existsSync(candidate));
if (!executablePath) throw new Error("未找到 Chrome/Edge，可通过 CHROME_PATH 指定浏览器路径");

const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <radialGradient id="paper" cx="30%" cy="22%" r="92%">
      <stop offset="0" stop-color="#fffaf0"/>
      <stop offset="0.58" stop-color="#f5eddd"/>
      <stop offset="1" stop-color="#e9dcc5"/>
    </radialGradient>
    <radialGradient id="red" cx="33%" cy="27%" r="78%">
      <stop offset="0" stop-color="#ff9a8b"/>
      <stop offset="0.34" stop-color="#ee6357"/>
      <stop offset="0.72" stop-color="#cd3d36"/>
      <stop offset="1" stop-color="#982822"/>
    </radialGradient>
    <radialGradient id="blue" cx="33%" cy="27%" r="80%">
      <stop offset="0" stop-color="#9bbcfb"/>
      <stop offset="0.35" stop-color="#4e7ee1"/>
      <stop offset="0.74" stop-color="#2a56bd"/>
      <stop offset="1" stop-color="#14337f"/>
    </radialGradient>
    <linearGradient id="frame" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2d3850"/>
      <stop offset="1" stop-color="#131c2c"/>
    </linearGradient>
    <filter id="ballShadow" x="-40%" y="-40%" width="180%" height="200%">
      <feDropShadow dx="0" dy="34" stdDeviation="30" flood-color="#5a341c" flood-opacity="0.28"/>
    </filter>
    <filter id="softShadow" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation="20"/>
    </filter>
    <pattern id="dots" width="46" height="46" patternUnits="userSpaceOnUse">
      <circle cx="8" cy="8" r="2" fill="#8d7a5d" opacity="0.14"/>
    </pattern>
  </defs>

  <rect width="1024" height="1024" fill="url(#paper)"/>
  <rect width="1024" height="1024" fill="url(#dots)"/>
  <circle cx="915" cy="118" r="210" fill="#c9934c" opacity="0.09"/>
  <circle cx="104" cy="905" r="190" fill="#2e5fc7" opacity="0.075"/>

  <!-- 扫描取景框 -->
  <g fill="none" stroke="url(#frame)" stroke-width="34" stroke-linecap="round" stroke-linejoin="round">
    <path d="M152 330 V236 Q152 170 218 170 H332"/>
    <path d="M692 170 H806 Q872 170 872 236 V330"/>
    <path d="M872 694 V788 Q872 854 806 854 H692"/>
    <path d="M332 854 H218 Q152 854 152 788 V694"/>
  </g>
  <path d="M520 152 l14 36 36 14 -36 14 -14 36 -14 -36 -36 -14 36 -14 z" fill="#c28a35" opacity="0.94"/>

  <!-- 红球 -->
  <ellipse cx="520" cy="783" rx="245" ry="42" fill="#58371e" opacity="0.22" filter="url(#softShadow)"/>
  <circle cx="424" cy="476" r="242" fill="url(#red)" filter="url(#ballShadow)"/>
  <ellipse cx="352" cy="366" rx="102" ry="56" fill="#fff" opacity="0.18" transform="rotate(-28 352 366)" filter="url(#softShadow)"/>
  <path d="M268 636 A204 204 0 0 0 604 548" fill="none" stroke="#7a1c17" stroke-width="18" stroke-linecap="round" opacity="0.22"/>
  <text x="420" y="576" text-anchor="middle" font-family="Arial Black, Segoe UI, Arial, sans-serif" font-weight="900" font-size="238" letter-spacing="-14" fill="#fff9ee">06</text>

  <!-- 蓝球 -->
  <circle cx="672" cy="630" r="154" fill="url(#blue)" filter="url(#ballShadow)" stroke="#f7f0e3" stroke-width="14"/>
  <ellipse cx="623" cy="560" rx="63" ry="34" fill="#fff" opacity="0.22" transform="rotate(-28 623 560)" filter="url(#softShadow)"/>
  <text x="674" y="678" text-anchor="middle" font-family="Arial Black, Segoe UI, Arial, sans-serif" font-weight="900" font-size="122" letter-spacing="-6" fill="#fbf8f2">01</text>
</svg>`;

const targets = [
  { name: "icon-1024.png", size: 1024 },
  { name: "icon-512.png", size: 512 },
  { name: "icon-maskable-512.png", size: 512 },
  { name: "icon-192.png", size: 192 },
  { name: "apple-touch-icon.png", size: 180 },
  { name: "favicon-32.png", size: 32 },
];

const outDir = resolve("public/icons");
mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, "icon.svg"), svg.trim(), "utf8");

const browser = await chromium.launch({ executablePath, headless: true });
try {
  for (const target of targets) {
    const page = await browser.newPage({ viewport: { width: target.size, height: target.size }, deviceScaleFactor: 1 });
    await page.setContent(
      `<!doctype html><html><head><style>html,body{margin:0;padding:0;background:#f5eddd;overflow:hidden}svg{display:block;width:${target.size}px;height:${target.size}px}</style></head><body>${svg}</body></html>`,
    );
    await page.screenshot({ path: resolve(outDir, target.name), type: "png" });
    await page.close();
    console.log(`生成 ${target.name} (${target.size}×${target.size})`);
  }
} finally {
  await browser.close();
}
