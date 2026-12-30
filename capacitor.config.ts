import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.qiupiaojia.app",
  appName: "6+1",
  webDir: "dist",
  server: {
    androidScheme: "https",
    iosScheme: "capacitor",
  },
  plugins: {
    // 让原生壳里的 fetch 走系统网络栈：可直接访问福彩官方接口，不依赖自建服务器。
    CapacitorHttp: {
      enabled: true,
    },
  },
  android: {
    backgroundColor: "#f5f0e5",
    // Android 15 强制 edge-to-edge：由 Capacitor 为 WebView 让出系统栏，避免内容被状态栏遮挡。
    adjustMarginsForEdgeToEdge: "auto",
  },
  ios: {
    backgroundColor: "#f5f0e5",
    contentInset: "never",
  },
};

export default config;
