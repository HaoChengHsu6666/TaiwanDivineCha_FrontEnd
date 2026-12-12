import { afterEach, describe, expect, it } from 'vitest';
import type { CartPreview } from '../src/api-client';
import { FLAVOR_TAGS, parseAnswers, rankTeas, scaleTeaGrams } from '../src/storefront';
import {
  STOREFRONT,
  connectClient,
  fakeBackend,
  previewLines,
  problem,
  textOf,
  type PreviewRequestBody,
} from './fake-backend';
import { BILUOCHUN, CATALOG, GIFT_BOX, SHANLINXI, SUN_MOON_LAKE, findVariant } from './fixtures';

type Session = Awaited<ReturnType<typeof connectClient>>;
let session: Session | undefined;

afterEach(async () => {
  await session?.close();
  session = undefined;
});

async function open(backend = fakeBackend()) {
  session = await connectClient(backend);
  return { ...session, backend };
}

/** structuredContent 以寬鬆型別取用 (形狀已由 SDK 依 outputSchema 驗證過)。 */
function structured(result: { structuredContent?: unknown }): any {
  expect(result.structuredContent).toBeDefined();
  return result.structuredContent;
}

describe('tool registry', () => {
  it('exposes exactly the five read-only tools, each with an output schema', async () => {
    const { client } = await open();
    const { tools } = await client.listTools();

    expect(tools.map(t => t.name).sort())
      .toEqual(['get_brewing_guide', 'preview_bundle_pricing', 'recommend_tea', 'search_tea_knowledge', 'search_teas']);
    for (const tool of tools) {
      expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
      expect(tool.outputSchema).toBeDefined();
    }
  });
});

describe('search_teas', () => {
  it('filters by flavour like the storefront wheel: any match, more matches first, stock as a status only', async () => {
    const { call } = await open();
    const result = await call('search_teas', { flavors: ['FLORAL', 'FRUITY'] });
    const out = structured(result);

    expect(out.total).toBe(3);
    // 杉林溪 (花香 + 果香) 在前，其餘只符合一項的維持目錄順序；禮盒與日月潭紅玉沒有這些風味
    expect(out.teas.map((t: { id: string }) => t.id)).toEqual(['shanlinxi-qing', 'sanxia-biluochun', 'dongding-oolong']);
    expect(out.teas[0].matchedFlavors).toEqual(['花香', '果香']);
    expect(out.listUrl).toBe(`${STOREFRONT}/products?flavors=FLORAL,FRUITY`);

    const biluochun = out.teas[1];
    expect(biluochun.variants).toEqual([
      { sku: 'sanxia-biluochun-LL150', label: '150g (四兩)', type: '散茶', price: 200, stockStatus: '有貨' },
      { sku: 'sanxia-biluochun-LL300', label: '300g (半斤)', type: '散茶', price: 400, stockStatus: '少量' },
      { sku: 'sanxia-biluochun-LL600', label: '600g (一斤)', type: '散茶', price: 800, stockStatus: '售完' },
    ]);
    expect(biluochun.profile).toEqual({ roast: '不焙火', oxidation: '不發酵', caffeine: '中', flavors: ['青草香', '堅果香', '花香'] });
    expect(biluochun.productUrl).toBe(`${STOREFRONT}/product/sanxia-biluochun`);
    expect(textOf(result)).not.toMatch(/"(stock|totalStock)"/); // 不透露實際庫存數字
  });

  it('matches keywords with the storefront search and filters by category', async () => {
    const { call } = await open();

    const byKeyword = structured(await call('search_teas', { keyword: '三峽' }));
    expect(byKeyword.teas.map((t: { id: string }) => t.id)).toEqual(['sanxia-biluochun']);

    const byCategory = structured(await call('search_teas', { category: 'BLACK_TEA' }));
    expect(byCategory.teas.map((t: { id: string }) => t.id)).toEqual(['sun-moon-lake-ruby']);
    expect(byCategory.teas[0].category).toBe('紅茶');
    expect(byCategory.listUrl).toBe(`${STOREFRONT}/products?category=${encodeURIComponent('紅茶')}`);

    const unknownCategory = await call('search_teas', { category: 'COFFEE' });
    expect(unknownCategory.isError).toBe(true);
  });
});

describe('recommend_tea', () => {
  it('returns the same top 3 as the storefront quiz, with a share link the quiz page parses back', async () => {
    const { call } = await open();
    const result = await call('recommend_tea', { time: 'evening', body: 'floral', aromas: ['FLORAL', 'FLORAL', 'FRUITY'], brew: 'cold' });
    const out = structured(result);

    const answers = { time: 'evening', body: 'floral', aromas: ['FLORAL', 'FRUITY'], brew: 'cold' } as const;
    const expected = rankTeas([...CATALOG], { ...answers, aromas: [...answers.aromas] }).slice(0, 3);
    expect(out.matches.map((m: { id: string; score: number; reasons: string[] }) => [m.id, m.score, m.reasons]))
      .toEqual(expected.map(m => [m.product.id, m.score, m.reasons]));
    expect(out.matches.map((m: { rank: number }) => m.rank)).toEqual([1, 2, 3]);
    expect(out.matches.some((m: { id: string }) => m.id === GIFT_BOX.id)).toBe(false); // 沒有茶品資料的禮盒不參加

    expect(out.shareUrl).toBe(`${STOREFRONT}/tea-finder?time=evening&body=floral&aroma=FLORAL,FRUITY&brew=cold`);
    const parsed = parseAnswers(new URL(out.shareUrl).searchParams, FLAVOR_TAGS.map(f => f.tag));
    expect(parsed).toEqual({ ...answers, aromas: ['FLORAL', 'FRUITY'] });
    expect(out.catalogUrl).toBe(`${STOREFRONT}/products?recommended=${expected.map(m => m.product.id).join(',')}`);
  });

  it('rejects more than three aromas', async () => {
    const { call, backend } = await open();
    const result = await call('recommend_tea', { time: 'morning', body: 'bold', aromas: ['HONEY', 'FLORAL', 'FRUITY', 'SPICED'], brew: 'hot' });

    expect(result.isError).toBe(true);
    expect(backend.calls).toHaveLength(0);
  });
});

describe('get_brewing_guide', () => {
  it('scales the tea leaves to the requested water volume with the storefront formula', async () => {
    const { call, backend } = await open();
    const out = structured(await call('get_brewing_guide', { productId: SHANLINXI.id, waterMl: 500 }));

    expect(out.hot).toMatchObject({ waterTempC: 95, teaGrams: 16.5, waterMl: 500, infusionSeconds: [50, 30, 45], baseRatio: { teaGrams: 5, waterMl: 150 } });
    expect(out.hot.teaGrams).toBe(scaleTeaGrams(5, 150, 500));
    expect(out.hot.steps).toEqual(['水溫 95°C', '茶葉 16.5 g、熱水 500 ml', '第 1 泡浸泡 50 秒', '第 2 泡浸泡 30 秒', '第 3 泡浸泡 45 秒']);
    expect(out.cold).toMatchObject({ teaGrams: 6, waterMl: 500, steepHours: 8 });
    expect(out.productUrl).toBe(`${STOREFRONT}/product/shanlinxi-qing`);
    expect(backend.calls.map(c => `${c.method} ${c.path}`)).toEqual(['GET /api/products/shanlinxi-qing']);
  });

  it('returns only the requested method, and explains when it is missing', async () => {
    const { call } = await open();

    const cold = structured(await call('get_brewing_guide', { productId: BILUOCHUN.id, method: 'cold' }));
    expect(cold.hot).toBeNull();
    expect(cold.cold).toMatchObject({ teaGrams: 10, waterMl: 1000, steepHours: 6 });

    const noCold = await call('get_brewing_guide', { productId: SUN_MOON_LAKE.id, method: 'cold' });
    expect(noCold.isError).toBe(true);
    expect(textOf(noCold)).toContain('沒有冷泡建議');
  });

  it('reports products without a guide and unknown products as tool errors', async () => {
    const { call } = await open();

    const giftBox = await call('get_brewing_guide', { productId: GIFT_BOX.id });
    expect(giftBox.isError).toBe(true);
    expect(textOf(giftBox)).toContain('沒有沖泡建議');

    const unknown = await call('get_brewing_guide', { productId: 'no-such-tea' });
    expect(unknown.isError).toBe(true);
    expect(textOf(unknown)).toContain('找不到商品');
  });

  it.each(['../admin/users', 'a', 'tea id', '%2e%2e', '-leading-dash'])(
    'rejects the invalid product id %j before calling the backend',
    async productId => {
      const { call, backend } = await open();
      const result = await call('get_brewing_guide', { productId });

      expect(result.isError).toBe(true);
      expect(backend.calls).toHaveLength(0);
    });
});

describe('preview_bundle_pricing', () => {
  it('resolves SKUs (case-insensitive) to variant ids and sends a token-free guest preview', async () => {
    const { call, backend } = await open();
    const out = structured(await call('preview_bundle_pricing', {
      items: [{ sku: 'SHANLINXI-QING-LL150', quantity: 2 }, { sku: 'sun-moon-lake-ruby-LL150', quantity: 1 }],
      couponCode: 'tea100',
    }));

    expect(backend.calls.map(c => `${c.method} ${c.path}`)).toEqual(['GET /api/products', 'POST /api/cart/preview']);
    const preview = backend.calls[1]!;
    expect(preview.body).toEqual({
      items: [
        { variantId: findVariant('shanlinxi-qing-LL150').variant.id, quantity: 2 },
        { variantId: findVariant('sun-moon-lake-ruby-LL150').variant.id, quantity: 1 },
      ],
      couponCode: 'tea100',
    });
    expect(preview.headers.has('authorization')).toBe(false);
    expect(preview.headers.has('cookie')).toBe(false);

    expect(out.nonBinding).toBe(true);
    expect(out.disclaimer).toContain('不會建立訂單');
    expect(out.lines).toEqual([
      { sku: 'shanlinxi-qing-LL150', productName: '杉林溪青', variantLabel: '150g (四兩)', unitPrice: 300, quantity: 2, lineSubtotal: 600, purchasable: true, stockStatus: '有貨' },
      { sku: 'sun-moon-lake-ruby-LL150', productName: '日月潭紅玉', variantLabel: '150g (四兩)', unitPrice: 175, quantity: 1, lineSubtotal: 175, purchasable: true, stockStatus: '有貨' },
    ]);
    expect(out).toMatchObject({ subtotal: 775, finalTotal: 775, promotion: null, coupon: null, notices: [] });
  });

  it('rejects unknown SKUs without asking the backend to price anything', async () => {
    const { call, backend } = await open();
    const result = await call('preview_bundle_pricing', {
      items: [{ sku: 'shanlinxi-qing-LL150', quantity: 1 }, { sku: 'shanlinxi-qing-LL999', quantity: 1 }],
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('shanlinxi-qing-LL999');
    expect(backend.calls.some(c => c.path === '/api/cart/preview')).toBe(false);
  });

  it('relays the server rule that the bundle discount comes before the coupon minimum', async () => {
    // 這個假後端照 PricingService 的順序算：先「品茗三件組優惠」(散茶 3 件 −200)，再用促銷後金額檢查 TEA100 的 NT$1,000 門檻
    const backend = fakeBackend({ preview: pricingLikeTheServer });
    const { call } = await open(backend);
    const threeItems = [
      { sku: 'shanlinxi-qing-LL300', quantity: 1 }, // 600
      { sku: 'sanxia-biluochun-LL300', quantity: 1 }, // 400
      { sku: 'sun-moon-lake-ruby-LL150', quantity: 1 }, // 175
    ];

    const rejected = structured(await call('preview_bundle_pricing', { items: threeItems, couponCode: 'TEA100' }));
    // 小計 1,175 看似過門檻，但促銷後只剩 975，所以優惠碼不成立；MCP 原樣轉述，不自己判斷
    expect(rejected).toMatchObject({
      subtotal: 1175,
      promotion: { name: '品茗三件組優惠', discount: 200 },
      coupon: null,
      couponError: '此優惠碼需訂單金額滿 NT$1,000（目前 NT$975）。',
      finalTotal: 975,
    });

    const accepted = structured(await call('preview_bundle_pricing', {
      items: [...threeItems, { sku: 'sanxia-biluochun-LL150', quantity: 1 }], // +200
      couponCode: 'TEA100',
    }));
    expect(accepted).toMatchObject({
      subtotal: 1375,
      promotion: { discount: 200 },
      coupon: { code: 'TEA100', discount: 100 },
      couponError: null,
      finalTotal: 1075,
    });
  });

  it('flags sold-out lines and quantities above stock without revealing stock counts', async () => {
    const { call } = await open();
    const result = await call('preview_bundle_pricing', {
      items: [{ sku: 'sanxia-biluochun-LL600', quantity: 1 }, { sku: 'sanxia-biluochun-LL300', quantity: 9 }],
    });
    const out = structured(result);

    expect(out.lines.map((l: { stockStatus: string }) => l.stockStatus)).toEqual(['售完', '少量']);
    expect(out.notices).toEqual([
      '「三峽碧螺春綠（600g (一斤)）」目前售完，實際下單會失敗。',
      '「三峽碧螺春綠（300g (半斤)）」數量超過目前庫存，實際下單會失敗。',
    ]);
    expect(textOf(result)).not.toMatch(/"stock"/);
  });

  it('passes the backend rate-limit message through as a tool error', async () => {
    const backend = fakeBackend({ preview: () => problem(429, '操作太頻繁，請於 3 分鐘後再試。', { 'Retry-After': '180' }) });
    const { call } = await open(backend);
    const result = await call('preview_bundle_pricing', { items: [{ sku: 'dongding-oolong-LL150', quantity: 1 }] });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe('操作太頻繁，請於 3 分鐘後再試。');
  });

  it('validates SKU and coupon formats before any network call', async () => {
    const { call, backend } = await open();

    const badCoupon = await call('preview_bundle_pricing', { items: [{ sku: 'dongding-oolong-LL150', quantity: 1 }], couponCode: 'TEA 100' });
    const badSku = await call('preview_bundle_pricing', { items: [{ sku: '../admin', quantity: 1 }] });
    const tooMany = await call('preview_bundle_pricing', { items: [{ sku: 'dongding-oolong-LL150', quantity: 100 }] });

    expect([badCoupon.isError, badSku.isError, tooMany.isError]).toEqual([true, true, true]);
    expect(backend.calls).toHaveLength(0);
  });
});

/** 測試用：與後端 PricingService 相同的順序 (促銷 → 優惠碼門檻用促銷後金額 → 運費)。 */
function pricingLikeTheServer(body: PreviewRequestBody): CartPreview {
  const lines = previewLines(body);
  const subtotal = lines.reduce((sum, line) => sum + (line.subtotal ?? 0), 0);
  const quantity = lines.reduce((sum, line) => sum + (line.quantity ?? 0), 0);
  const promotionDiscount = quantity >= 3 ? 200 : 0;
  const afterPromotion = subtotal - promotionDiscount;
  const couponOk = body.couponCode?.toUpperCase() === 'TEA100' && afterPromotion >= 1000;
  return {
    lines,
    totalQuantity: quantity,
    itemsSubtotal: subtotal,
    promotion: promotionDiscount > 0 ? { id: 1, name: '品茗三件組優惠', description: '散茶任選 3 件折 NT$200' } : null,
    promotionDiscount,
    promotionHint: promotionDiscount > 0 ? null : `再買 ${3 - quantity} 件散茶即可享「品茗三件組優惠」`,
    coupon: couponOk ? { code: 'TEA100', description: '滿 NT$1,000 折 NT$100' } : null,
    couponDiscount: couponOk ? 100 : 0,
    couponError: body.couponCode && !couponOk
      ? `此優惠碼需訂單金額滿 NT$1,000（目前 NT$${afterPromotion.toLocaleString('en-US')}）。`
      : null,
    shippingFee: 0,
    finalTotal: afterPromotion - (couponOk ? 100 : 0),
  };
}
