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
import { IMAGE_UPLOAD, PRODUCT_ID_PATTERN, PRODUCT_LIMITS, VARIANT_LIMITS, linesToList } from '../../core/validators/product-rules';
import { LOOSE_LEAF_PRESETS, VariantForm, buildVariantForm, toVariantRequest } from '../variant-form';
import { buildTeaProfileForm, toTeaProfileRequest } from '../tea-profile-form';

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
 * 商品代碼建立後不可修改。售價與庫存在規格 (SKU) 上：新增時連同規格一起建立，
 * 之後在規格面板 (AdminVariantPanelComponent) 修改規格、以增減量調整庫存。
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
    features: ['', lineListValidator(PRODUCT_LIMITS.listMax, PRODUCT_LIMITS.featureMax)],
    origin: ['', Validators.maxLength(PRODUCT_LIMITS.originMax)],
    active: true,
  });

  /** 新增模式的規格 (至少一個；預設散茶三規格，料號跟著商品代碼產生)。編輯模式改用規格面板。 */
  readonly variants = this.fb.array<VariantForm>(
    LOOSE_LEAF_PRESETS.map(p => buildVariantForm(this.fb, { type: 'LOOSE_LEAF', label: p.label, netWeightGrams: p.grams })),
    [Validators.required, Validators.maxLength(VARIANT_LIMITS.perProductMax)]);

  /** 新增模式的茶品屬性與沖泡建議 (編輯模式由茶品面板自己儲存)。 */
  readonly teaProfile = buildTeaProfileForm(this.fb);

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
      this.load(id);
    } else {
      // 料號預設為「商品代碼-LL150」等；管理員手動改過的料號 (dirty) 不再跟著變
      this.form.controls.id.valueChanges.subscribe(productId => this.syncSkus(productId.trim()));
    }
  }

  private syncSkus(productId: string): void {
    this.variants.controls.forEach((row, i) => {
      const preset = LOOSE_LEAF_PRESETS[i];
      if (preset && !row.controls.sku.dirty) {
        row.controls.sku.setValue(productId ? `${productId}-${preset.suffix}` : '');
      }
    });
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
    if (this.form.invalid || (this.isNew && (this.variants.invalid || this.teaProfile.invalid))) {
      this.form.markAllAsTouched();
      this.variants.markAllAsTouched();
      this.teaProfile.markAllAsTouched();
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

  /**
   * 茶品面板儲存成功：就地更新商品的茶品資料。不換掉 product 物件 (規格面板的 ngOnChanges 會重建規格列、
   * 丟掉尚未儲存的規格修改)，也不覆蓋商品表單中尚未儲存的修改。
   */
  onTeaProfileSaved(saved: Product): void {
    if (this.product) {
      this.product.teaProfile = saved.teaProfile;
      this.product.brewGuide = saved.brewGuide;
    }
  }

  /** 規格面板回報資料已過期 (例如 409)：重新載入商品與規格。 */
  reload(): void {
    if (this.product) {
      this.load(this.product.id);
    }
  }

  private load(id: string): void {
    this.loading = !this.product; // 重新載入時保留畫面，不閃爍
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
      features: linesToList(v.features),
      origin: v.origin.trim() || null,
      active: v.active,
    };
    if (this.isNew) {
      request.id = v.id.trim();
      request.variants = this.variants.controls.map((row, i) => ({ ...toVariantRequest(row, true), sortOrder: i + 1 }));
      Object.assign(request, toTeaProfileRequest(this.teaProfile));
    }
    return request;
  }

  private showError(err: HttpErrorResponse, fallback: string): void {
    this.snackBar.open(err.error?.message || fallback, '關閉', { duration: 6000 });
  }
}
