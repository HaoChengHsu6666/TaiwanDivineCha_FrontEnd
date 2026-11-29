/**
 * 商品型別，對應後端 dto/ProductDto (回應) 與 dto/admin/AdminProductRequest (後台新增 / 修改)。
 * 分類在 API 中是列舉名稱 (GREEN_TEA…)，畫面一律用 PRODUCT_CATEGORY_LABELS 顯示中文。
 */
export type ProductCategory = 'GREEN_TEA' | 'CHIN_TEA' | 'OOLONG_TEA' | 'BLACK_TEA';

/** 與後端 constant/ProductCategory 的 displayName 相同；選單網址 ?category=綠茶 也用這些中文名稱。 */
export const PRODUCT_CATEGORY_LABELS: Record<ProductCategory, string> = {
  GREEN_TEA: '綠茶',
  CHIN_TEA: '青茶',
  OOLONG_TEA: '烏龍茶',
  BLACK_TEA: '紅茶',
};

export const PRODUCT_CATEGORIES = Object.keys(PRODUCT_CATEGORY_LABELS) as ProductCategory[];

/** 庫存低於此數量時前台提示「僅剩 N 件」。 */
export const LOW_STOCK_THRESHOLD = 10;

/** 顯示用：列舉名稱或中文都轉成中文 (查不到就原樣顯示)。 */
export function categoryLabel(category: string | null | undefined): string {
  if (!category) {
    return '';
  }
  return PRODUCT_CATEGORY_LABELS[category as ProductCategory] ?? category;
}

/** 前台搜尋 (頁首搜尋框與商品列表 ?q=)：比對名稱、分類、描述、產地與特色，不分大小寫。 */
export function matchesSearch(product: Product, term: string): boolean {
  const keyword = term.trim().toLowerCase();
  if (!keyword) {
    return true;
  }
  return [product.name, categoryLabel(product.category), product.description ?? '', product.origin ?? '', ...(product.features ?? [])]
    .some(text => text.toLowerCase().includes(keyword));
}

export interface Product {
  id: string; // 商品代碼 (slug)，例如 'sanxia-biluochun'
  name: string;
  category: ProductCategory;
  imageUrl: string;
  detailImages: string[];
  description: string;
  /** 一斤 (600g) 的價格；半斤 ×0.5、四兩 ×0.25 (後端 util/WeightPricing)。 */
  price: number;
  /** 包裝規格說明 (選填、僅供顯示)。 */
  weight?: string | null;
  features: string[];
  origin?: string | null;
  /** 庫存件數 (不分重量規格)。 */
  stock: number;
  /** 前台 API 只回傳上架商品；後台可看到 false (已下架)。 */
  active: boolean;
  lastModifiedDate?: string;
}

/** 後台新增 / 修改商品。id 只在新增時使用；stock 只在新增時作為初始庫存 (之後用調整庫存)。 */
export interface AdminProductRequest {
  id?: string;
  name: string;
  category: ProductCategory;
  imageUrl: string;
  detailImages: string[];
  description: string;
  price: number;
  stock?: number;
  weight?: string | null;
  features: string[];
  origin?: string | null;
  active?: boolean;
}

export interface AdminProductSearch {
  q?: string;
  category?: ProductCategory | '';
  /** 'true' / 'false' / '' (全部) */
  active?: string;
}
