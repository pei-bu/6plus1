# 第三方组件与许可说明

6+1 v1.0.0 的应用逻辑、界面、图标、文案与构建脚本为本项目原创。以下第三方组件随项目或构建产物分发，其版权归原作者所有；具体条款以各组件包内 LICENSE 文件及官方发布页为准。

## 运行时与移动端容器

| 组件 | 版本 | 许可 | 项目/来源 | 用途 |
| --- | --- | --- | --- | --- |
| React / React DOM | 19.3.1 | MIT | https://github.com/facebook/react | Web 界面 |
| Tesseract.js | 7.0.0 | Apache-2.0 | https://github.com/naptha/tesseract.js | 浏览器本机 OCR 调度 |
| tesseract.js-core | 7.0.0 | Apache-2.0 | https://github.com/naptha/tesseract.js-core | Tesseract 的 WebAssembly/JS 引擎（随 `public/tesseract/` 分发） |
| eng traineddata（4.0.0_best_int） | — | Apache-2.0 | https://github.com/naptha/tessdata / https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng | 英文数字 LSTM 字库（随 `public/tessdata/eng.traineddata.gz` 分发） |
| Capacitor Core / CLI / Android / iOS / App | 7.6.11 / 7.1.2（App） | MIT | https://github.com/ionic-team/capacitor | Android/iOS 原生容器、原生 HTTP、返回键 |

> Tesseract.js 与 tesseract.js-core 的 LICENSE 文件位于 `node_modules/tesseract.js/LICENSE.md`、`node_modules/tesseract.js-core/LICENSE`；`npm install` 后自动存在。`tesseract.js-core` 包含多个 SIMD/LSTM 变体，本应用按设备能力在运行时选择其中一个加载。

## 字体

| 字体 | 许可 | 来源 | 许可证文件 |
| --- | --- | --- | --- |
| 站酷小薇体（ZCOOL XiaoWei） | SIL Open Font License 1.1 | https://fonts.google.com/specimen/ZCOOL+XiaoWei | `public/fonts/OFL-ZCOOLXiaoWei.txt` |

字体仅用于界面标题的品牌字体呈现；许可证随 Web 构建与源码包一并保留。PWA 运行时不从 Google Fonts 等第三方 CDN 请求字体。

## 开发与测试工具（不进入运行时）

| 组件 | 版本 | 许可 |
| --- | --- | --- |
| Vite | 7.2.4 | MIT |
| @vitejs/plugin-react | 5.1.2 | MIT |
| TypeScript | 5.9.3 | Apache-2.0 |
| Playwright Core | 1.66.1 | Apache-2.0 |

## 测试夹具

- `tests/fixtures/sample-ticket-annotated.png`：下载自新华网转载中国福彩网科普文章《【福彩百科】福彩“双色球”票面信息小知识》（2022-11-28），图片用于说明票面各字段，带原文红色编号标注。仅作为 OCR 兼容性测试夹具保存在测试目录，**不会打包进 APK/HAP/Web 运行资源，也不在应用界面中展示**。原图版权归原权利人所有。
- `tests/fixtures/ticket-2026150-win.png`、`ticket-2026151-multiple.png`、`ticket-2026151-single.png`、`ticket-2026151-*.png` 等仿真票、`fake-camera-ticket.y4m` 及 `docs/` 中的效果图由本项目脚本生成，不含任何真实购彩者信息。
- 开奖结果、奖池、销量与奖金数据来自中国福利彩票官方网站公开开奖接口及公开公告，仅作展示与个人核对用途；本项目与中国福利彩票发行管理中心无隶属或合作关系。

## 图标与插画

`public/icons/icon.svg` 及由其生成的 PWA、Android、iOS、鸿蒙图标与启动图使用本项目自绘的“取景框 + 红蓝号码球 06 / 01”构图，由 `scripts/make-icons.mjs`、`scripts/make-native-assets.mjs` 程序绘制，不包含第三方角色、游戏素材、商标图形或受版权保护的图案。
