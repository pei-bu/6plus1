/**
 * 本机图片预处理：所有计算都在浏览器 / WebView 内完成，照片不会离开设备。
 * 目标是把手机照片整理成适合 OCR 的灰度、高对比度图像。
 */

export interface PreparedTicketImage {
  ocrCanvas: HTMLCanvasElement;
  /** 未经对比度拉伸的原图（OCR 目标尺寸），用于区域检测和重新裁切。 */
  sourceCanvas: HTMLCanvasElement;
  thumbnail: string;
  width: number;
  height: number;
}

type RasterSource = ImageBitmap | HTMLImageElement;

async function loadRaster(blob: Blob): Promise<RasterSource> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(blob, { imageOrientation: "from-image" });
    } catch {
      // 少数旧 WebView 不支持带参数的 createImageBitmap，回退到 <img>。
    }
  }
  return await new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("图片无法读取，请换一张更清晰的照片"));
    };
    image.src = url;
  });
}

function sourceSize(source: RasterSource): { width: number; height: number } {
  if (source instanceof HTMLImageElement) return { width: source.naturalWidth, height: source.naturalHeight };
  return { width: source.width, height: source.height };
}

function canvasToBlob(canvas: HTMLCanvasElement, type = "image/jpeg", quality = 0.9): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("图片处理失败"))),
        type,
        quality,
      );
    } catch (error) {
      reject(error instanceof Error ? error : new Error("图片处理失败"));
    }
  });
}

function percentileFromHistogram(histogram: Uint32Array, total: number, ratio: number): number {
  const target = total * ratio;
  let running = 0;
  for (let i = 0; i < 256; i += 1) {
    running += histogram[i];
    if (running >= target) return i;
  }
  return 255;
}

/** 生成 OCR 灰度图，以及票面缩略图（用于票夹详情回看）。 */
export async function prepareTicketImage(blob: Blob): Promise<PreparedTicketImage> {
  const raster = await loadRaster(blob);
  const natural = sourceSize(raster);
  if (!natural.width || !natural.height) throw new Error("图片尺寸无效");

  const longSide = Math.max(natural.width, natural.height);
  let scale = 1;
  if (longSide > 2200) scale = 2200 / longSide;
  else if (longSide < 1400) scale = Math.min(2.8, 1400 / longSide);
  const targetWidth = Math.max(1, Math.round(natural.width * scale));
  const targetHeight = Math.max(1, Math.round(natural.height * scale));

  // 保留一份未做对比度拉伸的彩色图：区域检测和每次 OCR 的裁切预处理都以它为准。
  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = targetWidth;
  sourceCanvas.height = targetHeight;
  const sourceCtx = sourceCanvas.getContext("2d");
  if (sourceCtx) {
    sourceCtx.fillStyle = "#ffffff";
    sourceCtx.fillRect(0, 0, targetWidth, targetHeight);
    sourceCtx.imageSmoothingEnabled = true;
    sourceCtx.imageSmoothingQuality = "high";
    sourceCtx.drawImage(raster, 0, 0, targetWidth, targetHeight);
  }

  const grayCanvas = document.createElement("canvas");
  grayCanvas.width = targetWidth;
  grayCanvas.height = targetHeight;
  const grayCtx = grayCanvas.getContext("2d", { willReadFrequently: true });
  if (!grayCtx) throw new Error("当前设备不支持图片处理");
  grayCtx.imageSmoothingEnabled = true;
  grayCtx.imageSmoothingQuality = "high";
  // 先铺白底，透明 PNG 不会变成黑底。
  grayCtx.fillStyle = "#ffffff";
  grayCtx.fillRect(0, 0, targetWidth, targetHeight);
  grayCtx.drawImage(sourceCanvas, 0, 0, targetWidth, targetHeight);

  const imageData = grayCtx.getImageData(0, 0, targetWidth, targetHeight);
  const pixels = imageData.data;
  const total = targetWidth * targetHeight;
  const histogram = new Uint32Array(256);
  const gray = new Uint8Array(total);
  for (let i = 0, p = 0; i < total; i += 1, p += 4) {
    const value = Math.round(pixels[p] * 0.299 + pixels[p + 1] * 0.587 + pixels[p + 2] * 0.114);
    gray[i] = value;
    histogram[value] += 1;
  }
  let low = percentileFromHistogram(histogram, total, 0.015);
  let high = percentileFromHistogram(histogram, total, 0.985);
  if (high - low < 24) {
    low = 0;
    high = 255;
  }
  const range = high - low;
  const lookup = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i += 1) {
    let value = (i - low) / range;
    value = Math.max(0, Math.min(1, value));
    // 轻微 S 曲线：压暗背景、加粗笔画边缘，让热敏打印数字更清晰。
    value = value < 0.5 ? 0.5 * Math.pow(value * 2, 1.08) : 1 - 0.5 * Math.pow((1 - value) * 2, 1.08);
    lookup[i] = Math.round(value * 255);
  }
  for (let i = 0, p = 0; i < total; i += 1, p += 4) {
    const mapped = lookup[gray[i]];
    pixels[p] = mapped;
    pixels[p + 1] = mapped;
    pixels[p + 2] = mapped;
    pixels[p + 3] = 255;
  }
  grayCtx.putImageData(imageData, 0, 0);

  // 缩略图保留彩色，便于回看票面。
  const thumbScale = Math.min(1, 720 / longSide);
  const thumbW = Math.max(1, Math.round(natural.width * thumbScale));
  const thumbH = Math.max(1, Math.round(natural.height * thumbScale));
  const thumbCanvas = document.createElement("canvas");
  thumbCanvas.width = thumbW;
  thumbCanvas.height = thumbH;
  const thumbCtx = thumbCanvas.getContext("2d");
  let thumbnail = "";
  if (thumbCtx) {
    thumbCtx.fillStyle = "#ffffff";
    thumbCtx.fillRect(0, 0, thumbW, thumbH);
    thumbCtx.imageSmoothingEnabled = true;
    thumbCtx.imageSmoothingQuality = "high";
    thumbCtx.drawImage(raster, 0, 0, thumbW, thumbH);
    thumbnail = thumbCanvas.toDataURL("image/jpeg", 0.74);
  }

  if ("close" in raster && typeof raster.close === "function") {
    try {
      raster.close();
    } catch {
      // ignore
    }
  }

  return {
    ocrCanvas: grayCanvas,
    sourceCanvas,
    thumbnail,
    width: targetWidth,
    height: targetHeight,
  };
}

/** 从实时视频取一帧，输出 JPEG Blob 供后续预处理。 */
export async function captureVideoFrame(video: HTMLVideoElement): Promise<Blob> {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) throw new Error("相机画面尚未准备好，请稍等片刻再拍");
  const longSide = Math.max(width, height);
  const scale = Math.min(1, 2400 / longSide);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前设备无法截取相机画面");
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return await canvasToBlob(canvas, "image/jpeg", 0.92);
}
