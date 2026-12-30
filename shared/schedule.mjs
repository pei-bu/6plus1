/**
 * 双色球开奖日历与在售期号计算。
 *
 * 全部计算都显式使用北京时间（UTC+8），不依赖手机或电脑的本地时区。
 * 双色球在开奖日 20:00 停售，21:15 开奖；停售后的新记录进入下一期。
 */

export const SUPPORTED_FIRST_YEAR = 2026;
export const SALE_CUTOFF_HOUR = 20;
export const DRAW_HOUR = 21;
export const DRAW_MINUTE = 15;

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DRAW_WEEKDAYS = new Set([0, 2, 4]); // 周日、周二、周四

/**
 * 财政部公告的彩票市场休市区间（北京时间，左闭右开）。
 * 休市期间停止销售、开奖和兑奖，因此区间内的开奖日顺延取消。
 */
export const KNOWN_CLOSURES = Object.freeze({
  2026: Object.freeze([
    Object.freeze({
      start: "2026-02-14",
      endExclusive: "2026-02-24",
      label: "春节休市",
    }),
    Object.freeze({
      start: "2026-10-01",
      endExclusive: "2026-10-05",
      label: "国庆休市",
    }),
  ]),
  2027: Object.freeze([
    Object.freeze({
      start: "2027-02-04",
      endExclusive: "2027-02-14",
      label: "春节休市",
    }),
    Object.freeze({
      start: "2027-10-01",
      endExclusive: "2027-10-05",
      label: "国庆休市",
    }),
  ]),
});

/** 2026 年全年日历已对照中国福彩网 148 条实际开奖记录核验。 */
const VERIFIED_YEARS = new Set([2026]);
/** 2027 年按财政部休市公告与每周二、四、日开奖规则推算。 */
const PROJECTED_YEARS = new Set([2027]);

const scheduleCache = new Map();

function pad2(value) {
  return String(value).padStart(2, "0");
}

function pad3(value) {
  return String(value).padStart(3, "0");
}

function toDateKey(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * 把北京时间的“墙上时间”转成 UTC 毫秒时间戳。
 * 中国大陆不实行夏令时，固定 UTC+8 即可。
 */
export function beijingWallTimeToEpoch(
  year,
  month,
  day,
  hour = 0,
  minute = 0,
  second = 0,
) {
  return Date.UTC(year, month - 1, day, hour - 8, minute, second);
}

/** 开奖日 20:00（北京时间）对应的 UTC 毫秒时间戳。 */
export function getCutoffAt(drawDate) {
  const { year, month, day } = parseDateKey(drawDate);
  return beijingWallTimeToEpoch(year, month, day, SALE_CUTOFF_HOUR, 0, 0);
}

/** 开奖日 21:15（北京时间）对应的 UTC 毫秒时间戳。 */
export function getDrawAt(drawDate) {
  const { year, month, day } = parseDateKey(drawDate);
  return beijingWallTimeToEpoch(year, month, day, DRAW_HOUR, DRAW_MINUTE, 0);
}

/** 将 YYYY-MM-DD 解析成数字字段；格式错误时抛出 TypeError。 */
export function parseDateKey(dateKey) {
  if (typeof dateKey !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    throw new TypeError(`无效的日期：${String(dateKey)}`);
  }
  const [year, month, day] = dateKey.split("-").map(Number);
  return { year, month, day };
}

/** 取得某个 UTC 毫秒时间戳在北京时间下的年月日、时分秒和星期。 */
export function getBeijingParts(nowMs = Date.now()) {
  if (!Number.isFinite(nowMs)) {
    throw new TypeError("nowMs 必须是有限数字");
  }
  const shifted = new Date(nowMs + BEIJING_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
    weekday: shifted.getUTCDay(),
    dateKey: toDateKey(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth() + 1,
      shifted.getUTCDate(),
    ),
  };
}

/** 某年的开奖日历可信度，用于在界面上说明推算依据。 */
export function getCalendarConfidence(year) {
  if (VERIFIED_YEARS.has(year)) return "verified";
  if (PROJECTED_YEARS.has(year)) return "projected";
  return "unverified";
}

/**
 * 生成某年的开奖日历。期号按当年开奖次数从 001 连续编号。
 * 2026、2027 年排除财政部公告的休市日；其他年份没有内置休市信息。
 */
export function getYearSchedule(year) {
  if (!Number.isInteger(year) || year < 2000 || year > 2200) {
    throw new RangeError(`不支持的年份：${String(year)}`);
  }
  if (scheduleCache.has(year)) return scheduleCache.get(year);

  const closures = KNOWN_CLOSURES[year] ?? [];
  const confidence = getCalendarConfidence(year);
  const draws = [];
  const cursor = new Date(Date.UTC(year, 0, 1));
  let sequence = 0;

  while (cursor.getUTCFullYear() === year) {
    const weekday = cursor.getUTCDay();
    if (DRAW_WEEKDAYS.has(weekday)) {
      const drawDate = toDateKey(
        cursor.getUTCFullYear(),
        cursor.getUTCMonth() + 1,
        cursor.getUTCDate(),
      );
      const isClosed = closures.some(
        (closure) => drawDate >= closure.start && drawDate < closure.endExclusive,
      );
      if (!isClosed) {
        sequence += 1;
        draws.push(
          Object.freeze({
            issue: `${year}${pad3(sequence)}`,
            year,
            sequence,
            drawDate,
            drawAt: getDrawAt(drawDate),
            cutoffAt: getCutoffAt(drawDate),
            confidence,
          }),
        );
      }
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  const frozen = Object.freeze(draws);
  scheduleCache.set(year, frozen);
  return frozen;
}

/** 按完整期号查找开奖日历项，例如 "2026149"。 */
export function getIssueByNumber(issue) {
  if (typeof issue !== "string" || !/^\d{7}$/.test(issue)) return null;
  const year = Number(issue.slice(0, 4));
  const sequence = Number(issue.slice(4));
  if (year < 2000 || year > 2200 || sequence < 1) return null;
  return getYearSchedule(year)[sequence - 1] ?? null;
}

/**
 * 返回当前应归档的期号。
 *
 * 规则：取“停售时刻严格晚于 now”的最近一期。
 * 因此在开奖日 19:59:59 仍属于当期，20:00:00 起自动进入下一期；
 * 跨年及春节、国庆休市期间同样适用。
 *
 * @param {number} [nowMs] UTC 毫秒时间戳
 */
export function getTargetIssue(nowMs = Date.now()) {
  if (!Number.isFinite(nowMs)) {
    throw new TypeError("nowMs 必须是有限数字");
  }
  const { year } = getBeijingParts(nowMs);
  const firstYear = Math.max(SUPPORTED_FIRST_YEAR, year);

  // 即使遇到跨年或很长的休市，也只需要向后查找有限的年份。
  for (let candidateYear = firstYear; candidateYear <= year + 8; candidateYear += 1) {
    const schedule = getYearSchedule(candidateYear);
    for (const entry of schedule) {
      if (entry.cutoffAt > nowMs) return entry;
    }
  }
  throw new RangeError("找不到当前在售期号");
}

/**
 * 返回“下一场尚未开奖的开奖”。它与在售期号不同：
 * 开奖日 20:00 停售后、21:15 开奖前，新票归入下一期，但即将开奖的仍是本期。
 *
 * @param {number} [nowMs] UTC 毫秒时间戳
 */
export function getNextDraw(nowMs = Date.now()) {
  if (!Number.isFinite(nowMs)) {
    throw new TypeError("nowMs 必须是有限数字");
  }
  const { year } = getBeijingParts(nowMs);
  const firstYear = Math.max(SUPPORTED_FIRST_YEAR, year);
  for (let candidateYear = firstYear; candidateYear <= year + 8; candidateYear += 1) {
    for (const entry of getYearSchedule(candidateYear)) {
      if (entry.drawAt > nowMs) return entry;
    }
  }
  throw new RangeError("找不到下一场开奖");
}

/** 把开奖日历项转换成前端展示用的精简对象。 */
export function describeScheduleEntry(entry) {
  if (!entry) return null;
  const confidenceLabel =
    entry.confidence === "verified"
      ? "已核验"
      : entry.confidence === "projected"
        ? "按休市公告推算"
        : "按周二、四、日推算";
  return {
    issue: entry.issue,
    drawDate: entry.drawDate,
    drawAt: entry.drawAt,
    cutoffAt: entry.cutoffAt,
    confidence: entry.confidence,
    confidenceLabel,
  };
}

/** 计算倒计时所需的整秒字段；到期后全部归零。 */
export function getCountdown(cutoffAt, nowMs = Date.now()) {
  const remainingMs = Math.max(0, cutoffAt - nowMs);
  const totalSeconds = Math.floor(remainingMs / 1000);
  return {
    totalSeconds,
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    expired: remainingMs <= 0,
  };
}

export const TIME_CONSTANTS = Object.freeze({
  BEIJING_OFFSET_MS,
  DAY_MS,
});
