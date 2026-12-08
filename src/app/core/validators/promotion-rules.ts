/**
 * 後台促銷 / 優惠碼表單規則，與後端 dto/admin/AdminPromotionRequest、AdminCouponRequest 一致 (修改時兩邊同步)。
 * 跨欄位規則：件數條件需件數門檻、金額條件需金額門檻；百分比 1–100；結束時間晚於開始時間。
 */
import { AbstractControl, ValidationErrors } from '@angular/forms';

/** 3–32 個英文字母、數字、- 或 _ (不分大小寫，後端存成大寫)。 */
export const COUPON_CODE_PATTERN = /^[A-Za-z0-9_-]{3,32}$/;

export const PROMOTION_LIMITS = {
  nameMax: 100,
  descriptionMax: 255,
  quantityMax: 999,
  amountMax: 10_000_000,
  discountMax: 1_000_000,
  percentMax: 100,
  priorityMin: -999,
  priorityMax: 999,
  usageLimitMax: 1_000_000,
} as const;

/** 群組驗證：startAt / endAt 都有值時，結束需晚於開始。 */
export function periodValidator(group: AbstractControl): ValidationErrors | null {
  const start = group.get('startAt')?.value as string;
  const end = group.get('endAt')?.value as string;
  return start && end && end <= start ? { period: true } : null;
}
