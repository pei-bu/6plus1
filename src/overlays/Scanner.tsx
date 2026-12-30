import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { getTargetIssue } from "../../shared/schedule.mjs";
import { Icon } from "../components/Icon";
import { captureVideoFrame, prepareTicketImage, type PreparedTicketImage } from "../lib/image";
import { warmUpOcr, recognizeTicketImage } from "../lib/ocr";
import { createId } from "../lib/storage";
import type { ReviewDraft } from "../types";

type CameraState = "starting" | "live" | "unavailable";

interface ScannerProps {
  onClose: () => void;
  onRecognized: (draft: ReviewDraft) => void;
  onManual: () => void;
}

function cameraErrorText(error: unknown): string {
  const name = (error as { name?: string } | null)?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") {
    return "没有获得相机权限。你仍然可以调用系统相机拍照，或从相册选图。";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "没有找到可用的摄像头。可以改用系统相机拍照，或从相册选图。";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "摄像头正被其他应用占用。关闭占用它的应用后再试，或改用系统相机拍照。";
  }
  return "实时取景暂时打不开。可以改用系统相机拍照，或从相册选图。";
}

export function Scanner({ onClose, onRecognized, onManual }: ScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const processingRef = useRef(false);
  const [cameraState, setCameraState] = useState<CameraState>("starting");
  const [cameraMessage, setCameraMessage] = useState("");
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState("");
  const [processingError, setProcessingError] = useState("");
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    processingRef.current = processing;
  }, [processing]);

  const stopStream = useCallback(() => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
    }
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const startCamera = useCallback(async () => {
    setCameraState("starting");
    setCameraMessage("");
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      setCameraState("unavailable");
      setCameraMessage("当前环境不支持实时取景。可以改用系统相机拍照，或从相册选图。");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      if (!mountedRef.current) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        try {
          await videoRef.current.play();
        } catch {
          // 画面会在用户下一次触碰时继续播放；不把它当成致命错误。
        }
      }
      if (mountedRef.current) setCameraState("live");
    } catch (error) {
      if (!mountedRef.current) return;
      stopStream();
      setCameraState("unavailable");
      setCameraMessage(cameraErrorText(error));
    }
  }, [stopStream]);

  useEffect(() => {
    mountedRef.current = true;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    warmUpOcr();
    void startCamera();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !processingRef.current) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      mountedRef.current = false;
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
      stopStream();
    };
    // 只在挂载/卸载时执行；识别状态通过 ref 读取，避免重开摄像头。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finishWithDraft = (draft: ReviewDraft) => {
    stopStream();
    onRecognized(draft);
  };

  const processFile = async (file: Blob) => {
    if (processing) return;
    stopStream();
    setProcessing(true);
    setProcessingError("");
    setProgress(0.02);
    setPhase("正在整理票面图像");
    let prepared: PreparedTicketImage | null = null;
    try {
      prepared = await prepareTicketImage(file);
      if (!mountedRef.current) return;
      const result = await recognizeTicketImage(prepared, (nextProgress, label) => {
        if (!mountedRef.current) return;
        setProgress(nextProgress);
        setPhase(label);
      });
      if (!mountedRef.current) return;
      const lines = result.lines.map((line) => ({
        id: createId("line"),
        reds: line.reds,
        blues: line.blues,
      }));
      let defaultIssue = "";
      try {
        defaultIssue = (getTargetIssue() as { issue: string }).issue;
      } catch {
        defaultIssue = "";
      }
      const issueDetected = Boolean(result.issue);
      const issue = result.issue || defaultIssue;
      const notes: string[] = [];
      if (!issueDetected) notes.push(`没有识别到期号，已按当前在售期号第 ${issue} 期预填，请核对`);
      if (lines.length === 0) notes.push("没有识别到完整号码，请对照纸质票手动补选");
      if (result.uncertainRows.length > 0) {
        notes.push(`第 ${result.uncertainRows.join("、")} 注多次识别结果不一致，请重点核对`);
      }
      if (!result.playTypeDetected && result.hadAmbiguousRows && lines.length > 0) {
        notes.push("没有读到“单式/复式”字样，已按单式（6 红 + 1 蓝）识别，请确认每注号码");
      }
      setProgress(1);
      setPhase("识别完成，正在生成票面草稿");
      const draft: ReviewDraft = {
        issue,
        multiplier: 1,
        lines,
        source: "scan",
        photoThumb: prepared.thumbnail,
        issueDetected,
        recognizedCount: lines.length,
        notice: notes.length > 0 ? `${notes.join("；")}。` : undefined,
      };
      // 留出一瞬间让“识别完成”状态可见，同时避免同步卸载引发生命周期竞态。
      window.setTimeout(() => {
        if (mountedRef.current) finishWithDraft(draft);
      }, 180);
    } catch (error) {
      console.error("[scanner] 识别失败：", error);
      if (!mountedRef.current) return;
      setProcessing(false);
      const rawMessage = error instanceof Error ? error.message : "";
      const readable = /Failed to fetch|NetworkError|dynamically imported module|Loading chunk/i.test(rawMessage)
        ? "识别模型没有加载成功。首次使用需要联网下载识别组件，请检查网络后再试，或直接手动录入。"
        : `没能完成识别${rawMessage ? `（${rawMessage.slice(0, 80)}）` : ""}。可以重试、换一张更清晰的照片，或手动录入。`;
      setProcessingError(readable);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void processFile(file);
  };

  const handleCapture = async () => {
    const video = videoRef.current;
    if (!video || capturing) return;
    setCapturing(true);
    try {
      const blob = await captureVideoFrame(video);
      await processFile(blob);
    } catch (error) {
      if (mountedRef.current) {
        setProcessingError(error instanceof Error ? error.message : "拍照失败，请重试");
      }
    } finally {
      if (mountedRef.current) setCapturing(false);
    }
  };

  const retryFromError = () => {
    setProcessingError("");
    setProgress(0);
    if (cameraState === "live") {
      void startCamera();
    } else {
      galleryInputRef.current?.click();
    }
  };

  const percent = Math.round(Math.min(1, Math.max(0, progress)) * 100);

  return (
    <div className={`scanner scanner--${cameraState}${processing ? " is-processing" : ""}`} role="dialog" aria-modal="true" aria-label="扫票入夹">
      <video ref={videoRef} className="scanner__video" muted playsInline autoPlay aria-hidden="true" />
      {cameraState === "live" && !processing && !processingError ? <div className="scanner__veil" aria-hidden="true" /> : null}

      <input
        ref={cameraInputRef}
        className="visually-hidden"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        tabIndex={-1}
        aria-hidden="true"
      />
      <input
        ref={galleryInputRef}
        className="visually-hidden"
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        tabIndex={-1}
        aria-hidden="true"
      />

      {processing ? (
        <div className="scanner-process">
          <header className="scanner__head scanner__head--plain">
            <span className="scanner__back-placeholder" aria-hidden="true" />
            <div className="scanner__title">
              <strong>正在识别票面</strong>
              <small>照片只在本机处理，不会上传</small>
            </div>
            <span className="scanner__back-placeholder" aria-hidden="true" />
          </header>
          <div className="scanner-process__stage">
            <div className="scanner-process__loader" aria-hidden="true">
              <span className="spinner spinner--large" />
            </div>
          </div>
          <div className="scanner-process__card" role="status" aria-live="polite">
            <div className="scanner-process__row">
              <span className="scanner-process__phase">
                <span className="spinner" aria-hidden="true" />
                {phase || "正在准备识别"}
              </span>
              <strong>{percent}%</strong>
            </div>
            <div className="progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
              <span style={{ width: `${percent}%` }} />
            </div>
            <p>号码较多或首次加载字库时会多等几秒，请保持屏幕常亮。</p>
          </div>
        </div>
      ) : processingError ? (
        <div className="scanner-fallback scanner-fallback--error">
          <header className="scanner__head scanner__head--plain">
            <button type="button" className="scanner-icon-button" onClick={onClose} aria-label="关闭">
              <Icon name="arrowLeft" size={23} />
            </button>
            <div className="scanner__title">
              <strong>识别没有完成</strong>
              <small>别担心，票还在，可以重试或手动录入</small>
            </div>
            <span className="scanner__back-placeholder" aria-hidden="true" />
          </header>
          <div className="scanner-error-card">
            <span className="scanner-error-card__icon" aria-hidden="true">
              <Icon name="alert" size={30} />
            </span>
            <h2>这次没能读出号码</h2>
            <p>{processingError}</p>
            <button type="button" className="button button--primary button--wide" onClick={() => galleryInputRef.current?.click()}>
              <Icon name="gallery" size={18} />
              换一张照片重试
            </button>
            <button type="button" className="button button--ghost button--wide" onClick={retryFromError}>
              <Icon name="refresh" size={18} />
              {cameraState === "live" ? "回到取景" : "重新选择照片"}
            </button>
            <button type="button" className="text-action text-action--strong scanner-error-card__manual" onClick={onManual}>
              <Icon name="edit" size={15} />
              直接手动录入
            </button>
          </div>
        </div>
      ) : (
        <>
          <header className="scanner__head">
            <button type="button" className="scanner-icon-button" onClick={onClose} aria-label="关闭扫码">
              <Icon name="arrowLeft" size={23} />
            </button>
            <div className="scanner__title">
              <strong>扫票入夹</strong>
              <small>把期号和号码行放进取景框</small>
            </div>
            <button type="button" className="scanner-manual-top" onClick={onManual}>
              <Icon name="edit" size={15} />
              手动
            </button>
          </header>

          {cameraState === "live" ? (
            <>
              <div className="scanner__frame" aria-hidden="true">
                <span className="scan-corner scan-corner--tl" />
                <span className="scan-corner scan-corner--tr" />
                <span className="scan-corner scan-corner--bl" />
                <span className="scan-corner scan-corner--br" />
                <span className="scanner__beam" />
              </div>
              <p className="scanner__hint">
                <span className="scanner__hint-dot" aria-hidden="true" />
                保持票面平整、光线充足，别遮住号码
              </p>
              <footer className="scanner__foot">
                <button type="button" className="scanner-side-button" onClick={() => galleryInputRef.current?.click()}>
                  <span className="scanner-side-button__circle">
                    <Icon name="gallery" size={21} />
                  </span>
                  <span>相册</span>
                </button>
                <button
                  type="button"
                  className="scanner-shutter"
                  onClick={() => void handleCapture()}
                  disabled={capturing}
                  aria-label="拍照识别"
                >
                  <span className="scanner-shutter__inner" />
                </button>
                <button type="button" className="scanner-side-button" onClick={() => cameraInputRef.current?.click()}>
                  <span className="scanner-side-button__circle">
                    <Icon name="camera" size={21} />
                  </span>
                  <span>系统相机</span>
                </button>
              </footer>
            </>
          ) : cameraState === "starting" ? (
            <div className="scanner-starting">
              <span className="spinner spinner--light spinner--large" aria-hidden="true" />
              <strong>正在打开摄像头…</strong>
              <p>首次使用需要允许相机权限</p>
              <div className="scanner-fallback__actions">
                <button type="button" className="button button--paper" onClick={() => cameraInputRef.current?.click()}>
                  <Icon name="camera" size={18} />
                  调用系统相机
                </button>
                <button type="button" className="button button--outline-light" onClick={onManual}>
                  <Icon name="edit" size={17} />
                  手动录入
                </button>
              </div>
            </div>
          ) : (
            <div className="scanner-fallback">
              <div className="scanner-fallback__art" aria-hidden="true">
                <span className="scanner-fallback__ring">
                  <Icon name="camera" size={44} strokeWidth={1.5} />
                </span>
              </div>
              <h2>实时取景暂时不可用</h2>
              <p>{cameraMessage}</p>
              <div className="scanner-fallback__actions">
                <button type="button" className="button button--primary button--wide" onClick={() => cameraInputRef.current?.click()}>
                  <Icon name="camera" size={19} />
                  调用系统相机拍照
                </button>
                <button type="button" className="button button--paper button--wide" onClick={() => galleryInputRef.current?.click()}>
                  <Icon name="gallery" size={19} />
                  从相册选择票面
                </button>
                <button type="button" className="text-action text-action--strong" onClick={onManual}>
                  <Icon name="edit" size={15} />
                  直接手动录入
                </button>
              </div>
              <p className="scanner-fallback__tip">拍照后会自动识别票面号码，并进入核对页面。</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
