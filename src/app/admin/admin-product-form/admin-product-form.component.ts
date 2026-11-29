import { Component, OnInit } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { finalize } from 'rxjs';
import { AdminProductService } from '../../core/services/admin-product.service';
import {
  AdminProductRequest, PRODUCT_CATEGORIES, PRODUCT_CATEGORY_LABELS, Product, ProductCategory
} from '../../core/models/product.model';
import { PRODUCT_ID_PATTERN, PRODUCT_LIMITS, linesToList } from '../../core/validators/product-rules';

/** 多行清單欄位：最多 N 行、每行最多 M 字。 */
function lineListValidator(maxLines: number, maxLength: number) {
  return (control: AbstractControl<string>): ValidationErrors | null => {
    const lines = linesToList(control.value ?? '');
    if (lines.length > maxLines) {
      return { tooManyLines: maxLines };
    }
    return lines.some(line => line.length > maxLength) ? { lineTooLong: maxLength } : null;
  };
}

/**
 * 後台商品表單：/admin/products/new (新增) 與 /admin/products/:id (編輯)。
 * 商品代碼建立後不可修改；庫存只在新增時填初始值，之後用「調整庫存」(增減量)，避免覆蓋同時發生的下單扣庫存。
 */
@Component({
  selector: 'app-admin-product-form',
  templateUrl: './admin-product-form.component.html',
  styleUrls: ['./admin-product-form.component.scss']
})
export class AdminProductFormComponent implements OnInit {
  /** 編輯模式下載入的商品；新增模式為 undefined。 */
  product?: Product;
  isNew = true;
  loading = false;
  saving = false;
  adjusting = false;
  errorMessage = '';

  readonly categories = PRODUCT_CATEGORIES;
  readonly categoryLabels = PRODUCT_CATEGORY_LABELS;
  readonly limits = PRODUCT_LIMITS;

  readonly form = this.fb.group({
    id: ['', [Validators.required, Validators.pattern(PRODUCT_ID_PATTERN)]],
    name: ['', [Validators.required, Validators.maxLength(PRODUCT_LIMITS.nameMax)]],
    category: this.fb.control<ProductCategory | ''>('', Validators.required),
    imageUrl: ['', [Validators.required, Validators.maxLength(PRODUCT_LIMITS.imageUrlMax)]],
    detailImages: ['', lineListValidator(PRODUCT_LIMITS.listMax, PRODUCT_LIMITS.imageUrlMax)],
    description: ['', [Validators.required, Validators.maxLength(PRODUCT_LIMITS.descriptionMax)]],
    price: this.fb.control<number | null>(null, [
      Validators.required, Validators.min(PRODUCT_LIMITS.priceMin), Validators.max(PRODUCT_LIMITS.priceMax)]),
    stock: this.fb.control<number | null>(0, [
      Validators.required, Validators.min(0), Validators.max(PRODUCT_LIMITS.stockMax)]),
    weight: ['', Validators.maxLength(PRODUCT_LIMITS.weightMax)],
    features: ['', lineListValidator(PRODUCT_LIMITS.listMax, PRODUCT_LIMITS.featureMax)],
    origin: ['', Validators.maxLength(PRODUCT_LIMITS.originMax)],
    active: true,
  });

  /** 編輯模式的庫存調整 (增減量，入庫為正、盤損為負)。 */
  readonly stockDelta = this.fb.control<number | null>(null, [
    Validators.required, Validators.min(-PRODUCT_LIMITS.stockMax), Validators.max(PRODUCT_LIMITS.stockMax)]);

  constructor(
    private fb: NonNullableFormBuilder,
    private adminProductService: AdminProductService,
    private route: ActivatedRoute,
    private router: Router,
    private snackBar: MatSnackBar
  ) { }

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.isNew = false;
      // 代碼不可修改、庫存改用「調整庫存」→ 不參與驗證與送出
      this.form.controls.id.disable();
      this.form.controls.stock.disable();
      this.load(id);
    }
  }

  get c() {
    return this.form.controls;
  }

  save(): void {
    if (this.saving) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.snackBar.open('請檢查標示紅色的欄位。', '關閉', { duration: 4000 });
      return;
    }
    this.saving = true;
    const request = this.buildRequest();
    const call = this.isNew
      ? this.adminProductService.create(request)
      : this.adminProductService.update(this.product!.id, request);
    call.pipe(finalize(() => this.saving = false)).subscribe({
      next: (saved) => {
        this.snackBar.open(this.isNew ? `已新增「${saved.name}」` : '已儲存', '關閉', { duration: 3000 });
        if (this.isNew) {
          this.router.navigate(['/admin/products', saved.id]);
        } else {
          this.applyProduct(saved);
        }
      },
      error: (err: HttpErrorResponse) => this.showError(err, '儲存失敗，請稍後再試。')
    });
  }

  adjustStock(): void {
    const delta = this.stockDelta.value;
    if (this.adjusting || !this.product) {
      return;
    }
    if (this.stockDelta.invalid || delta === null || !Number.isInteger(delta) || delta === 0) {
      this.snackBar.open('請輸入不為 0 的整數 (入庫填正數，盤損填負數)。', '關閉', { duration: 4000 });
      return;
    }
    this.adjusting = true;
    this.adminProductService.adjustStock(this.product.id, delta)
      .pipe(finalize(() => this.adjusting = false))
      .subscribe({
        next: (updated) => {
          this.product = updated;
          this.stockDelta.reset();
          this.snackBar.open(`庫存已${delta > 0 ? '增加' : '減少'} ${Math.abs(delta)} 件，目前 ${updated.stock} 件`,
            '關閉', { duration: 4000 });
        },
        error: (err: HttpErrorResponse) => this.showError(err, '調整庫存失敗，請稍後再試。')
      });
  }

  private load(id: string): void {
    this.loading = true;
    this.adminProductService.get(id).subscribe({
      next: (product) => {
        this.loading = false;
        this.applyProduct(product);
      },
      error: (err: HttpErrorResponse) => {
        this.loading = false;
        this.errorMessage = err.error?.message || '無法載入商品，請稍後再試。';
      }
    });
  }

  private applyProduct(product: Product): void {
    this.product = product;
    this.form.patchValue({
      id: product.id,
      name: product.name,
      category: product.category,
      imageUrl: product.imageUrl,
      detailImages: (product.detailImages ?? []).join('\n'),
      description: product.description ?? '',
      price: product.price,
      stock: product.stock,
      weight: product.weight ?? '',
      features: (product.features ?? []).join('\n'),
      origin: product.origin ?? '',
      active: product.active,
    });
    this.form.markAsPristine();
  }

  private buildRequest(): AdminProductRequest {
    const v = this.form.getRawValue();
    const request: AdminProductRequest = {
      name: v.name.trim(),
      category: v.category as ProductCategory,
      imageUrl: v.imageUrl.trim(),
      detailImages: linesToList(v.detailImages),
      description: v.description.trim(),
      price: Number(v.price),
      weight: v.weight.trim() || null,
      features: linesToList(v.features),
      origin: v.origin.trim() || null,
      active: v.active,
    };
    if (this.isNew) {
      request.id = v.id.trim();
      request.stock = Number(v.stock);
    }
    return request;
  }

  private showError(err: HttpErrorResponse, fallback: string): void {
    this.snackBar.open(err.error?.message || fallback, '關閉', { duration: 6000 });
  }
}
