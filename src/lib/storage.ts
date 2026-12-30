import { cleanLine, validateTicket } from "../../shared/lottery.mjs";
import type { AppState, Ticket, TicketLine } from "../types";

const DB_NAME = "qiupiaojia";
const DB_VERSION = 1;
const STORE_NAME = "kv";
const STATE_KEY = "app-state";
const FALLBACK_KEY = "qiupiaojia.state.v1";
const BASE_MULTIPLIER = 1;

let dbPromise: Promise<IDBDatabase | null> | null = null;

export function createId(prefix: string): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      return `${prefix}_${crypto.randomUUID()}`;
    }
  } catch {
    // 某些非安全上下文不支持 randomUUID，走降级。
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function emptyState(): AppState {
  return { version: 1, tickets: [], settings: { notifyOnWin: true } };
}

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") {
        resolve(null);
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).get(key);
      request.onsuccess = () => resolve((request.result as T | undefined) ?? null);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key: string, value: unknown): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

/** 清洗一行号码，使外部导入的数据也满足范围、去重与排序约束。 */
export function normalizeTicketLine(raw: unknown, id?: string): TicketLine | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Partial<TicketLine>;
  if (!Array.isArray(source.reds) || !Array.isArray(source.blues)) return null;
  if (source.reds.length > 20 || source.blues.length > 16) return null;
  if (source.reds.some((n) => !Number.isInteger(n)) || source.blues.some((n) => !Number.isInteger(n))) return null;
  const cleaned = cleanLine({ reds: source.reds, blues: source.blues }) as { reds: number[]; blues: number[] };
  const candidate: TicketLine = { id: id ?? (typeof source.id === "string" ? source.id : createId("line")), ...cleaned };
  const onlyCheck = { issue: "2026001", multiplier: 1, lines: [candidate] };
  if (validateTicket(onlyCheck).length > 0) return null;
  return candidate;
}

/** 把任意来源的单张票据规范化；不合法返回 null。 */
export function normalizeTicket(raw: unknown): Ticket | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Partial<Ticket>;
  if (!Array.isArray(source.lines) || source.lines.length === 0 || source.lines.length > 60) return null;
  const lines: TicketLine[] = [];
  for (const item of source.lines) {
    const line = normalizeTicketLine(item);
    if (!line) return null;
    lines.push(line);
  }
  let multiplier = Number(source.multiplier);
  if (!Number.isInteger(multiplier) || multiplier < 1 || multiplier > 99) multiplier = BASE_MULTIPLIER;
  const candidate: Ticket = {
    id: typeof source.id === "string" && source.id.length > 0 && source.id.length < 100 ? source.id : createId("ticket"),
    issue: typeof source.issue === "string" ? source.issue : "",
    multiplier,
    lines,
    source: source.source === "manual" ? "manual" : "scan",
    createdAt:
      typeof source.createdAt === "string" && !Number.isNaN(Date.parse(source.createdAt))
        ? source.createdAt
        : new Date().toISOString(),
  };
  if (typeof source.photoThumb === "string" && source.photoThumb.startsWith("data:image/") && source.photoThumb.length < 2_500_000) {
    candidate.photoThumb = source.photoThumb;
  }
  if (typeof source.claimedAt === "string" && !Number.isNaN(Date.parse(source.claimedAt))) {
    candidate.claimedAt = source.claimedAt;
  }
  if (validateTicket(candidate).length > 0) return null;
  return candidate;
}

/** 容错读取本地状态：损坏的票据被跳过，不让一条坏记录阻塞整个票夹。 */
export function sanitizeState(raw: unknown): AppState {
  const base = emptyState();
  if (!raw || typeof raw !== "object") return base;
  const source = raw as Partial<AppState> & Record<string, unknown>;
  const tickets: Ticket[] = [];
  const seenIds = new Set<string>();
  const rawTickets = Array.isArray(source.tickets) ? source.tickets : [];
  for (const item of rawTickets) {
    const ticket = normalizeTicket(item);
    if (!ticket || seenIds.has(ticket.id)) continue;
    seenIds.add(ticket.id);
    tickets.push(ticket);
  }
  tickets.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const notifyOnWin =
    source.settings && typeof source.settings === "object" && typeof source.settings.notifyOnWin === "boolean"
      ? source.settings.notifyOnWin
      : true;
  return { version: 1, tickets, settings: { notifyOnWin } };
}

export async function loadAppState(): Promise<AppState> {
  const fromDb = await idbGet<unknown>(STATE_KEY);
  if (fromDb) return sanitizeState(fromDb);
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (raw) return sanitizeState(JSON.parse(raw));
  } catch {
    // 忽略损坏的备份
  }
  return emptyState();
}

export async function saveAppState(state: AppState): Promise<void> {
  const ok = await idbSet(STATE_KEY, state);
  if (!ok) {
    try {
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(state));
    } catch {
      // 存储已满或被禁用时，界面仍可使用，但会丢失持久化；由上层提示。
    }
  }
}

/** 把内部状态转换为带格式标识的备份文本。 */
export function buildBackup(state: AppState): string {
  return JSON.stringify(
    {
      format: "qiupiaojia-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      tickets: state.tickets,
      settings: state.settings,
    },
    null,
    2,
  );
}

export interface ImportResult {
  tickets: Ticket[];
  settings: AppState["settings"];
  total: number;
  skipped: number;
}

/** 解析备份文件；兼容只有 tickets 数组或直接是数组的旧格式。 */
export function parseBackup(text: string): ImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("备份文件不是有效的 JSON");
  }
  let rawTickets: unknown[] = [];
  let rawSettings: unknown = undefined;
  if (Array.isArray(parsed)) {
    rawTickets = parsed;
  } else if (parsed && typeof parsed === "object") {
    const object = parsed as { tickets?: unknown; settings?: unknown; format?: unknown };
    if (object.format && object.format !== "qiupiaojia-backup") {
      throw new Error("这不是 6+1 的备份文件");
    }
    if (!Array.isArray(object.tickets)) throw new Error("备份文件里没有票据列表");
    rawTickets = object.tickets;
    rawSettings = object.settings;
  } else {
    throw new Error("备份文件格式无法识别");
  }
  if (rawTickets.length > 5000) throw new Error("备份中的票据数量过多");
  const tickets: Ticket[] = [];
  const seen = new Set<string>();
  for (const item of rawTickets) {
    const ticket = normalizeTicket(item);
    if (!ticket || seen.has(ticket.id)) continue;
    seen.add(ticket.id);
    tickets.push(ticket);
  }
  tickets.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const notifyOnWin =
    rawSettings && typeof rawSettings === "object" && typeof (rawSettings as { notifyOnWin?: unknown }).notifyOnWin === "boolean"
      ? Boolean((rawSettings as { notifyOnWin: boolean }).notifyOnWin)
      : true;
  return {
    tickets,
    settings: { notifyOnWin },
    total: rawTickets.length,
    skipped: rawTickets.length - tickets.length,
  };
}

/** 用一组规范化的行组装要保存的新票据。 */
export function createTicket(input: {
  issue: string;
  multiplier: number;
  lines: TicketLine[];
  source: "scan" | "manual";
  photoThumb?: string;
}): Ticket {
  const ticket: Ticket = {
    id: createId("ticket"),
    issue: input.issue,
    multiplier: input.multiplier,
    lines: input.lines.map((line) => ({ ...line })),
    source: input.source,
    createdAt: new Date().toISOString(),
  };
  if (input.photoThumb) ticket.photoThumb = input.photoThumb;
  return ticket;
}

export { isStringArray };
