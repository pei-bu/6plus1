# 6+1 · 双色球拍照记账与自动对奖

> 拍一下，存好每一注。  
> 安卓 APK、鸿蒙 ArkWeb 工程、iOS Capacitor 工程与可安装 PWA，共用一套原创界面和本机 OCR。

你在彩票店机选双色球后，用手机摄像头对着纸质票拍一下：6+1 会在本机读出**期号、单式/复式号码和倍数**，让你核对后存进票夹。每期开奖后，应用自动拉取福彩官方结果，逐注核算中奖金额并给出提醒。**照片只在本机识别，不上传；无需注册；票据默认只保存在这台设备。**

<p align="center">
  <img src="docs/screenshots/10-home-dashboard.png" width="24%" alt="首页：下期倒计时、扫票入口、中奖横幅与上期开奖" />
  <img src="docs/screenshots/02b-scanner-live.png" width="24%" alt="实时取景：把票面号码放进取景框" />
  <img src="docs/screenshots/03-review.png" width="24%" alt="核对票面：逐注改号、期号与倍数" />
  <img src="docs/screenshots/04-ticket-winner.png" width="24%" alt="票面详情：自动核对中奖金额与奖级" />
</p>
<p align="center">
  <img src="docs/screenshots/06-wallet.png" width="24%" alt="我的票夹：按期归档、复式与单式" />
  <img src="docs/screenshots/07-draws.png" width="24%" alt="开奖与日历：下一场倒计时、最新开奖与历史" />
  <img src="docs/screenshots/05-review-multiple.png" width="24%" alt="复式票识别：7 红 2 蓝自动算 14 注 28 元" />
  <img src="docs/screenshots/09-settings.png" width="24%" alt="我的：本机提醒、备份恢复与隐私说明" />
</p>

> 截图来自 Chrome 390×844 移动视口下的真实渲染（Playwright + 真实 OCR + 虚拟摄像头测试票），不是设计稿。测试用票见 [tests/fixtures](tests/fixtures/)，均为官方公开票样或程序生成的仿真票。

---

## 1. 它能做什么

| 能力 | 说明 |
| --- | --- |
| 摄像头拍照识别 | 浏览器实时取景（`getUserMedia`）+ 快门截帧；无摄像头/拒绝权限时自动降级为“调用系统相机 / 从相册选图”。按下快门后只显示加载与百分比进度，不再显示票面扫描画面。 |
| 本机 OCR | 自托管 Tesseract.js 7（英文数字 + 中文 LSTM 字库），不调用任何云端 OCR，不产生图片上传；自动裁出票面后做多遍预处理、逐行投票与期号复核。 |
| 期号与号码解析 | 适配双色球热敏票常见版式：`期号 2026151`、`① 01 02 03 04 05 06 - 07 [1倍]`、加号/星号分隔、无分隔符、全角字符、题号粘连、OCR 融合行、单式/复式。默认按单式解析，只有识别到“复式/胆拖”才保留多红多蓝，避免把圈号噪声当成 7+1/8+1 复式。 |
| 强制人工核对 | 识别结果只是草稿：核对页可改期号、逐注打开 1–33 / 1–16 选号盘修改号码、增删注、改 1–99 倍。保存前校验红球不重复、范围正确、同票无重复注。 |
| 本机票夹 | 按开奖期号归档；区分待开奖、中奖、未中奖、已兑奖；有开奖数据后逐球高亮命中的红球/蓝球，只置灰未命中的号码（未中奖票同样适用）；支持筛选、查看票面缩略图、复制号码、标记/撤销兑奖、删除单张或清空全部。 |
| 单式、复式与倍数 | 单式 6+1；复式 6–20 红 + 1–16 蓝；整票 1–99 倍。自动计算注数、购彩金额，并按所有单注组合核算奖金。 |
| 自动对奖 | 打开应用、回到前台、恢复联网时立即同步；前台停留时每 60 秒检查一次。命中开奖后自动更新票卡状态、首页中奖横幅与中奖提示。 |
| 中奖金额核算 | 一、二等奖取当期官方单注浮动奖金；三至六等奖固定 3000 / 200 / 10 / 5 元；复式和倍数按注数展开等价核算。 |
| 本机提醒 | 可选的本机系统通知：首次发现新中奖票时提醒。需用户主动开启；只在应用运行时工作，**不是远程推送**。 |
| 备份与迁移 | 导出 JSON（含票面缩略图）到本机；导入时先预览将恢复与跳过的票据数量，确认后替换当前票夹。 |
| 离线可用 | 首次联网打开并完成一次 OCR 后，应用外壳、OCR 引擎/字库与开奖快照进入缓存；断网仍能打开、查看、识别和保存，联网后再自动同步官方开奖。 |
| PWA 安装 | 提供 manifest、192/512/maskable 图标与 Service Worker，可添加到 Android / 鸿蒙桌面或 iPhone / iPad 主屏幕。 |

### 开奖与奖金规则（本应用采用）

| 奖级 | 命中条件 | 单注奖金 |
| --- | --- | --- |
| 一等奖 | 6 红 + 1 蓝 | 浮动，取当期官方公告 |
| 二等奖 | 6 红 + 0 蓝 | 浮动，取当期官方公告 |
| 三等奖 | 5 红 + 1 蓝 | 3,000 元 |
| 四等奖 | 5 红 + 0 蓝 或 4 红 + 1 蓝 | 200 元 |
| 五等奖 | 4 红 + 0 蓝 或 3 红 + 1 蓝 | 10 元 |
| 六等奖 | 2 红 + 1 蓝 / 1 红 + 1 蓝 / 0 红 + 1 蓝 | 5 元 |

- 单式/复式注数：`C(红球个数, 6) × 蓝球个数`；整票注数再乘倍数，每注 2 元。
- 核算示例：`7 红 + 2 蓝` = 14 注 28 元。若开奖号码命中 6 红且两蓝中包含开奖蓝球，则等价产生 1 注一等奖、1 注二等奖、6 注三等奖、6 注四等奖。
- 金额按“单注奖金 × 中奖注数”计算。**实际兑付以福彩中心终端与官方公告为准**；一、二等奖单注奖金会随奖池和当期销量变化。若官方暂未返回浮动奖金，应用会标明“待公告”而不是当作 0 元奖金。
- 彩票是兑奖唯一凭证。中奖后请保管好纸质票，并在官方规定期限内兑奖；本应用不代办兑奖。

---

## 2. 适合谁、怎么用

1. **买完票**：打开 6+1 → 点“扫票入夹” → 允许相机 → 把整张票放进取景框（或从相册选照片）→ 按快门。
2. **核对草稿**：识别会做多遍交叉核对，通常需要数秒（在鸿蒙平板上实拍一张 5 注票约 10 秒）。逐注核对红/蓝球、期号、倍数；不对就点“修改”。期号未读出时会按当前在售期号预填，但会显著提示。
3. **存入票夹**：点“存入票夹”。已开奖的票会立即核对并显示中奖/未中奖；未开奖的票进入“待开奖”。
4. **等开奖**：之后每次打开或切回应用都会自动刷新；开奖日 21:15 前后刷新更积极。停留在前台时每分钟检查。
5. **中奖后**：首页出现“好运来了，有票中奖”，票卡显示金额与奖级；点进去查看明细，可“标记为已兑奖”。兑奖后票卡仍保留，状态变为“已兑奖”。
6. **换机/备份**：在“我的 → 数据与备份”导出 JSON；新设备导入前会提示将替换当前票夹。**卸载应用、清除站点数据或更换设备前请先导出。**

> 首次使用 OCR 时，浏览器会加载本地字库与 WASM（`/tesseract/*`、`/tessdata/*`，含英文数字库与中文字库，合计约 16.4 MB，随应用静态托管）；这是一次性加载，之后由 Service Worker 运行时缓存接管。

---

## 3. 交付物与安装

### 3.1 最终产物（`release/`）

| 产物 | 适用平台 | 状态 |
| --- | --- | --- |
| `6+1-Android-debug.apk` | Android 8.0+（API 26+） | **已构建、已通过 v2 调试签名校验**；包名 `com.qiupiaojia.app`，版本 `1.0.0`。原生壳内置 Web 资源，无需后端；开奖通过 CapacitorHttp 直连福彩官方接口。 |
| `6+1-HarmonyOS-signed.hap` | HarmonyOS 5.0+（API 12+） | **已自动签名并重新构建**；改名前版本已安装到 HUAWEI MatePad 11.5 S（HarmonyOS 7.0.0.130）真机运行，改名版重装待设备重新连接后完成。包名 `com.qiupiaojia.app`，版本 `1.0.0`。调试签名绑定本机华为账号与设备，换设备或过期需在 DevEco 重新自动签名；详见 3.4。 |
| `6+1-源码-v1.0.0.zip` | 全部 | PWA、服务端、安卓/鸿蒙/iOS 工程、测试、素材与文档的源码快照（不含 node_modules 与构建缓存）。 |
| `SHA256SUMS.txt` | 全部 | 以上文件与 PWA 构建包的校验值。 |

> **名称说明**：当前用户可见的应用名为「6+1」。为兼容已有安装与本地数据，包名 / Bundle ID 仍为 `com.qiupiaojia.app`，本地存储键、备份内部格式和鸿蒙原生桥标识保持不变，升级安装不会清空票夹；旧版导出的 JSON 备份仍可导入，新导出的备份默认命名为 `6+1备份-时间.json`。

另外：

- **PWA 构建目录** `dist/`：可直接与 `server/` 一起部署，或 `npm start` 本机运行。
- **iOS 工程** `ios/App/App.xcodeproj`（在 macOS 上 `pod install` 后使用 `App.xcworkspace`）：Xcode 工程与权限声明已就绪，但本机为 Windows，**未编译 IPA**。
- **鸿蒙工程** `harmony/`：ArkWeb 容器 + 原生开奖数据桥 + 相机权限/相册选择器；改名前版本已在鸿蒙平板实机验证首页同步、实时取景与本机 OCR，并对同一张真实双色球票连续两次正确识别（2026150、5 注单式、10 元，号码与票面一致）。`release/` 中是重新构建的已签名调试包，界面与安装名已改为 `6+1`；源码包已移除本机签名材料与真实票面，换机器后需重新自动签名。

### 3.2 方式 A：PWA（安卓、鸿蒙、iOS 都能立即用，推荐先这样体验）

PWA 需要部署在 **HTTPS** 下（`localhost` 例外），否则手机浏览器不会授予摄像头权限。

**本机运行：**

```powershell
cd qiupiaojia
npm install
npm run build
npm start
# 浏览器打开 http://127.0.0.1:8787
```

- 仅本机访问时默认监听 `127.0.0.1:8787`。
- 手机访问/局域网测试：设 `HOST=0.0.0.0`，并通过 HTTPS 反向代理或隧道暴露（例如 Caddy、Cloudflare Tunnel），否则摄像头不可用。
- 环境变量：`PORT`（默认 8787）、`HOST`（默认 127.0.0.1）、`DRAW_TTL_MS`（非开奖窗口缓存毫秒数，默认 300000）、`LOG_REQUESTS=1`（打印访问日志）。
- 打开后浏览器菜单选择“安装应用/添加到桌面”；iPhone/iPad 用 **Safari → 分享 → 添加到主屏幕**。

**Docker 部署：**

```bash
docker build -t qiupiaojia .
docker run -d --name qiupiaojia -p 8787:8787 -v qiupiaojia-cache:/app/server/.cache qiupiaojia
```

镜像内服务监听 `0.0.0.0:8787`，请在前面放 HTTPS 反向代理（或部署到自动提供 HTTPS 的平台，如 Render / Railway / Fly.io）。`/app/server/.cache` 保存最近一次成功拉取的开奖数据，重启后可在官方接口暂时不可用时兜底。

> 本机没有 Docker，未执行 `docker build`；其余本机运行步骤均已实际验证。

**Render 一键部署（固定 HTTPS，推荐）：**

项目根目录已提供 `render.yaml`，不需要购买域名或手动申请证书。Render 会创建固定 HTTPS 地址，并自动续期证书。

1. 把**不含本机签名配置**的源码推送或上传到一个 GitHub 仓库的 `main` 分支。
2. 登录 [Render](https://dashboard.render.com/)，选择 **New → Blueprint**，连接该仓库。
3. Render 会读取 `render.yaml`，创建一个免费 Web Service，默认配置如下：
   - Runtime：Node；Node 版本由 `.node-version` 固定为 24.21.0
   - Region：Singapore
   - Build：`npm ci --include=dev && npm run build`
   - Start：`npm start`
   - 环境变量：`HOST=0.0.0.0`
   - Health check：`/api/health`
4. 部署完成后，Render 会提供类似 `https://qiupiaojia-6plus1.onrender.com` 的固定 HTTPS 地址。先访问 `/api/health` 确认返回 `{"ok":true}`，再用手机打开首页并确认“官方已同步”。
5. iPhone 用 Safari 打开 → 分享 → 添加到主屏幕；Android 用 Chrome 安装为应用。以后只需把新代码推送到同一仓库，Render 重新部署后地址不变；手机下次联网打开即可获取新版，无需重新安装或迁移票夹。

注意：

- `render.yaml` 中的 `name` 会成为默认子域名的一部分；如果该名称已被占用，改成自己的唯一名称后再部署。
- 免费 Web Service 长时间无访问会休眠，首次打开时可能等待数十秒；需要一直在线可在 Render Dashboard 改为付费实例。
- 服务器只托管静态页面并代理官方开奖接口；票据数据仍保存在每位用户自己的浏览器中，不上传服务器。
- 工作区里的 `harmony/build-profile.json5` 含有本机签名配置，不能直接推送到公开仓库；请使用 `release/6+1-源码-v1.0.0.zip` 或脱敏后的仓库。

**PWA 在三个系统上的关系：**

| 系统 | 现在就能用 | 原生增强 |
| --- | --- | --- |
| Android | Chrome / Edge 安装 PWA，HTTPS 下可用摄像头 | APK 已构建：开奖免后端、直连官方接口，支持原生返回键与边缘到边缘适配 |
| HarmonyOS | 浏览器打开并添加到桌面；需 HTTPS 与后端代理 | `harmony/` HAP 用 ArkWeb 承载同一前端，原生层直连官方接口；改名前版本已在本机 MatePad 实机安装验证（已签名调试包） |
| iOS / iPadOS | Safari 添加到主屏幕，HTTPS 下可用摄像头 | `ios/` Capacitor 工程；需 macOS + Xcode + CocoaPods 编译签名（本机未编译） |

### 3.3 Android APK

- 文件：`release/6+1-Android-debug.apk`（约 20.7 MiB）。
- 安装：传到 Android 手机，点击安装并允许“安装未知来源应用”，或 `adb install -r 6+1-Android-debug.apk`。
- 包信息：`com.qiupiaojia.app`，versionName `1.0.0`，minSdk 26 / targetSdk 35；权限 `INTERNET`、`CAMERA`；禁止明文 HTTP（`usesCleartextTraffic=false`）。
- 原生能力：Capacitor 7.6.11 + `@capacitor/app` 7.1.2；开奖数据用 `CapacitorHttp` 直连官方接口，关闭明文流量也可用；权限由 Capacitor `BridgeWebChromeClient` 在网页请求摄像头时弹出系统授权。
- **签名说明**：使用 Android 默认调试证书（`CN=Android Debug`，APK Signature Scheme v2），仅供自用/测试；正式发布请换成自己的 release keystore。

### 3.4 鸿蒙 HAP（已签名；改名版待重新安装到真机）

- 文件：`release/6+1-HarmonyOS-signed.hap`（约 23.2 MiB），应用 `com.qiupiaojia.app`，versionName `1.0.0`，compatibleSdk 5.0.0(12)，compile/targetSdk 6.1.1(24)。**改名前版本已在 HUAWEI MatePad 11.5 S（SLG-W30，HarmonyOS 7.0.0.130，API 26）上通过 `hdc install -r` 安装并启动；改名版已重新构建，但打包时平板未连接（`hdc list targets` 为空），重装与真机显示校验尚未完成。** 连接后执行 `hdc install -r release\6+1-HarmonyOS-signed.hap` 即可覆盖升级，包名不变、现有票夹数据保留。
- 架构：ArkWeb `Web` 加载虚拟 HTTPS 源 `https://qiupiaojia.local/index.html`，由 `onInterceptRequest` 把请求映射到随包 `resources/rawfile/www/*`。使用 HTTPS 虚拟源是因为 `resource://rawfile` 下 ArkWeb 会拦截 ES Module / Web Worker / WASM，导致页面停在启动画面或 OCR 卡在加载引擎；现在构建输出 IIFE 经典脚本，并通过虚拟 HTTPS 源运行 Tesseract Worker，真机 OCR 已能跑通。
- `Index.ets` 用 `@kit.NetworkKit` 每 45 秒请求官方 100 期开奖，并注入 `window.__qpjHarmonyResolve(...)`；前端 `src/lib/harmony.ts` 通过自定义 UA `QiuPiaoJiaHarmony` 识别容器并等待该数据，首页已实机显示“官方已同步 · 第 2026150 期”。相机走 `onPermissionRequest` + 运行时 `ohos.permission.CAMERA`；相册/系统相机按钮走 `onShowFileSelector` + `PhotoViewPicker`。
- 改名前版本已实机验证：签名安装、冷启动、首页倒计时/开奖数据同步、相机授权、实时取景、快门截帧、本机 Tesseract OCR（英文数字库 + 中文字库）、期号/玩法/号码交叉核对。**2026-12-30 用同一张真实双色球票在平板上连续拍摄两次，均识别为第 2026150 期、5 注单式、合计 10 元，5 注红蓝球全部与纸质票一致**；两次草稿均已关闭，未保存任何真实票据。真实票面照片只在本机用于调试，已从工作区和源码包中删除。相册选择器、保存/开奖核对等其余真机流程尚未逐项点测。
- 截图：改名版实机截图待设备重新连接后补拍；当前界面效果见 [Chrome 真实渲染首页](docs/screenshots/10-home-dashboard.png)。旧品牌的实机截图已从文档移出，避免与当前 `6+1` 品牌混淆。
- **签名说明**：`release` 里的 HAP 使用华为账号在本机自动生成的调试证书/Profile 签名，绑定当前账号与设备；Profile 有有效期，换设备、清除账号数据或过期后需重新签名。源码包已移除本机签名配置与缓存（包括凭据路径和密码）；工作区 `harmony/build-profile.json5` 保留了本机自动签名配置以便继续调试。用源码包重新构建时，在 DevEco Studio 6.1.1+ 打开 `harmony/`，到 **File → Project Structure → Signing Configs** 登录华为账号并勾选自动生成签名，连接设备后 Run；或重新配置后再用下方命令构建。
- 其他限制：原生层固定拉取最近 100 期，超过 100 期的旧票不会自动核对（PWA 服务端版支持按期补拉）；ArkWeb 真机仅验证到首页、取景、快门与 OCR 草稿，若某台设备相机/Worker 受限，页面仍提供手动录入或可改用浏览器 PWA。拍摄时请尽量让票面与取景框平行；明显倾斜（约 0.6° 以上）或严重模糊、反光、遮挡时仍可能漏读/误读，需以核对页与纸质票为准。
- 重新构建（本机 DevEco 路径按实际调整）：

```powershell
cd qiupiaojia
npm run build
npm run harmony:sync
cd harmony
$env:JAVA_HOME='D:\DevEcoStudio\jbr'
$env:PATH="D:\DevEcoStudio\jbr\bin;$env:PATH"
$env:NODE_HOME='D:\DevEcoStudio\tools\node'
$env:DEVECO_NODE_HOME=$env:NODE_HOME
$env:DEVECO_SDK_HOME='D:\DevEcoStudio\sdk'
& 'D:\DevEcoStudio\tools\hvigor\bin\hvigorw.bat' assembleHap --mode module -p product=default -p buildMode=debug --no-daemon --console=plain
```

### 3.5 iOS 工程（需 macOS）

- 工程：`ios/App/App.xcodeproj` 与 Capacitor 配置；`Info.plist` 已声明 `NSCameraUsageDescription` 与 `NSPhotoLibraryUsageDescription`，说明照片仅在本机识别；Capacitor 7 的 `WebViewDelegationHandler` 会为 `getUserMedia` 授予媒体捕获权限。
- 在 Mac 上：

```bash
npm install
npm run build
npx cap sync ios
cd ios/App
pod install
open App.xcworkspace   # 选择自己的 Team / Bundle ID 后运行或 Archive
```

- 逻辑与 Android 一致：`CapacitorHttp` 直连福彩官方接口，WKWebView 承载同一前端。
- **未做**：Windows 上没有 Xcode/CocoaPods，未生成 IPA、未在 iOS 真机点测。PWA 方式在 iPhone/iPad Safari 上可直接添加到主屏幕使用；iOS PWA 的摄像头权限需要 HTTPS，且系统只在页面处于前台时允许通知/取景。

---

## 4. 开奖数据与自动核对

- **数据源**：中国福利彩票官方网站公开接口  
  `https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice?name=ssq&issueCount=...`  
  核对日期 **2026-12-30**：最新一期为 **2026150**（2026-12-29 开奖，红 `05 07 15 18 27 32`，蓝 `03`），下一期 **2026151**（2026-12-31 21:15 开奖）。示例截图中的中奖票是按该期官方结果构造的仿真票。
- **服务端缓存**：`server/index.mjs` 代理官方接口；普通时段缓存 5 分钟，开奖日 21:10–21:45 缓存 30 秒；`refresh=1` 手动刷新会立即尝试官方。成功后写 `server/.cache/draws.json`；网络异常时回退最近缓存与随包 40 期快照 `server/data/draws-seed.json`，响应中带 `source` / `stale` / `warning`。接口永不进入 Service Worker 缓存。
- **原生壳**：Android/iOS 用 `CapacitorHttp.get` 直接请求官方接口，不依赖自建服务器；鸿蒙壳由 ArkTS 原生 HTTP 注入。原生壳访问失败时回退 `dist/draws-seed.json`（随包 40 期快照），页面会显示“离线快照”。
- **自动检查时机**：
  - 应用加载完成（首次同步）；
  - `visibilitychange` 回到可见、`online` 恢复联网、窗口 `focus`；
  - 前台每 60 秒一次；
  - 保存新票后立即触发一次；开奖页/设置里手动刷新。
- **不重复提醒**：本机 `localStorage["qiupiaojia.notified.v1"]` 记录已提醒过的 `票据 ID → 期号`。刷新页面或重新打开不会重复弹同一张票的中奖 Toast；导入备份后该记录重置，只对未兑奖票重新提醒。
- **后台限制（重要）**：没有实现 Web Push / 原生推送 / 后台常驻轮询。**系统彻底关闭应用后，不会在后台自动核对或通知**；下次打开/切回前台时才会补查并提醒。中奖本机通知也只在页面处于活动状态时发出。若需要“关掉应用也能收中奖推送”，需要再加服务端推送或原生后台任务，这超出当前版本。
- **开奖日历**：北京固定 UTC+8。开奖日周二、四、日 20:00 停售、21:15 开奖。2026 年日历已对照福彩网实际记录核验；2027 年按财政部休市公告（春节 2/4–2/13、国庆 10/1–10/4）推算；2028 起仅按每周二、四、日推算，界面标注可信度。停售后的新票自动进入下一期；已有票的期号快照不会随日期改写。日历算法与测试沿用工作区既有核验资料。
- **核对边界**：解析和核算针对中国福利彩票“双色球”单式/复式；**不支持胆拖**、多期票自动拆分、快乐8/大乐透/3D 等其他玩法，也不解析票面条码防伪信息。古早年份（早于 2026）的票仍可手动保存和按期核对，但不会显示内置开奖日历。 

---

## 5. 识别准确性与安全

### 5.1 OCR 管线

1. 选图/截帧 → 统一用 `createImageBitmap(..., { imageOrientation: "from-image" })` 读取（旧内核回退 `<img>`），长边限制在 2200 内；低分辨率票会放大到约 1400 长边。保留一份未做对比度拉伸的原始彩色画布（`sourceCanvas`），作为票面定位和每次 OCR 裁切的来源。
2. **自动票面定位**：在缩略灰度图上做局部均值二值化、连通域和文字行聚类，寻找至少 3 行高度一致、左右边界对齐、行距均匀的号码行组；裁出“票头 + 号码区”（顶部多留约半行）。找不到可靠行组时退回整图；裁剪区没有读全号码行时，再自动退回整图重新识别。
3. **多遍数字 OCR**：对同一区域分别做 1%/99% 分位灰度拉伸 + USM 锐化，生成 2× 灰度、2× 二值、3× 二值等变体；Tesseract.js 7 `eng` LSTM（数字与常见分隔符白名单）逐遍识别并保留词框。多数行一致即停止；出现分歧/缺行时，再加 3× 带留白、2.5×/2.75×、不同锐化等复核遍。
4. **票头与期号**：用中文 `chi_sim` LSTM 识别票头“单式/复式/胆拖”，只用于判断玩法；期号优先用英文数字模型对标题行右侧做横向拉伸后单独读取。`chi_sim` 对数字 6/0 的混淆率较高，只在数字模型完全没有期号候选时作为兜底。
5. **交叉投票**：号码按 y 坐标聚类，每遍最多一票、取多数；孤立候选或平票的行会保留并标为“需重点核对”。期号逐行收集候选（票面常在期号行和底部流水行重复出现）；并列时优先离当前年份更近的，仍并列则留空让用户核对。
6. `shared/ticket-parser.mjs`：默认按单式解析（只有读到“复式/胆拖”才允许多红多蓝）；去掉粘连的圈号/题号，单式蓝球只取分隔符后的第一个数字；日期、销售时间、流水行即使数字很多也不会进入滑窗兜底；期号只在单个数字串内匹配，不跨号码拼接。
7. 核对页以草稿展示，**必须由用户点“存入票夹”才会保存**。期号未读出时按当前在售期号预填；号码未读出时进入手动补选，不会静默保存。所有图片处理和 OCR 都在本机完成。

### 5.2 本机实测（Chrome headless，真实本机 OCR）

测试票样与结果：

| 票样 / 场景 | 结果 | 备注 |
| --- | --- | --- |
| 新华网/中国福彩网科普文章中的真实票样（414×492 PNG，带红色编号标注、低清） | 期号 `2021092`；两注 `01 02 11 25 30 33 + 10`、`01 11 23 24 25 33 + 07` 全部正确 | 低清票会触发整图兜底，约 20 s |
| 仿真票：2 注单式（期号 2026150） | 期号 + 2 注 7 个号码全部正确 | 约 3 s |
| 仿真票：7 红 2 蓝复式（期号 2026151） | 期号 + 7 红 + 2 蓝全部正确，自动算出 14 注 28 元 | 约 4 s |
| 仿真票：单式含条码（期号 2026151） | 期号 + 6 红 + 1 蓝全部正确 | 约 3 s |
| 虚拟摄像头 Y4M 视频（模拟手持拍票，720×960 取景） | 点快门后读出期号和 2 注，进入核对页 | Chromium 虚拟摄像头 |
| **鸿蒙平板实拍真实双色球票（同一张，连续 2 次）** | **两次均为 5 注单式、合计 10 元、第 2026150 期；5 注红蓝球与纸质票逐一一致，核对页没有出现“多次识别不一致”警告** | HUAWEI MatePad 11.5 S 真机；约 10 秒/次（含首次加载中文字库）；草稿未保存 |

> 真实票样来源：[新华网《【福彩百科】福彩“双色球”票面信息小知识》](http://www.news.cn/caipiao/20221128/20b97b4d5c3e42cfa15a632791c6a33e/c.html)（图为中国福彩网提供的北京福彩站点彩票，红色编号为原文科普标注）。该图仅作为 `tests/fixtures/sample-ticket-annotated.png` 测试夹具，不在应用界面中使用。

**必须说明**：以上样本代表“常见、清晰、号码行未被遮挡”的双色球票。真实热敏纸字体、折叠、反光、油墨褪色、摆放角度与不同省份票面版式都可能造成漏读/误读。应用不会声称 100% 准确；因此**识别后强制核对**是产品流程的一部分。不要用本应用替代纸质票，也不要仅凭应用结果丢弃票据。真机测试用的真实票面照片只保留在本机调试过程中，**没有进入源码包、release 或文档截图**。

### 5.3 识别限制与处理

- **倾斜、模糊与反光**：本版本不做自动倾斜校正。票面与取景框夹角超过约 0.5°，或明显抖动、反光、遮挡时，票头期号或个别号码仍可能读错/漏读；应用会把有分歧的行标为“需重点核对”，期号未读出时按当前在售期号预填并提示。请尽量把票摆正、铺平，让整张票处于取景框内。
- **胆拖票**：v1 不解析，扫描可能得到不完整草稿；建议手动录入能等价表达的单式/复式，或暂用其他方式记账。
- **复式号码行**：多数票用 `-` 或 `+` 将红蓝分开；若某地区票面既无分隔符又是复式，只会按 6+1 滑窗，需要手动修改/补选。
- **题号与号码粘连**：已针对“圈号+首位红球”和连续数字做了专门处理；默认按单式解析，并优先用票头“单式/复式/胆拖”判断玩法。如果票头玩法没读出且号码行出现多于 6 红/多于 1 蓝，核对页仍会提示，请重点确认。
- **多期票 / 一票多期**：不自动拆分，建议每期分别记录，或在核对页修改期号并手动复制票据。
- **票面照片**：只在本机生成约 720 边长 JPEG 缩略图，保存在 IndexedDB；不会保存原始高分辨率照片，不会上传服务器。
- **数据位置**：票据与设置保存在 IndexedDB 数据库 `qiupiaojia`（`kv/app-state`），失败时回退 `localStorage`。`qiupiaojia.notified.v1` 仅存中奖提醒标记。清理浏览器站点数据/应用数据会同时清掉票据与缩略图；请先导出备份。

---

## 6. 测试与验证记录

### 6.1 可重复运行的测试

```powershell
cd qiupiaojia
npm test            # Node 单元测试：奖金核算、票面解析、官方数据清洗、开奖日历
npm run test:ocr    # Chrome 真实本机 OCR，对 4 张票样逐注断言
npm run test:e2e    # 完整用户流程 + PWA + 离线 + 鸿蒙桥模拟
npm run test:camera # 虚拟摄像头实时取景 → 快门 → OCR
npm run test:all    # 依次运行以上全部
npm run screenshots # 重新生成文档用界面截图
```

前置条件：`npm install`、`npm run build`，本机有 Chrome 或 Edge（或设 `CHROME_PATH`）。测试脚本会自行启动 8791–8794 端口上的临时服务；不需要提前运行 `npm start`。虚拟摄像头测试使用已附带 `tests/fixtures/fake-camera-ticket.y4m`；重建它需要 Python 3 + Pillow + numpy，执行 `python tests/fixtures/make-fake-camera.py`。

### 6.2 本次实际执行结果（2026-12-30）

| 测试 | 结果 |
| --- | --- |
| `npm test` | **46 项通过，0 失败**（`node:test`）。覆盖：奖金/投注 10 项（单式 12 种红蓝命中组合、7+2 复式等价展开、倍数、20+16 复式注数、号码/整票校验、浮奖缺失提示）；官方开奖数据清洗 6 项；票面解析 15 项（含真实 OCR 融合行、题号粘连 `201`、无“单式”提示时仍按单式去掉题号、单式只取 1 个蓝球、日期/销售行不误判为投注、期号不跨号码拼接）；多遍融合与期号投票 2 项；界面命中号码 1 项（区分待开奖、部分命中与零命中）；开奖日历/停售/跨年/休市/下一场开奖 12 项。 |
| `npm run test:ocr` | **24 项断言通过**：4 张票样全部期号、每注红球、蓝球、注数、无脚本异常断言通过。 |
| `npm run test:e2e` | **90 项断言通过**：首页官方开奖/倒计时 → 拍照上传真实 OCR（2 注、期号 2026150）→ 保存后自动判中三等奖 + 四等奖 = **¥3,200** → 中奖票命中球高亮、未命中球置灰 → 首页中奖横幅 → 标记已兑奖 → 手动 2 倍单式（下一期 2026151）→ 复式 7+2 识别 14 注 28 元 → 筛选、汇总 ¥36 → 刷新保持、不重复提醒 → 开奖页/历史 → 设置开关 → 导出/清空/导入恢复 → 二次确认删除 → PWA manifest/图标/SW 接管 → 鸿蒙原生桥 UA 模拟（注入前等待、注入后官方 2026150，且不注册 SW）→ 断网重开（2 张票、随包快照、离线 OCR 并保存为 3 张）→ 手动保存一张与 2026150 仅命中 2 个红球的未中奖票，验证卡片与票面详情都高亮 05、07，只置灰其余 5 个球。 |
| `npm run test:camera` | **9 项断言通过**：Chromium 虚拟摄像头播放测试票视频，`getUserMedia` 实时取景（720×960）、取景框/快门可见、点快门后读出期号 2026150 与 2 注。 |
| `npm run build` | `tsc --noEmit` + Vite 构建 + PWA 收尾全部成功；输出单文件 IIFE 经典脚本与独立 CSS（兼容鸿蒙 ArkWeb 的 `resource://rawfile` 与虚拟 HTTPS 源）；`dist` 约 23.0 MB；预缓存 13 个外壳文件（7.30 MB），OCR 引擎与 `eng`/`chi_sim` 字库首次使用时进入 runtime cache。 |
| Android APK | `BUILD SUCCESSFUL`（Gradle 8.9 + AGP 8.7.3 + JDK 21 + compile/targetSdk 35），最终 `app-debug.apk` 21,659,202 字节；`apksigner verify` 显示 **Verifies**，v2 签名 `CN=Android Debug`；`aapt dump badging` 显示包名/版本/权限/中文应用名正确。 |
| HarmonyOS HAP | DevEco Studio 自动签名生成当前账号/设备的调试证书与 Profile；改名版 `CompileArkTS`、`PackageHap`、`SignHap`、`assembleHap` **BUILD SUCCESSFUL**，产物 `entry-default-signed.hap` 24,377,829 字节（含逐球命中高亮改动）。改名前版本通过 `hdc install -r`（返回 `install bundle successfully`）与 `aa start`，并完成真机验证：首页 + 官方开奖同步（第 2026150 期），相机授权/实时取景，快门，本机 OCR；**同一张真实双色球票连续拍摄 2 次，均读出 2026150、5 注单式、合计 10 元，5 注号码全部与票面一致；两次草稿均未保存。** 识别过程中只显示加载与百分比进度。改名版重装因打包时 `hdc list targets` 无设备而未完成。 |
| 截图与图标 | 应用图标、Android mipmaps/splash、iOS AppIcon/Splash 均由脚本从原创 SVG 重新生成；文档截图由 `scripts/capture-showcase.mjs` 固定状态采集。 |
| 品牌与兼容性 | 首页页头、设置页、启动占位、通知、分享与备份文件名均改为 `6+1`；PWA manifest 的 `name` / `short_name` 均为 `6+1`；Android `aapt2 dump badging` 显示 `application-label:'6+1'`，包名仍为 `com.qiupiaojia.app`；iOS `CFBundleDisplayName`、鸿蒙 `app_name` / `ability_label` 均已改为 `6+1`。`npm run test:all` 通过，其中 E2E 断言首页品牌为 `6+1`、manifest 名为 `6+1`、备份文件名匹配 `6+1备份-\d{12}.json`。存储键、备份内部格式与鸿蒙桥接标识保持不变。 |

### 6.3 没有完成 / 未验证的部分

- **Android 真机或模拟器运行**：本机 Android 模拟器虽能启动 qemu 进程，但 `adb` 长时间停留在 `offline`，没有完成开机；因此 **APK 只验证到编译、签名与清单，未在实体 Android 手机上点测**。Web 层核心流程已在真实 Chrome 中充分验证，但原生 Capacitor WebView 的 `CapacitorHttp` 直连、系统相机权限弹窗、原生返回键仍未实机确认。首次侧载后建议先核对“开奖同步”和“扫票”两项。
- **鸿蒙真机覆盖范围**：已在本机连接的 HUAWEI MatePad 11.5 S 上验证安装、启动、首页开奖同步、相机取景、快门、本机 OCR（含中文字库）、核对页展示与滚动核对；同一张真实双色球票连续两次识别结果一致且与票面一致。相册选择器（`onShowFileSelector`）、保存票据、手动录入、兑奖与备份等真机交互尚未逐项点测。自动签名 Profile 绑定账号/设备且有有效期，过期或换机需在 DevEco 重新自动签名。**剩余 OCR 限制**：本版本不做自动倾斜校正，票面明显倾斜（约 0.6° 以上）、模糊、反光或遮挡仍可能漏读/误读，应以核对页和纸质票为准；真实票面照片未进入源码包或 release。
- **改名版鸿蒙重装**：改名版 HAP 已构建并签名，但构建完成后 `hdc list targets` 持续为空，电脑未检测到平板连接，因此改名版的真机覆盖安装、主屏应用名与页头 `6+1` 的实机复核、以及新版实机截图均未完成。旧品牌实机截图已移出文档；连接平板后需重新执行安装、启动、截图并再打包一次源码包。
- **iOS 构建**：Windows 环境无 Xcode/CocoaPods，未生成 IPA、未真机测试。
- **Docker 镜像**：本机无 Docker，Dockerfile 未构建验证；Node 本机运行方式已验证。
- **后台通知**：未实现远程推送或系统关闭后的后台轮询；请把“自动对奖”理解为“打开应用及前台活动期间自动核对”。
- **多地区票面版式**：仅准备了 1 张官方公开真实票样 + 3 张仿真版式；未收集全国各省票面做大规模准确率评测。其他游戏、胆拖、多期票不支持。

---

## 7. 工程结构

```text
qiupiaojia/
  index.html, src/                    React 19 + TypeScript 前端（界面、状态、本机 OCR 接入）
    src/lib/ocr.ts                    Tesseract 引擎、多遍预处理/投票、票头期号与中文字库识别
    src/lib/region.ts                 自动定位票面文字区与标题行
    src/lib/image.ts                  原图/灰度预处理画布、截帧、缩略图
    src/lib/storage.ts                IndexedDB 持久化、备份导入导出与校验
    src/lib/api.ts                    同源 API / CapacitorHttp / 鸿蒙桥 / 快照回退
    src/lib/harmony.ts                window.__qpjHarmonyResolve 鸿蒙原生数据桥
    src/views/                        首页、票夹、开奖三个视图
    src/overlays/                     扫码、核对、票面详情、开奖详情、设置、号码选择盘
  shared/                             前端/服务端/测试共用的纯 JS 核心
    schedule.mjs                      北京时间、开奖日历、在售期号、下一场开奖
    draws.mjs                         官方开奖清洗、奖金表、URL 构造
    lottery.mjs                       投注校验、组合注数、复式/倍数中奖核算
    ticket-parser.mjs                 票面 OCR 文本解析（默认单式、题号/蓝球/日期防误判）
    ticket-consensus.mjs              多遍 OCR 行投票、期号投票与标题行选择
  server/
    index.mjs                         零依赖 Node 服务：静态托管 + /api/draws + 缓存 + 回退
    data/draws-seed.json              2026-12-30 官方 40 期快照
  public/
    tesseract/                        worker + 3 种 LSTM WASM/JS（约 11.7 MB）
    tessdata/eng.traineddata.gz       英文数字 LSTM 字库（约 3 MB）
    tessdata/chi_sim.traineddata.gz   中文 LSTM 字库（约 1.7 MB，用于“单式/复式”）
    fonts/                            站酷小薇（OFL 1.1，许可证随附）
    icons/ manifest.webmanifest       PWA 图标与清单
  android/                            Capacitor 7 Android 工程（JDK 21，compileSdk 35）
  harmony/                            HarmonyOS ArkWeb 工程（虚拟 HTTPS 源、原生开奖桥、相机权限；含本机签名配置）
  ios/App/                            Capacitor 7 iOS 工程（需 macOS/Xcode）
  tests/
    *.test.mjs                        46 项单元测试
    ocr-fixtures.mjs                  4 张票样本机 OCR 回归
    e2e.mjs                           90 项端到端断言（真实 OCR / PWA / 离线 / 鸿蒙桥 / 命中号码高亮）
    camera-test.mjs                   虚拟摄像头取景 + 快门回归
    fixtures/                         官方票样、3 张仿真票、Y4M 生成脚本（不含真实用户票面）
  scripts/
    make-icons.mjs                    原创 SVG 图标 → PWA 全尺寸 PNG
    make-native-assets.mjs            Android/iOS 启动图与图标
    finalize-build.mjs                Service Worker 版本/预缓存清单注入，并把入口改为经典脚本
    capture-showcase.mjs              文档截图
    seed-draws.mjs                    从官方响应生成随包快照
    sync-harmony.mjs                  把 dist 复制到 harmony 的 rawfile/www
    package-release.ps1               生成源码包（脱敏签名配置、排除真实票面与调试截图）、APK/HAP 与校验值
  docs/screenshots/                   真实渲染截图 + 鸿蒙平板实机首页
  release/                            最终交付产物（APK、已签名 HAP、源码包、校验值）
  Dockerfile                          Node 22 多阶段镜像
```

### 关键依赖与许可

- React 19 / React DOM 19：MIT
- Tesseract.js 7：Apache-2.0；`tesseract.js-core`：Apache-2.0；eng traineddata（tessdata_best_int）：Apache-2.0；chi_sim traineddata（tessdata_fast）：Apache-2.0
- Capacitor 7（core / cli / android / ios / app）：MIT
- Vite、TypeScript、Playwright Core：各自 MIT / Apache-2.0（仅开发/测试用）
- 站酷小薇（ZCOOL XiaoWei）：SIL Open Font License 1.1，许可证见 [public/fonts/OFL-ZCOOLXiaoWei.txt](public/fonts/OFL-ZCOOLXiaoWei.txt)
- 应用图标、界面、文案与插画素材均为本项目原创；未使用任何第三方彩票 App 的界面/图标/文案。

更多第三方许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

---

## 8. 开发与打包命令

```powershell
# Web / PWA
npm install
npm run dev            # Vite 开发服务器（/api 代理到 127.0.0.1:8787）
npm run build          # TypeScript → Vite → PWA 预缓存注入
npm start              # 生产服务，默认 http://127.0.0.1:8787

# 测试
npm test
npm run test:ocr
npm run test:e2e
npm run test:camera
npm run test:all

# 素材与截图
npm run fixtures       # 重新生成 3 张仿真票 PNG
npm run icons          # 重新生成 PWA + Android/iOS 图标与启动图
npm run screenshots    # 重新采集 docs/screenshots

# 原生同步
npm run android:sync   # cap sync android
npm run ios:sync       # cap sync ios（需 macOS 才能后续 pod install / 编译）
npm run harmony:sync   # 把 dist 复制进 harmony/.../rawfile/www，再打包 HAP
```

Android 构建要点（详见 `android/`）：

- 需要 **JDK 21**（Capacitor 7.6.11 的 Android 库使用 `sourceCompatibility JavaVersion.VERSION_21`，且 JDK 必须带 `jlink`；只有 JBR 运行时会失败）。
- `compileSdk/targetSdk 35`，`minSdk 26`，AGP 8.7.3；Gradle Wrapper 中配置 8.11.1，本机为复用缓存用 Gradle 8.9 构建通过，两者均满足 AGP 8.7 的最低要求。
- 本机实际命令（路径按实际环境调整）：

```powershell
$env:JAVA_HOME='<path-to-full-jdk-21>'
$env:ANDROID_HOME='<path-to-android-sdk>'
$env:GRADLE_USER_HOME='<gradle-cache>'
cd android
.\gradlew.bat assembleDebug
```

> 若 Gradle 或 Android 构建在受限环境中报临时目录 / 密钥库访问错误，请把 `TMP`、`TEMP`、`ANDROID_USER_HOME` 指向当前用户可写目录；这只是本机环境问题，不影响 APK 本身。

鸿蒙构建要点见 3.4。 iOS 构建要点见 3.5。

---

## 9. 理性购彩声明

本应用是个人记账与辅助核算工具，**不是中国福利彩票官方应用**，不提供代购、合买、预测、荐号、自动兑奖或任何中奖保证。彩票开奖是独立随机事件，任何软件都不能提高中奖概率。请理性购彩、量力而行；未成年人不得购买彩票。奖金、开奖时间、休市安排与兑奖规则均以福彩中心官方公告与实际兑付为准。
