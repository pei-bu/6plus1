import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildOfficialUrl,
  getPrizeAmounts,
  normalizeOfficialDraw,
  normalizeOfficialResponse,
  parseBallList,
} from "../shared/draws.mjs";

const raw = JSON.parse(readFileSync(new URL("./fixtures/cwl-latest-raw.json", import.meta.url), "utf8"));

test("官方 2026-12-29 第 2026150 期开奖数据清洗正确", () => {
  const draws = normalizeOfficialResponse(raw);
  assert.ok(draws.length >= 35);
  const latest = draws[0];
  assert.equal(latest.issue, "2026150");
  assert.equal(latest.drawDate, "2026-12-29");
  assert.deepEqual(latest.reds, [5, 7, 15, 18, 27, 32]);
  assert.equal(latest.blue, 3);
  assert.equal(latest.prizeLevels[0].tier, 1);
  assert.equal(latest.prizeLevels[0].amount, 7_791_586);
  assert.equal(latest.prizeLevels[1].amount, 100_935);
  assert.equal(latest.detailsLink.startsWith("https://www.cwl.gov.cn/"), true);
  // 按期号倒序
  assert.equal(draws[0].issue > draws[1].issue, true);
});

test("奖金表优先采用官方浮动奖金，固定奖级作为兜底", () => {
  const latest = normalizeOfficialResponse(raw)[0];
  const amounts = getPrizeAmounts(latest);
  assert.equal(amounts[1], 7_791_586);
  assert.equal(amounts[2], 100_935);
  assert.equal(amounts[3], 3000);
  assert.equal(amounts[4], 200);
  assert.equal(amounts[5], 10);
  assert.equal(amounts[6], 5);
  assert.deepEqual(getPrizeAmounts({ prizeLevels: [] }), { 1: 0, 2: 0, 3: 3000, 4: 200, 5: 10, 6: 5 });
  // 空字符串的浮动奖金不能覆盖固定值或变成 NaN
  const partial = getPrizeAmounts({ prizeLevels: [{ tier: 1, amount: 0 }, { tier: 2, amount: 123456 }] });
  assert.equal(partial[1], 0);
  assert.equal(partial[2], 123456);
  assert.equal(partial[3], 3000);
});

test("错误期号、越界球号、坏日期被拒绝", () => {
  const base = {
    code: "2026151",
    date: "2026-12-31(四)",
    red: "01,02,03,04,05,06",
    blue: "07",
  };
  assert.equal(normalizeOfficialDraw(base).issue, "2026151");
  assert.equal(normalizeOfficialDraw({ ...base, code: "151" }), null);
  assert.equal(normalizeOfficialDraw({ ...base, red: "01,02,03,04,05,34" }), null);
  assert.equal(normalizeOfficialDraw({ ...base, red: "01,02,03,04,05,05" }), null);
  assert.equal(normalizeOfficialDraw({ ...base, blue: "17" }), null);
  assert.equal(normalizeOfficialDraw({ ...base, date: "invalid" }), null);
  assert.equal(normalizeOfficialDraw(null), null);
});

test("官方接口错误状态会抛出异常；异常记录被逐条跳过", () => {
  assert.throws(() => normalizeOfficialResponse({ state: 1, message: "维护中" }), /维护中/);
  const cleaned = normalizeOfficialResponse({
    state: 0,
    result: [{ code: "2026151", date: "2026-12-31", red: "bad", blue: "07" }, raw.result[0]],
  });
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].issue, "2026150");
});

test("球号解析兼容逗号、空白和数组", () => {
  assert.deepEqual(parseBallList("05,07,15,18,27,32"), [5, 7, 15, 18, 27, 32]);
  assert.deepEqual(parseBallList("05 07 15 18 27 32"), [5, 7, 15, 18, 27, 32]);
  assert.deepEqual(parseBallList(["05", "07"]), [5, 7]);
  assert.deepEqual(parseBallList(null), []);
});

test("官方接口 URL 构造安全限制条数", () => {
  const url = buildOfficialUrl({ count: 999 });
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get("name"), "ssq");
  assert.equal(parsed.searchParams.get("issueCount"), "100");
  const issueUrl = new URL(buildOfficialUrl({ issue: "2026150", count: 5 }));
  assert.equal(issueUrl.searchParams.get("issue"), "2026150");
  assert.equal(issueUrl.searchParams.get("issueCount"), "1");
});
