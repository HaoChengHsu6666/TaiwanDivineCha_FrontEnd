import { VariantType } from './product.model';

/** 購物車項目 (後端 dto/CartItemDto)，以規格為單位：同一規格只有一列。 */
export interface CartItem {
  productId: string;
  productName: string;
  imageUrl: string;
  category: string;
  variantId: number;
  sku: string;
  variantType: VariantType;
  variantLabel: string;
  netWeightGrams?: number | null;
  /** 規格目前的售價 (結帳時後端用同一個價格)。 */
  price: number;
  stock: number;
  quantity: number;
  subtotal: number;
  /** 商品或規格已下架時為 false：提示移除，結帳會被後端擋下。 */
  active: boolean;
}
