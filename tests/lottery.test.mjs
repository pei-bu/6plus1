import test from "node:test";
import assert from "node:assert/strict";
import {
  combinations,
  describeTicket,
  evaluateLine,
  evaluateTicket,
  lineBetCount,
  lineKind,
  matchedNumbersFor,
  ticketMetrics,
  tierFor,
  validateLine,
  validateTicket,
} from "../shared/lottery.mjs";

const DRAW = { issue: "2026151", reds: [1, 2, 3, 4, 5, 6], blue: 7 };
const AMOUNTS = { 1: 5_000_000, 2: 100_000, 3: 3000, 4: 200, 5: 10, 6: 5 };
const makeTicket = (reds, blues, multiplier = 1) => ({
  issue: "2026151",
  multiplier,
  lines: [{ reds, blues }],
});

test("组合数计算正确", () => {
  assert.equal(combinations(33, 6), 1_107_568);
  assert.equal(combinations(7, 6), 7);
  assert.equal(combinations(20, 6), 38_760);
  assert.equal(combinations(5, 6), 0);
});

test("中奖奖级表覆盖全部红蓝组合", () => {
  assert.equal(tierFor(6, true), 1);
  assert.equal(tierFor(6, false), 2);
  assert.equal(tierFor(5, true), 3);
  assert.equal(tierFor(5, false), 4);
  assert.equal(tierFor(4, true), 4);
  assert.equal(tierFor(4, false), 5);
  assert.equal(tierFor(3, true), 5);
  assert.equal(tierFor(2, true), 6);
  assert.equal(tierFor(1, true), 6);
  assert.equal(tierFor(0, true), 6);
  assert.equal(tierFor(3, false), 0);
  assert.equal(tierFor(2, false), 0);
  assert.equal(tierFor(0, false), 0);
});

test("界面命中号码：区分待开奖、部分命中与零命中", () => {
  const line = { reds: [1, 2, 3, 9, 10, 11], blues: [7, 8] };
  assert.equal(matchedNumbersFor(line, null), null, "没有开奖数据时不进入置灰模式");
  assert.deepEqual(matchedNumbersFor(line, DRAW), { reds: [1, 2, 3], blues: [7] });
  assert.deepEqual(
    matchedNumbersFor({ reds: [12, 13, 14, 15, 16, 17], blues: [8] }, DRAW),
    { reds: [], blues: [] },
    "已开奖但零命中时返回空数组，界面可据此置灰全部号码",
  );
});

test("单式各奖级奖金核算", () => {
  const cases = [
    [[1, 2, 3, 4, 5, 6], 7, 1, 5_000_000],
    [[1, 2, 3, 4, 5, 6], 8, 2, 100_000],
    [[1, 2, 3, 4, 5, 9], 7, 3, 3000],
    [[1, 2, 3, 4, 5, 9], 8, 4, 200],
    [[1, 2, 3, 4, 9, 10], 7, 4, 200],
    [[1, 2, 3, 4, 9, 10], 8, 5, 10],
    [[1, 2, 3, 9, 10, 11], 7, 5, 10],
    [[1, 2, 9, 10, 11, 12], 7, 6, 5],
    [[1, 9, 10, 11, 12, 13], 7, 6, 5],
    [[9, 10, 11, 12, 13, 14], 7, 6, 5],
    [[1, 2, 9, 10, 11, 12], 8, 0, 0],
    [[1, 2, 3, 9, 10, 11], 8, 0, 0],
  ];
  for (const [reds, blue, tier, amount] of cases) {
    const result = evaluateTicket(makeTicket(reds, [blue]), DRAW, AMOUNTS);
    assert.equal(result.isWinner, tier !== 0, `${reds.join(",")}+${blue}`);
    assert.equal(result.totalAmount, amount, `${reds.join(",")}+${blue}`);
    assert.equal(result.tiers[0]?.tier ?? 0, tier);
    assert.equal(result.winningBets, tier === 0 ? 0 : 1);
  }
});

test("复式 7+2 的中奖注数与金额等价于逐注展开", () => {
  const ticket = makeTicket([1, 2, 3, 4, 5, 6, 10], [7, 8]);
  const result = evaluateTicket(ticket, DRAW, AMOUNTS);
  assert.deepEqual(
    result.tiers.map((t) => [t.tier, t.count, t.amount]),
    [
      [1, 1, 5_000_000],
      [2, 1, 100_000],
      [3, 6, 18_000],
      [4, 6, 1200],
    ],
  );
  assert.equal(result.winningBets, 14);
  assert.equal(result.totalAmount, 5_119_200);
  // 14 注全部中奖，与 7×2 的投注数一致
  assert.equal(ticketMetrics(ticket).betCount, 14);
  assert.equal(ticketMetrics(ticket).cost, 28);
});

test("倍数只会放大中奖注数与奖金，不改变奖级", () => {
  const result = evaluateTicket(makeTicket([1, 2, 3, 4, 5, 9], [7], 3), DRAW, AMOUNTS);
  assert.equal(result.tiers.length, 1);
  assert.equal(result.tiers[0].tier, 3);
  assert.equal(result.tiers[0].count, 3);
  assert.equal(result.tiers[0].amount, 9000);
  assert.equal(result.totalAmount, 9000);
  assert.equal(ticketMetrics(makeTicket([1, 2, 3, 4, 5, 9], [7], 3)).cost, 6);
});

test("20+16 复式的注数与购彩金额符合组合公式", () => {
  const reds = Array.from({ length: 20 }, (_, i) => i + 1);
  const blues = Array.from({ length: 16 }, (_, i) => i + 1);
  const ticket = makeTicket(reds, blues, 2);
  const metrics = ticketMetrics(ticket);
  assert.equal(metrics.baseBets, 38_760 * 16);
  assert.equal(metrics.betCount, 38_760 * 16 * 2);
  assert.equal(metrics.cost, 38_760 * 16 * 2 * 2);
  assert.equal(metrics.hasMultiple, true);
});

test("浮奖金额缺失时仍判定中奖，但提示金额待官方公布", () => {
  const result = evaluateTicket(makeTicket([1, 2, 3, 4, 5, 6], [7]), DRAW, {});
  assert.equal(result.isWinner, true);
  assert.equal(result.amountUnknown, true);
  assert.equal(result.totalAmount, 0);
  assert.equal(result.tiers[0].unitAmount, 0);
});

test("号码校验拦截越界、重复和数量错误", () => {
  assert.deepEqual(validateLine({ reds: [1, 2, 3, 4, 5, 6], blues: [7] }), []);
  assert.match(validateLine({ reds: [1, 2, 3, 4, 5, 34], blues: [7] }).join("；"), /红球/);
  assert.match(validateLine({ reds: [1, 2, 3, 4, 5, 5], blues: [7] }).join("；"), /重复/);
  assert.match(validateLine({ reds: [1, 2, 3, 4, 5], blues: [7] }).join("；"), /6–20/);
  assert.match(validateLine({ reds: [1, 2, 3, 4, 5, 6], blues: [] }).join("；"), /蓝球/);
  assert.match(validateLine({ reds: [1, 2, 3, 4, 5, 6], blues: [17] }).join("；"), /蓝球/);
  assert.equal(validateLine({ reds: Array.from({ length: 21 }, (_, i) => i + 1), blues: [1] }).length > 0, true);
});

test("整票校验拦截坏期号、坏倍数、重复号码", () => {
  assert.equal(validateTicket(makeTicket([1, 2, 3, 4, 5, 6], [7])).length, 0);
  assert.match(validateTicket({ ...makeTicket([1, 2, 3, 4, 5, 6], [7]), issue: "151" }).join("；"), /期号/);
  assert.match(validateTicket({ ...makeTicket([1, 2, 3, 4, 5, 6], [7]), multiplier: 0 }).join("；"), /倍数/);
  const duplicated = {
    issue: "2026151",
    multiplier: 1,
    lines: [
      { reds: [1, 2, 3, 4, 5, 6], blues: [7] },
      { reds: [6, 5, 4, 3, 2, 1], blues: [7] },
    ],
  };
  assert.match(validateTicket(duplicated).join("；"), /完全相同/);
});

test("单式/复式识别、排序与摘要", () => {
  assert.equal(lineKind({ reds: [1, 2, 3, 4, 5, 6], blues: [7] }), "single");
  assert.equal(lineKind({ reds: [1, 2, 3, 4, 5, 6, 7], blues: [7] }), "multiple");
  assert.equal(lineKind({ reds: [1, 2, 3, 4, 5, 6], blues: [7, 8] }), "multiple");
  assert.equal(lineBetCount({ reds: [1, 2, 3, 4, 5, 6, 7], blues: [7, 8] }), 14);
  const ticket = {
    issue: "2026151",
    multiplier: 2,
    lines: [
      { reds: [1, 2, 3, 4, 5, 6], blues: [7] },
      { reds: [1, 2, 3, 4, 5, 6, 8], blues: [7] },
    ],
  };
  assert.deepEqual(describeTicket(ticket).priceText, "16 注 · 32 元");
  const single = evaluateLine({ reds: [1, 2, 3, 4, 5, 9], blues: [7] }, DRAW, AMOUNTS);
  assert.equal(single.baseAmount, 3000);
  assert.equal(single.winningBets, 1);
});
