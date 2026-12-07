import { CartItem } from './cart-item.model';

export interface Cart {
  cartId: number;
  userId: number;
  cartItems: CartItem[];
  totalAmount: number;
}

/** 訪客購物車 (localStorage) 的一列，也是 /api/cart/preview、/api/cart/merge 的請求格式。 */
export interface CartLineRequest {
  variantId: number;
  quantity: number;
}

/** 伺服器計算的金額 (後端 dto/CartPreviewDto，不含明細)。finalTotal = 小計 - 促銷 - 優惠碼 + 運費。 */
export interface CartPricing {
  itemsSubtotal: number;
  promotion: { id: number; name: string; description: string | null } | null;
  promotionDiscount: number;
  /** 尚未符合促銷時的提示，例如「再買 1 件散茶即可享「品茗三件組優惠」」。 */
  promotionHint: string | null;
  coupon: { code: string; description: string | null } | null;
  couponDiscount: number;
  /** 優惠碼不能使用的原因 (此時 coupon 為 null)。 */
  couponError: string | null;
  shippingFee: number;
  finalTotal: number;
}

/** POST /api/cart/preview 的回應：明細 + 金額。 */
export interface CartPreview extends CartPricing {
  lines: CartItem[];
  totalQuantity: number;
}

/** POST /api/cart/merge 的回應。 */
export interface CartMergeResult {
  cart: Cart;
  mergedCount: number;
  notices: string[];
}
