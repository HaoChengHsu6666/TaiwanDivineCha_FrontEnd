/**
 * 訂單 API 型別，對應後端 dto/CreateOrderRequest、dto/OrderDto 與 constant/ 下的列舉。
 * 列舉值必須與後端名稱完全一致 (後端不認得的值會回 400)。
 */
export type DeliveryMethod = 'HOME_DELIVERY' | 'STORE_PICKUP';
export type PaymentMethod = 'ATM_TRANSFER' | 'PAY_AT_PICKUP';
export type OrderStatus = 'PENDING_PAYMENT' | 'PAID' | 'SHIPPED' | 'COMPLETED' | 'CANCELLED';

export const DELIVERY_METHOD_LABELS: Record<DeliveryMethod, string> = {
  HOME_DELIVERY: '宅配到府',
  STORE_PICKUP: '超商取貨',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  ATM_TRANSFER: 'ATM 轉帳',
  PAY_AT_PICKUP: '超商取貨付款',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: '待付款',
  PAID: '已付款',
  SHIPPED: '已出貨',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
};

/** 超商門市 (StoreSelectionModalComponent 回傳)。 */
export interface PickupStore {
  id: string;
  name: string;
  address: string;
}

/** POST /api/orders：商品與金額由後端從購物車計算，這裡只送收件與付款資訊。 */
export interface CreateOrderRequest {
  deliveryMethod: DeliveryMethod;
  paymentMethod: PaymentMethod;
  recipientName: string;
  recipientEmail: string;
  recipientPhone: string;
  deliveryAddress?: string;
  pickupStoreId?: string;
  pickupStoreName?: string;
  pickupStoreAddress?: string;
  notes?: string | null;
  atmAccountLast5?: string;
}

export interface OrderItem {
  productId: string;
  productName: string;
  imageUrl: string | null;
  weight: number;
  unitPrice: number;
  quantity: number;
  subtotal: number;
}

export interface Order {
  orderNumber: string;
  status: OrderStatus;
  deliveryMethod: DeliveryMethod;
  paymentMethod: PaymentMethod;
  recipientName: string;
  recipientEmail: string;
  recipientPhone: string;
  deliveryAddress: string | null;
  pickupStoreName: string | null;
  pickupStoreAddress: string | null;
  notes: string | null;
  atmAccountLast5: string | null;
  totalAmount: number;
  createdDate: string;
  items: OrderItem[];
}
