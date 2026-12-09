/** 環境變數設定。都有預設值，所以 Claude Desktop / Claude Code 不帶任何 env 也能直接連到正式站。 */
export interface TeaMcpConfig {
  /** 後端 origin (不含 /api)，例如 https://taiwandivinecha-backend.onrender.com 或 http://localhost:8080。 */
  apiBaseUrl: string;
  /** 前台 origin，用來產生商品頁、找茶結果與商品列表的分享連結。 */
  storefrontUrl: string;
  /** 每次呼叫後端的逾時 (毫秒)。 */
  timeoutMs: number;
}

export const DEFAULT_API_BASE_URL = 'https://taiwandivinecha-backend.onrender.com';
export const DEFAULT_STOREFRONT_URL = 'https://taiwan-divine-cha.vercel.app';
export const DEFAULT_TIMEOUT_MS = 5_000;

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function readConfig(env: Record<string, string | undefined> = process.env): TeaMcpConfig {
  return {
    apiBaseUrl: normalizeOrigin(env['TEA_API_BASE_URL'] || DEFAULT_API_BASE_URL, 'TEA_API_BASE_URL', { stripApi: true }),
    storefrontUrl: normalizeOrigin(env['TEA_STOREFRONT_URL'] || DEFAULT_STOREFRONT_URL, 'TEA_STOREFRONT_URL'),
    timeoutMs: parseTimeout(env['TEA_API_TIMEOUT_MS']),
  };
}

/**
 * 只接受 https://，或本機開發用的 http://localhost / 127.0.0.1 / [::1]，避免把請求明文送到遠端。
 * 去掉結尾的 /；後端網址也接受 environment.prod.ts 那種結尾帶 /api 的寫法。
 */
export function normalizeOrigin(raw: string, name: string, options: { stripApi?: boolean } = {}): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error(`${name} 不是有效的網址：${raw}`);
  }
  const local = LOCAL_HOSTS.has(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new Error(`${name} 必須是 https:// 網址 (本機開發可用 http://localhost)：${raw}`);
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error(`${name} 不可包含帳號密碼、查詢字串或 #：${raw}`);
  }
  let path = url.pathname.replace(/\/+$/, '');
  if (options.stripApi) {
    path = path.replace(/\/api$/, '');
  }
  return url.origin + path;
}

function parseTimeout(raw: string | undefined): number {
  if (!raw) {
    return DEFAULT_TIMEOUT_MS;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1_000 || value > 60_000) {
    throw new Error(`TEA_API_TIMEOUT_MS 必須是 1000–60000 的整數 (毫秒)：${raw}`);
  }
  return value;
}
