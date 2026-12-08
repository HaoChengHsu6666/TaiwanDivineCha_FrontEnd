import { Component, OnInit } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { finalize } from 'rxjs';
import { AdminPromotionService } from '../../core/services/admin-promotion.service';
import {
  AdminPromotion, AdminPromotionRequest, CAMPAIGN_STATUS_LABELS, DISCOUNT_TYPE_LABELS, DiscountType,
  PromotionRuleType, RULE_TYPE_LABELS, promotionSummary, toDateTimeInput
} from '../../core/models/promotion.model';
import { VARIANT_TYPES, VARIANT_TYPE_LABELS, VariantType } from '../../core/models/product.model';
import { PROMOTION_LIMITS as L, periodValidator } from '../../core/validators/promotion-rules';

/**
 * 後台「促銷活動」/admin/promotions：自動促銷清單 (優先序高的在前、狀態標籤)、新增 / 編輯 (行內面板)、啟用 / 停用。
 * 同時符合多個促銷時只套用一個：優先序高者，同優先序取折扣較大者 (後端 PricingService)。
 * 寫入後前台計價立即生效 (後端在交易提交後清除促銷快取)。
 */
@Component({
  selector: 'app-admin-promotion-list',
  templateUrl: './admin-promotion-list.component.html',
  styleUrls: ['./admin-promotion-list.component.scss']
})
export class AdminPromotionListComponent implements OnInit {
  promotions: AdminPromotion[] = [];
  loading = true;
  errorMessage = '';
  /** 編輯面板：null = 關閉；'new' = 新增；其他 = 編輯中的促銷。 */
  editing: AdminPromotion | 'new' | null = null;
  saving = false;
  togglingId: number | null = null;

  readonly ruleTypes = Object.keys(RULE_TYPE_LABELS) as PromotionRuleType[];
  readonly ruleLabels = RULE_TYPE_LABELS;
  readonly discountTypes = Object.keys(DISCOUNT_TYPE_LABELS) as DiscountType[];
  readonly discountLabels = DISCOUNT_TYPE_LABELS;
  readonly variantTypes = VARIANT_TYPES;
  readonly variantLabels = VARIANT_TYPE_LABELS;
  readonly statusLabels = CAMPAIGN_STATUS_LABELS;
  readonly summary = promotionSummary;
  readonly limits = L;

  readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(L.nameMax)]],
    description: ['', Validators.maxLength(L.descriptionMax)],
    ruleType: this.fb.control<PromotionRuleType>('MIN_QUANTITY'),
    variantType: this.fb.control<VariantType | ''>('LOOSE_LEAF'),
    threshold: this.fb.control<number | null>(3),
    discountType: this.fb.control<DiscountType>('FIXED_AMOUNT'),
    discountValue: this.fb.control<number | null>(200),
    maxDiscountAmount: this.fb.control<number | null>(null, [Validators.min(1), Validators.max(L.discountMax)]),
    startAt: [''],
    endAt: [''],
    priority: [0, [Validators.required, Validators.min(L.priorityMin), Validators.max(L.priorityMax)]],
    active: [true],
  }, { validators: periodValidator });

  constructor(
    private fb: NonNullableFormBuilder,
    private service: AdminPromotionService,
    private snackBar: MatSnackBar
  ) { }

  ngOnInit(): void {
    // 門檻與折扣的上限隨條件 / 折扣方式而變
    this.form.controls.ruleType.valueChanges.subscribe(() => this.updateValidators());
    this.form.controls.discountType.valueChanges.subscribe(() => this.updateValidators());
    this.updateValidators();
    this.load();
  }

  get isNew(): boolean {
    return this.editing === 'new';
  }

  /** 依目前表單內容即時顯示規則 (例如「散茶任選滿 3 件，折 NT$200」)。 */
  get preview(): string {
    const v = this.form.getRawValue();
    return promotionSummary({
      ruleType: v.ruleType, variantType: v.variantType || null,
      minQuantity: v.threshold, minAmount: v.threshold,
      discountType: v.discountType, discountValue: v.discountValue,
      maxDiscountAmount: v.discountType === 'PERCENTAGE' ? v.maxDiscountAmount : null,
    } as AdminPromotion);
  }

  load(): void {
    this.loading = true;
    this.service.listPromotions().pipe(finalize(() => this.loading = false)).subscribe({
      next: list => { this.promotions = list; this.errorMessage = ''; },
      error: (err: HttpErrorResponse) => this.errorMessage = err.error?.message || '無法載入促銷活動，請稍後再試。'
    });
  }

  startCreate(): void {
    this.editing = 'new';
    this.form.reset();
    this.form.patchValue({ ruleType: 'MIN_QUANTITY', variantType: 'LOOSE_LEAF', threshold: 3, discountType: 'FIXED_AMOUNT',
      discountValue: 200, priority: 0, active: true });
  }

  startEdit(p: AdminPromotion): void {
    this.editing = p;
    this.form.reset();
    this.form.patchValue({
      name: p.name, description: p.description ?? '', ruleType: p.ruleType, variantType: p.variantType ?? '',
      threshold: p.ruleType === 'MIN_QUANTITY' ? p.minQuantity : p.minAmount,
      discountType: p.discountType, discountValue: p.discountValue, maxDiscountAmount: p.maxDiscountAmount,
      startAt: toDateTimeInput(p.startAt), endAt: toDateTimeInput(p.endAt), priority: p.priority, active: p.active,
    });
  }

  cancel(): void {
    this.editing = null;
  }

  save(): void {
    if (this.saving || this.editing === null) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.snackBar.open(this.form.hasError('period') ? '結束時間需晚於開始時間。' : '請檢查標示紅色的欄位。', '關閉',
        { duration: 4000 });
      return;
    }
    const request = this.toRequest();
    const call = this.editing === 'new'
      ? this.service.createPromotion(request)
      : this.service.updatePromotion(this.editing.id, request);
    this.saving = true;
    call.pipe(finalize(() => this.saving = false)).subscribe({
      next: saved => {
        this.snackBar.open(`已儲存「${saved.name}」，前台計價已套用`, '關閉', { duration: 3000 });
        this.editing = null;
        this.load();
      },
      error: (err: HttpErrorResponse) =>
        this.snackBar.open(err.error?.message || '儲存失敗，請稍後再試。', '關閉', { duration: 6000 })
    });
  }

  toggle(p: AdminPromotion): void {
    if (this.togglingId !== null) {
      return;
    }
    this.togglingId = p.id;
    this.service.setPromotionActive(p.id, !p.active).pipe(finalize(() => this.togglingId = null)).subscribe({
      next: updated => {
        Object.assign(p, updated);
        this.snackBar.open(`「${updated.name}」已${updated.active ? '啟用' : '停用'}`, '關閉', { duration: 3000 });
      },
      error: (err: HttpErrorResponse) =>
        this.snackBar.open(err.error?.message || '變更狀態失敗，請稍後再試。', '關閉', { duration: 6000 })
    });
  }

  private updateValidators(): void {
    const { threshold, discountValue, ruleType, discountType } = this.form.controls;
    threshold.setValidators([Validators.required, Validators.min(1),
      Validators.max(ruleType.value === 'MIN_QUANTITY' ? L.quantityMax : L.amountMax)]);
    discountValue.setValidators([Validators.required, Validators.min(1),
      Validators.max(discountType.value === 'PERCENTAGE' ? L.percentMax : L.discountMax)]);
    threshold.updateValueAndValidity({ emitEvent: false });
    discountValue.updateValueAndValidity({ emitEvent: false });
  }

  private toRequest(): AdminPromotionRequest {
    const v = this.form.getRawValue();
    const byQuantity = v.ruleType === 'MIN_QUANTITY';
    return {
      name: v.name.trim(),
      description: v.description.trim() || null,
      ruleType: v.ruleType,
      variantType: v.variantType || null,
      minQuantity: byQuantity ? v.threshold : null,
      minAmount: byQuantity ? null : v.threshold,
      discountType: v.discountType,
      discountValue: v.discountValue!,
      maxDiscountAmount: v.discountType === 'PERCENTAGE' ? v.maxDiscountAmount : null,
      startAt: v.startAt || null,
      endAt: v.endAt || null,
      priority: v.priority,
      active: v.active,
    };
  }
}
