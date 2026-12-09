import type { Logger } from './log';
import type { Product } from './storefront';

/** 商品代碼，與後端 dto/admin/AdminProductRequest.ID_REGEX 相同。 */
export const PRODUCT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{1,99}$/;
/** 規格 SKU，與後端 dto/admin/AdminVariantRequest.SKU_REGEX 相同。 */
export const SKU_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{1,63}$/;

export const CATALOG_TTL_MS = 60_000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const USER_AGENT = 'taiwan-divine-cha-mcp/0.1.0';

type Method = 'GET' | 'POST';

/**
 * 唯一允許的上游呼叫。這個 MCP server 只讀公開資料：不持有任何 token，也沒有其他路徑可以呼叫，
 * 所以就算模型被 prompt injection 誘導，也無法下單、改購物車或碰到後台 API。
 */
const ALLOWED_ROUTES: readonly { method: Method; pattern: RegExp }[] = [
  { method: 'GET', pattern: /^\/api\/products$/ },
  { method: 'GET', pattern: /^\/api\/products\/[A-Za-z0-9][A-Za-z0-9_-]{1,99}$/ },
  { method: 'POST', pattern: /^\/api\/cart\/preview$/ },
];

export function isAllowedRoute(method: string, path: string): boolean {
  return ALLOWED_ROUTES.some(route => route.method === method && route.pattern.test(path));
}

/** 訪客購物車的一列 (後端 dto/CartLineRequest)。 */
export interface CartPreviewLine {
  variantId: number;
  quantity: number;
}

/** 後端 dto/CartItemDto (Java 的 Integer / String 可能是 null)。 */
export interface CartPreviewItem {
  productId: string | null;
  productName: string | null;
  variantId: number | null;
  sku: string | null;
  variantLabel: string | null;
  price: number | null;
  stock: number | null;
  quantity: number | null;
  subtotal: number | null;
  active: boolean | null;
}

/** 後端 dto/CartPreviewDto：金額全部由 PricingService 計算。 */
export interface CartPreview {
  lines: CartPreviewItem[] | null;
  totalQuantity: number;
  itemsSubtotal: number;
  promotion: { id: number | null; name: string; description: string | null } | null;
  promotionDiscount: number;
  promotionHint: string | null;
  coupon: { code: string; description: string | null } | null;
  couponDiscount: number;
  couponError: string | null;
  shippingFee: number;
  finalTotal: number;
}

/** 呼叫後端失敗。message 是可以直接給使用者看的中文 (後端 ProblemDetail 的 message，或依狀態碼的預設說明)。 */
export class UpstreamError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'UpstreamError';
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  timeoutMs?: number;
  catalogTtlMs?: number;
  fetch?: typeof fetch;
  now?: () => number;
  log?: Logger;
}

/** 好神茶廠後端的唯讀 client：只有三個方法，對應 ALLOWED_ROUTES。 */
export class TeaApiClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly catalogTtlMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly log: Logger;
  private catalog?: { products: Product[]; expiresAt: number };
  private catalogRequest?: Promise<Product[]>;

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl;
    this.timeoutMs = options.timeoutMs ?? 5_000;
    this.catalogTtlMs = options.catalogTtlMs ?? CATALOG_TTL_MS;
    this.fetchImpl = options.fetch ?? fetch;
    this.now = options.now ?? Date.now;
    this.log = options.log ?? (() => {});
  }

  /** GET /api/products (上架商品)。快取 60 秒；同時進來的呼叫共用一個請求；失敗不快取。 */
  listProducts(): Promise<Product[]> {
    if (this.catalog && this.now() < this.catalog.expiresAt) {
      return Promise.resolve(this.catalog.products);
    }
    this.catalogRequest ??= this.request<Product[]>('GET', '/api/products')
      .then(products => {
        this.catalog = { products, expiresAt: this.now() + this.catalogTtlMs };
        return products;
      })
      .finally(() => {
        this.catalogRequest = undefined;
      });
    return this.catalogRequest;
  }

  /** GET /api/products/{id}。代碼格式不對就不送出；404 (不存在或已下架) → undefined。 */
  async getProduct(id: string): Promise<Product | undefined> {
    if (!PRODUCT_ID_PATTERN.test(id)) {
      throw new UpstreamError('商品代碼格式不正確。');
    }
    try {
      return await this.request<Product>('GET', `/api/products/${id}`);
    } catch (err) {
      if (err instanceof UpstreamError && err.status === 404) {
        return undefined;
      }
      throw err;
    }
  }

  /** POST /api/cart/preview：訪客模式 (帶 items、不帶 token)，只試算，不寫入任何資料。 */
  previewCart(items: CartPreviewLine[], couponCode?: string): Promise<CartPreview> {
    return this.request<CartPreview>('POST', '/api/cart/preview', couponCode ? { items, couponCode } : { items });
  }

  private async request<T>(method: Method, path: string, body?: unknown): Promise<T> {
    if (!isAllowedRoute(method, path)) {
      throw new UpstreamError(`不允許的上游呼叫：${method} ${path}`);
    }
    const started = this.now();
    let response: Response;
    try {
      response = await this.fetchImpl(this.baseUrl + path, {
        method,
        headers: {
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error', // 不跟隨轉址，請求只會到設定的後端
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      const timedOut = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      this.log(`${method} ${path} ${timedOut ? 'timeout' : 'network error'} (${this.now() - started} ms)`);
      throw new UpstreamError(timedOut
        ? `好神茶廠後端 ${this.timeoutMs / 1000} 秒內沒有回應 (Render 免費方案閒置後喚醒可能需要較久)，請稍後再試。`
        : '無法連線到好神茶廠後端，請稍後再試。');
    }

    const text = await readText(response);
    this.log(`${method} ${path} -> ${response.status} (${this.now() - started} ms)`);
    if (!response.ok) {
      throw new UpstreamError(errorMessage(response, text), response.status);
    }
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new UpstreamError('好神茶廠後端的回應格式不正確。', response.status);
    }
  }
}

async function readText(response: Response): Promise<string> {
  if (Number(response.headers.get('content-length') ?? 0) > MAX_RESPONSE_BYTES) {
    await response.body?.cancel();
    throw new UpstreamError('好神茶廠後端的回應過大。', response.status);
  }
  const text = await response.text();
  if (text.length > MAX_RESPONSE_BYTES) {
    throw new UpstreamError('好神茶廠後端的回應過大。', response.status);
  }
  return text;
}

/** 後端錯誤都是 RFC 9457 ProblemDetail，message 是中文；沒有 (例如代理伺服器的錯誤頁) 就依狀態碼說明。 */
function errorMessage(response: Response, text: string): string {
  try {
    const problem = JSON.parse(text) as { message?: unknown; detail?: unknown };
    const message = typeof problem.message === 'string' ? problem.message : problem.detail;
    if (typeof message === 'string' && message.trim()) {
      return message.trim();
    }
  } catch {
    // 不是 JSON：使用下面的預設說明
  }
  if (response.status === 429) {
    return '操作太頻繁，請稍後再試。';
  }
  if (response.status >= 500) {
    return '好神茶廠後端暫時無法處理，請稍後再試。';
  }
  return `好神茶廠後端回應錯誤 (HTTP ${response.status})。`;
}
