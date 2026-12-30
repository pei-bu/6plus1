import test from "node:test";
import assert from "node:assert/strict";
import {
  detectIssue,
  extractOcrLines,
  normalizeOcrText,
  parseTicketOcr,
} from "../shared/ticket-parser.mjs";

test("标准双色球票面：期号、单式行、多位号与倍数", () => {
  const result = parseTicketOcr([
    "中国福利彩票 双色球",
    "期号:2026151 流水号:393 玩法:单式",
    "① 01 05 12 18 23 29 - 06 [1倍]",
    "② 03 09 12 16 23 32 + 12 [1倍]",
    "开奖时间:2026/12/31 21:15",
  ]);
  assert.equal(result.issue, "2026151");
  assert.deepEqual(result.lines, [
    { reds: [1, 5, 12, 18, 23, 29], blues: [6], raw: "① 01 05 12 18 23 29 - 06 [1倍]", via: "separator" },
    { reds: [3, 9, 12, 16, 23, 32], blues: [12], raw: "② 03 09 12 16 23 32 + 12 [1倍]", via: "separator" },
  ]);
});

test("真实 OCR 融合行：连续数字两位拆分、忽略倍数方括号", () => {
  const result = parseTicketOcr([
    "1156-6767-6380-242-330-1843-30",
    ":1110727960155:2021092008:383",
    "::2021/08/15-13:16:18",
    ")010211253033-10[10",
    "011123242533-07[11]",
    "0:615259-403999-032253-38",
    "572407",
  ]);
  assert.equal(result.issue, "2021092");
  assert.deepEqual(result.lines.map(({ reds, blues }) => ({ reds, blues })), [
    { reds: [1, 2, 11, 25, 30, 33], blues: [10] },
    { reds: [1, 11, 23, 24, 25, 33], blues: [7] },
  ]);
});

test("浏览器灰度预处理后的真实 OCR：圈号粘连成 201 时仍能跳过题号", () => {
  const result = parseTicketOcr([
    "5: 1110727300145: 20210920) 5: 393",
    "0) 0102 11 25 30 33 - 10 [1",
    "201 11 23 24 25 33 - 07 [15]",
    "285",
  ]);
  assert.equal(result.issue, "2021092");
  assert.deepEqual(result.lines.map(({ reds, blues }) => ({ reds, blues })), [
    { reds: [1, 2, 11, 25, 30, 33], blues: [10] },
    { reds: [1, 11, 23, 24, 25, 33], blues: [7] },
  ]);
});

test("不同分隔符、全角字符与 OCR 字母数字混淆", () => {
  assert.equal(normalizeOcrText("Ｏ１　Ｏ５ ＋ １２"), "01 05 + 12");
  assert.equal(normalizeOcrText("O1 O5 l2 l8 23 29 * O6"), "01 05 12 18 23 29 * 06");
  const result = parseTicketOcr([
    "期号：２０２６１５１期",
    "０１ ０５ １２ １８ ２３ ２９ ＊ ０６",
    "03 09 12 16 23 32 + 12",
  ]);
  assert.equal(result.issue, "2026151");
  assert.deepEqual(result.lines.map((l) => [l.reds, l.blues]), [
    [[1, 5, 12, 18, 23, 29], [6]],
    [[3, 9, 12, 16, 23, 32], [12]],
  ]);
});

test("没有显式蓝球分隔符时按 6 红 + 1 蓝滑窗解析", () => {
  const result = parseTicketOcr([
    "期号 2026151",
    "01 02 03 04 05 06 07",
    "03 09 12 16 23 32 12",
  ]);
  assert.deepEqual(result.lines.map((l) => [l.reds, l.blues, l.via]), [
    [[1, 2, 3, 4, 5, 6], [7], "window"],
    [[3, 9, 12, 16, 23, 32], [12], "window"],
  ]);
});

test("行首题号与票面“单式”提示能去掉题号，不把单式误判成复式", () => {
  const result = parseTicketOcr([
    "期号 2026151 玩法:单式",
    "2 03 04 09 10 15 22 - 08",
  ]);
  assert.deepEqual(result.lines.map((l) => [l.reds, l.blues]), [
    [[3, 4, 9, 10, 15, 22], [8]],
  ]);
});

test("复式票面：7 红 2 蓝按分隔符完整解析", () => {
  const result = parseTicketOcr([
    "期号 2026151 玩法:复式 金额:28元",
    "① 01 02 03 04 05 06 07 - 08 09 [1倍]",
  ]);
  assert.deepEqual(result.lines.map((l) => [l.reds, l.blues]), [
    [[1, 2, 3, 4, 5, 6, 7], [8, 9]],
  ]);
});

test("完全重复的号码行只保留一次", () => {
  const result = parseTicketOcr([
    "期号 2026151",
    "01 02 03 04 05 06 - 07",
    "01 02 03 04 05 06 - 07",
    "03 09 12 16 23 32 - 12",
  ]);
  assert.equal(result.lines.length, 2);
});

test("条码垃圾、日期、流水号、金额不会被误识别为投注行", () => {
  const result = parseTicketOcr([
    "期号 2026151",
    "2026/12/31 21:15",
    "销售站:11107272 流水号:393 金额:4元",
    "572407",
    "01020304050607080910111213141516171819202122232425262728293031323334353637383940",
    "开奖时间 2026-12-31",
  ]);
  assert.equal(result.issue, "2026151");
  assert.equal(result.lines.length, 0);
});

test("期号识别不会把开奖日期或金额当作期号，且拒绝无效期号", () => {
  assert.equal(detectIssue(["开奖时间 2026-12-31", "金额 2 元"]), null);
  assert.equal(detectIssue(["期号 2026999"]), null);
  assert.equal(detectIssue(["第 2026151 期"]), "2026151");
  assert.equal(detectIssue(["期号2027001"]), "2027001");
});

test("提取 Tesseract Page / blocks / 纯文本 / 数组", () => {
  const page = {
    data: {
      blocks: [
        {
          paragraphs: [
            { lines: [{ text: "期号 2026151" }, { text: "01 02 03 04 05 06 - 07" }] },
          ],
        },
      ],
    },
  };
  assert.deepEqual(extractOcrLines(page), ["期号 2026151", "01 02 03 04 05 06 - 07"]);
  assert.deepEqual(extractOcrLines({ text: "A\nB" }), ["A", "B"]);
  assert.deepEqual(extractOcrLines(["A", { text: "B" }]), ["A", "B"]);
});

test("实拍式 OCR：没有“单式”字样时也默认按单式去掉题号、只保留 1 个蓝球", () => {
  const result = parseTicketOcr([
    "10607 11 15 19 24-02 [1]",
    "203 0814 20 26 31-07",
    "05060723 29 32-12",
    "10408 12 19 25 30-14",
    "506070822 293011",
  ]);
  assert.equal(result.playType, "single");
  assert.deepEqual(result.lines.map((l) => [l.reds, l.blues, l.via]), [
    [[6, 7, 11, 15, 19, 24], [2], "separator"],
    [[3, 8, 14, 20, 26, 31], [7], "separator"],
    [[5, 6, 7, 23, 29, 32], [12], "separator"],
    [[4, 8, 12, 19, 25, 30], [14], "separator"],
    [[6, 7, 8, 22, 29, 30], [11], "window"],
  ]);
});

test("单式模式不会把行首题号当成第 7 个红球，也不会把倍数当成第二个蓝球", () => {
  const result = parseTicketOcr([
    "03 04 09 10 15 22 - 08",
    "2 05 06 11 16 21 28 - 09",
    "07 08 13 17 21 30 - 05 06",
  ]);
  assert.equal(result.playType, "single");
  assert.deepEqual(result.lines.map((l) => [l.reds, l.blues]), [
    [[3, 4, 9, 10, 15, 22], [8]],
    [[5, 6, 11, 16, 21, 28], [9]],
    [[7, 8, 13, 17, 21, 30], [5]],
  ]);
});

test("日期、销售时间与票面流水行不会被滑窗兜底误当成投注", () => {
  const result = parseTicketOcr([
    "2026/12/28-17:45:31",
    "04:05 1202 5135506",
    "000318 2026150 20261229",
    "05 07 15 18 27 09 - 03",
  ]);
  assert.equal(result.issue, "2026150");
  assert.deepEqual(result.lines.map((l) => [l.reds, l.blues]), [[[5, 7, 9, 15, 18, 27], [3]]]);
});

test("期号不会从相邻号码/流水号拼接产生", () => {
  assert.equal(detectIssue(["04:05 1202 5135506"]), null);
  assert.equal(detectIssue(["000318 2026150 20261229"]), "2026150");
});
