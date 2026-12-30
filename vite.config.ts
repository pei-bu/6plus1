import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 使用相对基址：同一份构建既可部署在域名根路径，也可部署在子目录，
// 并可直接被 Capacitor 与鸿蒙 WebView 容器加载。
export default defineConfig({
  base: "./",
  plugins: [react()],
  server: {
    proxy: {
      "/api": "http://127.0.0.1:8787",
    },
  },
  build: {
    target: ["es2022", "safari15"],
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
    // 输出单文件 IIFE 而不是 ES Module：鸿蒙 ArkWeb 通过 resource://rawfile
    // 加载页面时，模块脚本会受跨域限制，改为经典脚本可在本地 rawfile 正常执行。
    modulePreload: false,
    cssCodeSplit: false,
    rollupOptions: {
      output: {
        format: "iife",
        inlineDynamicImports: true,
      },
    },
  },
});
