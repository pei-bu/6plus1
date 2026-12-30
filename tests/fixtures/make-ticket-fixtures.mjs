/**
 * 生成用于 OCR / 端到端测试的仿真热敏彩票图片。
 * 版式参考真实双色球彩票：票头、期号、号码行、分隔线、倍数金额与条码。
 * 这些测试票是程序生成的，不包含任何真实购彩者信息。
 */
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const candidates = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].filter(Boolean);
const executablePath = candidates.find((c) => existsSync(c));
if (!executablePath) throw new Error("未找到 Chrome/Edge，请设置 CHROME_PATH");

function ticketSvg({ issue, drawDate, kind, rows, multiplier = 1, amount, serial }) {
  const width = 760;
  const rowHeight = 78;
  const height = 690 + rows.length * rowHeight;
  const rowsSvg = rows
    .map((row, index) => {
      const y = 458 + index * rowHeight;
      return `
        <text x="82" y="${y}" font-family="Microsoft YaHei, SimHei, sans-serif" font-size="27" fill="#34312c">${String.fromCharCode(0x2460 + index)}</text>
        <text x="108" y="${y}" font-family="Consolas, 'Courier New', monospace" font-size="34" font-weight="700" fill="#1b1a18" letter-spacing="1.5">${row.reds}</text>
        <text x="526" y="${y}" font-family="Consolas, 'Courier New', monospace" font-size="34" font-weight="700" fill="#1b1a18">-</text>
        <text x="566" y="${y}" font-family="Consolas, 'Courier New', monospace" font-size="34" font-weight="700" fill="#1b1a18" letter-spacing="1.5">${row.blues}</text>
        <text x="680" y="${y - 1}" font-family="Microsoft YaHei, SimHei, sans-serif" font-size="21" fill="#3d3932">[${multiplier}倍]</text>
      `;
    })
    .join("");
  const barcodeBars = Array.from({ length: 68 }, (_, index) => {
    const x = 150 + index * 7;
    const barWidth = [2, 4, 3, 5, 2, 4][index % 6];
    const offset = [0, 2, 1, 3, 0, 2][index % 6];
    return `<rect x="${x + offset}" y="${height - 150}" width="${barWidth}" height="62" fill="#26221d"/>`;
  }).join("");
  return `
  <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <linearGradient id="paper" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#f4f0e7"/>
        <stop offset="0.55" stop-color="#f8f5ee"/>
        <stop offset="1" stop-color="#eee8dc"/>
      </linearGradient>
      <filter id="grain">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n"/>
        <feColorMatrix in="n" type="saturate" values="0"/>
        <feComponentTransfer><feFuncA type="linear" slope="0.035"/></feComponentTransfer>
        <feBlend in="SourceGraphic" mode="multiply"/>
      </filter>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#paper)"/>
    <g opacity="0.3" stroke="#c9c2b4" stroke-width="1">
      ${Array.from({ length: 16 }, (_, i) => `<line x1="${46 + i * 43}" y1="40" x2="${46 + i * 43}" y2="58"/>`).join("")}
    </g>
    <text x="${width / 2}" y="122" text-anchor="middle" font-family="Microsoft YaHei, SimHei, sans-serif" font-size="44" font-weight="700" fill="#211f1c" letter-spacing="4">中国福利彩票</text>
    <text x="${width / 2}" y="182" text-anchor="middle" font-family="Microsoft YaHei, SimHei, sans-serif" font-size="38" font-weight="700" fill="#b33830" letter-spacing="10">双色球</text>
    <line x1="62" y1="218" x2="${width - 62}" y2="218" stroke="#8d8578" stroke-width="2" stroke-dasharray="9 7"/>
    <text x="74" y="270" font-family="Microsoft YaHei, SimHei, sans-serif" font-size="27" fill="#2e2b26">期号</text>
    <text x="160" y="272" font-family="Consolas, 'Courier New', monospace" font-size="38" font-weight="700" fill="#191816" letter-spacing="1.5">${issue}</text>
    <text x="440" y="270" font-family="Microsoft YaHei, SimHei, sans-serif" font-size="26" fill="#2e2b26">玩法：${kind}</text>
    <text x="74" y="320" font-family="Microsoft YaHei, SimHei, sans-serif" font-size="25" fill="#3b3832">开奖日期：${drawDate}</text>
    <text x="442" y="320" font-family="Microsoft YaHei, SimHei, sans-serif" font-size="25" fill="#3b3832">流水号：${serial}</text>
    <line x1="62" y1="352" x2="${width - 62}" y2="352" stroke="#8d8578" stroke-width="2" stroke-dasharray="9 7"/>
    <text x="74" y="404" font-family="Microsoft YaHei, SimHei, sans-serif" font-size="25" fill="#5e574d">投注号码</text>
    <text x="492" y="404" font-family="Microsoft YaHei, SimHei, sans-serif" font-size="23" fill="#6f675c">红球</text>
    <text x="600" y="404" font-family="Microsoft YaHei, SimHei, sans-serif" font-size="23" fill="#6f675c">蓝球</text>
    ${rowsSvg}
    <line x1="62" y1="${430 + rows.length * rowHeight}" x2="${width - 62}" y2="${430 + rows.length * rowHeight}" stroke="#8d8578" stroke-width="2" stroke-dasharray="9 7"/>
    <text x="74" y="${488 + rows.length * rowHeight}" font-family="Microsoft YaHei, SimHei, sans-serif" font-size="27" fill="#2e2b26">倍数：${multiplier}倍</text>
    <text x="${width - 74}" y="${488 + rows.length * rowHeight}" text-anchor="end" font-family="Microsoft YaHei, SimHei, sans-serif" font-size="27" font-weight="700" fill="#1d1b18">合计：${amount}元</text>
    <text x="74" y="${height - 184}" font-family="Microsoft YaHei, SimHei, sans-serif" font-size="23" fill="#4a453d">感谢您为公益事业贡献爱心</text>
    ${barcodeBars}
    <text x="${width / 2}" y="${height - 50}" text-anchor="middle" font-family="Consolas, 'Courier New', monospace" font-size="22" fill="#5e574d" letter-spacing="5">${serial} ${issue} ${drawDate.replaceAll("-", "")}</text>
  </svg>`;
}

const fixtures = [
  {
    file: "ticket-2026150-win.png",
    issue: "2026150",
    drawDate: "2026-12-29",
    kind: "单式",
    amount: 4,
    multiplier: 1,
    serial: "000318",
    rows: [
      { reds: "05 07 15 18 27 09", blues: "03" },
      { reds: "05 07 15 18 09 10", blues: "03" },
    ],
  },
  {
    file: "ticket-2026151-multiple.png",
    issue: "2026151",
    drawDate: "2026-12-31",
    kind: "复式",
    amount: 28,
    multiplier: 1,
    serial: "000527",
    rows: [{ reds: "01 02 03 04 05 06 07", blues: "08 09" }],
  },
  {
    file: "ticket-2026151-single.png",
    issue: "2026151",
    drawDate: "2026-12-31",
    kind: "单式",
    amount: 2,
    multiplier: 1,
    serial: "000528",
    rows: [{ reds: "01 02 03 04 05 06", blues: "07" }],
  },
];

const outDir = resolve("tests/fixtures");
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath, headless: true });
try {
  for (const fixture of fixtures) {
    const svg = ticketSvg(fixture);
    const page = await browser.newPage({ viewport: { width: 760, height: 1100 }, deviceScaleFactor: 2 });
    await page.setContent(
      `<!doctype html><html><head><style>html,body{margin:0;padding:0;background:#f4f0e7}svg{display:block}</style></head><body>${svg}</body></html>`,
    );
    const box = await page.locator("svg").boundingBox();
    await page.screenshot({ path: resolve(outDir, fixture.file), clip: { x: 0, y: 0, width: 760, height: box.height }, type: "png" });
    await page.close();
    console.log(`生成 ${fixture.file}`);
  }
} finally {
  await browser.close();
}
