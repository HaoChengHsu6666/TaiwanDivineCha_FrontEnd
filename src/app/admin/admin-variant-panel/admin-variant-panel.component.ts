import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { FormArray, FormControl, NonNullableFormBuilder, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { finalize } from 'rxjs';
import { AdminProductService } from '../../core/services/admin-product.service';
import {
  InventoryMovement, Product, ProductVariant, VARIANT_TYPES, VARIANT_TYPE_LABELS
} from '../../core/models/product.model';
import { VARIANT_LIMITS } from '../../core/validators/product-rules';
import { VariantForm, buildVariantForm, toVariantRequest } from '../variant-form';

/** 編輯模式中一個既有規格的畫面狀態。 */
interface VariantRow {
  variant: ProductVariant;
  form: VariantForm;
  delta: FormControl<number | null>;
  note: FormControl<string>;
  busy: boolean;
  movementsOpen: boolean;
  movements?: InventoryMovement[];
}

/**
 * 商品規格 (SKU) 面板，兩種用法：
 * - [createForms]：新增商品時編輯規格列 (FormArray 屬於商品表單，隨商品一起送出)。
 * - [product]：編輯既有商品的規格。每列各自儲存 (帶 version 樂觀鎖，409 時 emit stale 讓頁面重新載入)、
 *   上架 / 下架、以增減量調整庫存 (含備註，記入庫存帳)、查看異動紀錄，以及新增規格。
 * 料號建立後不可修改；庫存不能直接改數字，只能調整增減量，避免覆蓋同時發生的下單扣庫存。
 */
@Component({
  selector: 'app-admin-variant-panel',
  templateUrl: './admin-variant-panel.component.html',
  styleUrls: ['./admin-variant-panel.component.scss']
})
export class AdminVariantPanelComponent implements OnChanges {
  @Input() createForms?: FormArray<VariantForm>;
  @Input() product?: Product;
  /** 伺服器上的資料已被別人改過：請父元件重新載入商品。 */
  @Output() stale = new EventEmitter<void>();

  readonly types = VARIANT_TYPES;
  readonly typeLabels = VARIANT_TYPE_LABELS;
  readonly limits = VARIANT_LIMITS;

  rows: VariantRow[] = [];
  addOpen = false;
  adding = false;
  newForm = buildVariantForm(this.fb);

  constructor(
    private fb: NonNullableFormBuilder,
    private adminProductService: AdminProductService,
    private snackBar: MatSnackBar
  ) { }

  ngOnChanges(): void {
    this.rows = (this.product?.variants ?? []).map(variant => this.toRow(variant));
  }

  // ---- 新增商品模式 ----

  addCreateRow(): void {
    this.createForms?.push(buildVariantForm(this.fb));
  }

  removeCreateRow(index: number): void {
    if (this.createForms && this.createForms.length > 1) {
      this.createForms.removeAt(index);
    }
  }

  // ---- 編輯模式 ----

  private toRow(variant: ProductVariant): VariantRow {
    const form = buildVariantForm(this.fb, variant);
    form.controls.sku.disable();   // 料號不可修改
    form.controls.stock.disable(); // 庫存只能用增減量調整
    return {
      variant,
      form,
      delta: this.fb.control<number | null>(null, [
        Validators.required, Validators.min(-VARIANT_LIMITS.stockMax), Validators.max(VARIANT_LIMITS.stockMax)]),
      note: this.fb.control('', Validators.maxLength(VARIANT_LIMITS.noteMax)),
      busy: false,
      movementsOpen: false,
    };
  }

  private setVariant(row: VariantRow, variant: ProductVariant): void {
    row.variant = variant;
    row.form.patchValue(variant);
    row.form.markAsPristine();
  }

  save(row: VariantRow): void {
    if (row.busy) {
      return;
    }
    if (row.form.invalid) {
      row.form.markAllAsTouched();
      this.snackBar.open('請檢查標示紅色的欄位。', '關閉', { duration: 4000 });
      return;
    }
    row.busy = true;
    const request = { ...toVariantRequest(row.form, false), active: row.variant.active, version: row.variant.version };
    this.adminProductService.updateVariant(row.variant.id, request)
      .pipe(finalize(() => row.busy = false))
      .subscribe({
        next: variant => {
          this.setVariant(row, variant);
          this.snackBar.open(`已儲存規格「${variant.label}」`, '關閉', { duration: 3000 });
        },
        error: (err: HttpErrorResponse) => this.fail(err, '儲存規格失敗，請稍後再試。')
      });
  }

  toggleActive(row: VariantRow): void {
    if (row.busy) {
      return;
    }
    row.busy = true;
    this.adminProductService.setVariantActive(row.variant.id, !row.variant.active)
      .pipe(finalize(() => row.busy = false))
      .subscribe({
        next: variant => this.setVariant(row, variant),
        error: (err: HttpErrorResponse) => this.fail(err, '變更狀態失敗，請稍後再試。')
      });
  }

  adjust(row: VariantRow): void {
    const delta = row.delta.value;
    if (row.busy) {
      return;
    }
    if (row.delta.invalid || delta === null || !Number.isInteger(delta) || delta === 0 || row.note.invalid) {
      this.snackBar.open('請輸入不為 0 的整數 (入庫填正數，盤損填負數)，備註最多 200 字。', '關閉', { duration: 4000 });
      return;
    }
    row.busy = true;
    this.adminProductService.adjustVariantStock(row.variant.id, delta, row.note.value.trim())
      .pipe(finalize(() => row.busy = false))
      .subscribe({
        next: variant => {
          this.setVariant(row, variant);
          row.delta.reset();
          row.note.reset();
          this.snackBar.open(`「${variant.label}」庫存已${delta > 0 ? '增加' : '減少'} ${Math.abs(delta)} 件，目前 ${variant.stock} 件`,
            '關閉', { duration: 4000 });
          if (row.movementsOpen) {
            this.loadMovements(row);
          }
        },
        // 庫存不足以扣除 → 409，訊息含目前庫存；不需要重新載入整頁
        error: (err: HttpErrorResponse) => this.showError(err, '調整庫存失敗，請稍後再試。')
      });
  }

  toggleMovements(row: VariantRow): void {
    row.movementsOpen = !row.movementsOpen;
    if (row.movementsOpen) {
      this.loadMovements(row);
    }
  }

  private loadMovements(row: VariantRow): void {
    this.adminProductService.movements(row.variant.id).subscribe({
      next: page => row.movements = page.content,
      error: (err: HttpErrorResponse) => this.showError(err, '無法載入庫存紀錄。')
    });
  }

  addVariant(): void {
    if (!this.product || this.adding) {
      return;
    }
    if (this.newForm.invalid) {
      this.newForm.markAllAsTouched();
      this.snackBar.open('請檢查標示紅色的欄位。', '關閉', { duration: 4000 });
      return;
    }
    this.adding = true;
    this.adminProductService.addVariant(this.product.id, toVariantRequest(this.newForm, true))
      .pipe(finalize(() => this.adding = false))
      .subscribe({
        next: variant => {
          this.rows.push(this.toRow(variant));
          this.newForm = buildVariantForm(this.fb);
          this.addOpen = false;
          this.snackBar.open(`已新增規格「${variant.label}」`, '關閉', { duration: 3000 });
        },
        error: (err: HttpErrorResponse) => this.showError(err, '新增規格失敗，請稍後再試。')
      });
  }

  /** 409 代表資料已被別人改過 (或規格狀態改變)：顯示訊息並請頁面重新載入。 */
  private fail(err: HttpErrorResponse, fallback: string): void {
    this.showError(err, fallback);
    if (err.status === 409) {
      this.stale.emit();
    }
  }

  private showError(err: HttpErrorResponse, fallback: string): void {
    this.snackBar.open(err.error?.message || fallback, '關閉', { duration: 6000 });
  }
}
