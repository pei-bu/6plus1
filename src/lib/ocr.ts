import Tesseract from "tesseract.js";
import { detectIssue, extractOcrPageLines, parseTicketPage } from "../../shared/ticket-parser.mjs";
import { chooseTitleLine, detectPlayType, fuseBets, voteIssue } from "../../shared/ticket-consensus.mjs";
import type { PreparedTicketImage } from "./image";
import { detectTicketRegion } from "./region";

const { createWorker, OEM, PSM } = Tesseract;

const DIGIT_WHITELIST = "0123456789+-*[]()/.:, ";

type ProgressFn = (progress: number, label: string) => void;

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface OcrPageLine {
  text: string;
  bbox: Box | null;
  confidence: number | null;
}

interface ParsedBetLine {
  reds: number[];
  blues: number[];
  raw: string;
  via: string;
  bbox: Box | null;
  confidence: number | null;
}

interface ParsedPage {
  issue: string | null;
  lines: ParsedBetLine[];
  rawText: string;
  playType: "single" | "multiple";
}

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface TicketRegionInfo extends Rect {
  rows: number;
  rowHeight: number;
  title: Rect | null;
}

interface PassDefinition {
  id: string;
  mode: "gray" | "binary";
  scale: number;
  unsharp?: number;
  padding?: number;
  rect?: Rect;
  range: [number, number];
  label: string;
}

interface RecognizedPass {
  id: string;
  rect: Rect;
  scale: number;
  canvas: HTMLCanvasElement;
  lines: OcrPageLine[];
  rawText: string;
}

interface IssueCandidate {
  value: string;
  weight: number;
}

interface WorkStage {
  start: number;
  end: number;
  label: string;
}

let engWorkerPromise: Promise<Tesseract.Worker> | null = null;
let cnWorkerPromise: Promise<Tesseract.Worker> | null = null;
let currentLogger: ProgressFn | null = null;
let activeStage: WorkStage | null = null;

export interface TicketOcrResult {
  issue: string | null;
  lines: Array<{
    reds: number[];
    blues: number[];
    raw?: string;
    via?: string;
    uncertain?: boolean;
  }>;
  rawText: string;
  rawLines: string[];
  /** 票面玩法；读到“单式/复式/胆拖”时 detected 为 true。 */
  playType: "single" | "multiple";
  playTypeDetected: boolean;
  /** 数字识别里出现过“多于 6 红 / 多于 1 蓝”的行，需要靠玩法文字消除歧义。 */
  hadAmbiguousRows: boolean;
  /** 多遍识别仍有分歧的行号（从 1 开始）。 */
  uncertainRows: number[];
  /** 本次实际执行的数字 OCR 遍数，以及是否使用了自动裁出的票面区域。 */
  passesUsed: number;
  regionUsed: boolean;
}

function assetUrl(relative: string): string {
  return new URL(relative, document.baseURI).toString();
}

function clampProgress(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

function onWorkerLog(message: Tesseract.LoggerMessage): void {
  if (!currentLogger || !activeStage) return;
  const raw = clampProgress(message.progress);
  const status = message.status ?? "";
  if (/recognizing text/i.test(status)) {
    currentLogger(activeStage.start + (activeStage.end - activeStage.start) * raw, activeStage.label);
  } else if (/loading language traineddata/i.test(status)) {
    currentLogger(activeStage.start, "正在加载本机字库");
  } else if (/loading tesseract core|initializing tesseract|initializing api/i.test(status)) {
    currentLogger(activeStage.start, "正在准备本机识别引擎");
  }
}

function setStage(range: [number, number], label: string): void {
  activeStage = { start: range[0], end: range[1], label };
  currentLogger?.(range[0], label);
}

function createEngWorker(): Promise<Tesseract.Worker> {
  return createWorker("eng", OEM.LSTM_ONLY, {
    workerPath: assetUrl("tesseract/worker.min.js"),
    corePath: assetUrl("tesseract/"),
    langPath: assetUrl("tessdata/"),
    gzip: true,
    logger: onWorkerLog,
    errorHandler: (error: unknown) => {
      console.warn("[ocr] worker error:", error);
    },
  }).then(async (worker) => {
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      tessedit_char_whitelist: DIGIT_WHITELIST,
      preserve_interword_spaces: "1",
      user_defined_dpi: "300",
    });
    return worker;
  });
}

function createCnWorker(): Promise<Tesseract.Worker> {
  return createWorker("chi_sim", OEM.LSTM_ONLY, {
    workerPath: assetUrl("tesseract/worker.min.js"),
    corePath: assetUrl("tesseract/"),
    langPath: assetUrl("tessdata/"),
    gzip: true,
    logger: onWorkerLog,
    errorHandler: (error: unknown) => {
      console.warn("[ocr] worker error:", error);
    },
  }).then(async (worker) => {
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_LINE,
      preserve_interword_spaces: "1",
      user_defined_dpi: "300",
    });
    return worker;
  });
}

function getEngWorker(): Promise<Tesseract.Worker> {
  if (!engWorkerPromise) {
    engWorkerPromise = createEngWorker().catch((error) => {
      engWorkerPromise = null;
      throw error;
    });
  }
  return engWorkerPromise;
}

function getCnWorker(): Promise<Tesseract.Worker> {
  if (!cnWorkerPromise) {
    cnWorkerPromise = createCnWorker().catch((error) => {
      cnWorkerPromise = null;
      throw error;
    });
  }
  return cnWorkerPromise;
}

/** 在后台预加载识别引擎与字库，让第一次按快门后少等一会儿。 */
export function warmUpOcr(): void {
  void getEngWorker()
    .then(() => getCnWorker().catch(() => undefined))
    .catch(() => {
      // 真正识别时会再次加载并向用户展示错误/手动录入入口。
    });
}

function safeDetectRegion(
  analysisCanvas: HTMLCanvasElement,
  targetCanvas: HTMLCanvasElement,
): { region: TicketRegionInfo; rowHeight: number } | null {
  try {
    const region = detectTicketRegion(analysisCanvas);
    if (!region) return null;
    const factorX = targetCanvas.width / analysisCanvas.width;
    const factorY = targetCanvas.height / analysisCanvas.height;
    const x = Math.max(0, Math.floor(region.x * factorX));
    const y = Math.max(0, Math.floor(region.y * factorY));
    const width = Math.max(1, Math.min(targetCanvas.width - x, Math.ceil(region.width * factorX)));
    const height = Math.max(1, Math.min(targetCanvas.height - y, Math.ceil(region.height * factorY)));
    const rect = {
      x,
      y,
      width,
      height,
    };
    const title = region.title
      ? {
          x: Math.max(0, Math.floor(region.title.x * factorX)),
          y: Math.max(0, Math.floor(region.title.y * factorY)),
          width: Math.max(1, Math.ceil(region.title.width * factorX)),
          height: Math.max(1, Math.ceil(region.title.height * factorY)),
        }
      : null;
    return {
      region: { ...rect, rows: region.rows, rowHeight: region.rowHeight * factorY, title },
      rowHeight: region.rowHeight * factorY,
    };
  } catch (error) {
    console.warn("[ocr] 票面区域检测失败，将使用整图识别", error);
    return null;
  }
}

function otsuThreshold(pixels: Uint8ClampedArray): number {
  const histogram = new Uint32Array(256);
  let total = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const value = Math.round(pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114);
    histogram[value] += 1;
    total += 1;
  }
  let sum = 0;
  for (let i = 0; i < 256; i += 1) sum += i * histogram[i];
  let sumBackground = 0;
  let weightBackground = 0;
  let bestVariance = -1;
  let threshold = 128;
  for (let i = 0; i < 256; i += 1) {
    weightBackground += histogram[i];
    if (weightBackground === 0) continue;
    const weightForeground = total - weightBackground;
    if (weightForeground === 0) break;
    sumBackground += i * histogram[i];
    const meanBackground = sumBackground / weightBackground;
    const meanForeground = (sum - sumBackground) / weightForeground;
    const variance = weightBackground * weightForeground * (meanBackground - meanForeground) ** 2;
    if (variance > bestVariance) {
      bestVariance = variance;
      threshold = i;
    }
  }
  return threshold;
}

/** 轻量 USM 锐化：补偿放大后的模糊，让细小的热敏数字边缘更清楚。 */
function applyUnsharpMask(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  amount = 1.1,
  threshold = 2,
): void {
  const imageData = ctx.getImageData(0, 0, width, height);
  const pixels = imageData.data;
  const source = new Float32Array(width * height);
  for (let i = 0, p = 0; i < source.length; i += 1, p += 4) {
    source[i] = pixels[p] * 0.299 + pixels[p + 1] * 0.587 + pixels[p + 2] * 0.114;
  }
  const kernel = [1 / 16, 4 / 16, 6 / 16, 4 / 16, 1 / 16];
  const horizontal = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      for (let k = -2; k <= 2; k += 1) {
        const xx = Math.min(width - 1, Math.max(0, x + k));
        sum += source[y * width + xx] * kernel[k + 2];
      }
      horizontal[y * width + x] = sum;
    }
  }
  const blurred = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      for (let k = -2; k <= 2; k += 1) {
        const yy = Math.min(height - 1, Math.max(0, y + k));
        sum += horizontal[yy * width + x] * kernel[k + 2];
      }
      blurred[y * width + x] = sum;
    }
  }
  for (let i = 0, p = 0; i < source.length; i += 1, p += 4) {
    const diff = source[i] - blurred[i];
    const value = Math.abs(diff) > threshold ? source[i] + diff * amount : source[i];
    const mapped = Math.max(0, Math.min(255, Math.round(value)));
    pixels[p] = mapped;
    pixels[p + 1] = mapped;
    pixels[p + 2] = mapped;
    pixels[p + 3] = 255;
  }
  ctx.putImageData(imageData, 0, 0);
}

/** 在指定区域内把彩色像素转成灰度，并按 1%/99% 分位拉伸对比度。 */
function normalizeRegionToGray(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  if (width <= 0 || height <= 0) return;
  const imageData = ctx.getImageData(x, y, width, height);
  const pixels = imageData.data;
  const total = width * height;
  const histogram = new Uint32Array(256);
  const gray = new Uint8Array(total);
  for (let i = 0, p = 0; i < total; i += 1, p += 4) {
    const value = Math.round(pixels[p] * 0.299 + pixels[p + 1] * 0.587 + pixels[p + 2] * 0.114);
    gray[i] = value;
    histogram[value] += 1;
  }
  const percentile = (ratio: number) => {
    const target = total * ratio;
    let running = 0;
    for (let i = 0; i < 256; i += 1) {
      running += histogram[i];
      if (running >= target) return i;
    }
    return 255;
  };
  let low = percentile(0.01);
  let high = percentile(0.99);
  if (high - low < 24) {
    low = 0;
    high = 255;
  }
  const range = Math.max(1, high - low);
  for (let i = 0, p = 0; i < total; i += 1, p += 4) {
    const mapped = Math.max(0, Math.min(255, Math.round(((gray[i] - low) / range) * 255)));
    pixels[p] = mapped;
    pixels[p + 1] = mapped;
    pixels[p + 2] = mapped;
    pixels[p + 3] = 255;
  }
  ctx.putImageData(imageData, x, y);
}

/** 从原始彩色图裁出一块，做灰度拉伸、锐化、放大，并可选二值化。 */
function buildVariant(
  source: HTMLCanvasElement,
  rect: Rect,
  scale: number,
  mode: "gray" | "binary",
  unsharpAmount = 1.1,
  padding = 24,
): HTMLCanvasElement {
  const width = Math.max(1, Math.round(rect.width * scale));
  const height = Math.max(1, Math.round(rect.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width + padding * 2;
  canvas.height = height + padding * 2;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("当前设备不支持图片处理");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height, padding, padding, width, height);
  normalizeRegionToGray(ctx, padding, padding, width, height);
  applyUnsharpMask(ctx, canvas.width, canvas.height, unsharpAmount);
  if (mode === "binary") {
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    // 仅根据裁切区域计算阈值，避免白色边框影响 Otsu 结果。
    const regionImage = ctx.getImageData(padding, padding, width, height);
    const threshold = otsuThreshold(regionImage.data);
    const pixels = imageData.data;
    for (let yy = 0; yy < height; yy += 1) {
      for (let xx = 0; xx < width; xx += 1) {
        const p = ((yy + padding) * canvas.width + (xx + padding)) * 4;
        const mapped = pixels[p] > threshold ? 255 : 0;
        pixels[p] = mapped;
        pixels[p + 1] = mapped;
        pixels[p + 2] = mapped;
        pixels[p + 3] = 255;
      }
    }
    ctx.putImageData(imageData, 0, 0);
  }
  return canvas;
}

async function recognizePass(
  worker: Tesseract.Worker,
  id: string,
  rect: Rect,
  scale: number,
  mode: "gray" | "binary",
  source: HTMLCanvasElement,
  range: [number, number],
  label: string,
  unsharpAmount = 1.1,
  padding = 24,
): Promise<RecognizedPass> {
  const canvas = buildVariant(source, rect, scale, mode, unsharpAmount, padding);
  // 引擎可能刚被单行模式（标题期号）使用过，每次整页识别前必须切回单块模式。
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
  activeStage = { start: range[0], end: range[1], label };
  currentLogger?.(range[0], label);
  const result = await worker.recognize(canvas, {}, { blocks: true, text: true });
  const data = result.data as unknown as { blocks?: unknown[]; text?: string };
  const lines = extractOcrPageLines({ blocks: data.blocks, text: data.text ?? "" }) as OcrPageLine[];
  const localLines = lines.map((line) => ({
    text: line.text,
    confidence: line.confidence,
    bbox: line.bbox
      ? {
          x0: line.bbox.x0 / scale,
          y0: line.bbox.y0 / scale,
          x1: line.bbox.x1 / scale,
          y1: line.bbox.y1 / scale,
        }
      : null,
  }));
  return { id, rect, scale, canvas, lines: localLines, rawText: data.text ?? "" };
}

async function recognizeLine(
  worker: Tesseract.Worker,
  source: HTMLCanvasElement,
  rect: Rect,
  horizontal: number,
  vertical: number,
  range: [number, number],
  label: string,
): Promise<string> {
  const padding = 24;
  const scaledWidth = Math.max(1, Math.round(rect.width * horizontal));
  const scaledHeight = Math.max(1, Math.round(rect.height * vertical));
  const canvas = document.createElement("canvas");
  canvas.width = scaledWidth + padding * 2;
  canvas.height = scaledHeight + padding * 2;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height, padding, padding, scaledWidth, scaledHeight);
  normalizeRegionToGray(ctx, padding, padding, scaledWidth, scaledHeight);
  applyUnsharpMask(ctx, canvas.width, canvas.height);
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
  activeStage = { start: range[0], end: range[1], label };
  currentLogger?.(range[0], label);
  const result = await worker.recognize(canvas);
  return String((result.data as unknown as { text?: string }).text ?? "");
}

async function recognizeChineseBlock(
  worker: Tesseract.Worker,
  canvas: HTMLCanvasElement,
  range: [number, number],
  label: string,
): Promise<string> {
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
  activeStage = { start: range[0], end: range[1], label };
  currentLogger?.(range[0], label);
  const result = await worker.recognize(canvas);
  return String((result.data as unknown as { text?: string }).text ?? "");
}

function lineLocalBox(line: { bbox: Box | null }): Box | null {
  return line.bbox;
}

function titleCropRect(
  titleLine: { bbox: Box | null },
  baseRect: Rect,
  source: HTMLCanvasElement,
): Rect | null {
  const bbox = lineLocalBox(titleLine);
  if (!bbox) return null;
  const height = Math.max(1, bbox.y1 - bbox.y0);
  const padX = height * 0.25;
  const padY = height * 0.25;
  const x0 = Math.max(0, Math.floor(baseRect.x + bbox.x0 - padX));
  const y0 = Math.max(0, Math.floor(baseRect.y + bbox.y0 - padY));
  const x1 = Math.min(source.width, Math.ceil(baseRect.x + bbox.x1 + padX));
  const y1 = Math.min(source.height, Math.ceil(baseRect.y + bbox.y1 + padY));
  if (x1 - x0 < 20 || y1 - y0 < 12) return null;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

function parsePass(pass: RecognizedPass, playType: "single" | "multiple"): ParsedPage {
  return parseTicketPage(pass.lines, { playType }) as ParsedPage;
}

function summarizePasses(passes: RecognizedPass[]) {
  return passes.map((pass) => ({
    id: pass.id,
    scale: pass.scale,
    lines: pass.lines.length,
    text: pass.rawText.slice(0, 4000),
  }));
}

/** 记录仅在 localStorage.debugOcr=1 时保留的调试信息（不写入文件、不上传）。 */
function storeDebugInfo(info: Record<string, unknown>): void {
  try {
    if (localStorage.getItem("qiupiaojia.debugOcr") !== "1") return;
    (window as unknown as { __lastOcr?: unknown }).__lastOcr = info;
  } catch {
    // 调试开关失败不影响识别
  }
}

interface FusedRow {
  reds: number[];
  blues: number[];
  uncertain: boolean;
  raw: string;
  via: string;
  votes: number;
}

interface AttemptOutcome {
  region: TicketRegionInfo | null;
  useRegion: boolean;
  passes: RecognizedPass[];
  issue: string | null;
  issueCandidates: IssueCandidate[];
  issueScores: Record<string, number>;
  titleNumberTexts: string[];
  titleText: string;
  chinesePageText: string;
  playType: "single" | "multiple";
  playTypeDetected: boolean;
  looksAmbiguous: boolean;
  fused: { rows: FusedRow[]; uncertainCount: number };
  combinedRawText: string;
  rawLines: string[];
}

/** 对一种裁切范围完整执行一遍“数字多遍 + 中文票头 + 投票/复核”。 */
async function runAttempt(args: {
  worker: Tesseract.Worker;
  prepared: HTMLCanvasElement;
  region: TicketRegionInfo | null;
  useRegion: boolean;
  span: [number, number];
  onProgress?: ProgressFn;
}): Promise<AttemptOutcome> {
  const { worker, prepared, region, useRegion, span, onProgress } = args;
  // 自动区域略收紧；识别时再向上多留半行，保留完整的流水号/期号行，版面更稳定。
  const expandX = useRegion ? (region?.rowHeight ?? 0) * 0.1 : 0;
  const expandTop = useRegion ? (region?.rowHeight ?? 0) * 0.5 : 0;
  const baseRect: Rect = useRegion
    ? {
        x: Math.max(0, Math.floor(region!.x - expandX)),
        y: Math.max(0, Math.floor(region!.y - expandTop)),
        width: Math.ceil(region!.width + expandX + 2),
        height: Math.ceil(region!.height + expandTop),
      }
    : { x: 0, y: 0, width: prepared.width, height: prepared.height };
  const at = (start: number, end: number): [number, number] => [
    span[0] + (span[1] - span[0]) * start,
    span[0] + (span[1] - span[0]) * end,
  ];
  const passes: RecognizedPass[] = [];
  const passDefinitions: PassDefinition[] = useRegion
    ? [
        { id: "gray-2x", mode: "gray", scale: 2, range: at(0.02, 0.24), label: "正在读取票面号码" },
        { id: "binary-2x", mode: "binary", scale: 2, range: at(0.24, 0.46), label: "正在复核票面号码" },
      ]
    : [
        { id: "gray-1x", mode: "gray", scale: 1, range: at(0.02, 0.24), label: "正在读取票面号码" },
        { id: "binary-1x", mode: "binary", scale: 1, range: at(0.24, 0.46), label: "正在复核票面号码" },
      ];

  for (const definition of passDefinitions) {
    passes.push(
      await recognizePass(
        worker,
        definition.id,
        baseRect,
        definition.scale,
        definition.mode,
        prepared,
        definition.range,
        definition.label,
      ),
    );
  }

  const issueCandidates: IssueCandidate[] = [];
  for (const pass of passes) {
    for (const line of pass.lines) {
      const issue = detectIssue([line]) as string | null;
      if (issue) issueCandidates.push({ value: issue, weight: 1 });
    }
  }
  const multipPages = passes.map((pass) => parsePass(pass, "multiple"));
  const multipFused = fuseBets(multipPages.map((page, index) => ({ id: passes[index].id, lines: page.lines }))) as {
    rows: Array<{ reds: number[]; blues: number[] }>;
    uncertainCount: number;
    clusterCount: number;
  };
  const expectedRows = useRegion ? region?.rows ?? 0 : 0;
  const looksAmbiguous =
    multipFused.rows.length === 0 ||
    multipFused.rows.some((row) => row.reds.length !== 6 || row.blues.length !== 1) ||
    (expectedRows > 0 && multipFused.rows.length < expectedRows);

  // 期号优先用英文数字模型单独读取标题行右侧。中文模型容易把 6 读成 0，
  // 因此中文字库只负责“单式/复式”等玩法文字，不用它给出的期号数字。
  const titleNumberTexts: string[] = [];
  if (useRegion) {
    let titleInk: Rect | null = region?.title ? { ...region.title } : null;
    if (!titleInk) {
      // 图像分析没找到标题行时，退回使用数字 OCR 返回的行框（取其中最高的一行）。
      const titleLine = chooseTitleLine(passes[0].lines, baseRect.height) as { bbox: Box | null } | null;
      if (titleLine?.bbox) {
        const bbox = titleLine.bbox;
        titleInk = {
          x: baseRect.x + bbox.x0,
          y: baseRect.y + bbox.y0,
          width: Math.max(1, bbox.x1 - bbox.x0),
          height: Math.max(1, bbox.y1 - bbox.y0),
        };
      }
    }
    if (titleInk) {
      const title = titleInk;
      const padX = Math.max(4, title.height * 0.12);
      const padY = Math.max(6, title.height * 0.12);
      const startX = title.x + title.width * 0.38;
      const x0 = Math.max(0, Math.floor(startX - padX));
      const x1 = Math.min(prepared.width, Math.ceil(title.x + title.width + padX));
      const y0 = Math.max(0, Math.floor(title.y - padY));
      const y1 = Math.min(prepared.height, Math.ceil(title.y + title.height + padY));
      if (x1 - x0 >= 20 && y1 - y0 >= 12) {
        const numberRect = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
        const variants = [
          { horizontal: 2.8, vertical: 1.5, range: at(0.47, 0.505) },
          { horizontal: 2.0, vertical: 1.0, range: at(0.505, 0.54) },
        ];
        for (const variant of variants) {
          const text = await recognizeLine(
            worker,
            prepared,
            numberRect,
            variant.horizontal,
            variant.vertical,
            variant.range,
            "正在读取期号",
          );
          titleNumberTexts.push(text);
          const issue = detectIssue([text]) as string | null;
          if (issue) issueCandidates.push({ value: issue, weight: 2 });
        }
      }
    }
  }

  const needsChinese =
    looksAmbiguous || issueCandidates.length === 0 || (expectedRows > 0 && multipFused.rows.length < expectedRows);

  let playTypeHint: "single" | "multiple" | null = null;
  let titleText = "";
  let chinesePageText = "";
  if (needsChinese) {
    try {
      const cnWorker = await getCnWorker();
      if (useRegion) {
        let rect: Rect | null = null;
        if (region?.title) {
          // 优先使用图像分析直接定位到的标题行；它比 OCR 返回的行框稳定得多。
          const title = region.title;
          const pad = Math.max(6, title.height * 0.25);
          const x0 = Math.max(0, Math.floor(title.x - pad));
          const y0 = Math.max(0, Math.floor(title.y - pad));
          const x1 = Math.min(prepared.width, Math.ceil(title.x + title.width + pad));
          const y1 = Math.min(prepared.height, Math.ceil(title.y + title.height + pad));
          if (x1 - x0 >= 20 && y1 - y0 >= 12) {
            rect = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
          }
        }
        if (!rect) {
          const titleLine = chooseTitleLine(passes[0].lines, baseRect.height) as { bbox: Box | null } | null;
          if (titleLine) rect = titleCropRect(titleLine, baseRect, prepared);
        }
        if (rect) {
          titleText = await recognizeLine(
            cnWorker,
            prepared,
            rect,
            3.2,
            1.5,
            at(0.54, 0.61),
            "正在读取期号与玩法",
          );
          const titleType = detectPlayType([titleText]) as "single" | "multiple" | null;
          if (titleType) playTypeHint = titleType;
        }
      }
      if (!playTypeHint || issueCandidates.length === 0) {
        const pageCanvas = useRegion ? passes[0].canvas : prepared;
        chinesePageText = await recognizeChineseBlock(cnWorker, pageCanvas, at(0.61, 0.68), "正在核对票面文字");
        const pageType = detectPlayType([chinesePageText]) as "single" | "multiple" | null;
        if (pageType && !playTypeHint) playTypeHint = pageType;
        const pageIssue = detectIssue([chinesePageText]) as string | null;
        // 中文字库的数字识别明显弱于英文数字模型；只有数字模型完全没给出期号时，
        // 才把它当作兜底，避免把正确期号投票“带偏”。
        if (pageIssue && issueCandidates.length === 0) {
          const contextual = /期号|第\s*\d{7}\s*期|期/.test(chinesePageText);
          issueCandidates.push({ value: pageIssue, weight: contextual ? 2 : 1 });
        }
      }
    } catch (error) {
      // 中文字库加载失败不应让整次识别失败：仍用数字结果生成草稿，期号按未识别处理。
      console.warn("[ocr] 中文票头识别不可用，继续使用数字识别结果", error);
    }
  }

  const playType: "single" | "multiple" = playTypeHint ?? "single";
  const playTypeDetected = Boolean(playTypeHint);
  const issueVote = voteIssue(issueCandidates) as { issue: string | null; scores: Record<string, number> };
  const issue = issueVote.issue;

  const fuseCurrent = () => {
    const pages = passes.map((pass) => parsePass(pass, playType));
    const fused = fuseBets(pages.map((page, index) => ({ id: passes[index].id, lines: page.lines }))) as {
      rows: FusedRow[];
      uncertainCount: number;
    };
    return { pages, fused };
  };
  let current = fuseCurrent();

  const extraDefinitions: PassDefinition[] = useRegion
    ? [
        { id: "binary-3x", mode: "binary", scale: 3, range: at(0.72, 0.745), label: "正在消除识别歧义" },
        {
          id: "binary-3x-p20",
          mode: "binary",
          scale: 3,
          padding: 20,
          range: at(0.745, 0.77),
          label: "正在复核疑难号码",
        },
        { id: "binary-2.5x", mode: "binary", scale: 2.5, range: at(0.77, 0.79), label: "正在复核疑难号码" },
        { id: "binary-2.75x", mode: "binary", scale: 2.75, range: at(0.79, 0.81), label: "正在复核疑难号码" },
        { id: "binary-2.25x", mode: "binary", scale: 2.25, range: at(0.81, 0.83), label: "正在复核疑难号码" },
        {
          id: "binary-2x-u15",
          mode: "binary",
          scale: 2,
          unsharp: 1.5,
          range: at(0.83, 0.85),
          label: "正在复核疑难号码",
        },
        {
          id: "gray-2x-auto",
          mode: "gray",
          scale: 2,
          unsharp: 1.4,
          padding: 20,
          range: at(0.85, 0.88),
          label: "正在复核疑难号码",
        },
        { id: "gray-3x", mode: "gray", scale: 3, range: at(0.88, 0.91), label: "正在复核疑难号码" },
        { id: "gray-2x-u15", mode: "gray", scale: 2, unsharp: 1.5, range: at(0.91, 0.94), label: "正在复核疑难号码" },
      ]
    : [
        { id: "gray-1.5x", mode: "gray", scale: 1.5, range: at(0.72, 0.85), label: "正在消除识别歧义" },
        { id: "binary-1.5x", mode: "binary", scale: 1.5, range: at(0.85, 0.98), label: "正在复核疑难号码" },
      ];
  const needsMore = () =>
    current.fused.uncertainCount > 0 ||
    current.fused.rows.length === 0 ||
    (expectedRows > 0 && current.fused.rows.length < expectedRows);
  for (const definition of extraDefinitions) {
    if (!needsMore()) break;
    const extraRect = definition.rect ?? baseRect;
    const recognized = await recognizePass(
      worker,
      definition.id,
      extraRect,
      definition.scale,
      definition.mode,
      prepared,
      definition.range,
      definition.label,
      definition.unsharp ?? 1.1,
      definition.padding ?? 24,
    );
    // 额外复核可能用了不同裁切框；把行坐标换算回主裁切框，才能与其他遍对齐投票。
    const offsetX = extraRect.x - baseRect.x;
    const offsetY = extraRect.y - baseRect.y;
    if (offsetX !== 0 || offsetY !== 0) {
      recognized.lines = recognized.lines.map((line) =>
        line.bbox
          ? {
              ...line,
              bbox: {
                x0: line.bbox.x0 + offsetX,
                y0: line.bbox.y0 + offsetY,
                x1: line.bbox.x1 + offsetX,
                y1: line.bbox.y1 + offsetY,
              },
            }
          : line,
      );
    }
    passes.push(recognized);
    current = fuseCurrent();
  }

  const combinedRawText = [
    ...passes.map((pass) => `===== ${pass.id} =====\n${pass.rawText}`),
    titleText ? `===== chinese-title =====\n${titleText}` : "",
    chinesePageText ? `===== chinese-page =====\n${chinesePageText}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return {
    region,
    useRegion,
    passes,
    issue,
    issueCandidates,
    issueScores: issueVote.scores,
    titleNumberTexts,
    titleText,
    chinesePageText,
    playType,
    playTypeDetected,
    looksAmbiguous,
    fused: current.fused,
    combinedRawText,
    rawLines: passes[0]?.lines.map((line) => line.text) ?? [],
  };
}

/**
 * 完全在本机识别一张票面。调用方应只在用户确认后保存解析结果。
 *
 * 流程：自动定位票面文字区 → 用英文数字模型做 2 遍不同预处理 OCR → 用中文模型
 * 读取票头“单式/复式”和期号（必要时再读整页）→ 按行位置对所有数字 OCR 结果投票；
 * 若仍有分歧/缺行，再做 1–2 遍高分辨率复核。若裁出的区域没有读到完整号码，
 * 自动退回整图重新识别。返回的行不保证绝对正确，界面会强制进入“核对票面”步骤。
 */
export async function recognizeTicketImage(
  image: PreparedTicketImage,
  onProgress?: ProgressFn,
): Promise<TicketOcrResult> {
  currentLogger = onProgress ?? null;
  const prepared = image.ocrCanvas;
  const source = image.sourceCanvas;
  onProgress?.(0.02, "正在整理票面图像");

  // 引擎初始化可能较慢，先放一个进度阶段，避免进度条停在 2%。
  activeStage = { start: 0.04, end: 0.16, label: "正在准备本机识别引擎" };
  onProgress?.(0.04, "正在准备本机识别引擎");
  const worker = await getEngWorker();

  const detection = safeDetectRegion(source, source);
  const region = detection?.region ?? null;
  const canCrop = Boolean(region && region.rows >= 3 && region.width >= 80 && region.height >= 80);
  const attempts: Array<{
    region: TicketRegionInfo | null;
    useRegion: boolean;
    span: [number, number];
  }> = canCrop
    ? [
        { region, useRegion: true, span: [0.16, 0.72] },
        { region: null, useRegion: false, span: [0.72, 0.98] },
      ]
    : [{ region: null, useRegion: false, span: [0.16, 0.98] }];

  const outcomes: AttemptOutcome[] = [];
  for (const attempt of attempts) {
    const outcome = await runAttempt({
      worker,
      prepared: source,
      region: attempt.region,
      useRegion: attempt.useRegion,
      span: attempt.span,
      onProgress,
    });
    outcomes.push(outcome);
    const expected = attempt.useRegion && attempt.region ? attempt.region.rows : 0;
    if (attempt.useRegion && expected > 0 && outcome.fused.rows.length >= expected) {
      // 裁剪区域已经读全所有行，不必再跑整图兜底。
      break;
    }
  }
  // 区域和整图都跑过时，按“读全行 > 行数更多 > 有期号 > 使用了更清晰的裁剪区域”择优。
  // 不能因为整图兜底读到了几行，就直接丢掉裁剪区域读到的更多行和正确期号。
  const chosen =
    [...outcomes].sort((a, b) => {
      const aComplete = a.useRegion && a.region ? Number(a.fused.rows.length >= a.region.rows) : 0;
      const bComplete = b.useRegion && b.region ? Number(b.fused.rows.length >= b.region.rows) : 0;
      return (
        bComplete - aComplete ||
        b.fused.rows.length - a.fused.rows.length ||
        Number(Boolean(b.issue)) - Number(Boolean(a.issue)) ||
        Number(b.useRegion) - Number(a.useRegion)
      );
    })[0] ?? outcomes[outcomes.length - 1];

  const finalRows = chosen.fused.rows;
  const uncertainRows = finalRows
    .map((row, index) => (row.uncertain ? index + 1 : 0))
    .filter((value) => value > 0);

  onProgress?.(1, "识别完成，正在生成票面草稿");
  storeDebugInfo({
    issue: chosen.issue,
    issueCandidates: chosen.issueCandidates,
    issueScores: chosen.issueScores,
    playType: chosen.playType,
    playTypeDetected: chosen.playTypeDetected,
    hadAmbiguousRows: chosen.looksAmbiguous,
    titleText: chosen.titleText,
    chinesePageText: chosen.chinesePageText,
    region: chosen.region,
    regionUsed: chosen.useRegion,
    attempts: outcomes.map((outcome) => ({
      regionUsed: outcome.useRegion,
      rows: outcome.fused.rows.length,
      issue: outcome.issue,
      playType: outcome.playType,
      passes: outcome.passes.length,
      titleNumberTexts: outcome.titleNumberTexts,
      titleText: outcome.titleText,
      chinesePageText: outcome.chinesePageText,
      region: outcome.region,
      passDetails: summarizePasses(outcome.passes),
    })),
    passes: summarizePasses(chosen.passes),
    fused: finalRows,
    parsed: { issue: chosen.issue, lines: finalRows },
    rawLines: chosen.rawLines,
    rawText: chosen.combinedRawText,
    preview: prepared.toDataURL("image/jpeg", 0.8),
  });

  return {
    issue: chosen.issue,
    lines: finalRows.map((row) => ({
      reds: row.reds,
      blues: row.blues,
      raw: row.raw,
      via: row.via,
      uncertain: row.uncertain,
    })),
    rawText: chosen.combinedRawText,
    rawLines: chosen.rawLines,
    playType: chosen.playType,
    playTypeDetected: chosen.playTypeDetected,
    hadAmbiguousRows: chosen.looksAmbiguous,
    uncertainRows,
    passesUsed: chosen.passes.length,
    regionUsed: chosen.useRegion,
  };
}
