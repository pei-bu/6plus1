/**
 * 6+1 同源服务：
 *   1. 托管 dist/ 前端静态文件（PWA）；
 *   2. /api/draws 代理并缓存中国福彩网公开开奖数据，规避浏览器跨域；
 *   3. 网络异常时回退到最近缓存与随包快照。
 *
 * 仅依赖 Node.js 20+ 内置模块，无数据库、无账号体系。
 */
import http from "node:http";
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildOfficialUrl,
  getPrizeAmounts,
  normalizeOfficialResponse,
} from "../shared/draws.mjs";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const ROOT = resolve(__dirname, "..");
const DIST = resolve(ROOT, "dist");
const CACHE_DIR = resolve(__dirname, ".cache");
const CACHE_FILE = join(CACHE_DIR, "draws.json");
const SEED_FILE = resolve(__dirname, "data", "draws-seed.json");
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "127.0.0.1";
const OFFICIAL_TTL_MS = 5 * 60 * 1000;
const DRAW_WINDOW_TTL_MS = 30 * 1000;
const REQUEST_TIMEOUT_MS = 10 * 1000;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".json5": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".gz": "application/gzip",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".apk": "application/vnd.android.package-archive",
};

const state = {
  cache: { fetchedAt: 0, source: "seed", draws: [] },
  seed: { fetchedAt: 0, source: "seed", draws: [] },
  lastError: "",
  inflight: null,
};

function loadData() {
  try {
    if (existsSync(SEED_FILE)) {
      const seed = JSON.parse(readFileSync(SEED_FILE, "utf8"));
      if (Array.isArray(seed.draws)) {
        state.seed = { fetchedAt: Date.parse(seed.fetchedAt) || 0, source: "seed", draws: seed.draws };
        // 随包快照只作兜底，不算“刚同步过”，启动后第一次请求仍会联网刷新。
        state.cache = { fetchedAt: 0, source: "seed", draws: seed.draws };
      }
    }
  } catch (error) {
    console.error("[seed] 读取随包开奖快照失败：", error.message);
  }
  try {
    if (existsSync(CACHE_FILE)) {
      const cached = JSON.parse(readFileSync(CACHE_FILE, "utf8"));
      if (Array.isArray(cached.draws) && cached.draws.length > 0) {
        state.cache = { fetchedAt: Date.parse(cached.fetchedAt) || 0, source: "cache", draws: cached.draws };
      }
    }
  } catch (error) {
    console.error("[cache] 读取开奖缓存失败：", error.message);
  }
}

function persistCache() {
  try {
    mkdirSync(CACHE_DIR, { recursive: true });
    writeFileSync(
      CACHE_FILE,
      JSON.stringify({ fetchedAt: new Date(state.cache.fetchedAt).toISOString(), draws: state.cache.draws }),
      "utf8",
    );
  } catch (error) {
    console.error("[cache] 写入开奖缓存失败：", error.message);
  }
}

function beijingNowParts(now = new Date()) {
  const shifted = new Date(now.getTime() + 8 * 3600 * 1000);
  return {
    weekday: shifted.getUTCDay(),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

/** 开奖日 21:10–21:40 提高刷新频率。 */
function ttlFor(now = new Date()) {
  const { weekday, minutes } = beijingNowParts(now);
  const isDrawDay = weekday === 0 || weekday === 2 || weekday === 4;
  if (isDrawDay && minutes >= 21 * 60 + 10 && minutes <= 21 * 60 + 45) return DRAW_WINDOW_TTL_MS;
  return Number(process.env.DRAW_TTL_MS || OFFICIAL_TTL_MS);
}

function mergeDraws(existing, incoming) {
  const byIssue = new Map();
  for (const draw of [...incoming, ...existing]) {
    if (draw?.issue && !byIssue.has(draw.issue)) byIssue.set(draw.issue, draw);
  }
  return [...byIssue.values()].sort((a, b) => b.issue.localeCompare(a.issue));
}

async function fetchOfficial({ count = 30, issue = "" } = {}) {
  const url = buildOfficialUrl({ count, issue });
  const response = await fetch(url, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: {
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "zh-CN,zh;q=0.9",
      Referer: "https://www.cwl.gov.cn/",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    },
  });
  if (!response.ok) throw new Error(`官方接口 HTTP ${response.status}`);
  const payload = await response.json();
  const draws = normalizeOfficialResponse(payload);
  if (draws.length === 0) throw new Error("官方接口没有返回有效开奖数据");
  return draws;
}

async function refreshDraws({ count = 30, issue = "", force = false } = {}) {
  const now = Date.now();
  const hasIssue = issue && state.cache.draws.some((draw) => draw.issue === issue);
  const fresh = now - state.cache.fetchedAt < ttlFor();
  const enough = state.cache.draws.length >= Math.min(count, 30) || Boolean(issue);
  if (!force && fresh && enough && (!issue || hasIssue)) {
    return { source: state.cache.source, stale: false, warning: "" };
  }
  if (state.inflight) {
    try {
      await state.inflight;
    } catch {
      // 下面基于缓存结果决定是否报错。
    }
    if (Date.now() - state.cache.fetchedAt < ttlFor() && state.cache.draws.length >= Math.min(count, 30)) {
      return { source: state.cache.source, stale: false, warning: "" };
    }
  }
  const run = (async () => {
    const incoming = await fetchOfficial({ count, issue });
    state.cache = {
      fetchedAt: Date.now(),
      source: "official",
      draws: mergeDraws(state.cache.draws, incoming).slice(0, 100),
    };
    state.lastError = "";
    persistCache();
  })();
  state.inflight = run;
  try {
    await run;
    return { source: "official", stale: false, warning: "" };
  } catch (error) {
    state.lastError = error.message;
    console.error(`[official] 拉取开奖失败：${error.message}`);
    const staleDraws = state.cache.draws.length > 0 ? state.cache.draws : state.seed.draws;
    const hasUsable = staleDraws.some((draw) => !issue || draw.issue === issue);
    if (!hasUsable) throw error;
    return {
      source: state.cache.source === "official" ? "cache" : state.cache.source,
      stale: true,
      warning: "官方开奖接口暂时不可用，当前展示最近一次成功同步的数据。",
    };
  } finally {
    if (state.inflight === run) state.inflight = null;
  }
}

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.length,
    "Cache-Control": "no-store",
    ...securityHeaders(),
  });
  res.end(body);
}

function securityHeaders() {
  return {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(self), microphone=(), geolocation=()",
  };
}

async function handleApi(req, res, url) {
  if (url.pathname === "/api/health") {
    return sendJson(res, 200, {
      ok: true,
      service: "qiupiaojia",
      latestIssue: state.cache.draws[0]?.issue ?? null,
      cacheFetchedAt: state.cache.fetchedAt ? new Date(state.cache.fetchedAt).toISOString() : null,
      lastError: state.lastError || null,
      time: new Date().toISOString(),
    });
  }
  if (url.pathname === "/api/draws") {
    const issueParam = (url.searchParams.get("issue") || "").trim();
    if (issueParam && !/^20\d{5}$/.test(issueParam)) {
      return sendJson(res, 400, { error: "期号应为 7 位数字" });
    }
    const count = Math.max(1, Math.min(100, Number.parseInt(url.searchParams.get("count") || "30", 10) || 30));
    const force = url.searchParams.get("refresh") === "1";
    try {
      const meta = await refreshDraws({ count, issue: issueParam, force });
      let draws = issueParam
        ? state.cache.draws.filter((draw) => draw.issue === issueParam)
        : state.cache.draws.slice(0, count);
      if (draws.length === 0) {
        return sendJson(res, 404, { error: "暂未找到该期开奖结果", issue: issueParam });
      }
      return sendJson(res, 200, {
        ...meta,
        fetchedAt: new Date(state.cache.fetchedAt).toISOString(),
        requestedAt: new Date().toISOString(),
        draws,
        prizeAmounts: getPrizeAmounts(draws[0]),
      });
    } catch (error) {
      return sendJson(res, 502, {
        error: "暂时无法连接开奖数据源，请稍后再试",
        detail: error.message,
      });
    }
  }
  return sendJson(res, 404, { error: "接口不存在" });
}

function serviceWorkerOrStaticPath(pathname) {
  let relative = decodeURIComponent(pathname);
  if (relative === "/") relative = "/index.html";
  const normalized = normalize(relative).replace(/^(\.\.[/\\])+/, "");
  const filePath = resolve(DIST, "." + sep + normalized.replace(/^[/\\]+/, ""));
  if (filePath !== DIST && !filePath.startsWith(DIST + sep)) return null;
  return filePath;
}

function serveStatic(req, res, url) {
  if (!existsSync(DIST)) {
    const body = "前端尚未构建，请先运行 npm run build，再执行 npm start。";
    res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8", ...securityHeaders() });
    return res.end(body);
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD", ...securityHeaders() });
    return res.end();
  }
  let filePath;
  try {
    filePath = serviceWorkerOrStaticPath(url.pathname);
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Bad request");
  }
  if (!filePath) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Forbidden");
  }
  let target = filePath;
  if (!existsSync(target) || statSync(target).isDirectory()) {
    if (extname(url.pathname)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", ...securityHeaders() });
      return res.end("Not found");
    }
    target = join(DIST, "index.html");
    if (!existsSync(target)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Not found");
    }
  }
  let info;
  try {
    info = statSync(target);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Not found");
  }
  const ext = extname(target).toLowerCase();
  const isShell = ext === ".html" || target.endsWith("sw.js") || target.endsWith("manifest.webmanifest");
  const isImmutableAsset = url.pathname.startsWith("/assets/");
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Content-Length": info.size,
    "Cache-Control": isShell
      ? "no-cache"
      : isImmutableAsset
        ? "public, max-age=31536000, immutable"
        : "public, max-age=86400",
    ...securityHeaders(),
  });
  if (req.method === "HEAD") return res.end();
  const stream = createReadStream(target);
  stream.on("error", () => {
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain" });
    res.end();
  });
  stream.pipe(res);
}

loadData();

export function createAppServer() {
  return http.createServer(async (req, res) => {
    const started = Date.now();
    let url;
    try {
      url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    } catch {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Bad request");
    }
    try {
      if (url.pathname.startsWith("/api/")) {
        await handleApi(req, res, url);
      } else {
        serveStatic(req, res, url);
      }
    } catch (error) {
      console.error("[server] 未处理异常：", error);
      if (!res.headersSent) sendJson(res, 500, { error: "服务器内部错误" });
      else res.end();
    }
    if (process.env.LOG_REQUESTS === "1") {
      console.log(`${req.method} ${url.pathname}${url.search} ${res.statusCode} ${Date.now() - started}ms`);
    }
  });
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const server = createAppServer();
  server.listen(PORT, HOST, () => {
    console.log(`6+1 已启动：http://${HOST === "0.0.0.0" ? "127.0.0.1" : HOST}:${PORT}`);
    console.log(`开奖接口：/api/draws；健康检查：/api/health`);
  });
  const shutdown = () => server.close(() => process.exit(0));
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
