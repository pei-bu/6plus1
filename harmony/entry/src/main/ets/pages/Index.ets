import { abilityAccessCtrl, common, Permissions } from '@kit.AbilityKit';
import { webview } from '@kit.ArkWeb';
import { http } from '@kit.NetworkKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';

const LOG_TAG: string = 'Qiupiaojia';
const OFFICIAL_DRAW_URL: string =
  'https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice?name=ssq&issueCount=100';
const HARMONY_UA: string =
  'Mozilla/5.0 (Linux; HarmonyOS) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 QiuPiaoJiaHarmony/1.0';
const REFRESH_INTERVAL_MS: number = 45000;
const VIRTUAL_ORIGIN: string = 'https://qiupiaojia.local/';

async function ensureCameraPermission(context: common.UIAbilityContext): Promise<boolean> {
  try {
    const manager = abilityAccessCtrl.createAtManager();
    const permissions: Array<Permissions> = ['ohos.permission.CAMERA'];
    const result = await manager.requestPermissionsFromUser(context, permissions);
    return result.authResults.length > 0 &&
      result.authResults[0] === abilityAccessCtrl.GrantStatus.PERMISSION_GRANTED;
  } catch (error) {
    console.error(`${LOG_TAG} request camera permission failed: ${JSON.stringify(error)}`);
    return false;
  }
}

@Entry
@Component
struct Index {
  private controller: webview.WebviewController = new webview.WebviewController();
  private refreshTimer: number = -1;
  private requestHeaders: Record<string, string> = {
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'zh-CN,zh;q=0.9',
    'Referer': 'https://www.cwl.gov.cn/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
  };

  aboutToDisappear(): void {
    if (this.refreshTimer !== -1) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = -1;
    }
  }

  /**
   * 用系统网络栈绕过 Web 跨域限制，把官方开奖响应注入页面。
   * 页面侧的 window.__qpjHarmonyResolve 会把其中 100 期数据缓存并用于自动对奖。
   */
  private async refreshOfficialDraws(): Promise<void> {
    const request = http.createHttp();
    try {
      const options: http.HttpRequestOptions = {
        method: http.RequestMethod.GET,
        header: this.requestHeaders,
        expectDataType: http.HttpDataType.STRING,
        connectTimeout: 12000,
        readTimeout: 12000
      };
      const response = await request.request(OFFICIAL_DRAW_URL, options);
      if (response.responseCode >= 200 && response.responseCode < 300) {
        const raw: string = typeof response.result === 'string'
          ? response.result
          : JSON.stringify(response.result);
        const script: string =
          `window.__qpjHarmonyResolve && window.__qpjHarmonyResolve(${JSON.stringify(raw)});`;
        await this.controller.runJavaScript(script);
      } else {
        console.warn(`${LOG_TAG} official draw HTTP ${response.responseCode}`);
      }
    } catch (error) {
      console.error(`${LOG_TAG} refresh official draws failed: ${JSON.stringify(error)}`);
    } finally {
      request.destroy();
    }
  }

  private startRefreshTimer(): void {
    if (this.refreshTimer !== -1) {
      return;
    }
    this.refreshTimer = setInterval(() => {
      this.refreshOfficialDraws();
    }, REFRESH_INTERVAL_MS);
  }

  private async handlePermissionRequest(event: OnPermissionRequestEvent): Promise<void> {
    const resources: Array<string> = event.request.getAccessibleResource();
    const grantList: Array<string> = [];
    for (const resource of resources) {
      if (resource === 'TYPE_VIDEO_CAPTURE') {
        grantList.push(resource);
      }
    }
    if (grantList.length === 0) {
      event.request.deny();
      return;
    }
    const granted: boolean = await ensureCameraPermission(getContext(this) as common.UIAbilityContext);
    if (granted) {
      event.request.grant(grantList);
    } else {
      event.request.deny();
    }
  }

  /** 相册/系统相机按钮对应的 <input type=file> 选择器。 */
  private pickImage(event: OnShowFileSelectorEvent): boolean {
    const options = new photoAccessHelper.PhotoSelectOptions();
    options.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE;
    options.maxSelectNumber = 1;
    const picker = new photoAccessHelper.PhotoViewPicker();
    picker.select(options).then((result: photoAccessHelper.PhotoSelectResult) => {
      const uris: Array<string> = result.photoUris.length > 0 ? result.photoUris : [];
      event.result.handleFileList(uris);
    }).catch((error: Error) => {
      console.warn(`${LOG_TAG} photo picker cancelled or failed: ${error.message}`);
      event.result.handleFileList([]);
    });
    return true;
  }

  private mimeTypeFor(relativePath: string): string {
    const dotIndex: number = relativePath.lastIndexOf('.');
    const extension: string = dotIndex >= 0 ? relativePath.substring(dotIndex + 1).toLowerCase() : '';
    switch (extension) {
      case 'html':
        return 'text/html';
      case 'js':
      case 'mjs':
        return 'text/javascript';
      case 'css':
        return 'text/css';
      case 'json':
        return 'application/json';
      case 'webmanifest':
        return 'application/manifest+json';
      case 'svg':
        return 'image/svg+xml';
      case 'png':
        return 'image/png';
      case 'jpg':
      case 'jpeg':
        return 'image/jpeg';
      case 'ttf':
        return 'font/ttf';
      case 'wasm':
        return 'application/wasm';
      case 'gz':
        return 'application/gzip';
      case 'txt':
        return 'text/plain';
      default:
        return 'application/octet-stream';
    }
  }

  /**
   * 把 https://qiupiaojia.local/* 映射到随包 rawfile/www/*。
   * 使用 HTTPS 虚拟源而不是 resource://rawfile：ArkWeb 的 Web Worker、WASM 和
   * XHR 在本地资源协议下会受限，本机 Tesseract OCR 需要正常的 HTTPS 源。
   */
  private interceptLocalRequest(event: OnInterceptRequestEvent): WebResourceResponse | null {
    const requestUrl: string = event.request.getRequestUrl();
    if (!requestUrl.startsWith(VIRTUAL_ORIGIN)) {
      return null;
    }
    let relativePath: string = requestUrl.substring(VIRTUAL_ORIGIN.length);
    const queryIndex: number = relativePath.indexOf('?');
    if (queryIndex >= 0) {
      relativePath = relativePath.substring(0, queryIndex);
    }
    const hashIndex: number = relativePath.indexOf('#');
    if (hashIndex >= 0) {
      relativePath = relativePath.substring(0, hashIndex);
    }
    if (relativePath.length === 0) {
      relativePath = 'index.html';
    }
    try {
      const rawBytes: Uint8Array =
        getContext(this).resourceManager.getRawFileContentSync(`www/${relativePath}`);
      const response = new WebResourceResponse();
      response.setResponseData(rawBytes.buffer as ArrayBuffer);
      const mimeType: string = this.mimeTypeFor(relativePath);
      response.setResponseMimeType(mimeType);
      if (mimeType.startsWith('text/') || mimeType === 'application/json' ||
        mimeType === 'application/manifest+json' || mimeType === 'image/svg+xml') {
        response.setResponseEncoding('utf-8');
      }
      response.setResponseCode(200);
      response.setReasonMessage('OK');
      const headers: Array<Header> = [
        { headerKey: 'Cache-Control', headerValue: 'no-cache' },
        { headerKey: 'Access-Control-Allow-Origin', headerValue: '*' }
      ];
      response.setResponseHeader(headers);
      return response;
    } catch (error) {
      console.error(`${LOG_TAG} local resource not found: ${relativePath}`);
      return null;
    }
  }

  build() {
    Column() {
      Web({ src: `${VIRTUAL_ORIGIN}index.html`, controller: this.controller })
        .width('100%')
        .height('100%')
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .databaseAccess(true)
        .fileAccess(true)
        .mixedMode(MixedMode.All)
        .mediaPlayGestureAccess(false)
        .userAgent(HARMONY_UA)
        .onInterceptRequest((event: OnInterceptRequestEvent) => {
          return this.interceptLocalRequest(event);
        })
        .onPageEnd(() => {
          this.refreshOfficialDraws();
          this.startRefreshTimer();
        })
        .onPermissionRequest((event: OnPermissionRequestEvent) => {
          this.handlePermissionRequest(event);
        })
        .onShowFileSelector((event: OnShowFileSelectorEvent) => {
          return this.pickImage(event);
        })
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#F5F0E5')
  }
}
