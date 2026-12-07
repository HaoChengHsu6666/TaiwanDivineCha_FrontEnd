import type { BrewGuide, TeaProfile } from './tea-profile.model';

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

/** 規格類型，與後端 constant/VariantType 相同。 */
export type VariantType = 'LOOSE_LEAF' | 'TEA_BAG' | 'GIFT_BOX';

export const VARIANT_TYPE_LABELS: Record<VariantType, string> = {
  LOOSE_LEAF: '散茶',
  TEA_BAG: '茶包',
  GIFT_BOX: '禮盒',
};

export const VARIANT_TYPES = Object.keys(VARIANT_TYPE_LABELS) as VariantType[];

/**
 * 商品規格 (SKU)：售價與庫存都在規格上，購物車與訂單以規格 id 為單位。
 * 前台 API 只回傳上架的規格；lowStockThreshold 以下的欄位只在後台 API 出現。
 */
export interface ProductVariant {
  id: number;
  sku: string;
  type: VariantType;
  /** 顯示名稱，例如「150g (四兩)」「茶包 10 入」。 */
  label: string;
  netWeightGrams?: number | null;
  price: number;
  stock: number;
  active: boolean;
  sortOrder: number;
  lowStockThreshold?: number;
  lowStock?: boolean;
  /** 樂觀鎖版本：修改規格時原樣送回，期間被別人改過 → 409。 */
  version?: number;
  /** 只在低庫存清單出現。 */
  productId?: string;
  productName?: string;
}

export interface Product {
  id: string; // 商品代碼 (slug)，例如 'sanxia-biluochun'
  name: string;
  category: ProductCategory;
  imageUrl: string;
  detailImages: string[];
  description: string;
  features: string[];
  origin?: string | null;
  /** 焙火 / 發酵 / 咖啡因 / 風味標籤 (core/models/tea-profile.model.ts)；沒有茶品資料時為 null。 */
  teaProfile?: TeaProfile | null;
  /** 熱泡 / 冷泡建議；都沒有時為 null。 */
  brewGuide?: BrewGuide | null;
  /** 上架規格中最低的售價 (沒有上架規格時為 null)。 */
  minPrice: number | null;
  /** 上架規格的庫存合計。 */
  totalStock: number;
  /** 依 sortOrder 排序；前台只含上架的規格，後台包含全部。 */
  variants: ProductVariant[];
  /** 前台 API 只回傳上架商品；後台可看到 false (已下架)。 */
  active: boolean;
  lastModifiedDate?: string;
}

/** 前台預設選取的規格：第一個有庫存的上架規格，都售完時取第一個上架規格。 */
export function defaultVariant(product: Product): ProductVariant | undefined {
  const listed = product.variants.filter(v => v.active);
  return listed.find(v => v.stock > 0) ?? listed[0];
}

/** 商品列表的價格文字：只有一種售價時「NT$ 800」，多種時「NT$ 200 起」。 */
export function priceText(product: Product): string {
  if (product.minPrice == null) {
    return '';
  }
  const prices = new Set(product.variants.filter(v => v.active).map(v => v.price));
  return `NT$ ${product.minPrice.toLocaleString('en-US')}${prices.size > 1 ? ' 起' : ''}`;
}

/** 後台新增 / 修改規格 (後端 dto/admin/AdminVariantRequest)。sku 與 stock 只在新增時使用。 */
export interface AdminVariantRequest {
  sku?: string;
  type: VariantType;
  label: string;
  netWeightGrams?: number | null;
  price: number;
  stock?: number;
  lowStockThreshold?: number;
  active?: boolean;
  sortOrder?: number;
  version?: number;
}

/** 後台新增 / 修改商品。id 與 variants 只在新增時使用 (之後用規格 API)。 */
export interface AdminProductRequest {
  id?: string;
  name: string;
  category: ProductCategory;
  imageUrl: string;
  detailImages: string[];
  description: string;
  features: string[];
  origin?: string | null;
  active?: boolean;
  variants?: AdminVariantRequest[];
  /** 只在新增時使用；之後以 PUT /api/admin/products/{id}/tea-profile 修改。 */
  teaProfile?: TeaProfile | null;
  brewGuide?: BrewGuide | null;
}

/** 後台修改茶品屬性與沖泡建議 (整組取代，null = 清除)。 */
export interface TeaProfileRequest {
  teaProfile: TeaProfile | null;
  brewGuide: BrewGuide | null;
}

/** 庫存異動紀錄 (後端 dto/admin/InventoryMovementDto)。 */
export interface InventoryMovement {
  id: number;
  delta: number;
  stockAfter: number;
  reason: 'INITIAL' | 'ORDER' | 'CANCEL' | 'EXPIRY' | 'ADMIN_ADJUST';
  reasonLabel: string;
  orderNumber?: string | null;
  actorUserId?: number | null;
  note?: string | null;
  createdDate: string;
}

export interface AdminProductSearch {
  q?: string;
  category?: ProductCategory | '';
  /** 'true' / 'false' / '' (全部) */
  active?: string;
}
