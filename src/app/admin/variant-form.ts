import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { AdminVariantRequest, ProductVariant, VariantType } from '../core/models/product.model';
import { DEFAULT_LOW_STOCK_THRESHOLD, SKU_PATTERN, VARIANT_LIMITS } from '../core/validators/product-rules';

/**
 * 後台規格表單 (新增商品時的規格列、編輯頁的規格面板共用)。規則對應後端 dto/admin/AdminVariantRequest。
 * 料號與庫存只在新增時有效：修改既有規格時不送出 (料號不可改，庫存只能用增減量調整)。
 */
export function buildVariantForm(fb: NonNullableFormBuilder, v: Partial<ProductVariant> = {}) {
  const L = VARIANT_LIMITS;
  return fb.group({
    sku: fb.control(v.sku ?? '', [Validators.required, Validators.pattern(SKU_PATTERN)]),
    type: fb.control<VariantType>(v.type ?? 'LOOSE_LEAF', Validators.required),
    label: fb.control(v.label ?? '', [Validators.required, Validators.maxLength(L.labelMax)]),
    netWeightGrams: fb.control<number | null>(v.netWeightGrams ?? null, [Validators.min(1), Validators.max(L.gramsMax)]),
    price: fb.control<number | null>(v.price ?? null,
      [Validators.required, Validators.min(L.priceMin), Validators.max(L.priceMax)]),
    stock: fb.control<number | null>(v.stock ?? 0, [Validators.required, Validators.min(0), Validators.max(L.stockMax)]),
    lowStockThreshold: fb.control<number | null>(v.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD,
      [Validators.required, Validators.min(0), Validators.max(L.thresholdMax)]),
    sortOrder: fb.control<number | null>(v.sortOrder ?? null, [Validators.min(0), Validators.max(L.sortMax)]),
  });
}

export type VariantForm = ReturnType<typeof buildVariantForm>;

/** isNew：新增規格 (送出料號與初始庫存)；否則為修改既有規格。 */
export function toVariantRequest(form: VariantForm, isNew: boolean): AdminVariantRequest {
  const v = form.getRawValue();
  const request: AdminVariantRequest = {
    type: v.type,
    label: v.label.trim(),
    netWeightGrams: v.netWeightGrams === null || (v.netWeightGrams as unknown) === '' ? null : Number(v.netWeightGrams),
    price: Number(v.price),
    lowStockThreshold: Number(v.lowStockThreshold),
  };
  if (v.sortOrder !== null && (v.sortOrder as unknown) !== '') {
    request.sortOrder = Number(v.sortOrder);
  }
  if (isNew) {
    request.sku = v.sku.trim();
    request.stock = Number(v.stock);
  }
  return request;
}

/** 新商品預設的散茶三規格 (150g / 300g / 600g)，與後端 V2 migration、預設商品一致；售價由管理員填寫。 */
export const LOOSE_LEAF_PRESETS: { suffix: string; label: string; grams: number }[] = [
  { suffix: 'LL150', label: '150g (四兩)', grams: 150 },
  { suffix: 'LL300', label: '300g (半斤)', grams: 300 },
  { suffix: 'LL600', label: '600g (一斤)', grams: 600 },
];
