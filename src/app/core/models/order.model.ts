/**
 * 訂單 API 型別，對應後端 dto/CreateOrderRequest、dto/OrderDto 與 constant/ 下的列舉。
 * 列舉值必須與後端名稱完全一致 (後端不認得的值會回 400)。
 */
import { ConvenienceStore, StoreChain } from './store.model';

export type DeliveryMethod = 'HOME_DELIVERY' | 'STORE_PICKUP';
export type PaymentMethod = 'ATM_TRANSFER' | 'PAY_AT_PICKUP' | 'CREDIT_CARD';
export type OrderStatus = 'PENDING_PAYMENT' | 'PAID' | 'SHIPPED' | 'COMPLETED' | 'CANCELLED' | 'REFUNDED';
/** 後台可執行的狀態操作 (後端 constant/OrderAction；可執行與否由後端 allowedActions 決定)。 */
export type OrderAction = 'MARK_PAID' | 'SHIP' | 'COMPLETE' | 'CANCEL';
export type OrderActorType = 'CUSTOMER' | 'ADMIN' | 'SYSTEM';

export const DELIVERY_METHOD_LABELS: Record<DeliveryMethod, string> = {
  HOME_DELIVERY: '宅配到府',
  STORE_PICKUP: '超商取貨',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  ATM_TRANSFER: 'ATM 轉帳',
  PAY_AT_PICKUP: '超商取貨付款',
  CREDIT_CARD: '信用卡線上刷卡 (綠界)',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: '待付款',
  PAID: '已付款',
  SHIPPED: '已出貨',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
  REFUNDED: '已退款',
};

export const ORDER_ACTION_LABELS: Record<OrderAction, string> = {
  MARK_PAID: '標記已付款',
  SHIP: '出貨',
  COMPLETE: '完成訂單',
  CANCEL: '取消訂單',
};

export const ORDER_ACTOR_LABELS: Record<OrderActorType, string> = {
  CUSTOMER: '顧客',
  ADMIN: '管理員',
  SYSTEM: '系統',
};

/** 超商取貨門市 (StoreSelectionModalComponent 回傳，來自後端 /api/stores)。 */
export type PickupStore = ConvenienceStore;


/** POST /api/orders：商品與金額由後端從購物車計算，這裡只送收件與付款資訊。 */
export interface CreateOrderRequest {
  deliveryMethod: DeliveryMethod;
  paymentMethod: PaymentMethod;
  recipientName: string;
  recipientEmail: string;
  recipientPhone: string;
  deliveryAddress?: string;
  /** 超商取貨必填：連鎖 + 6 碼店號；門市名稱與地址由後端依門市目錄帶入 (不由前端送出)。 */
  pickupStoreChain?: StoreChain;
  pickupStoreId?: string;
  notes?: string | null;
  atmAccountLast5?: string;
  /** 已套用的優惠碼 (可省略)；不能使用時後端回 400 並說明原因。金額一律由後端計算。 */
  couponCode?: string | null;
}

export interface OrderItem {
  productId: string;
  productName: string;
  imageUrl: string | null;
  /** 下單時的規格快照 (舊訂單的料號為 null，規格名稱由重量推得)。 */
  variantId?: number | null;
  sku?: string | null;
  variantLabel: string;
  /** 舊欄位：散茶規格的淨重 (公克)，其他規格可能為 null。 */
  weight?: number | null;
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
  pickupStoreChain: StoreChain | null;
  /** 6 碼店號 (舊訂單可能沒有)。 */
  pickupStoreId: string | null;
  pickupStoreName: string | null;
  pickupStoreAddress: string | null;
  notes: string | null;
  atmAccountLast5: string | null;
  /** 實付金額 = subtotalAmount - promotionDiscount - couponDiscount + shippingFee。 */
  totalAmount: number;
  /** 金額明細快照 (下單當時)；舊訂單 subtotalAmount = totalAmount、折扣為 0。 */
  subtotalAmount?: number;
  promotionName?: string | null;
  promotionDiscount?: number;
  couponCode?: string | null;
  couponDiscount?: number;
  shippingFee?: number;
  trackingNumber: string | null;
  /** 取消原因 (例如「逾期未付款，系統自動取消。」)。 */
  cancelReason: string | null;
  /** 顧客可否在「我的訂單」自行取消 (後端 OrderTransitions.customerCanCancel：只限待付款)。 */
  customerCancellable: boolean;
  /** 待付款的 ATM 訂單才有；逾期未付款會被系統自動取消。 */
  paymentDeadline: string | null;
  createdDate: string;
  paidAt: string | null;
  shippedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  /** 已付款訂單取消後退款的時間 (狀態 REFUNDED)。 */
  refundedAt?: string | null;
  /** 超商取貨：商品已送達門市的時間。 */
  storeArrivedAt?: string | null;
  items: OrderItem[];
}

// ---- 後台 (/api/admin/orders，僅 ADMIN) ----

/** 後端 dto/PageResponse：page 從 0 開始。 */
export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface AdminOrderSummary {
  orderNumber: string;
  createdDate: string;
  status: OrderStatus;
  deliveryMethod: DeliveryMethod;
  paymentMethod: PaymentMethod;
  recipientName: string;
  recipientPhone: string;
  totalAmount: number;
  atmAccountLast5: string | null;
  paymentDeadline: string | null;
  trackingNumber: string | null;
}

export interface OrderStatusHistory {
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  actorType: OrderActorType;
  actorEmail: string | null;
  note: string | null;
  createdDate: string;
}

export interface AdminOrderDetail {
  order: Order;
  memberId: number;
  memberEmail: string;
  memberName: string | null;
  history: OrderStatusHistory[];
  allowedActions: OrderAction[];
  payments?: PaymentTransaction[];
  logisticsEvents?: LogisticsEvent[];
}

export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | 'REFUND_PENDING';

/** 線上付款紀錄 (後端 payment/PaymentTransactionDto)。 */
export interface PaymentTransaction {
  provider: string;
  merchantTradeNo: string;
  tradeNo: string | null;
  amount: number;
  status: PaymentStatus;
  statusLabel: string;
  paymentType: string | null;
  simulated: boolean;
  createdDate: string;
  paidAt: string | null;
  refundedAt: string | null;
}

export type LogisticsEventType = 'ARRIVED' | 'PICKED_UP' | 'RETURNED' | 'OTHER';

export interface LogisticsEvent {
  eventType: LogisticsEventType;
  eventLabel: string;
  rtnCode: string;
  rtnMsg: string | null;
  receivedAt: string;
}

/** 信用卡訂單尚未付款 → 顯示「前往付款」。 */
export function needsOnlinePayment(order: Pick<Order, 'paymentMethod' | 'status'>): boolean {
  return order.paymentMethod === 'CREDIT_CARD' && order.status === 'PENDING_PAYMENT';
}

export interface AdminOrderSearch {
  status?: OrderStatus | '';
  deliveryMethod?: DeliveryMethod | '';
  q?: string;
  /** yyyy-MM-dd */
  from?: string;
  to?: string;
  page?: number;
  size?: number;
}

export interface OrderActionRequest {
  action: OrderAction;
  /** 出貨必填 */
  trackingNumber?: string;
  /** 取消必填 (取消原因會顯示給顧客)；其他操作選填，記在異動紀錄 */
  note?: string;
}
