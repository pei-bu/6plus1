/**
 * 把 OCR 读到的票面文字解析成「期号 + 若干注号码」。
 *
 * 针对中国福利彩票双色球纸质票的常见版式：
 *   期号:2026151
 *   ① 01 02 11 25 30 33 - 10 [1倍]
 *   ② 03 09 12 16 23 32 + 12 [1倍]
 * 票面换行、空格或分隔符被 OCR 吞掉时，仍可从连续数字中按两位拆分。
 * 解析结果只作为“草稿”，必须由用户对照纸质票确认后才会保存。
 */

import { validateLine, cleanLine } from "./lottery.mjs";

const CONFUSABLE = {
  O: "0", o: "0", Q: "0", D: "0",
  I: "1", l: "1", "|": "1", "!": "1", i: "1",
  Z: "2", z: "2",
  A: "4",
  S: "5", s: "5",
  G: "6", b: "6",
  T: "7",
  B: "8",
  g: "9", q: "9",
};

/** 统一全角字符、圈号与各种破折号，并修正常见的字母/数字混淆。 */
export function normalizeOcrText(input) {
  let text = String(input ?? "");
  try {
    text = text.normalize("NFKC");
  } catch {
    // 保留原文
  }
  text = text
    .replace(/[‐‑‒–—―−﹣－]/g, "-")
    .replace(/[＋]/g, "+")
    .replace(/[＊×✕✖]/g, "*")
    .replace(/[①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳]/g, (ch) => {
      const code = ch.codePointAt(0);
      const map = { "①": 1, "②": 2, "③": 3, "④": 4, "⑤": 5, "⑥": 6, "⑦": 7, "⑧": 8, "⑨": 9, "⑩": 10, "⑪": 11, "⑫": 12, "⑬": 13, "⑭": 14, "⑮": 15, "⑯": 16, "⑰": 17, "⑱": 18, "⑲": 19, "⑳": 20 };
      return map[ch] ?? String(code);
    })
    .replace(/[A-Za-z|!]+/g, (token) => {
      const mapped = [...token].map((ch) => CONFUSABLE[ch] ?? ch).join("");
      return /^\d+$/.test(mapped) ? mapped : token;
    });
  return text;
}

function textOf(line) {
  if (typeof line === "string") return line;
  return String(line?.text ?? "");
}

/** 在整页 OCR 文字中寻找期号。返回 7 位期号或 null。 */
export function detectIssue(lines, currentYear = new Date().getFullYear()) {
  const candidates = [];
  lines.forEach((line, index) => {
    const raw = textOf(line);
    const normalized = normalizeOcrText(raw);
    const hasIssueWord = /期号|期\s*号|第\s*\d{7}\s*期|期/.test(normalized);
    // 只在单个数字串内寻找期号，避免把相邻号码/流水号拼起来误当成期号。
    // 长条码数字（通常 13 位以上）不参与，防止随机子串撞上合法期号。
    const tokens = (normalized.match(/\d+/g) ?? []).filter((token) => token.length >= 7 && token.length <= 12);
    if (hasIssueWord) {
      // 只有出现“期号/期”上下文时，才允许把被空格拆开的数字重新拼起来。
      tokens.push(normalized.replace(/\s+/g, ""));
    }
    const seenValues = new Set();
    for (const token of tokens) {
      const regex = /20\d{5}/g;
      let match;
      while ((match = regex.exec(token)) !== null) {
        const value = match[0];
        const year = Number(value.slice(0, 4));
        const sequence = Number(value.slice(4));
        if (year < 2003 || year > currentYear + 1) continue;
        if (sequence < 1 || sequence > 160) continue;
        if (seenValues.has(value)) continue;
        seenValues.add(value);
        let score = 0;
        if (hasIssueWord) score += 4;
        if (/^20\d{5}$/.test(token)) score += 1;
        score += Math.max(0, 2 - index * 0.02);
        candidates.push({ value, score, index });
      }
    }
  });
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score || a.index - b.index);
  return candidates[0].value;
}

function stripBrackets(text) {
  let result = text;
  // “[1倍]”“【2倍】”“[01]”等倍数信息不属于号码。
  const multipleIndex = result.search(/倍/);
  if (multipleIndex >= 0) {
    const before = result.slice(0, multipleIndex);
    const bracket = before.lastIndexOf("[");
    const bracket2 = before.lastIndexOf("(");
    const cut = Math.max(bracket, bracket2);
    result = cut > 0 ? before.slice(0, cut) : before.replace(/\d{1,2}\s*$/, "");
  }
  // OCR 把方括号读成 “[10” 或“[11]”时，按方括号截断尾部的倍数。
  const openBracket = result.indexOf("[");
  if (openBracket >= 0 && (result.slice(0, openBracket).match(/\d/g) ?? []).length >= 13) {
    result = result.slice(0, openBracket);
  }
  return result;
}

/** 把一段文字中的数字转成号码候选；连续的长数字按每两位拆开。 */
function ballsFromSegment(segment) {
  const runs = segment.match(/\d+/g) ?? [];
  const balls = [];
  for (const run of runs) {
    if (run.length <= 2) {
      balls.push(Number(run));
    } else if (run.length % 2 === 0 && run.length <= 40) {
      for (let i = 0; i < run.length; i += 2) balls.push(Number(run.slice(i, i + 2)));
    } else if (run.length <= 39) {
      // 奇数长度：首位的圈号（题号）与后面的两位号码粘连，例如 ②+01 被读成 "201"。
      // 先拆出首位，再按两位分组；后续的选红逻辑会决定是否丢弃这个题号。
      balls.push(Number(run[0]));
      for (let i = 1; i + 1 < run.length; i += 2) balls.push(Number(run.slice(i, i + 2)));
    } else {
      // 超长异常数字串：放占位符，避免被当成号码。
      balls.push(Number.NaN);
    }
  }
  return { balls };
}

function chooseReds(leftBalls, hintSingle) {
  if (leftBalls.length < 6) return null;
  const candidates = [];
  // 依次尝试去掉开头 0–3 个“题号/圈号”再取连续红球。
  for (let skip = 0; skip <= 3 && skip < leftBalls.length; skip += 1) {
    const rest = leftBalls.slice(skip);
    if (rest.length < 6 || rest.length > 20) continue;
    if (rest.some((n) => !Number.isInteger(n) || n < 1 || n > 33)) continue;
    if (new Set(rest).size !== rest.length) continue;
    candidates.push({ reds: [...rest].sort((a, b) => a - b), skip });
  }
  if (candidates.length === 0) return null;
  if (hintSingle) {
    const exact = candidates.filter((c) => c.reds.length === 6);
    if (exact.length > 0) return exact[0].reds;
    // 单式票必须正好 6 个红球；找不到就宁可丢弃这一行，也不能编造复式。
    return null;
  }
  // 默认取“去掉最少前缀”的候选：整段都是合法红球时视为复式。
  candidates.sort((a, b) => a.skip - b.skip);
  return candidates[0].reds;
}

function chooseBlues(rightBalls, hintSingle) {
  if (hintSingle) {
    // 单式每注只有 1 个蓝球。只认分隔符后的第一个数字，避免把倍数/噪声当成第二蓝球。
    const first = rightBalls[0];
    return Number.isInteger(first) && first >= 1 && first <= 16 ? [first] : null;
  }
  const blues = [];
  for (const value of rightBalls) {
    if (!Number.isInteger(value) || value < 1 || value > 16) break;
    if (!blues.includes(value)) blues.push(value);
    if (blues.length >= 16) break;
  }
  return blues.length > 0 ? blues.sort((a, b) => a - b) : null;
}

function candidateFromSeparator(text, separatorIndex, hintSingle) {
  const leftText = text.slice(0, separatorIndex);
  const rightText = text.slice(separatorIndex + 1);
  const left = ballsFromSegment(leftText);
  // 题号与首个红球粘成奇数长度（如“201”“101”）时，优先取恰好 6 红的候选。
  const leadingRun = leftText.match(/^\s*(\d+)/)?.[1] ?? "";
  const gluedLeadingIndex = leadingRun.length >= 3 && leadingRun.length % 2 === 1;
  const reds = chooseReds(left.balls, hintSingle || gluedLeadingIndex);
  if (!reds) return null;
  const right = ballsFromSegment(rightText);
  let blues = chooseBlues(right.balls, hintSingle);
  if (!blues && !hintSingle) {
    // 右侧偶尔带有 OCR 噪声，尝试只看紧随分隔符的前几个数字。
    blues = chooseBlues(right.balls.slice(0, 3), false);
  }
  if (!blues) return null;
  return { reds, blues };
}

function candidateFromWindow(text) {
  const { balls } = ballsFromSegment(text);
  // 没有显式红蓝分隔符时，只接受接近一行投注号码长度的纯数字行；
  // 含冒号/斜杠的日期、期号、流水号行不在此兜底范围内。
  if (balls.length < 7 || balls.length > 10) return null;
  const found = [];
  for (let start = 0; start <= balls.length - 7; start += 1) {
    const seq = balls.slice(start, start + 7);
    const reds = seq.slice(0, 6);
    const blue = seq[6];
    if (reds.some((n) => !Number.isInteger(n) || n < 1 || n > 33) || new Set(reds).size !== 6) continue;
    if (blue < 1 || blue > 16) continue;
    found.push({
      reds: [...reds].sort((a, b) => a - b),
      blues: [blue],
      // 优先选择能解释整行数字的窗口，其次选靠前的窗口。
      coversAll: balls.length === 7,
      start,
    });
  }
  if (found.length === 0) return null;
  found.sort((a, b) => Number(b.coversAll) - Number(a.coversAll) || a.start - b.start);
  return { reds: found[0].reds, blues: found[0].blues };
}

function resolvePlayType(explicit, allText) {
  if (explicit === "single" || explicit === "multiple") return explicit;
  // 双色球票绝大多数是单式；未读到“复式/胆拖”时按单式逐注识别，
  // 避免把圈号/题号噪声误判成 7 红、8 红复式。
  if (/复式|胆拖/.test(allText)) return "multiple";
  return "single";
}

/**
 * 解析一整页 OCR 文字行（可携带词框与置信度）。
 * @param {Array<string|{text:string,bbox?:{x0:number,y0:number,x1:number,y1:number}|null,confidence?:number|null}>} rawLines
 * @param {{playType?: "single"|"multiple", issue?: string|null}} [options]
 */
export function parseTicketPage(rawLines, options = {}) {
  const inputLines = Array.isArray(rawLines) ? rawLines : [];
  const allText = inputLines.map((line) => normalizeOcrText(textOf(line))).join("\n");
  const playType = resolvePlayType(options.playType, allText);
  const hintSingle = playType === "single";
  const issue = options.issue !== undefined ? options.issue : detectIssue(inputLines);
  const resultLines = [];
  const seen = new Set();

  for (const rawLine of inputLines) {
    const original = textOf(rawLine);
    let text = normalizeOcrText(original).trim();
    if (!text) continue;
    if (text.length > 240) continue;
    text = stripBrackets(text);
    text = text.replace(/\s+/g, " ").trim();
    if ((text.match(/\d/g) ?? []).length < 7) continue;
    // 日期/销售时间/开奖时间行不是投注行；即使数字足够多，也不参与滑窗兜底。
    if (
      /(?:19|20)\d{2}\s*[/.\-]\s*\d{1,2}\s*[/.\-]\s*\d{1,2}/.test(text) ||
      /\d{1,2}\s*\/\s*\d{1,2}/.test(text) ||
      /\d{1,2}\s*:\s*\d{2}\s*:\s*\d{2}/.test(text)
    ) {
      continue;
    }

    let candidate = null;
    let via = "";
    // 显式分隔符优先，从左到右尝试；星号也可能是印刷的蓝球分隔符。
    for (let i = 0; i < text.length; i += 1) {
      if (text[i] !== "-" && text[i] !== "+" && text[i] !== "*") continue;
      const attempt = candidateFromSeparator(text, i, hintSingle);
      if (attempt) {
        candidate = attempt;
        via = "separator";
        break;
      }
    }
    if (!candidate) {
      candidate = candidateFromWindow(text);
      via = "window";
    }
    if (!candidate) continue;
    if (validateLine(candidate).length > 0) continue;
    const cleaned = cleanLine(candidate);
    const fingerprint = `${cleaned.reds.join(",")}+${cleaned.blues.join(",")}`;
    if (seen.has(fingerprint)) continue;
    seen.add(fingerprint);
    resultLines.push({
      reds: cleaned.reds,
      blues: cleaned.blues,
      raw: original.trim(),
      via,
      ...(rawLine && typeof rawLine === "object"
        ? { bbox: rawLine.bbox ?? null, confidence: rawLine.confidence ?? null }
        : {}),
    });
  }

  return { issue, lines: resultLines, rawText: allText, playType };
}

/**
 * 解析一整页 OCR 文字行。
 * @param {Array<string|{text:string}>} rawLines
 * @param {{playType?: "single"|"multiple", issue?: string|null}} [options]
 * @returns {{issue: string|null, lines: Array<{reds:number[],blues:number[],raw:string,via:string}>, rawText: string, playType: string}}
 */
export function parseTicketOcr(rawLines, options = {}) {
  const page = parseTicketPage(rawLines, options);
  return {
    issue: page.issue,
    lines: page.lines.map(({ reds, blues, raw, via }) => ({ reds, blues, raw, via })),
    rawText: page.rawText,
    playType: page.playType,
  };
}

/**
 * 从 Tesseract 的 Page 对象或已扁平化的 lines 中提取文字行。
 * 同时兼容 { data: Page }、{ blocks } 与直接数组。
 */
export function extractOcrPageLines(input) {
  if (Array.isArray(input)) {
    return input
      .map((item) => ({ text: String(textOf(item)).trim(), bbox: item?.bbox ?? null, confidence: item?.confidence ?? null }))
      .filter((line) => line.text);
  }
  const data = input?.data ?? input;
  const lines = [];
  if (Array.isArray(data?.blocks)) {
    for (const block of data.blocks) {
      for (const paragraph of block.paragraphs ?? []) {
        for (const line of paragraph.lines ?? []) {
          if (line?.text) {
            lines.push({
              text: String(line.text).trim(),
              bbox: line.bbox ?? null,
              confidence: line.confidence ?? null,
            });
          }
        }
      }
    }
  }
  if (lines.length === 0 && typeof data?.text === "string") {
    for (const text of data.text.split(/\r?\n/)) {
      const trimmed = text.trim();
      if (trimmed) lines.push({ text: trimmed, bbox: null, confidence: null });
    }
  }
  return lines;
}

export function extractOcrLines(input) {
  return extractOcrPageLines(input)
    .map((line) => line.text)
    .filter(Boolean);
}
