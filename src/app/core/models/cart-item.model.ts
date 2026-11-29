export interface CartItem {
  productId: string;
  productName: string;
  imageUrl: string;
  category: string;
  price: number;
  stock: number;
  quantity: number;
  subtotal: number;
  weight: number;
  /** 商品已下架時為 false：提示移除，結帳會被後端擋下。 */
  active: boolean;
}