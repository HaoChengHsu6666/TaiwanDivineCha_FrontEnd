/**
 * 後台商品表單規則 (前端)。後端對應：TaiwanDivineCha_BackEnd 的 dto/admin/AdminProductRequest.java，修改時兩邊必須同步。
 */

/** 商品代碼：2–100 個英數字、- 或 _，以英數字開頭 (購物車與訂單以此參照，建立後不可修改)。 */
export const PRODUCT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{1,99}$/;

export const PRODUCT_LIMITS = {
  nameMax: 100,
  imageUrlMax: 255,
  descriptionMax: 2000,
  priceMin: 1,
  priceMax: 1_000_000,
  stockMax: 100_000,
  weightMax: 100,
  originMax: 100,
  listMax: 10,        // 特色、細節圖片各最多 10 項
  featureMax: 50,     // 每項特色最多 50 字
} as const;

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
