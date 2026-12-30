import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  getBeijingParts,
  getCalendarConfidence,
  getCountdown,
  getCutoffAt,
  getDrawAt,
  getNextDraw,
  describeScheduleEntry,
  getIssueByNumber,
  getTargetIssue,
  getYearSchedule,
} from "../shared/schedule.mjs";

const beijing = (iso) => Date.parse(iso);

test("2026 年日历与官方 148 条实际开奖记录完全一致", () => {
  const official = JSON.parse(
    readFileSync(new URL("./fixtures/cwl-2026-official.json", import.meta.url), "utf8"),
  );
  const schedule = getYearSchedule(2026);
  assert.equal(official.length, 148);
  assert.equal(schedule.length, 151);
  assert.deepEqual(
    schedule.slice(0, official.length).map(({ issue, drawDate }) => ({ issue, drawDate })),
    official.map(({ issue, date }) => ({ issue, drawDate: date })),
  );
  assert.equal(getCalendarConfidence(2026), "verified");
});

test("2026 年剩余三期与用户示例一致：2026149 在 12 月 27 日", () => {
  assert.deepEqual(
    getYearSchedule(2026).slice(-3).map(({ issue, drawDate }) => [issue, drawDate]),
    [
      ["2026149", "2026-12-27"],
      ["2026150", "2026-12-29"],
      ["2026151", "2026-12-31"],
    ],
  );
});

test("2026 年春节和国庆休市日不会产生期号", () => {
  const dates = new Set(getYearSchedule(2026).map((item) => item.drawDate));
  for (const skipped of [
    "2026-02-15",
    "2026-02-17",
    "2026-02-19",
    "2026-02-22",
    "2026-10-01",
    "2026-10-04",
  ]) {
    assert.equal(dates.has(skipped), false, `${skipped} 应为休市日`);
  }
  assert.equal(dates.has("2026-02-24"), true);
  assert.equal(dates.has("2026-10-06"), true);
});

test("2027 年按休市公告推算出 151 期，首期为 1 月 3 日", () => {
  const schedule = getYearSchedule(2027);
  assert.equal(schedule.length, 151);
  assert.equal(schedule[0].issue, "2027001");
  assert.equal(schedule[0].drawDate, "2027-01-03");
  assert.equal(schedule.at(-1).issue, "2027151");
  assert.equal(schedule.at(-1).drawDate, "2027-12-30");
  assert.equal(getCalendarConfidence(2027), "projected");
  const dates = new Set(schedule.map((item) => item.drawDate));
  for (const skipped of ["2027-02-04", "2027-02-07", "2027-02-09", "2027-02-11", "2027-10-01", "2027-10-03"]) {
    assert.equal(dates.has(skipped), false, `${skipped} 应为休市日`);
  }
  assert.equal(dates.has("2027-02-14"), true);
  assert.equal(dates.has("2027-10-05"), true);
});

test("北京时间 2026-12-25 15:02 时，下一期是第 2026149 期", () => {
  const now = beijing("2026-12-25T15:02:46+08:00");
  const issue = getTargetIssue(now);
  assert.equal(issue.issue, "2026149");
  assert.equal(issue.drawDate, "2026-12-27");
  assert.equal(issue.cutoffAt, beijing("2026-12-27T20:00:00+08:00"));
  assert.equal(issue.drawAt, beijing("2026-12-27T21:15:00+08:00"));
  assert.equal(issue.cutoffAt, Date.parse("2026-12-27T12:00:00Z"));
  assert.equal(issue.drawAt, Date.parse("2026-12-27T13:15:00Z"));
});

test("停售前属于当期，20:00:00 起严格切换到下一期", () => {
  assert.equal(getTargetIssue(beijing("2026-12-27T19:59:59.999+08:00")).issue, "2026149");
  assert.equal(getTargetIssue(beijing("2026-12-27T20:00:00.000+08:00")).issue, "2026150");
  assert.equal(getTargetIssue(beijing("2026-12-29T19:59:59+08:00")).issue, "2026150");
  assert.equal(getTargetIssue(beijing("2026-12-29T20:00:00+08:00")).issue, "2026151");
  assert.equal(getTargetIssue(beijing("2026-12-31T19:59:59+08:00")).issue, "2026151");
});

test("跨年后自动进入 2027001，且不会在休市日开始新期号", () => {
  assert.equal(getTargetIssue(beijing("2026-12-31T20:00:00+08:00")).issue, "2027001");
  assert.equal(getTargetIssue(beijing("2027-01-03T19:59:59+08:00")).issue, "2027001");
  assert.equal(getTargetIssue(beijing("2027-01-03T20:00:00+08:00")).issue, "2027002");
  assert.equal(getTargetIssue(beijing("2027-02-02T20:00:00+08:00")).issue, "2027015");
  assert.equal(getTargetIssue(beijing("2027-02-13T12:00:00+08:00")).issue, "2027015");
  assert.equal(getTargetIssue(beijing("2027-02-14T20:00:00+08:00")).issue, "2027016");
});

test("2026 年春节休市后直接从 2026019 进入 2026020", () => {
  assert.equal(getTargetIssue(beijing("2026-02-12T19:59:59+08:00")).issue, "2026019");
  assert.equal(getTargetIssue(beijing("2026-02-12T20:00:00+08:00")).issue, "2026020");
  assert.equal(getTargetIssue(beijing("2026-02-18T12:00:00+08:00")).issue, "2026020");
  assert.equal(getIssueByNumber("2026020").drawDate, "2026-02-24");
});

test("期号计算显式使用北京时间，不受设备时区影响", () => {
  // 同一 UTC 时刻：北京已是 12 月 25 日，纽约仍是 12 月 24 日。
  const now = Date.parse("2026-12-24T17:00:00Z");
  const parts = getBeijingParts(now);
  assert.deepEqual(
    { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour },
    { year: 2026, month: 12, day: 25, hour: 1 },
  );
  assert.equal(getTargetIssue(now).issue, "2026149");
  // 北京时间 12 月 24 日 19:59:59 仍属于 2026148，20:00 切换到 2026149。
  assert.equal(getTargetIssue(Date.parse("2026-12-24T11:59:59Z")).issue, "2026148");
  assert.equal(getTargetIssue(Date.parse("2026-12-24T12:00:00Z")).issue, "2026149");
});

test("日历项的开奖日、期号及时间辅助函数互相自洽", () => {
  const issue = getIssueByNumber("2026149");
  assert.equal(issue.issue, "2026149");
  assert.equal(getIssueByNumber("2026152"), null);
  assert.equal(getIssueByNumber("bad"), null);
  assert.equal(getIssueByNumber("202700"), null);
  assert.equal(getCutoffAt("2026-12-27"), issue.cutoffAt);
  assert.equal(getDrawAt("2026-12-27"), issue.drawAt);
  assert.equal(getCutoffAt("2026-12-27") - getCutoffAt("2026-12-24"), 3 * 86400000);
  assert.equal(getIssueByNumber(2026149), null);
  assert.throws(() => getYearSchedule(1999), RangeError);
});

test("倒计时向下取整并在到期后归零", () => {
  const cutoff = beijing("2026-12-27T20:00:00+08:00");
  assert.deepEqual(
    getCountdown(cutoff, beijing("2026-12-25T15:02:46+08:00")),
    {
      totalSeconds: 2 * 86400 + 4 * 3600 + 57 * 60 + 14,
      days: 2,
      hours: 4,
      minutes: 57,
      seconds: 14,
      expired: false,
    },
  );
  assert.equal(getCountdown(cutoff, cutoff - 999).totalSeconds, 0);
  assert.equal(getCountdown(cutoff, cutoff).expired, true);
  assert.equal(getCountdown(cutoff, cutoff + 10000).expired, true);
  assert.equal(getCountdown(cutoff, cutoff + 10000).seconds, 0);
});


test("下一场开奖与在售期号在停售后、开奖前可以不同", () => {
  const beforeDraw = beijing("2026-12-31T20:30:00+08:00");
  assert.equal(getTargetIssue(beforeDraw).issue, "2027001");
  assert.equal(getNextDraw(beforeDraw).issue, "2026151");
  assert.equal(getNextDraw(beforeDraw).drawAt, beijing("2026-12-31T21:15:00+08:00"));
  const afterDraw = beijing("2026-12-31T21:15:00+08:00");
  assert.equal(getNextDraw(afterDraw).issue, "2027001");
  assert.equal(describeScheduleEntry(getNextDraw(afterDraw)).confidenceLabel, "按休市公告推算");
});
