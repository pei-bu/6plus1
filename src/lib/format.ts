import { getBeijingParts, getCountdown, getIssueByNumber } from "../../shared/schedule.mjs";

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function money(amount: number): string {
  const rounded = Math.round(amount || 0);
  return `¥${rounded.toLocaleString("zh-CN")}`;
}

export function compactMoney(amount: number): string {
  const value = Number(amount) || 0;
  if (value >= 100_000_000) return `${(value / 100_000_000).toFixed(2)} 亿`;
  if (value >= 10_000) return `${(value / 10_000).toFixed(1)} 万`;
  return value.toLocaleString("zh-CN");
}

export function yuan(amount: number): string {
  return `${Math.round(Number(amount) || 0).toLocaleString("zh-CN")} 元`;
}

/** 把 YYYY-MM-DD 转为“12月31日 周四”。不依赖设备时区。 */
export function formatDateLabel(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey || "");
  if (!match) return "";
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${month}月${day}日 ${weekday}`;
}

export function formatYearDate(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey || "");
  if (!match) return dateKey || "";
  return `${match[1]}年${Number(match[2])}月${Number(match[3])}日`;
}

export function drawDateForIssue(issue: string): string | null {
  try {
    const entry = getIssueByNumber(issue);
    return entry?.drawDate ?? null;
  } catch {
    return null;
  }
}

export function issueDateText(issue: string): string {
  const date = drawDateForIssue(issue);
  if (date) return `${formatDateLabel(date)} 21:15 开奖`;
  return "开奖日期以官方公告为准";
}

/** 北京时间的 ISO 时间串 → “2026-12-30 14:20”。 */
export function formatBeijingDateTime(iso: string): string {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "";
  const parts = getBeijingParts(time) as { year: number; month: number; day: number; hour: number; minute: number };
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)} ${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

export function formatBeijingClock(iso: string): string {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "";
  const parts = getBeijingParts(time) as { hour: number; minute: number };
  return `${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalSeconds: number;
  expired: boolean;
}

export function countdownTo(targetMs: number, nowMs: number): CountdownParts {
  return getCountdown(targetMs, nowMs) as CountdownParts;
}

export function compactCountdown(targetMs: number, nowMs: number): string {
  const parts = countdownTo(targetMs, nowMs);
  if (parts.expired) return "已截止";
  if (parts.days > 0) return `${parts.days} 天 ${pad2(parts.hours)}:${pad2(parts.minutes)}:${pad2(parts.seconds)}`;
  return `${pad2(parts.hours)}:${pad2(parts.minutes)}:${pad2(parts.seconds)}`;
}

export function comparisonForIssue(issueA: string, issueB: string): number {
  if (issueA === issueB) return 0;
  return issueA > issueB ? 1 : -1;
}
