import { environment } from '../../../environments/environment';

/**
 * 後端提供的檔案 (上傳的商品圖片 /uploads/...) 的網址前綴。
 *
 * - apiUrl 是相對路徑 (開發時 '/api' 經 proxy.conf.json，或正式環境同網域反向代理) → ''，維持相對路徑。
 * - apiUrl 是完整網址 (前後端分開部署，例如 Vercel + Render 的 'https://api.example.com/api')
 *   → 去掉結尾的 /api 得到後端根網址 'https://api.example.com'，否則 /uploads/... 會連到前端網域而 404。
 */
export function backendBaseUrl(apiUrl: string = environment.apiUrl): string {
  if (!/^https?:\/\//i.test(apiUrl)) {
    return '';
  }
  return apiUrl.replace(/\/+$/, '').replace(/\/api$/i, '');
}

const BACKEND_BASE = backendBaseUrl();

/**
 * 把後端上傳檔案的相對路徑 (/uploads/...) 轉成可直接放進 <img src> 的網址。
 * 其他值 (前端內建的 assets/...、完整的 http(s) 網址、data: URL、空值) 原樣回傳。
 */
export function resolveAssetUrl(url: string | null | undefined, base: string = BACKEND_BASE): string {
  if (!url) {
    return '';
  }
  return base && url.startsWith('/uploads/') ? base + url : url;
}
