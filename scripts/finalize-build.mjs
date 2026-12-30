import { createHash } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

const DIST = resolve("dist");
const ROOT = resolve(".");

function walk(dir) {
  const output = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) output.push(...walk(full));
    else output.push(full);
  }
  return output;
}

if (!existsSync(DIST)) throw new Error("dist 不存在，请先执行 vite build");

// 随包开奖快照以 server/data 为唯一来源。
const seedSource = resolve("server/data/draws-seed.json");
if (existsSync(seedSource)) copyFileSync(seedSource, join(DIST, "draws-seed.json"));

// ES Module 脚本在 resource://rawfile 下会被 ArkWeb 拦截。这里把 Vite 的模块入口
// 改写为经典 defer 脚本（构建本身输出 IIFE），去掉 crossorigin，兼容鸿蒙 rawfile。
const indexPath = join(DIST, "index.html");
if (existsSync(indexPath)) {
  let html = readFileSync(indexPath, "utf8");
  html = html
    .replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g, '<script defer src="$1"></script>')
    .replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/g, '<link rel="stylesheet" href="$1">');
  writeFileSync(indexPath, html, "utf8");
}

// 预缓存应用外壳；OCR 引擎、字库等大文件在首次使用时进入 runtime cache。
const allFiles = walk(DIST).map((file) => relative(DIST, file).split(sep).join("/"));
const precache = allFiles
  .filter((file) => {
    if (file.endsWith(".map")) return false;
    if (file.startsWith("tesseract/") || file.startsWith("tessdata/")) return false;
    if (file === "sw.js") return false;
    if (file.startsWith("assets/") && /\.(js|css|woff2?|ttf)$/.test(file)) return true;
    if (file.startsWith("icons/")) return true;
    if (file.startsWith("fonts/") && file.endsWith(".ttf")) return true;
    return ["index.html", "manifest.webmanifest", "draws-seed.json"].includes(file);
  })
  .sort();

const digest = createHash("sha256");
for (const file of [...allFiles].sort()) {
  if (file === "sw.js") continue;
  const info = statSync(join(DIST, file));
  digest.update(`${file}:${info.size}`);
}
const version = digest.digest("hex").slice(0, 12);
const template = readFileSync(resolve("scripts/sw-template.js"), "utf8");
const sw = template
  .replace("__SW_VERSION__", version)
  .replace("__SW_PRECACHE__", JSON.stringify(precache, null, 2));
writeFileSync(join(DIST, "sw.js"), sw, "utf8");

const totalBytes = allFiles.reduce((sum, file) => sum + statSync(join(DIST, file)).size, 0);
const precacheBytes = precache.reduce((sum, file) => sum + statSync(join(DIST, file)).size, 0);
console.log(`PWA 完成：版本 ${version}，预缓存 ${precache.length} 个文件（${(precacheBytes / 1024 / 1024).toFixed(2)} MB），dist 共 ${(totalBytes / 1024 / 1024).toFixed(2)} MB。`);
console.log("预缓存列表：", precache.join(", "));
