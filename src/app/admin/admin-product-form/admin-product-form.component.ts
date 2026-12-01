import { Component, OnInit } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { finalize, from } from 'rxjs';
import { concatMap } from 'rxjs/operators';
import { AdminProductService } from '../../core/services/admin-product.service';
import {
  AdminProductRequest, PRODUCT_CATEGORIES, PRODUCT_CATEGORY_LABELS, Product, ProductCategory
} from '../../core/models/product.model';
import { IMAGE_UPLOAD, PRODUCT_ID_PATTERN, PRODUCT_LIMITS, linesToList } from '../../core/validators/product-rules';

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
  readonly imageAccept = IMAGE_UPLOAD.accept;

  /** 主圖上傳中。 */
  uploadingMain = false;
  /** 細節圖上傳進度 (例如 2 / 3)；null 表示沒有在上傳。 */
  detailProgress: { done: number; total: number } | null = null;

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

  /** 細節圖清單 (由 textarea 的每一行而來，也可手動輸入路徑)。 */
  get detailImageList(): string[] {
    return linesToList(this.form.controls.detailImages.value);
  }

  /** 主圖：上傳後自動填入網址並更新預覽 (手動輸入路徑 / 網址仍可使用)。 */
  onMainImageSelected(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = ''; // 允許再次選同一個檔案
    if (!file || this.uploadingMain || !this.checkFile(file)) {
      return;
    }
    this.uploadingMain = true;
    this.adminProductService.uploadImage(file)
      .pipe(finalize(() => this.uploadingMain = false))
      .subscribe({
        next: ({ url }) => {
          this.form.controls.imageUrl.setValue(url);
          this.form.controls.imageUrl.markAsDirty();
          this.snackBar.open('主圖已上傳，記得儲存商品', '關閉', { duration: 3000 });
        },
        error: (err: HttpErrorResponse) => this.showError(err, '圖片上傳失敗，請稍後再試。')
      });
  }

  /** 細節圖：可多選，依序上傳後附加到清單 (最多 10 張，超過的會略過)。 */
  onDetailImagesSelected(input: HTMLInputElement): void {
    const selected = Array.from(input.files ?? []);
    input.value = '';
    if (selected.length === 0 || this.detailProgress) {
      return;
    }
    const room = PRODUCT_LIMITS.listMax - this.detailImageList.length;
    if (room <= 0) {
      this.snackBar.open(`細節圖最多 ${PRODUCT_LIMITS.listMax} 張`, '關閉', { duration: 4000 });
      return;
    }
    const files = selected.filter(file => this.checkFile(file)).slice(0, room);
    if (selected.length > room) {
      this.snackBar.open(`細節圖最多 ${PRODUCT_LIMITS.listMax} 張，只會上傳前 ${room} 張`, '關閉', { duration: 4000 });
    }
    if (files.length === 0) {
      return;
    }
    this.detailProgress = { done: 0, total: files.length };
    from(files).pipe(
      concatMap(file => this.adminProductService.uploadImage(file)),
      finalize(() => this.detailProgress = null)
    ).subscribe({
      next: ({ url }) => {
        this.setDetailImages([...this.detailImageList, url]);
        if (this.detailProgress) {
          this.detailProgress = { ...this.detailProgress, done: this.detailProgress.done + 1 };
        }
      },
      error: (err: HttpErrorResponse) => this.showError(err, '細節圖上傳失敗，請稍後再試。'),
      complete: () => this.snackBar.open(`已上傳 ${files.length} 張細節圖，記得儲存商品`, '關閉', { duration: 3000 })
    });
  }

  removeDetailImage(index: number): void {
    this.setDetailImages(this.detailImageList.filter((_, i) => i !== index));
  }

  private setDetailImages(urls: string[]): void {
    this.form.controls.detailImages.setValue(urls.join('\n'));
    this.form.controls.detailImages.markAsDirty();
  }

  /** 前端先檢查類型與大小 (後端會再驗證一次，包含實際內容)。 */
  private checkFile(file: File): boolean {
    if (!(IMAGE_UPLOAD.types as readonly string[]).includes(file.type)) {
      this.snackBar.open(`「${file.name}」不是 JPEG、PNG 或 WebP 圖片`, '關閉', { duration: 4000 });
      return false;
    }
    if (file.size > IMAGE_UPLOAD.maxBytes) {
      this.snackBar.open(`「${file.name}」超過 ${IMAGE_UPLOAD.maxMb} MB`, '關閉', { duration: 4000 });
      return false;
    }
    return true;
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
