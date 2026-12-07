/**
 * 後台商品表單規則 (前端)。後端對應：TaiwanDivineCha_BackEnd 的 dto/admin/AdminProductRequest.java
 * 與 dto/admin/AdminVariantRequest.java，修改時兩邊必須同步。
 */

/** 商品代碼：2–100 個英數字、- 或 _，以英數字開頭 (購物車與訂單以此參照，建立後不可修改)。 */
export const PRODUCT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{1,99}$/;

export const PRODUCT_LIMITS = {
  nameMax: 100,
  imageUrlMax: 255,
  descriptionMax: 2000,
  originMax: 100,
  listMax: 10,        // 特色、細節圖片各最多 10 項
  featureMax: 50,     // 每項特色最多 50 字
} as const;

/** 料號 (SKU)：2–64 個英數字、- 或 _，以英數字開頭，全站唯一，建立後不可修改。 */
export const SKU_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{1,63}$/;

export const VARIANT_LIMITS = {
  labelMax: 50,
  gramsMax: 100_000,
  priceMin: 1,
  priceMax: 1_000_000,
  stockMax: 100_000,
  thresholdMax: 100_000,
  sortMax: 999,
  noteMax: 200,
  /** 一個商品最多 20 個規格 (新增商品時)。 */
  perProductMax: 20,
} as const;

/**
 * 茶品屬性與沖泡建議 (後端 dto/TeaProfileDto、dto/BrewGuideDto)，兩邊需一致。
 * 有填就要整組填寫；熱泡與冷泡可以各自省略。
 */
export const TEA_PROFILE_LIMITS = {
  flavorTagsMin: 1,
  flavorTagsMax: 5,
} as const;

export const BREW_LIMITS = {
  hotTempMin: 60, hotTempMax: 100,
  hotGramsMin: 1, hotGramsMax: 30,
  hotWaterMin: 50, hotWaterMax: 1000,
  infusionMin: 5, infusionMax: 600,
  coldGramsMin: 1, coldGramsMax: 50,
  coldWaterMin: 100, coldWaterMax: 3000,
  coldHoursMin: 1, coldHoursMax: 24,
} as const;

/** 新增規格時預設的低庫存門檻 (後端 ProductVariant 預設值)。 */
export const DEFAULT_LOW_STOCK_THRESHOLD = 5;

/** 圖片上傳 (後端 ProductImageStorage + spring.servlet.multipart.max-file-size)，兩邊需一致。 */
export const IMAGE_UPLOAD = {
  accept: 'image/jpeg,image/png,image/webp',
  types: ['image/jpeg', 'image/png', 'image/webp'],
  maxBytes: 5 * 1024 * 1024,
  maxMb: 5,
} as const;

/** 多行文字 → 清單 (一行一項，去除空白行)。 */
export function linesToList(text: string): string[] {
  return text.split('\n').map(line => line.trim()).filter(line => line.length > 0);
}
