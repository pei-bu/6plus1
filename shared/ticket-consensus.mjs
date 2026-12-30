/**
 * 多遍 OCR 的一致性处理：选出票头行、识别玩法提示，并按行位置对号码投票。
 *
 * 这里只做纯计算，不依赖 Tesseract 或 DOM，便于在 Node 与浏览器中复用/测试。
 */

function lineHeight(line) {
  const bbox = line?.bbox;
  if (!bbox) return 0;
  return Math.max(0, Number(bbox.y1) - Number(bbox.y0));
}

function lineCenterY(line) {
  const bbox = line?.bbox;
  if (!bbox) return 0;
  return (Number(bbox.y0) + Number(bbox.y1)) / 2;
}

function median(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/** 从一页 OCR 行中挑选“字体最大”的那一行，通常就是“双色球 单式 2026150期”。 */
export function chooseTitleLine(lines, pageHeight) {
  const withBox = (Array.isArray(lines) ? lines : []).filter(
    (line) => line?.bbox && Number.isFinite(lineHeight(line)) && lineHeight(line) > 0,
  );
  if (withBox.length === 0) return null;
  const heights = withBox.map(lineHeight);
  const mid = median(heights);
  const inTop = pageHeight > 0 ? withBox.filter((line) => lineCenterY(line) < pageHeight * 0.55) : withBox;
  const tall = inTop.filter((line) => lineHeight(line) >= Math.max(mid * 1.22, mid + 4));
  const digitCount = (line) => (String(line.text ?? "").match(/\d/g) ?? []).length;
  const withDigits = tall.filter((line) => digitCount(line) >= 4);
  const pool = withDigits.length > 0 ? withDigits : tall;
  const candidates = pool.length > 0 ? pool : inTop;
  if (candidates.length === 0) return null;
  return [...candidates].sort(
    (a, b) =>
      lineHeight(b) - lineHeight(a) ||
      digitCount(b) - digitCount(a) ||
      lineCenterY(a) - lineCenterY(b),
  )[0];
}

/** 从中文 OCR 文本中判断玩法；未读到返回 null。 */
export function detectPlayType(texts) {
  const joined = (Array.isArray(texts) ? texts : [texts]).filter(Boolean).join("\n");
  if (/复\s*式|胆\s*拖/.test(joined)) return "multiple";
  if (/单\s*式/.test(joined)) return "single";
  return null;
}

/**
 * 把各遍 OCR 解析出的投注行按 y 坐标聚类，再逐行投票。
 * @param {Array<{id?: string, lines: Array<{reds:number[],blues:number[],bbox?:object|null,confidence?:number|null}>}>} passResults
 */
export function fuseBets(passResults) {
  const passes = (Array.isArray(passResults) ? passResults : []).filter((pass) => pass && Array.isArray(pass.lines));
  const items = [];
  passes.forEach((pass, passIndex) => {
    for (const line of pass.lines) {
      if (!line?.bbox || !Array.isArray(line.reds) || !Array.isArray(line.blues)) continue;
      items.push({
        ...line,
        passIndex,
        cy: lineCenterY(line),
        height: lineHeight(line),
      });
    }
  });
  if (items.length === 0) return { rows: [], uncertainCount: 0, clusterCount: 0 };

  const medianHeight = median(items.map((item) => item.height).filter((height) => height > 0));
  const tolerance = Math.max(4, medianHeight * 0.45);
  items.sort((a, b) => a.cy - b.cy);
  const clusters = [];
  for (const item of items) {
    let best = null;
    let bestDistance = Infinity;
    for (const cluster of clusters) {
      const distance = Math.abs(item.cy - cluster.cy);
      if (distance <= tolerance && distance < bestDistance) {
        best = cluster;
        bestDistance = distance;
      }
    }
    if (best) {
      best.items.push(item);
      best.cy = best.items.reduce((sum, entry) => sum + entry.cy, 0) / best.items.length;
    } else {
      clusters.push({ cy: item.cy, items: [item] });
    }
  }

  const rows = [];
  let uncertainCount = 0;
  for (const cluster of clusters.sort((a, b) => a.cy - b.cy)) {
    // 同一遍里若同一行被重复解析，只保留置信度最高的一条，避免同一遍刷票。
    const perPass = new Map();
    for (const item of cluster.items) {
      const existing = perPass.get(item.passIndex);
      const confidence = Number.isFinite(item.confidence) ? Number(item.confidence) : 0;
      if (!existing || confidence > existing.confidence) {
        perPass.set(item.passIndex, { ...item, confidence });
      }
    }
    const votesByFingerprint = new Map();
    for (const item of perPass.values()) {
      const fingerprint = `${item.reds.join(",")}|${item.blues.join(",")}`;
      const vote = votesByFingerprint.get(fingerprint) ?? {
        fingerprint,
        reds: [...item.reds].sort((a, b) => a - b),
        blues: [...item.blues].sort((a, b) => a - b),
        count: 0,
        confidenceSum: 0,
        passIndexes: [],
        raw: item.raw ?? "",
        via: item.via ?? "",
      };
      vote.count += 1;
      vote.confidenceSum += item.confidence;
      vote.passIndexes.push(item.passIndex);
      votesByFingerprint.set(fingerprint, vote);
    }
    const votes = [...votesByFingerprint.values()].sort(
      (a, b) =>
        b.count - a.count ||
        b.confidenceSum / b.count - a.confidenceSum / a.count ||
        a.passIndexes[0] - b.passIndexes[0] ||
        a.fingerprint.localeCompare(b.fingerprint),
    );
    const top = votes[0];
    const tied = votes.length > 1 && votes[1].count === top.count;
    const uncertain = tied || top.count < 2;
    if (uncertain) uncertainCount += 1;
    rows.push({
      reds: top.reds,
      blues: top.blues,
      raw: top.raw,
      via: top.via,
      votes: top.count,
      totalPasses: perPass.size,
      uncertain,
      bbox: {
        x0: Math.min(...cluster.items.map((entry) => entry.bbox.x0)),
        y0: Math.min(...cluster.items.map((entry) => entry.bbox.y0)),
        x1: Math.max(...cluster.items.map((entry) => entry.bbox.x1)),
        y1: Math.max(...cluster.items.map((entry) => entry.bbox.y1)),
      },
    });
  }
  return { rows, uncertainCount, clusterCount: clusters.length };
}

/**
 * 对多个期号候选加权投票；出现并列第一时返回 null，宁可不填也不乱填。
 * @param {Array<{value: string, weight?: number}>} candidates
 */
export function voteIssue(candidates, currentYear = new Date().getFullYear()) {
  const scores = new Map();
  for (const candidate of Array.isArray(candidates) ? candidates : []) {
    const value = candidate?.value;
    if (typeof value !== "string" || !/^\d{7}$/.test(value)) continue;
    const weight = Number.isFinite(candidate.weight) && candidate.weight > 0 ? candidate.weight : 1;
    scores.set(value, (scores.get(value) ?? 0) + weight);
  }
  if (scores.size === 0) return { issue: null, scores: {} };
  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const scoresObject = Object.fromEntries(ranked);
  if (ranked.length > 1 && ranked[0][1] === ranked[1][1]) {
    // 票同时被读成两个年份时，优先选择离当前年份更近的期号（例如 2026150 优先于 2006150）。
    const tied = ranked.filter((entry) => entry[1] === ranked[0][1]);
    const distance = (value) => Math.abs(Number(value.slice(0, 4)) - currentYear);
    const minDistance = Math.min(...tied.map(([value]) => distance(value)));
    const closest = tied.filter(([value]) => distance(value) === minDistance);
    if (closest.length === 1) return { issue: closest[0][0], scores: scoresObject };
    // 同年份也并列时无法判断，宁可留空让用户核对，也不随便挑一个。
    return { issue: null, scores: scoresObject };
  }
  return { issue: ranked[0][0], scores: scoresObject };
}
