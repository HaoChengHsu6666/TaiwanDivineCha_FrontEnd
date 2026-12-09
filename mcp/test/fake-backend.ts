import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { vi } from 'vitest';
import { TeaApiClient, type CartPreview, type CartPreviewItem, type CartPreviewLine } from '../src/api-client';
import { StorefrontLinks } from '../src/catalog';
import { silentLogger } from '../src/log';
import { createTeaServer } from '../src/server';
import type { Product } from '../src/storefront';
import { CATALOG } from './fixtures';

export const API_BASE = 'http://localhost:8080';
export const STOREFRONT = 'https://shop.example.test';

export interface RecordedCall {
  method: string;
  path: string;
  headers: Headers;
  body: unknown;
  init: RequestInit;
}

export interface PreviewRequestBody {
  items: CartPreviewLine[];
  couponCode?: string;
}

export interface FakeBackendOptions {
  products?: readonly Product[];
  /** 自訂 POST /api/cart/preview 的回應 (預設：照目錄算小計，沒有促銷與優惠碼)。 */
  preview?: (body: PreviewRequestBody) => Response | CartPreview;
}

/** 假的好神茶廠後端：只認得三個公開端點，並記錄每一次呼叫 (方法、路徑、標頭、內容)。 */
export function fakeBackend(options: FakeBackendOptions = {}) {
  const products = options.products ?? CATALOG;
  const calls: RecordedCall[] = [];
  const fetch = vi.fn(async (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(input));
    const method = (init.method ?? 'GET').toUpperCase();
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, path: url.pathname, headers: new Headers(init.headers), body, init });

    if (method === 'GET' && url.pathname === '/api/products') {
      return json(products);
    }
    const detail = /^\/api\/products\/([^/]+)$/.exec(url.pathname);
    if (method === 'GET' && detail) {
      const found = products.find(p => p.id === decodeURIComponent(detail[1]!));
      return found ? json(found) : problem(404, '找不到此商品，可能已下架。');
    }
    if (method === 'POST' && url.pathname === '/api/cart/preview') {
      const result = (options.preview ?? (b => plainPreview(b, products)))(body as PreviewRequestBody);
      return result instanceof Response ? result : json(result);
    }
    return problem(404, '找不到資源。');
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls, mock: fetch };
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** 後端的 RFC 9457 ProblemDetail (detail 與 message 相同的中文)。 */
export function problem(status: number, message: string, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ type: 'about:blank', title: '錯誤', status, detail: message, message }), {
    status,
    headers: { 'Content-Type': 'application/problem+json', ...headers },
  });
}

/** 依請求的規格組出 CartPreviewDto 的 lines (與後端 CartItemDto 相同欄位)。 */
export function previewLines(body: PreviewRequestBody, products: readonly Product[] = CATALOG): CartPreviewItem[] {
  return body.items.map(({ variantId, quantity }) => {
    const product = products.find(p => p.variants.some(v => v.id === variantId))!;
    const variant = product.variants.find(v => v.id === variantId)!;
    return {
      productId: product.id,
      productName: product.name,
      variantId,
      sku: variant.sku,
      variantLabel: variant.label,
      price: variant.price,
      stock: variant.stock,
      quantity,
      subtotal: variant.price * quantity,
      active: true,
    };
  });
}

function plainPreview(body: PreviewRequestBody, products: readonly Product[]): CartPreview {
  const lines = previewLines(body, products);
  const subtotal = lines.reduce((sum, line) => sum + (line.subtotal ?? 0), 0);
  return {
    lines,
    totalQuantity: lines.reduce((sum, line) => sum + (line.quantity ?? 0), 0),
    itemsSubtotal: subtotal,
    promotion: null,
    promotionDiscount: 0,
    promotionHint: null,
    coupon: null,
    couponDiscount: 0,
    couponError: null,
    shippingFee: 0,
    finalTotal: subtotal,
  };
}

/** 透過真正的 MCP 協定 (記憶體內的 transport) 連到 server，測試會經過 SDK 的輸入 / 輸出 schema 驗證。 */
export async function connectClient(backend: ReturnType<typeof fakeBackend>) {
  const api = new TeaApiClient({ baseUrl: API_BASE, fetch: backend.fetch, log: silentLogger });
  const server = createTeaServer({ api, links: new StorefrontLinks(STOREFRONT), log: silentLogger });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: 'vitest', version: '1.0.0' });
  await client.connect(clientTransport);
  return {
    client,
    async call(name: string, args: Record<string, unknown>) {
      return client.callTool({ name, arguments: args });
    },
    async close() {
      await client.close();
      await server.close();
    },
  };
}

/** callTool 結果的 text 內容 (錯誤訊息)。 */
export function textOf(result: { content?: unknown }): string {
  const content = (result.content ?? []) as { type: string; text?: string }[];
  return content.filter(c => c.type === 'text').map(c => c.text ?? '').join('\n');
}
