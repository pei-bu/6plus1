/**
 * 双色球投注校验、注数/金额计算与中奖核算。
 *
 * 支持：
 *  - 单式：6 红 + 1 蓝；
 *  - 复式：6–20 红 + 1–16 蓝（对每一种单注组合逐一等价核算）；
 *  - 整票倍数：1–99 倍。
 *
 * 奖金规则：一、二等奖为浮动奖金（取当期官方公告单注奖金），
 * 三至六等奖单注固定为 3000 / 200 / 10 / 5 元。
 */

export const RED_MIN = 1;
export const RED_MAX = 33;
export const BLUE_MIN = 1;
export const BLUE_MAX = 16;
export const MIN_REDS = 6;
export const MAX_REDS = 20;
export const MAX_BLUES = 16;
export const MAX_MULTIPLIER = 99;
export const TICKET_PRICE = 2;

export const TIER_META = Object.freeze({
  1: { name: "一等奖", rule: "6 红 + 1 蓝", floating: true },
  2: { name: "二等奖", rule: "6 红 + 0 蓝", floating: true },
  3: { name: "三等奖", rule: "5 红 + 1 蓝", floating: false },
  4: { name: "四等奖", rule: "5 红 + 0 蓝 / 4 红 + 1 蓝", floating: false },
  5: { name: "五等奖", rule: "4 红 + 0 蓝 / 3 红 + 1 蓝", floating: false },
  6: { name: "六等奖", rule: "2 红 + 1 蓝 / 1 红 + 1 蓝 / 0 红 + 1 蓝", floating: false },
});

export function combinations(n, k) {
  if (!Number.isInteger(n) || !Number.isInteger(k) || k < 0 || n < 0 || k > n) return 0;
  const kk = Math.min(k, n - k);
  let result = 1;
  for (let i = 1; i <= kk; i += 1) {
    result = (result * (n - kk + i)) / i;
  }
  return Math.round(result);
}

/** 返回某组“命中红球数 + 蓝球是否命中”对应的奖级，未中奖返回 0。 */
export function tierFor(hitReds, blueHit) {
  if (hitReds === 6 && blueHit) return 1;
  if (hitReds === 6) return 2;
  if (hitReds === 5 && blueHit) return 3;
  if ((hitReds === 5 && !blueHit) || (hitReds === 4 && blueHit)) return 4;
  if ((hitReds === 4 && !blueHit) || (hitReds === 3 && blueHit)) return 5;
  if (hitReds <= 2 && blueHit) return 6;
  return 0;
}

/**
 * 返回一注中与指定开奖号码相同的红球、蓝球，供界面逐球区分命中/未命中。
 * 没有开奖数据时返回 null，以便界面区分“待开奖”和“已开奖但一个都没对上”。
 */
export function matchedNumbersFor(line, draw) {
  if (!draw) return null;
  const lineReds = Array.isArray(line?.reds) ? line.reds : [];
  const lineBlues = Array.isArray(line?.blues) ? line.blues : [];
  const drawReds = new Set(Array.isArray(draw.reds) ? draw.reds : []);
  return {
    reds: lineReds.filter((number) => drawReds.has(number)),
    blues: lineBlues.filter((number) => number === draw.blue),
  };
}

/** 校验一注号码（单式或复式），返回错误列表，空数组表示合法。 */
export function validateLine(line) {
  const errors = [];
  if (!line || typeof line !== "object") return ["号码格式无效"];
  const { reds, blues } = line;
  if (!Array.isArray(reds) || !Array.isArray(blues)) return ["号码格式无效"];
  if (reds.some((n) => !Number.isInteger(n) || n < RED_MIN || n > RED_MAX)) {
    errors.push(`红球必须是 ${RED_MIN}–${RED_MAX} 的整数`);
  }
  if (blues.some((n) => !Number.isInteger(n) || n < BLUE_MIN || n > BLUE_MAX)) {
    errors.push(`蓝球必须是 ${BLUE_MIN}–${BLUE_MAX} 的整数`);
  }
  if (new Set(reds).size !== reds.length) errors.push("红球不能重复");
  if (new Set(blues).size !== blues.length) errors.push("蓝球不能重复");
  if (reds.length < MIN_REDS || reds.length > MAX_REDS) {
    errors.push(`红球需选 ${MIN_REDS}–${MAX_REDS} 个`);
  }
  if (blues.length < 1 || blues.length > MAX_BLUES) {
    errors.push(`蓝球需选 1–${MAX_BLUES} 个`);
  }
  return errors;
}

export function cleanLine(line) {
  return {
    reds: [...new Set(line.reds)].sort((a, b) => a - b),
    blues: [...new Set(line.blues)].sort((a, b) => a - b),
  };
}

/** 这一行是单式还是复式。 */
export function lineKind(line) {
  return line.reds.length === 6 && line.blues.length === 1 ? "single" : "multiple";
}

/** 一行号码包含的单注数量。 */
export function lineBetCount(line) {
  if (validateLine(line).length > 0) return 0;
  return combinations(line.reds.length, 6) * line.blues.length;
}

export function validateMultiplier(value) {
  return Number.isInteger(value) && value >= 1 && value <= MAX_MULTIPLIER;
}

/** 整票汇总：总注数、购彩金额、是否含复式。 */
export function ticketMetrics(ticket) {
  let baseBets = 0;
  let hasMultiple = false;
  const lines = Array.isArray(ticket?.lines) ? ticket.lines : [];
  for (const line of lines) {
    if (validateLine(line).length === 0) {
      baseBets += lineBetCount(line);
      if (lineKind(line) === "multiple") hasMultiple = true;
    }
  }
  const multiplier = validateMultiplier(ticket?.multiplier) ? ticket.multiplier : 1;
  const betCount = baseBets * multiplier;
  return {
    lineCount: lines.length,
    hasMultiple,
    baseBets,
    multiplier,
    betCount,
    cost: betCount * TICKET_PRICE,
  };
}

/**
 * 核算一行复式/单式号码在指定开奖下的各奖级中奖注数。
 * 返回值未乘整票倍数。
 */
export function evaluateLine(line, draw, prizeAmounts = {}) {
  const tiers = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  if (validateLine(line).length > 0 || !draw) {
    return { tiers, winningBets: 0, baseAmount: 0 };
  }
  const drawRedSet = new Set(draw.reds);
  const hitReds = line.reds.filter((n) => drawRedSet.has(n)).length;
  const missReds = line.reds.length - hitReds;
  const hitBlueChoices = line.blues.includes(draw.blue) ? 1 : 0;
  const missBlueChoices = line.blues.length - hitBlueChoices;

  for (let k = 0; k <= 6; k += 1) {
    const redWays = combinations(hitReds, k) * combinations(missReds, 6 - k);
    if (redWays === 0) continue;
    if (hitBlueChoices > 0) {
      const tier = tierFor(k, true);
      if (tier) tiers[tier] += redWays * hitBlueChoices;
    }
    if (missBlueChoices > 0) {
      const tier = tierFor(k, false);
      if (tier) tiers[tier] += redWays * missBlueChoices;
    }
  }

  let winningBets = 0;
  let baseAmount = 0;
  for (let tier = 1; tier <= 6; tier += 1) {
    if (tiers[tier] > 0) {
      winningBets += tiers[tier];
      baseAmount += tiers[tier] * (Number(prizeAmounts[tier]) || 0);
    }
  }
  return { tiers, winningBets, baseAmount };
}

/**
 * 整票核算。count / amount 已包含倍数。
 * 奖金明细中一二等奖若官方尚未提供金额，则 unitAmount 为 0、amountUnknown 为 true。
 */
export function evaluateTicket(ticket, draw, prizeAmounts = {}) {
  const tierTotals = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  const multiplier = validateMultiplier(ticket?.multiplier) ? ticket.multiplier : 1;
  const issues = [];

  if (!draw || !Array.isArray(ticket?.lines) || ticket.lines.length === 0) {
    return {
      checkedIssue: draw?.issue ?? null,
      isWinner: false,
      tiers: [],
      winningBets: 0,
      totalAmount: 0,
      amountUnknown: false,
      baseCost: ticketMetrics(ticket).cost,
    };
  }

  for (const line of ticket.lines) {
    const lineErrors = validateLine(line);
    if (lineErrors.length > 0) {
      issues.push(lineErrors.join("；"));
      continue;
    }
    const result = evaluateLine(line, draw, prizeAmounts);
    for (let tier = 1; tier <= 6; tier += 1) {
      tierTotals[tier] += result.tiers[tier] * multiplier;
    }
  }

  const tiers = [];
  let winningBets = 0;
  let totalAmount = 0;
  let amountUnknown = false;
  for (let tier = 1; tier <= 6; tier += 1) {
    const count = tierTotals[tier];
    if (count <= 0) continue;
    const unitAmount = Number(prizeAmounts[tier]) || 0;
    const meta = TIER_META[tier];
    if (meta.floating && unitAmount === 0) amountUnknown = true;
    const amount = count * unitAmount;
    winningBets += count;
    totalAmount += amount;
    tiers.push({
      tier,
      name: meta.name,
      count,
      unitAmount,
      amount,
      floating: meta.floating,
      amountUnknown: meta.floating && unitAmount === 0,
    });
  }

  return {
    checkedIssue: draw.issue,
    isWinner: winningBets > 0,
    tiers,
    winningBets,
    totalAmount,
    amountUnknown,
    baseCost: ticketMetrics(ticket).cost,
    issues,
  };
}

/** 生成易读的票面摘要，例如“2 注 · 4 元”。 */
export function describeTicket(ticket) {
  const metrics = ticketMetrics(ticket);
  return {
    ...metrics,
    priceText: `${metrics.betCount} 注 · ${metrics.cost} 元`,
  };
}

/** 校验一张即将保存的票据，返回错误列表。 */
export function validateTicket(ticket) {
  const errors = [];
  if (!ticket || typeof ticket !== "object") return ["票据格式无效"];
  if (typeof ticket.issue !== "string" || !/^20\d{5}$/.test(ticket.issue)) {
    errors.push("期号应为 7 位数字，例如 2026151");
  }
  if (!validateMultiplier(ticket.multiplier)) {
    errors.push(`倍数应为 1–${MAX_MULTIPLIER} 的整数`);
  }
  if (!Array.isArray(ticket.lines) || ticket.lines.length === 0) {
    errors.push("至少需要一注号码");
  } else {
    ticket.lines.forEach((line, index) => {
      const lineErrors = validateLine(line);
      for (const message of lineErrors) errors.push(`第 ${index + 1} 注：${message}`);
    });
    const serialized = ticket.lines.map((line) => {
      const cleaned = cleanLine(line);
      return `${cleaned.reds.join(",")}+${cleaned.blues.join(",")}`;
    });
    if (new Set(serialized).size !== serialized.length) {
      errors.push("票内有完全相同的号码，请核对是否重复录入");
    }
  }
  return errors;
}
