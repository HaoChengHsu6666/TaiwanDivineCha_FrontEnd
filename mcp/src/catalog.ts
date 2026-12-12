import * as z from 'zod/v4';
import {
  CAFFEINE_LEVEL_LABELS,
  FLAVOR_TAGS,
  FLAVOR_TAG_LABELS,
  LOW_STOCK_THRESHOLD,
  OXIDATION_LEVEL_LABELS,
  PRODUCT_CATEGORIES,
  ROAST_LEVEL_LABELS,
  categoryLabel,
  type FlavorTag,
  type ProductCategory,
  type QuizAnswers,
  type TeaProfile,
} from './storefront';

/** 列舉值直接取自前台常數 (與後端相同)，不另外維護一份。 */
export const FLAVOR_TAG_VALUES = FLAVOR_TAGS.map(f => f.tag) as [FlavorTag, ...FlavorTag[]];
export const CATEGORY_VALUES = [...PRODUCT_CATEGORIES] as [ProductCategory, ...ProductCategory[]];

/** 給工具描述用的對照，例如「FLORAL 花香、FRUITY 果香…」。 */
export const FLAVOR_TAG_GUIDE = FLAVOR_TAGS.map(f => `${f.tag} ${f.label}`).join('、');
export const CATEGORY_GUIDE = CATEGORY_VALUES.map(c => `${c} ${categoryLabel(c)}`).join('、');

export const STOCK_STATUSES = ['有貨', '少量', '售完'] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

export const stockStatusSchema = z.enum(STOCK_STATUSES)
  .describe(`庫存狀態 (不提供實際數量)：售完 = 0 件；少量 = ${LOW_STOCK_THRESHOLD} 件以下 (官網顯示「僅剩 N 件」)`);

/** 與前台相同的門檻 (LOW_STOCK_THRESHOLD)，只回傳狀態，不回傳庫存數字。 */
export function stockStatus(stock: number | null | undefined): StockStatus {
  const count = stock ?? 0;
  if (count <= 0) {
    return '售完';
  }
  return count <= LOW_STOCK_THRESHOLD ? '少量' : '有貨';
}

export const profileSchema = z.object({
  roast: z.string().describe('焙火'),
  oxidation: z.string().describe('發酵'),
  caffeine: z.string().describe('咖啡因'),
  flavors: z.array(z.string()).describe('風味'),
});
export type ProfileLabels = z.infer<typeof profileSchema>;

/** 茶品屬性 → 前台使用的中文標籤。 */
export function profileLabels(profile: TeaProfile | null | undefined): ProfileLabels | null {
  if (!profile) {
    return null;
  }
  return {
    roast: ROAST_LEVEL_LABELS[profile.roastLevel],
    oxidation: OXIDATION_LEVEL_LABELS[profile.oxidationLevel],
    caffeine: CAFFEINE_LEVEL_LABELS[profile.caffeineLevel],
    flavors: profile.flavorTags.map(tag => FLAVOR_TAG_LABELS[tag]),
  };
}

/** 官網連結：路徑與查詢參數和 Angular 路由相同，點開就是同一個畫面。 */
export class StorefrontLinks {
  constructor(private readonly origin: string) {}

  product(id: string): string {
    return `${this.origin}/product/${encodeURIComponent(id)}`;
  }

  /** 站內頁面 (知識庫的 referenceUrl，例如 /faq、/brand-story；/contact-us 與 /my-orders 需要登入)。 */
  page(path: `/${string}`): string {
    return `${this.origin}${path}`;
  }

  /** 找茶測驗的結果頁，與 TeaFinderComponent 寫進網址的參數相同 (?time=&body=&aroma=&brew=)。 */
  teaFinder(answers: QuizAnswers): string {
    return this.withQuery('/tea-finder', [
      ['time', answers.time],
      ['body', answers.body],
      ['aroma', answers.aromas.join(',')],
      ['brew', answers.brew],
    ]);
  }

  /** 商品列表 (?category=中文分類&q=&flavors=&recommended=)，與 ProductListComponent 讀取的參數相同。 */
  productList(filters: { category?: string; q?: string; flavors?: readonly string[]; recommended?: readonly string[] }): string {
    return this.withQuery('/products', [
      ['category', filters.category],
      ['q', filters.q],
      ['flavors', filters.flavors?.join(',')],
      ['recommended', filters.recommended?.join(',')],
    ]);
  }

  private withQuery(path: string, pairs: [string, string | undefined][]): string {
    const query = pairs
      .filter((pair): pair is [string, string] => !!pair[1])
      .map(([key, value]) => `${key}=${encodeURIComponent(value).replace(/%2C/gi, ',')}`) // 逗號保持可讀，與 Angular 路由一致
      .join('&');
    return `${this.origin}${path}${query ? `?${query}` : ''}`;
  }
}
