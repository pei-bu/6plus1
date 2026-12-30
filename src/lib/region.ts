/**
 * 在预处理后的灰度图里定位“号码表格”区域。
 *
 * 思路：找出尺寸像数字的小连通域，按行/列聚合成若干候选文字行；双色球票的
 * 多注号码通常表现为 3–5 行高度一致、右端对齐、行距均匀的候选行。找到后把
 * 该区域连同上方票头一起裁出，放大再做 OCR，避免桌面背景和胶带等噪声干扰。
 * 找不到可靠的号码行组时返回 null，调用方退回整图识别。
 */

export interface TicketRegion {
  /** 在预处理画布坐标系中的区域。 */
  x: number;
  y: number;
  width: number;
  height: number;
  /** 检测到的号码行数。 */
  rows: number;
  /** 行高（画布坐标）。 */
  rowHeight: number;
  /** 票头中字号最大的文字行（通常是“双色球 单式 2026150期”），找不到为 null。 */
  title: { x: number; y: number; width: number; height: number } | null;
}

interface Component {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  area: number;
}

interface TextLine {
  cy: number;
  h: number;
  comps: Component[];
}

interface RowCandidate {
  n: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  h: number;
  cy: number;
}

const ANALYSIS_MAX_WIDTH = 960;

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function findComponents(width: number, height: number, ink: Uint8Array): Component[] {
  const visited = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  const minH = 6;
  const maxH = 36;
  const minW = 2;
  const maxW = 38;
  const components: Component[] = [];

  for (let start = 0; start < ink.length; start += 1) {
    if (!ink[start] || visited[start]) continue;
    let top = 0;
    stack[top++] = start;
    visited[start] = 1;
    let minX = start % width;
    let maxX = minX;
    const startY = Math.floor(start / width);
    let minY = startY;
    let maxY = startY;
    let area = 0;
    while (top > 0) {
      const index = stack[--top];
      const y = Math.floor(index / width);
      const x = index - y * width;
      area += 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const next = ny * width + nx;
          if (ink[next] && !visited[next]) {
            visited[next] = 1;
            stack[top++] = next;
          }
        }
      }
    }
    const w = maxX - minX + 1;
    const h = maxY - minY + 1;
    if (
      h >= minH &&
      h <= maxH &&
      w >= minW &&
      w <= maxW &&
      area >= 4 &&
      area <= h * w * 0.92
    ) {
      components.push({ x0: minX, y0: minY, x1: maxX, y1: maxY, area });
    }
  }
  return components;
}

function groupIntoLines(components: Component[]): TextLine[] {
  const sorted = [...components].sort((a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2);
  const lines: TextLine[] = [];
  for (const component of sorted) {
    const cy = (component.y0 + component.y1) / 2;
    const h = component.y1 - component.y0 + 1;
    let best: TextLine | null = null;
    let bestDistance = Infinity;
    for (const line of lines) {
      const distance = Math.abs(cy - line.cy);
      if (
        distance < Math.max(2.5, 0.4 * Math.min(h, line.h)) &&
        h / line.h >= 0.55 &&
        h / line.h <= 1.8 &&
        distance < bestDistance
      ) {
        best = line;
        bestDistance = distance;
      }
    }
    if (best) {
      best.comps.push(component);
      best.cy =
        best.comps.reduce((sum, item) => sum + (item.y0 + item.y1) / 2, 0) / best.comps.length;
      best.h = best.comps.reduce((sum, item) => sum + (item.y1 - item.y0 + 1), 0) / best.comps.length;
    } else {
      lines.push({ cy, h, comps: [component] });
    }
  }
  return lines;
}

function rowCandidates(lines: TextLine[]): RowCandidate[] {
  const candidates: RowCandidate[] = [];
  for (const line of lines) {
    const comps = [...line.comps].sort((a, b) => a.x0 - b.x0);
    if (comps.length < 9) continue;
    // 先按水平方向切成若干段，桌面其他物品上的文字通常与票面隔着较大空隙。
    const runs: Component[][] = [];
    let current: Component[] = [comps[0]];
    for (let index = 1; index < comps.length; index += 1) {
      const previous = current[current.length - 1];
      const hh = Math.max(previous.y1 - previous.y0 + 1, comps[index].y1 - comps[index].y0 + 1);
      if (comps[index].x0 - previous.x1 > 2.6 * hh) {
        runs.push(current);
        current = [comps[index]];
      } else {
        current.push(comps[index]);
      }
    }
    runs.push(current);

    for (const run of runs) {
      // 合并同一字符被拆开的笔画。
      const glyphs: Component[] = [];
      for (const component of run) {
        const last = glyphs[glyphs.length - 1];
        if (last && component.x0 <= last.x1 + 1) {
          last.x0 = Math.min(last.x0, component.x0);
          last.y0 = Math.min(last.y0, component.y0);
          last.x1 = Math.max(last.x1, component.x1);
          last.y1 = Math.max(last.y1, component.y1);
          last.area += component.area;
        } else {
          glyphs.push({ ...component });
        }
      }
      if (glyphs.length < 9) continue;
      const heights = glyphs.map((glyph) => glyph.y1 - glyph.y0 + 1);
      const hmed = median(heights);
      const kept = glyphs.filter((glyph) => {
        const gh = glyph.y1 - glyph.y0 + 1;
        const gw = glyph.x1 - glyph.x0 + 1;
        return gh >= 0.55 * hmed && gh <= 1.8 * hmed && gw <= 2.2 * hmed;
      });
      if (kept.length < 9) continue;
      const x0 = Math.min(...kept.map((glyph) => glyph.x0));
      const x1 = Math.max(...kept.map((glyph) => glyph.x1));
      const y0 = Math.min(...kept.map((glyph) => glyph.y0));
      const y1 = Math.max(...kept.map((glyph) => glyph.y1));
      candidates.push({ n: kept.length, x0, x1, y0, y1, h: hmed, cy: (y0 + y1) / 2 });
    }
  }
  return candidates.sort((a, b) => a.cy - b.cy);
}

function consistentGroups(candidates: RowCandidate[]): RowCandidate[][] {
  const groups: RowCandidate[][] = [];
  for (let start = 0; start < candidates.length; start += 1) {
    const group: RowCandidate[] = [candidates[start]];
    let sumH = candidates[start].h;
    let sumX0 = candidates[start].x0;
    let sumX1 = candidates[start].x1;
    let last = candidates[start];
    for (let index = start + 1; index < candidates.length && group.length < 12; index += 1) {
      const next = candidates[index];
      const meanH = sumH / group.length;
      const meanX0 = sumX0 / group.length;
      const meanX1 = sumX1 / group.length;
      const centerGap = next.cy - last.cy;
      const width = Math.max(1, meanX1 - meanX0);
      // 某些行末尾的蓝球/倍数会粘连成过宽的连通域而被过滤，右端可能缩短约 4 行高；
      // 右端容差放宽到 5 行高，左端对齐仍能把缩进的票头行排除在外。
      const rightAligned = Math.abs(next.x1 - meanX1) <= Math.max(next.h * 5, width * 0.2);
      // 投注号码行的左右边界都应对齐；销售时间/金额等票头行通常左端缩进很多，
      // 不能让它们混进号码行组，否则会把顶部大标题/Logo 一起裁进来。
      const leftAligned = Math.abs(next.x0 - meanX0) <= Math.max(next.h * 3.5, width * 0.15);
      const overlap =
        Math.min(next.x1, meanX1) - Math.max(next.x0, meanX0) >= 0.5 * Math.min(width, next.x1 - next.x0);
      const heightOk = next.h >= 0.7 * meanH && next.h <= 1.4 * meanH;
      const gapOk = centerGap >= 0.65 * meanH && centerGap <= 4.5 * meanH;
      if (!heightOk || !rightAligned || !leftAligned || !overlap || !gapOk) break;
      group.push(next);
      sumH += next.h;
      sumX0 += next.x0;
      sumX1 += next.x1;
      last = next;
    }
    groups.push(group);
  }
  return groups;
}

export function detectTicketRegion(canvas: HTMLCanvasElement): TicketRegion | null {
  const sourceWidth = canvas.width;
  const sourceHeight = canvas.height;
  if (sourceWidth < 80 || sourceHeight < 80) return null;
  const downscale = Math.min(1, ANALYSIS_MAX_WIDTH / sourceWidth);
  const width = Math.max(1, Math.round(sourceWidth * downscale));
  const height = Math.max(1, Math.round(sourceHeight * downscale));
  const analysis = document.createElement("canvas");
  analysis.width = width;
  analysis.height = height;
  const ctx = analysis.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(canvas, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const gray = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < gray.length; i += 1, p += 4) {
    gray[i] = Math.round(pixels[p] * 0.299 + pixels[p + 1] * 0.587 + pixels[p + 2] * 0.114);
  }

  // 积分图求局部平均亮度：比文字暗的像素视为墨迹，可抵御光照不均。
  const radius = Math.max(4, Math.round(Math.min(width, height) / 77));
  const integral = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let rowSum = 0;
    const rowOffset = (y + 1) * (width + 1);
    const previousRowOffset = y * (width + 1);
    for (let x = 0; x < width; x += 1) {
      rowSum += gray[y * width + x];
      integral[rowOffset + x + 1] = integral[previousRowOffset + x + 1] + rowSum;
    }
  }
  const ink = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height - 1, y + radius);
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width - 1, x + radius);
      const sum =
        integral[(y1 + 1) * (width + 1) + (x1 + 1)] -
        integral[y0 * (width + 1) + (x1 + 1)] -
        integral[(y1 + 1) * (width + 1) + x0] +
        integral[y0 * (width + 1) + x0];
      const actualArea = (y1 - y0 + 1) * (x1 - x0 + 1);
      const mean = sum / actualArea;
      if (mean - gray[y * width + x] > 22) ink[y * width + x] = 1;
    }
  }

  const components = findComponents(width, height, ink);
  const lines = groupIntoLines(components);
  const candidates = rowCandidates(lines);
  const groups = consistentGroups(candidates);
  const validGroups = groups.filter((group) => group.length >= 3);
  if (validGroups.length === 0) return null;
  const best = validGroups.sort((a, b) => {
    const rowsDiff = b.length - a.length;
    if (rowsDiff !== 0) return rowsDiff;
    const glyphsA = a.reduce((sum, row) => sum + row.n, 0);
    const glyphsB = b.reduce((sum, row) => sum + row.n, 0);
    return glyphsB - glyphsA;
  })[0];

  const rowHeight = median(best.map((row) => row.h));
  const minX = Math.min(...best.map((row) => row.x0));
  const maxX = Math.max(...best.map((row) => row.x1));
  const minY = Math.min(...best.map((row) => row.y0));
  const maxY = Math.max(...best.map((row) => row.y1));
  const left = Math.max(0, minX - rowHeight * 2);
  const right = Math.min(width - 1, maxX + rowHeight * 2);
  // 向上留出约 7 行的高度，把期号/金额/销售时间等票头一并纳入识别区。
  const top = Math.max(0, minY - rowHeight * 7);
  const bottom = Math.min(height - 1, maxY + rowHeight * 2);
  const regionWidth = right - left + 1;
  const regionHeight = bottom - top + 1;
  if (regionWidth < 80 || regionHeight < 80) return null;
  // 号码行上方、高度约为号码行 1.4–3.5 倍且与号码行水平重叠的候选，就是票头标题行。
  const groupLeft = minX;
  const groupRight = maxX;
  const titleCandidates = candidates.filter((candidate) => {
    if (candidate.cy >= minY) return false;
    if (candidate.h < rowHeight * 1.35 || candidate.h > rowHeight * 3.5) return false;
    const overlap = Math.min(candidate.x1, groupRight) - Math.max(candidate.x0, groupLeft);
    return overlap >= 0.4 * Math.max(1, candidate.x1 - candidate.x0);
  });
  const titleRow =
    titleCandidates.sort(
      (a, b) => b.h - a.h || b.n - a.n || a.cy - b.cy,
    )[0] ?? null;
  return {
    x: left / downscale,
    y: top / downscale,
    width: regionWidth / downscale,
    height: regionHeight / downscale,
    rows: best.length,
    rowHeight: rowHeight / downscale,
    title: titleRow
      ? {
          x: titleRow.x0 / downscale,
          y: titleRow.y0 / downscale,
          width: Math.max(1, (titleRow.x1 - titleRow.x0 + 1) / downscale),
          height: Math.max(1, (titleRow.y1 - titleRow.y0 + 1) / downscale),
        }
      : null,
  };
}
