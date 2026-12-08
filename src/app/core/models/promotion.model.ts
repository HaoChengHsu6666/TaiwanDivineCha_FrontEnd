import { VARIANT_TYPE_LABELS, VariantType } from './product.model';

/**
 * 後台自動促銷與優惠碼 (後端 dto/admin/AdminPromotionDto、AdminCouponDto 與 constant/PromotionRuleType、
 * DiscountType、CampaignStatus；列舉名稱需一致)。只有惰性載入的後台使用。
 */
export type PromotionRuleType = 'MIN_QUANTITY' | 'MIN_AMOUNT';
export type DiscountType = 'FIXED_AMOUNT' | 'PERCENTAGE';
export type CampaignStatus = 'RUNNING' | 'SCHEDULED' | 'EXPIRED' | 'INACTIVE' | 'EXHAUSTED';

export const RULE_TYPE_LABELS: Record<PromotionRuleType, string> = {
  MIN_QUANTITY: '件數滿',
  MIN_AMOUNT: '金額滿',
};

export const DISCOUNT_TYPE_LABELS: Record<DiscountType, string> = {
  FIXED_AMOUNT: '折抵固定金額',
  PERCENTAGE: '百分比折扣',
};

export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
  RUNNING: '進行中',
  SCHEDULED: '尚未開始',
  EXPIRED: '已結束',
  INACTIVE: '已停用',
  EXHAUSTED: '已用完',
};

export interface AdminPromotion {
  id: number;
  name: string;
  description: string | null;
  ruleType: PromotionRuleType;
  /** 只計算這種規格；null = 全館商品。 */
  variantType: VariantType | null;
  minQuantity: number | null;
  minAmount: number | null;
  discountType: DiscountType;
  discountValue: number;
  maxDiscountAmount: number | null;
  /** LocalDateTime (無時區，台北時間)，例如 2026-12-08T10:00:00。 */
  startAt: string | null;
  endAt: string | null;
  priority: number;
  active: boolean;
  status: CampaignStatus;
}

export interface AdminPromotionRequest {
  name: string;
  description: string | null;
  ruleType: PromotionRuleType;
  variantType: VariantType | null;
  minQuantity: number | null;
  minAmount: number | null;
  discountType: DiscountType;
  discountValue: number;
  maxDiscountAmount: number | null;
  startAt: string | null;
  endAt: string | null;
  priority: number;
  active: boolean;
}

export interface AdminCoupon {
  id: number;
  code: string;
  description: string | null;
  discountType: DiscountType;
  discountValue: number;
  maxDiscountAmount: number | null;
  /** 最低消費 (扣掉自動促銷後的金額)。 */
  minOrderAmount: number;
  /** null = 不限次數。 */
  usageLimit: number | null;
  usedCount: number;
  remainingUses: number | null;
  startAt: string | null;
  endAt: string | null;
  active: boolean;
  status: CampaignStatus;
}

/** 新增時才送 code (建立後不可修改)。 */
export interface AdminCouponRequest {
  code?: string;
  description: string | null;
  discountType: DiscountType;
  discountValue: number;
  maxDiscountAmount: number | null;
  minOrderAmount: number;
  usageLimit: number | null;
  startAt: string | null;
  endAt: string | null;
  active: boolean;
}

const money = (n: number | null | undefined) => `NT$${(n ?? 0).toLocaleString('en-US')}`;

/** 折扣文字：「折 NT$200」或「折抵 10%（最多 NT$150）」。 */
export function discountText(type: DiscountType, value: number | null, max: number | null): string {
  if (type === 'FIXED_AMOUNT') {
    return `折 ${money(value)}`;
  }
  return `折抵 ${value ?? '?'}%${max ? `（最多 ${money(max)}）` : ''}`;
}

/** 促銷規則一句話，例如「散茶任選滿 3 件，折 NT$200」。 */
export function promotionSummary(p: Pick<AdminPromotion, 'ruleType' | 'variantType' | 'minQuantity' | 'minAmount'
  | 'discountType' | 'discountValue' | 'maxDiscountAmount'>): string {
  const scope = p.variantType ? VARIANT_TYPE_LABELS[p.variantType] : '全館商品';
  const condition = p.ruleType === 'MIN_QUANTITY'
    ? `${scope}任選滿 ${p.minQuantity ?? '?'} 件`
    : `${scope}消費滿 ${money(p.minAmount)}`;
  return `${condition}，${discountText(p.discountType, p.discountValue, p.maxDiscountAmount)}`;
}

/** 優惠碼規則一句話，例如「滿 NT$1,000 折 NT$100」。 */
export function couponSummary(c: Pick<AdminCoupon, 'minOrderAmount' | 'discountType' | 'discountValue'
  | 'maxDiscountAmount'>): string {
  const condition = c.minOrderAmount > 0 ? `滿 ${money(c.minOrderAmount)} ` : '不限金額 ';
  return condition + discountText(c.discountType, c.discountValue, c.maxDiscountAmount);
}

/** LocalDateTime → <input type="datetime-local"> 的值 (YYYY-MM-DDTHH:mm)。 */
export function toDateTimeInput(value: string | null | undefined): string {
  return value ? value.slice(0, 16) : '';
}
