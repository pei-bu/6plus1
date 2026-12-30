/**
 * 鸿蒙 ArkWeb 原生壳的数据桥。
 *
 * HAP 容器在 WebView 加载完成后，用系统网络栈请求福彩官方接口，
 * 再调用 window.__qpjHarmonyResolve(官方响应文本) 把结果注入页面。
 * 这样原生壳无需部署后端，也能在不允许跨域 fetch 的 WebView 里拿到实时开奖。
 */
import { normalizeOfficialResponse } from "../../shared/draws.mjs";
import type { Draw, DrawsPayload } from "../types";

export const HARMONY_UA_TOKEN = "QiuPiaoJiaHarmony";

interface HarmonyState {
  raw: string | null;
  receivedAt: number;
  waiters: Array<{ resolve: () => void; reject: (error: Error) => void; timer: number }>;
  installed: boolean;
}

const harmonyState: HarmonyState = {
  raw: null,
  receivedAt: 0,
  waiters: [],
  installed: false,
};

declare global {
  interface Window {
    __qpjHarmonyResolve?: (officialResponse: unknown) => void;
    __qpjHarmonyPing?: () => string;
  }
}

export function isHarmonyShell(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent.includes(HARMONY_UA_TOKEN);
}

function parseHarmonyPayload(raw: unknown): { rawText: string; draws: Draw[] } {
  let payload: unknown = raw;
  let rawText = "";
  if (typeof raw === "string") {
    rawText = raw;
    payload = JSON.parse(raw);
  } else {
    rawText = JSON.stringify(raw);
  }
  const draws = normalizeOfficialResponse(payload) as Draw[];
  if (draws.length === 0) throw new Error("官方开奖响应里没有有效数据");
  return { rawText, draws };
}

export function installHarmonyBridge(): void {
  if (harmonyState.installed || typeof window === "undefined") return;
  harmonyState.installed = true;
  window.__qpjHarmonyResolve = (officialResponse: unknown) => {
    try {
      const { rawText, draws } = parseHarmonyPayload(officialResponse);
      if (draws.length === 0) return;
      harmonyState.raw = rawText;
      harmonyState.receivedAt = Date.now();
      const waiters = harmonyState.waiters.splice(0);
      for (const waiter of waiters) {
        window.clearTimeout(waiter.timer);
        waiter.resolve();
      }
    } catch (error) {
      console.warn("[harmony] 无法解析原生层注入的开奖数据", error);
    }
  };
  window.__qpjHarmonyPing = () => `qiupiaojia-harmony:${harmonyState.receivedAt}`;
}

function buildPayload(draws: Draw[], state: HarmonyState, count: number, issue: string): DrawsPayload {
  const filtered = issue ? draws.filter((draw) => draw.issue === issue) : draws.slice(0, count);
  if (filtered.length === 0) {
    throw new Error(issue ? "暂未找到该期开奖结果" : "暂时没有可用的开奖数据");
  }
  return {
    draws: filtered,
    meta: {
      source: "official",
      stale: false,
      warning: "",
      fetchedAt: new Date(state.receivedAt || Date.now()).toISOString(),
    },
  };
}

/**
 * 等待原生层注入官方开奖结果。首次进入页面时最多等 8 秒；
 * 一旦注入过，后续轮询直接使用这份由原生层定时刷新的官方缓存。
 */
export async function fetchHarmonyDraws(options: { count: number; issue: string }): Promise<DrawsPayload> {
  installHarmonyBridge();
  if (harmonyState.raw) {
    const parsed = parseHarmonyPayload(harmonyState.raw);
    return buildPayload(parsed.draws, harmonyState, options.count, options.issue);
  }
  await new Promise<void>((resolve, reject) => {
    const waiter = {
      resolve,
      reject,
      timer: window.setTimeout(() => {
        const index = harmonyState.waiters.indexOf(waiter);
        if (index >= 0) harmonyState.waiters.splice(index, 1);
        reject(new Error("鸿蒙原生层尚未返回开奖数据"));
      }, 8000),
    };
    harmonyState.waiters.push(waiter);
  });
  if (!harmonyState.raw) throw new Error("鸿蒙原生层尚未返回开奖数据");
  const parsed = parseHarmonyPayload(harmonyState.raw);
  return buildPayload(parsed.draws, harmonyState, options.count, options.issue);
}
