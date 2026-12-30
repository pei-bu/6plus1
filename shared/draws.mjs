/**
 * 双色球开奖数据的清洗、校验与奖金表。
 * 不依赖浏览器或 Node 专有 API，前端、服务端与测试共用。
 */

export const OFFICIAL_API =
  "https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice";

export const TIER_NAMES = Object.freeze({
  1: "一等奖",
  2: "二等奖",
  3: "三等奖",
  4: "四等奖",
  5: "五等奖",
  6: "六等奖",
});

/** 固定奖级单注奖金（元）；一、二等奖为浮动奖金，以当期官方公告为准。 */
export const FIXED_PRIZE_AMOUNTS = Object.freeze({
  1: 0,
  2: 0,
  3: 3000,
  4: 200,
  5: 10,
  6: 5,
});

function toSafeInt(value, fallback = 0) {
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[,，\s元]/g, "");
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** 解析官方接口中的 "05,07,15,18,27,32" 或 "05 07 15 18 27 32"。 */
export function parseBallList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => toSafeInt(item, -1));
  }
  if (typeof value !== "string") return [];
  return value
    .split(/[,\s，、+]+/)
    .filter(Boolean)
    .map((item) => toSafeInt(item, -1));
}

export function isSevenDigitIssue(value) {
  return typeof value === "string" && /^20\d{5}$/.test(value);
}

/**
 * 把中国福彩网返回的单条记录转换为应用内部统一格式。
 * 遇到结构异常时返回 null，由上层跳过，不让一条坏数据拖垮整批开奖。
 */
export function normalizeOfficialDraw(raw) {
  if (!raw || typeof raw !== "object") return null;
  const issue = String(raw.code ?? raw.issue ?? "").trim();
  if (!isSevenDigitIssue(issue)) return null;

  const reds = parseBallList(raw.red ?? raw.reds);
  const blueValue = raw.blue ?? raw.blueBall ?? (Array.isArray(raw.blues) ? raw.blues[0] : undefined);
  const blue = toSafeInt(blueValue, -1);
  if (
    reds.length !== 6 ||
    new Set(reds).size !== 6 ||
    reds.some((n) => n < 1 || n > 33) ||
    blue < 1 ||
    blue > 16
  ) {
    return null;
  }

  const rawDate = String(raw.date ?? raw.drawDate ?? "");
  const dateMatch = rawDate.match(/\d{4}-\d{2}-\d{2}/);
  if (!dateMatch) return null;

  const prizeLevels = [];
  if (Array.isArray(raw.prizegrades ?? raw.prizeLevels)) {
    for (const item of raw.prizegrades ?? raw.prizeLevels) {
      const tier = toSafeInt(item.type ?? item.tier, 0);
      if (tier < 1 || tier > 6) continue;
      const amount = toSafeInt(item.typemoney ?? item.amount, 0);
      const winners = toSafeInt(item.typenum ?? item.count, 0);
      prizeLevels.push({ tier, name: TIER_NAMES[tier], winners, amount });
    }
  }
  prizeLevels.sort((a, b) => a.tier - b.tier);

  return {
    issue,
    drawDate: dateMatch[0],
    reds: [...reds].sort((a, b) => a - b),
    blue,
    sales: toSafeInt(raw.sales, 0),
    pool: toSafeInt(raw.poolmoney ?? raw.pool, 0),
    prizeLevels,
    content: typeof raw.content === "string" ? raw.content : "",
    detailsLink:
      typeof raw.detailsLink === "string"
        ? raw.detailsLink.startsWith("http")
          ? raw.detailsLink
          : `https://www.cwl.gov.cn${raw.detailsLink}`
        : "",
  };
}

/** 处理官方接口的 { state, result } 外壳；state 非 0 视为失败。 */
export function normalizeOfficialResponse(payload) {
  if (!payload || typeof payload !== "object") {
    throw new Error("开奖数据格式异常");
  }
  if (payload.state !== undefined && Number(payload.state) !== 0) {
    throw new Error(payload.message || "开奖数据源返回错误");
  }
  const list = Array.isArray(payload.result) ? payload.result : [];
  return list
    .map(normalizeOfficialDraw)
    .filter(Boolean)
    .sort((a, b) => b.issue.localeCompare(a.issue));
}

/** 从开奖记录提取 1–6 等奖的单注奖金。 */
export function getPrizeAmounts(draw) {
  const amounts = { ...FIXED_PRIZE_AMOUNTS };
  if (draw && Array.isArray(draw.prizeLevels)) {
    for (const level of draw.prizeLevels) {
      if (level.tier >= 1 && level.tier <= 6 && level.amount > 0) {
        amounts[level.tier] = level.amount;
      }
    }
  }
  return amounts;
}

/** 官方接口地址（服务端使用）。 */
export function buildOfficialUrl({ count = 30, issue = "" } = {}) {
  const url = new URL(OFFICIAL_API);
  url.searchParams.set("name", "ssq");
  if (issue) {
    url.searchParams.set("issue", issue);
    url.searchParams.set("issueCount", "1");
  } else {
    url.searchParams.set("issueCount", String(Math.max(1, Math.min(100, count))));
  }
  return url.toString();
}
