import { Component, OnInit } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { finalize } from 'rxjs';
import { AdminPromotionService } from '../../core/services/admin-promotion.service';
import {
  AdminCoupon, AdminCouponRequest, CAMPAIGN_STATUS_LABELS, DISCOUNT_TYPE_LABELS, DiscountType, couponSummary,
  toDateTimeInput
} from '../../core/models/promotion.model';
import { COUPON_CODE_PATTERN, PROMOTION_LIMITS as L, periodValidator } from '../../core/validators/promotion-rules';

/**
 * 後台「優惠碼管理」/admin/coupons：清單 (已使用 / 上限進度條、狀態標籤)、新增 / 編輯 (行內面板)、啟用 / 停用。
 * 代碼建立後不可修改 (取消訂單時以代碼歸還使用次數)；修改不會重設已使用次數；上限不可小於已使用次數 (後端 400)。
 */
@Component({
  selector: 'app-admin-coupon-list',
  templateUrl: './admin-coupon-list.component.html',
  styleUrls: ['./admin-coupon-list.component.scss']
})
export class AdminCouponListComponent implements OnInit {
  coupons: AdminCoupon[] = [];
  loading = true;
  errorMessage = '';
  editing: AdminCoupon | 'new' | null = null;
  saving = false;
  togglingId: number | null = null;

  readonly discountTypes = Object.keys(DISCOUNT_TYPE_LABELS) as DiscountType[];
  readonly discountLabels = DISCOUNT_TYPE_LABELS;
  readonly statusLabels = CAMPAIGN_STATUS_LABELS;
  readonly summary = couponSummary;
  readonly limits = L;

  readonly form = this.fb.group({
    code: ['', [Validators.required, Validators.pattern(COUPON_CODE_PATTERN)]],
    description: ['', Validators.maxLength(L.descriptionMax)],
    discountType: this.fb.control<DiscountType>('FIXED_AMOUNT'),
    discountValue: this.fb.control<number | null>(100),
    maxDiscountAmount: this.fb.control<number | null>(null, [Validators.min(1), Validators.max(L.discountMax)]),
    minOrderAmount: this.fb.control<number | null>(0, [Validators.min(0), Validators.max(L.amountMax)]),
    usageLimit: this.fb.control<number | null>(null, [Validators.min(1), Validators.max(L.usageLimitMax)]),
    startAt: [''],
    endAt: [''],
    active: [true],
  }, { validators: periodValidator });

  constructor(
    private fb: NonNullableFormBuilder,
    private service: AdminPromotionService,
    private snackBar: MatSnackBar
  ) { }

  ngOnInit(): void {
    this.form.controls.discountType.valueChanges.subscribe(() => this.updateValidators());
    this.updateValidators();
    this.load();
  }

  get isNew(): boolean {
    return this.editing === 'new';
  }

  /** 編輯中的既有優惠碼 (新增時為 null)。 */
  get editingCoupon(): AdminCoupon | null {
    return this.editing && this.editing !== 'new' ? this.editing : null;
  }

  get preview(): string {
    const v = this.form.getRawValue();
    return `${v.code.trim().toUpperCase() || '（代碼）'}：` + couponSummary({
      minOrderAmount: v.minOrderAmount ?? 0, discountType: v.discountType, discountValue: v.discountValue ?? 0,
      maxDiscountAmount: v.discountType === 'PERCENTAGE' ? v.maxDiscountAmount : null,
    }) + (v.usageLimit ? `，限用 ${v.usageLimit} 次` : '，不限次數');
  }

  /** 已使用 / 上限的百分比 (不限次數時為 0，不會顯示)。 */
  usagePercent(c: AdminCoupon): number {
    return c.usageLimit ? Math.min(100, Math.round(c.usedCount / c.usageLimit * 100)) : 0;
  }

  load(): void {
    this.loading = true;
    this.service.listCoupons().pipe(finalize(() => this.loading = false)).subscribe({
      next: list => { this.coupons = list; this.errorMessage = ''; },
      error: (err: HttpErrorResponse) => this.errorMessage = err.error?.message || '無法載入優惠碼，請稍後再試。'
    });
  }

  startCreate(): void {
    this.editing = 'new';
    this.form.reset();
    this.form.controls.code.enable();
    this.form.patchValue({ discountType: 'FIXED_AMOUNT', discountValue: 100, minOrderAmount: 0, active: true });
  }

  startEdit(c: AdminCoupon): void {
    this.editing = c;
    this.form.reset();
    this.form.patchValue({
      code: c.code, description: c.description ?? '', discountType: c.discountType, discountValue: c.discountValue,
      maxDiscountAmount: c.maxDiscountAmount, minOrderAmount: c.minOrderAmount, usageLimit: c.usageLimit,
      startAt: toDateTimeInput(c.startAt), endAt: toDateTimeInput(c.endAt), active: c.active,
    });
    this.form.controls.code.disable(); // 代碼建立後不可修改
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
      ? this.service.createCoupon(request)
      : this.service.updateCoupon(this.editing.id, request);
    this.saving = true;
    call.pipe(finalize(() => this.saving = false)).subscribe({
      next: saved => {
        this.snackBar.open(`已儲存優惠碼 ${saved.code}`, '關閉', { duration: 3000 });
        this.editing = null;
        this.load();
      },
      // 代碼重複 409、上限小於已使用次數 400：顯示後端訊息
      error: (err: HttpErrorResponse) =>
        this.snackBar.open(err.error?.message || '儲存失敗，請稍後再試。', '關閉', { duration: 6000 })
    });
  }

  toggle(c: AdminCoupon): void {
    if (this.togglingId !== null) {
      return;
    }
    this.togglingId = c.id;
    this.service.setCouponActive(c.id, !c.active).pipe(finalize(() => this.togglingId = null)).subscribe({
      next: updated => {
        Object.assign(c, updated);
        this.snackBar.open(`優惠碼 ${updated.code} 已${updated.active ? '啟用' : '停用'}`, '關閉', { duration: 3000 });
      },
      error: (err: HttpErrorResponse) =>
        this.snackBar.open(err.error?.message || '變更狀態失敗，請稍後再試。', '關閉', { duration: 6000 })
    });
  }

  private updateValidators(): void {
    const { discountValue, discountType } = this.form.controls;
    discountValue.setValidators([Validators.required, Validators.min(1),
      Validators.max(discountType.value === 'PERCENTAGE' ? L.percentMax : L.discountMax)]);
    discountValue.updateValueAndValidity({ emitEvent: false });
  }

  private toRequest(): AdminCouponRequest {
    const v = this.form.getRawValue();
    const request: AdminCouponRequest = {
      description: v.description.trim() || null,
      discountType: v.discountType,
      discountValue: v.discountValue!,
      maxDiscountAmount: v.discountType === 'PERCENTAGE' ? v.maxDiscountAmount : null,
      minOrderAmount: v.minOrderAmount ?? 0,
      usageLimit: v.usageLimit || null,
      startAt: v.startAt || null,
      endAt: v.endAt || null,
      active: v.active,
    };
    if (this.isNew) {
      request.code = v.code.trim();
    }
    return request;
  }
}
