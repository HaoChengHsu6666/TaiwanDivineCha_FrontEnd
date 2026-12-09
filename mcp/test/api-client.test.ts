import { describe, expect, it, vi } from 'vitest';
import { CATALOG_TTL_MS, TeaApiClient, UpstreamError, isAllowedRoute } from '../src/api-client';
import { DEFAULT_API_BASE_URL, DEFAULT_STOREFRONT_URL, DEFAULT_TIMEOUT_MS, readConfig } from '../src/config';
import { API_BASE, fakeBackend, json, problem } from './fake-backend';

function client(fetchImpl: typeof fetch, options: { now?: () => number; timeoutMs?: number } = {}) {
  return new TeaApiClient({ baseUrl: API_BASE, fetch: fetchImpl, ...options });
}

describe('upstream allowlist', () => {
  it.each([
    ['GET', '/api/products'],
    ['GET', '/api/products/Lishan_Green_Tea'],
    ['POST', '/api/cart/preview'],
  ])('allows %s %s', (method, path) => {
    expect(isAllowedRoute(method, path)).toBe(true);
  });

  it.each([
    ['GET', '/api/orders/20261209123456'],
    ['GET', '/api/admin/products'],
    ['GET', '/api/products/../admin/users'],
    ['GET', '/api/products/a/b'],
    ['POST', '/api/products'],
    ['POST', '/api/orders'],
    ['POST', '/api/cart/items'],
    ['DELETE', '/api/cart/preview'],
    ['GET', '/api/cart/preview'],
  ])('blocks %s %s', (method, path) => {
    expect(isAllowedRoute(method, path)).toBe(false);
  });

  it.each(['../admin', 'a', 'a/b', '%2e%2e', 'tea id', ''])('never sends a request for the product id %j', async id => {
    const backend = fakeBackend();
    await expect(client(backend.fetch).getProduct(id)).rejects.toBeInstanceOf(UpstreamError);
    expect(backend.calls).toHaveLength(0);
  });
});

describe('requests', () => {
  it('carry no credentials, accept JSON only and refuse redirects', async () => {
    const backend = fakeBackend();
    const api = client(backend.fetch);
    await api.listProducts();
    await api.previewCart([{ variantId: 101, quantity: 1 }]);

    for (const call of backend.calls) {
      expect(call.headers.has('authorization')).toBe(false);
      expect(call.headers.has('cookie')).toBe(false);
      expect(call.headers.get('accept')).toBe('application/json');
      expect(call.init.redirect).toBe('error');
      expect(call.init.signal).toBeInstanceOf(AbortSignal);
    }
    expect(backend.calls[1]!.headers.get('content-type')).toBe('application/json');
    expect(backend.calls[1]!.body).toEqual({ items: [{ variantId: 101, quantity: 1 }] }); // 沒有優惠碼就不送 couponCode
  });

  it('time out after the configured limit', async () => {
    const hanging = vi.fn((_input: string | URL | Request, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
    }));
    const api = client(hanging as unknown as typeof fetch, { timeoutMs: 30 });

    await expect(api.listProducts()).rejects.toThrow('秒內沒有回應');
  });

  it('turn network failures into a readable error', async () => {
    const failing = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    await expect(client(failing as unknown as typeof fetch).listProducts()).rejects.toThrow('無法連線到好神茶廠後端');
  });

  it('surface the ProblemDetail message, or a default for non-JSON error pages', async () => {
    const badRequest = vi.fn(async () => problem(400, '購物車最多 100 項商品。'));
    await expect(client(badRequest as unknown as typeof fetch).previewCart([])).rejects.toThrow('購物車最多 100 項商品。');

    const proxyPage = vi.fn(async () => new Response('<html>Bad Gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } }));
    await expect(client(proxyPage as unknown as typeof fetch).listProducts()).rejects.toThrow('暫時無法處理');
  });

  it('map a 404 product to undefined', async () => {
    await expect(client(fakeBackend().fetch).getProduct('no-such-tea')).resolves.toBeUndefined();
  });
});

describe('catalog cache', () => {
  it('serves GET /api/products from memory for 60 seconds', async () => {
    const backend = fakeBackend();
    let now = 1_000_000;
    const api = client(backend.fetch, { now: () => now });

    await api.listProducts();
    now += CATALOG_TTL_MS - 1;
    await api.listProducts();
    expect(backend.calls).toHaveLength(1);

    now += 2;
    await api.listProducts();
    expect(backend.calls).toHaveLength(2);
  });

  it('shares one request between concurrent callers and never caches a failure', async () => {
    let fail = true;
    const fetchImpl = vi.fn(async () => (fail ? problem(503, '服務暫時無法使用。') : json([])));
    const api = client(fetchImpl as unknown as typeof fetch);

    const results = await Promise.allSettled([api.listProducts(), api.listProducts(), api.listProducts()]);
    expect(results.every(r => r.status === 'rejected')).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    fail = false;
    await expect(api.listProducts()).resolves.toEqual([]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe('config', () => {
  it('defaults to the production backend and storefront', () => {
    expect(readConfig({})).toEqual({
      apiBaseUrl: DEFAULT_API_BASE_URL,
      storefrontUrl: DEFAULT_STOREFRONT_URL,
      timeoutMs: DEFAULT_TIMEOUT_MS,
    });
    expect(DEFAULT_API_BASE_URL).toBe('https://taiwandivinecha-backend.onrender.com');
  });

  it('accepts local http and the /api form used by environment.prod.ts', () => {
    expect(readConfig({ TEA_API_BASE_URL: 'http://localhost:8080/' }).apiBaseUrl).toBe('http://localhost:8080');
    expect(readConfig({ TEA_API_BASE_URL: 'https://api.example.com/api/' }).apiBaseUrl).toBe('https://api.example.com');
    expect(readConfig({ TEA_STOREFRONT_URL: 'http://localhost:4200' }).storefrontUrl).toBe('http://localhost:4200');
    expect(readConfig({ TEA_API_TIMEOUT_MS: '15000' }).timeoutMs).toBe(15_000);
  });

  it.each([
    { TEA_API_BASE_URL: 'http://api.example.com' },
    { TEA_API_BASE_URL: 'https://user:secret@api.example.com' },
    { TEA_API_BASE_URL: 'not a url' },
    { TEA_STOREFRONT_URL: 'ftp://shop.example.com' },
    { TEA_API_TIMEOUT_MS: '5' },
  ])('rejects %o', env => {
    expect(() => readConfig(env)).toThrow();
  });
});
