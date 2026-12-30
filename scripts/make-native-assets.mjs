/**
 * 从原创 SVG 图标生成 Android / iOS 原生图标与启动图。
 * 运行前提：已生成 public/icons/icon.svg，并已执行过 cap add android / ios。
 */
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const candidates = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].filter(Boolean);
const executablePath = candidates.find((candidate) => existsSync(candidate));
if (!executablePath) throw new Error("未找到 Chrome/Edge，请设置 CHROME_PATH");

const fullSvg = readFileSync(resolve("public/icons/icon.svg"), "utf8").trim();
const defsStart = fullSvg.indexOf("<defs>");
const defsEnd = fullSvg.indexOf("</defs>") + "</defs>".length;
const artStart = fullSvg.indexOf("<!-- 扫描取景框 -->");
const end = fullSvg.lastIndexOf("</svg>");
if (defsStart < 0 || artStart < 0) throw new Error("icon.svg 结构不符合预期");
const defs = fullSvg.slice(defsStart, defsEnd);
const art = fullSvg.slice(artStart, end);
// 自适应图标前景：透明底，图案缩到中心安全区。
const foregroundSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${defs}<g transform="translate(512 512) scale(0.79) translate(-512 -512)">${art}</g></svg>`;
const inlineSvg = fullSvg.replace('width="1024" height="1024"', 'width="100%" height="100%"');
const iosAssets = resolve("ios/App/App/Assets.xcassets");

const browser = await chromium.launch({ executablePath, headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 100, height: 100 }, deviceScaleFactor: 1 });
  async function renderHtml({ html, width, height, out, omitBackground = false }) {
    await page.setViewportSize({ width, height });
    await page.setContent(`<!doctype html><html><head><style>html,body{margin:0;padding:0;width:${width}px;height:${height}px;overflow:hidden;background:transparent}</style></head><body>${html}</body></html>`);
    mkdirSync(dirname(out), { recursive: true });
    await page.screenshot({ path: out, type: "png", omitBackground, clip: { x: 0, y: 0, width, height } });
  }

  // Android 传统图标：圆角方形 / 圆形（API 26 以下及启动器回退）。
  const legacyTargets = [
    ["mdpi", 48],
    ["hdpi", 72],
    ["xhdpi", 96],
    ["xxhdpi", 144],
    ["xxxhdpi", 192],
  ];
  for (const [density, size] of legacyTargets) {
    const base = resolve(`android/app/src/main/res/mipmap-${density}`);
    const rounded = `<div style="width:${size}px;height:${size}px;border-radius:${Math.round(size * 0.22)}px;overflow:hidden">${inlineSvg}</div>`;
    await renderHtml({ html: rounded, width: size, height: size, out: `${base}/ic_launcher.png`, omitBackground: true });
    const round = `<div style="width:${size}px;height:${size}px;border-radius:50%;overflow:hidden">${inlineSvg}</div>`;
    await renderHtml({ html: round, width: size, height: size, out: `${base}/ic_launcher_round.png`, omitBackground: true });
  }

  // Android 自适应图标前景：108dp 画布，图案位于安全区。
  const fgTargets = [
    ["mdpi", 108],
    ["hdpi", 162],
    ["xhdpi", 216],
    ["xxhdpi", 324],
    ["xxxhdpi", 432],
  ];
  for (const [density, size] of fgTargets) {
    const foreground = foregroundSvg.replace('viewBox="0 0 1024 1024"', `viewBox="0 0 1024 1024" width="${size}" height="${size}"`);
    await renderHtml({
      html: `<div style="width:${size}px;height:${size}px;display:grid;place-items:center">${foreground}</div>`,
      width: size,
      height: size,
      out: resolve(`android/app/src/main/res/mipmap-${density}/ic_launcher_foreground.png`),
      omitBackground: true,
    });
  }
  const backgroundFile = resolve("android/app/src/main/res/values/ic_launcher_background.xml");
  if (existsSync(backgroundFile)) {
    writeFileSync(
      backgroundFile,
      '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#F5EDDD</color>\n</resources>\n',
      "utf8",
    );
  }

  // Android 启动图（旧版 splash 与启动器兜底）。
  if (existsSync(resolve("android/app/src/main/res/drawable"))) {
    const splashTargets = [
      ["drawable", 480, 800],
      ["drawable-port-mdpi", 320, 480],
      ["drawable-port-hdpi", 480, 800],
      ["drawable-port-xhdpi", 720, 1280],
      ["drawable-port-xxhdpi", 960, 1600],
      ["drawable-port-xxxhdpi", 1280, 1920],
      ["drawable-land-mdpi", 480, 320],
      ["drawable-land-hdpi", 800, 480],
      ["drawable-land-xhdpi", 1280, 720],
      ["drawable-land-xxhdpi", 1600, 960],
      ["drawable-land-xxxhdpi", 1920, 1280],
    ];
    for (const [folder, width, height] of splashTargets) {
      const shortSide = Math.min(width, height);
      const icon = Math.round(shortSide * (width > height ? 0.26 : 0.28));
      const titleSize = Math.round(shortSide * 0.075);
      const subSize = Math.round(shortSide * 0.032);
      const gap = Math.round(shortSide * 0.045);
      const html = `<div style="width:${width}px;height:${height}px;background:radial-gradient(120% 100% at 30% 20%, #fffaf0 0%, #f5eddd 62%, #eadcc5 100%);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${gap}px;font-family:'Microsoft YaHei','PingFang SC',sans-serif">
        <div style="width:${icon}px;height:${icon}px;border-radius:${Math.round(icon * 0.22)}px;overflow:hidden;box-shadow:0 ${Math.round(shortSide * 0.03)}px ${Math.round(shortSide * 0.08)}px rgba(90,58,25,.22)">${inlineSvg}</div>
        <div style="font-family:'STSong','Songti SC','Microsoft YaHei',serif;font-size:${titleSize}px;letter-spacing:.12em;color:#211e1a;line-height:1.1">6+1</div>
        <div style="font-size:${subSize}px;letter-spacing:.16em;color:#8a7a65">拍一下，存好每一注</div>
      </div>`;
      await renderHtml({ html, width, height, out: resolve(`android/app/src/main/res/${folder}/splash.png`) });
    }
  }

  // iOS 启动图（2732×2732），同时留一份到 docs 便于预览。
  if (existsSync(resolve(iosAssets, "Splash.imageset"))) {
    const size = 2732;
    const html = `<div style="width:${size}px;height:${size}px;background:radial-gradient(120% 100% at 30% 20%, #fffaf0 0%, #f5eddd 62%, #eadcc5 100%);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:82px;font-family:'Microsoft YaHei','PingFang SC',sans-serif">
      <div style="width:560px;height:560px;border-radius:123px;overflow:hidden;box-shadow:0 56px 150px rgba(90,58,25,.22)">${inlineSvg}</div>
      <div style="font-family:'STSong','Songti SC','Microsoft YaHei',serif;font-size:152px;letter-spacing:.06em;color:#211e1a;line-height:1.1">6+1</div>
      <div style="font-size:58px;letter-spacing:.18em;color:#8a7a65">拍一下，存好每一注</div>
    </div>`;
    await renderHtml({ html, width: size, height: size, out: resolve("docs/splash-2732.png") });
  }

  console.log("Android 图标与启动图已生成。");
} finally {
  await browser.close();
}

// 若 iOS 工程存在，同时写入 AppIcon 与 Splash 资源。
if (existsSync(iosAssets)) {
  const iconDir = resolve(iosAssets, "AppIcon.appiconset");
  const iconFile = resolve(iconDir, "AppIcon-512@2x.png");
  if (existsSync(iconDir)) {
    const data = readFileSync(resolve("public/icons/icon-1024.png"));
    writeFileSync(iconFile, data);
    const contents = {
      images: [
        {
          filename: "AppIcon-512@2x.png",
          idiom: "universal",
          platform: "ios",
          size: "1024x1024",
        },
      ],
      info: { author: "xcode", version: 1 },
    };
    writeFileSync(resolve(iconDir, "Contents.json"), JSON.stringify(contents, null, 2), "utf8");
    console.log("iOS AppIcon 已更新。");
  }
  const splashDir = resolve(iosAssets, "Splash.imageset");
  if (existsSync(splashDir)) {
    const fs = await import("node:fs");
    // 复制 2732×2732 启动图，使用现有 Contents.json 里的文件名。
    const names = fs.readdirSync(splashDir).filter((name) => name.endsWith(".png"));
    for (const name of names) fs.copyFileSync(resolve("docs/splash-2732.png"), resolve(splashDir, name));
    console.log("iOS Splash 已更新。");
  }
}
