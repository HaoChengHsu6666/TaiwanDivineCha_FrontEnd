import type { Product, ProductVariant } from '../src/storefront';

let nextVariantId = 100;

function variant(sku: string, label: string, price: number, stock: number, type: ProductVariant['type'] = 'LOOSE_LEAF'): ProductVariant {
  return { id: nextVariantId++, sku, type, label, price, stock, active: true, sortOrder: 0 };
}

function product(fields: Omit<Product, 'imageUrl' | 'detailImages' | 'features' | 'active' | 'minPrice' | 'totalStock'>
  & Partial<Pick<Product, 'features'>>): Product {
  return {
    imageUrl: `assets/products/${fields.id}.jpg`,
    detailImages: [],
    features: [],
    active: true,
    minPrice: Math.min(...fields.variants.map(v => v.price)),
    totalStock: fields.variants.reduce((sum, v) => sum + v.stock, 0),
    ...fields,
  };
}

/** 與 seed/products.json 相同的茶與售價；庫存刻意分成有貨 / 少量 / 售完。 */
export const BILUOCHUN = product({
  id: 'sanxia-biluochun',
  name: '三峽碧螺春綠',
  category: 'GREEN_TEA',
  description: '這是一款來自三峽的頂級碧螺春綠茶，茶葉鮮嫩，香氣清雅，口感甘醇。',
  features: ['手工採摘', '清香甘醇'],
  origin: '台灣三峽',
  variants: [
    variant('sanxia-biluochun-LL150', '150g (四兩)', 200, 50),
    variant('sanxia-biluochun-LL300', '300g (半斤)', 400, 8),
    variant('sanxia-biluochun-LL600', '600g (一斤)', 800, 0),
  ],
  teaProfile: { roastLevel: 'NONE', oxidationLevel: 'UNFERMENTED', caffeineLevel: 'MEDIUM', flavorTags: ['FRESH_GRASS', 'NUTTY', 'FLORAL'] },
  brewGuide: {
    hot: { waterTempC: 80, teaGrams: 3, waterMl: 150, infusionSeconds: [60, 45, 75] },
    cold: { teaGrams: 10, waterMl: 1000, steepHours: 6 },
  },
});

export const SHANLINXI = product({
  id: 'shanlinxi-qing',
  name: '杉林溪青',
  category: 'CHIN_TEA',
  description: '杉林溪高山茶，花果香氣明亮。',
  origin: '台灣南投杉林溪',
  variants: [
    variant('shanlinxi-qing-LL150', '150g (四兩)', 300, 40),
    variant('shanlinxi-qing-LL300', '300g (半斤)', 600, 40),
  ],
  teaProfile: { roastLevel: 'LIGHT', oxidationLevel: 'LIGHT', caffeineLevel: 'MEDIUM', flavorTags: ['FLORAL', 'FRUITY'] },
  brewGuide: {
    hot: { waterTempC: 95, teaGrams: 5, waterMl: 150, infusionSeconds: [50, 30, 45] },
    cold: { teaGrams: 12, waterMl: 1000, steepHours: 8 },
  },
});

export const SUN_MOON_LAKE = product({
  id: 'sun-moon-lake-ruby',
  name: '日月潭紅玉',
  category: 'BLACK_TEA',
  description: '台茶 18 號，帶肉桂與薄荷香。',
  origin: '台灣南投魚池',
  variants: [variant('sun-moon-lake-ruby-LL150', '150g (四兩)', 175, 30)],
  teaProfile: { roastLevel: 'NONE', oxidationLevel: 'FULL', caffeineLevel: 'HIGH', flavorTags: ['SPICED', 'HONEY'] },
  brewGuide: { hot: { waterTempC: 90, teaGrams: 3, waterMl: 150, infusionSeconds: [60, 45, 75] }, cold: null },
});

export const DONGDING = product({
  id: 'dongding-oolong',
  name: '凍頂烏龍',
  category: 'OOLONG_TEA',
  description: '傳統焙火烏龍，熟果與堅果香。',
  origin: '台灣南投鹿谷',
  variants: [variant('dongding-oolong-LL150', '150g (四兩)', 238, 25)],
  teaProfile: { roastLevel: 'HEAVY', oxidationLevel: 'MEDIUM', caffeineLevel: 'MEDIUM', flavorTags: ['ROASTED', 'NUTTY', 'FRUITY'] },
  brewGuide: { hot: { waterTempC: 95, teaGrams: 5, waterMl: 150, infusionSeconds: [60, 40, 50] }, cold: null },
});

/** 禮盒：沒有茶品屬性與沖泡建議 (找茶推薦會略過，沖泡建議回錯誤)。 */
export const GIFT_BOX = product({
  id: 'gift-box',
  name: '好神茶禮盒',
  category: 'CHIN_TEA',
  description: '精選兩款高山茶的禮盒。',
  origin: null,
  variants: [variant('gift-box-GB', '禮盒 2 入', 1500, 12, 'GIFT_BOX')],
  teaProfile: null,
  brewGuide: null,
});

export const CATALOG: readonly Product[] = [BILUOCHUN, SHANLINXI, SUN_MOON_LAKE, DONGDING, GIFT_BOX];

export function findVariant(sku: string): { product: Product; variant: ProductVariant } {
  for (const p of CATALOG) {
    const v = p.variants.find(x => x.sku === sku);
    if (v) {
      return { product: p, variant: v };
    }
  }
  throw new Error(`fixture has no SKU ${sku}`);
}
