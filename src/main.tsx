import { Component, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import App from "./App";
import { isHarmonyShell } from "./lib/harmony";
import "./styles.css";

class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[app] 未捕获的渲染错误", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fatal-screen">
          <div className="fatal-screen__mark">票</div>
          <h1>票夹暂时出了点问题</h1>
          <p>你的票据仍保存在本机。点击下方按钮重新载入；如果问题持续，请先不要清理应用数据。</p>
          <button type="button" className="button button--primary" onClick={() => window.location.reload()}>
            重新载入
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);

// PWA Service Worker：只在正式构建的浏览器环境注册；原生壳不需要。
if (import.meta.env.PROD && "serviceWorker" in navigator && !Capacitor.isNativePlatform() && !isHarmonyShell()) {
  window.addEventListener("load", () => {
    const swUrl = new URL("sw.js", document.baseURI).href;
    const scope = new URL("./", document.baseURI).pathname;
    void navigator.serviceWorker
      .register(swUrl, { scope, updateViaCache: "none" })
      .then((registration) => {
        registration.addEventListener("updatefound", () => {
          // 新版本 Service Worker 会在后台安装，下次打开时生效。
        });
      })
      .catch((error) => console.warn("[pwa] Service Worker 注册失败：", error));
  });
}
