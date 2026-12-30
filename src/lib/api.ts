import { Capacitor, CapacitorHttp } from "@capacitor/core";
import {
  buildOfficialUrl,
  getPrizeAmounts,
  normalizeOfficialResponse,
} from "../../shared/draws.mjs";
import type { Draw, DrawsMeta, DrawsPayload } from "../types";
import { fetchHarmonyDraws, installHarmonyBridge, isHarmonyShell } from "./harmony";

const WEB_TIMEOUT_MS = 12_000;

if (isHarmonyShell()) installHarmonyBridge();

interface SeedFile {
  source: string;
  fetchedAt: string;
  draws: Draw[];
}

function toUrl(relative: string): string {
  return new URL(relative, document.baseURI).toString();
}

async function fetchJsonWithTimeout(url: string, timeoutMs = WEB_TIMEOUT_MS): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      let detail = "";
      try {
        const body = (await response.json()) as { error?: string };
        detail = body.error ?? "";
      } catch {
        // ignore
      }
      throw new Error(detail || `网络请求失败（HTTP ${response.status}）`);
    }
    return (await response.json()) as unknown;
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchBundledSeed(): Promise<DrawsPayload> {
  const payload = (await fetchJsonWithTimeout(toUrl("draws-seed.json"))) as SeedFile;
  if (!Array.isArray(payload.draws) || payload.draws.length === 0) {
    throw new Error("内置开奖快照不可用");
  }
  return {
    draws: payload.draws,
    meta: {
      source: "seed",
      stale: true,
      warning: "当前展示随包开奖快照；联网后会自动同步官方结果。",
      fetchedAt: payload.fetchedAt,
    },
  };
}

async function fetchFromOfficialOnDevice(options: { count: number; issue: string }): Promise<DrawsPayload> {
  const url = buildOfficialUrl(options);
  const response = await CapacitorHttp.get({
    url,
    headers: {
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "zh-CN,zh;q=0.9",
      Referer: "https://www.cwl.gov.cn/",
      "User-Agent":
        "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    },
    connectTimeout: 12_000,
    readTimeout: 12_000,
  });
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`官方开奖接口 HTTP ${response.status}`);
  }
  let payload: unknown = response.data;
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch {
      throw new Error("官方开奖接口返回格式异常");
    }
  }
  const draws = normalizeOfficialResponse(payload) as Draw[];
  if (draws.length === 0) throw new Error("官方开奖接口暂未返回有效数据");
  return {
    draws,
    meta: {
      source: "official",
      stale: false,
      warning: "",
      fetchedAt: new Date().toISOString(),
    },
  };
}

/**
 * 取开奖数据：
 *  - 浏览器/PWA：请求同源 /api/draws（由 Node 服务代理并缓存官方接口）；
 *  - Android/iOS 原生壳：通过 CapacitorHttp 直接访问官方接口，无需部署后端；
 *  - 两者失败时回退到随包快照，确保离线也能展示历史并核对旧票。
 */
export async function fetchDraws(options: {
  count?: number;
  issue?: string;
  force?: boolean;
} = {}): Promise<DrawsPayload> {
  const count = options.count ?? 30;
  const issue = options.issue ?? "";
  const native = Capacitor.isNativePlatform();
  try {
    if (isHarmonyShell()) {
      // 鸿蒙 HAP 的 ArkWeb 容器：等待原生层注入的官方开奖数据。
      return await fetchHarmonyDraws({ count, issue });
    }
    if (native) {
      return await fetchFromOfficialOnDevice({ count, issue });
    }
    const url = new URL("api/draws", document.baseURI);
    url.searchParams.set("count", String(count));
    if (issue) url.searchParams.set("issue", issue);
    if (options.force) url.searchParams.set("refresh", "1");
    const payload = (await fetchJsonWithTimeout(url.toString())) as {
      draws: Draw[];
      source: string;
      stale: boolean;
      warning?: string;
      fetchedAt: string;
      requestedAt?: string;
    };
    const meta: DrawsMeta = {
      source: payload.source,
      stale: Boolean(payload.stale),
      warning: payload.warning ?? "",
      fetchedAt: payload.fetchedAt,
      requestedAt: payload.requestedAt,
    };
    return { draws: payload.draws, meta };
  } catch (error) {
    console.warn("[draws] 在线数据获取失败，尝试随包快照：", error);
    try {
      const seed = await fetchBundledSeed();
      return {
        draws: issue ? seed.draws.filter((draw) => draw.issue === issue) : seed.draws.slice(0, count),
        meta: {
          ...seed.meta,
          warning: `${seed.meta.warning}${issue && seed.draws.every((draw) => draw.issue !== issue) ? "快照中暂无这一期。" : ""}`,
        },
      };
    } catch {
      throw error instanceof Error ? error : new Error("开奖数据暂时不可用");
    }
  }
}

export function prizeAmountsForDraw(draw: Draw | null | undefined): Record<number, number> {
  if (!draw) return getPrizeAmounts(null) as Record<number, number>;
  return getPrizeAmounts(draw) as Record<number, number>;
}

export function onlineSourceLabel(meta: DrawsMeta | null): string {
  if (!meta) return "等待同步";
  if (meta.source === "official") return "官方数据 · 已同步";
  if (meta.source === "cache") return meta.stale ? "最近缓存 · 自动重试中" : "最近缓存";
  return meta.stale ? "离线快照" : "随包数据";
}
