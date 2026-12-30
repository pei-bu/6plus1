import test from "node:test";
import assert from "node:assert/strict";
import { fuseBets, voteIssue } from "../shared/ticket-consensus.mjs";

test("期号投票：并列时优先近年份，同年份仍并列时宁可不填", () => {
  assert.equal(
    voteIssue(
      [
        { value: "2026150", weight: 2 },
        { value: "2006150", weight: 2 },
      ],
      2026,
    ).issue,
    "2026150",
  );
  assert.equal(
    voteIssue(
      [
        { value: "2026150", weight: 1 },
        { value: "2026156", weight: 1 },
        { value: "2026159", weight: 1 },
      ],
      2026,
    ).issue,
    null,
  );
  assert.equal(voteIssue([{ value: "2026150", weight: 2 }, { value: "2026156", weight: 1 }], 2026).issue, "2026150");
});

test("多遍 OCR 按行位置投票：多数一致的行被采纳，孤例标为需核对", () => {
  const bbox = (y) => ({ x0: 40, y0: y, x1: 560, y1: y + 30 });
  const passes = [
    {
      id: "a",
      lines: [
        { reds: [1, 2, 3, 4, 5, 6], blues: [7], bbox: bbox(100), confidence: 60 },
        { reds: [2, 3, 4, 5, 6, 7], blues: [8], bbox: bbox(150), confidence: 30 },
      ],
    },
    {
      id: "b",
      lines: [
        { reds: [1, 2, 3, 4, 5, 6], blues: [7], bbox: bbox(102), confidence: 58 },
        { reds: [2, 3, 4, 5, 6, 7], blues: [8], bbox: bbox(152), confidence: 57 },
      ],
    },
    {
      id: "c",
      lines: [
        { reds: [1, 2, 3, 4, 5, 6], blues: [7], bbox: bbox(99), confidence: 52 },
        { reds: [2, 3, 4, 5, 6, 8], blues: [8], bbox: bbox(149), confidence: 20 },
      ],
    },
  ];
  const result = fuseBets(passes);
  assert.equal(result.rows.length, 2);
  assert.deepEqual([result.rows[0].reds, result.rows[0].blues, result.rows[0].votes, result.rows[0].uncertain], [
    [1, 2, 3, 4, 5, 6],
    [7],
    3,
    false,
  ]);
  assert.deepEqual([result.rows[1].reds, result.rows[1].blues, result.rows[1].votes, result.rows[1].uncertain], [
    [2, 3, 4, 5, 6, 7],
    [8],
    2,
    false,
  ]);
  assert.equal(result.uncertainCount, 0);
});
