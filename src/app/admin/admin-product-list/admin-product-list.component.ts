import { Component, OnInit } from '@angular/core';
import { NonNullableFormBuilder } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AdminProductService } from '../../core/services/admin-product.service';
import {
  PRODUCT_CATEGORIES, PRODUCT_CATEGORY_LABELS, Product, ProductCategory, ProductVariant, priceText
} from '../../core/models/product.model';

/** 後台商品列表 /admin/products：低庫存提醒、篩選、上架 / 下架切換，進入編輯頁調整規格與庫存。 */
@Component({
  selector: 'app-admin-product-list',
  templateUrl: './admin-product-list.component.html',
  styleUrls: ['./admin-product-list.component.scss']
})
export class AdminProductListComponent implements OnInit {
  products: Product[] = [];
  loading = false;
  errorMessage = '';
  /** 正在切換上下架的商品代碼 (避免重複點擊)。 */
  togglingId: string | null = null;

  readonly categories = PRODUCT_CATEGORIES;
  readonly categoryLabels = PRODUCT_CATEGORY_LABELS;
  readonly priceText = priceText;
  /** 低庫存提醒 (上架商品中庫存小於或等於門檻的規格)。 */
  lowStockVariants: ProductVariant[] = [];

  readonly filterForm = this.fb.group({
    q: '',
    category: '',
    active: '',
  });

  constructor(
    private fb: NonNullableFormBuilder,
    private adminProductService: AdminProductService,
    private snackBar: MatSnackBar
  ) { }

  ngOnInit(): void {
    this.load();
    this.loadLowStock();
  }

  loadLowStock(): void {
    this.adminProductService.lowStock().subscribe({
      next: variants => this.lowStockVariants = variants,
      error: () => this.lowStockVariants = [] // 提醒失敗不影響列表
    });
  }

  /** 是否有任何上架規格低於門檻。 */
  hasLowStock(product: Product): boolean {
    return product.variants.some(v => v.active && v.lowStock);
  }

  load(): void {
    this.loading = true;
    this.errorMessage = '';
    const filters = this.filterForm.getRawValue();
    this.adminProductService.search({
      q: filters.q.trim(),
      category: filters.category as ProductCategory | '',
      active: filters.active,
    }).subscribe({
      next: (products) => {
        this.products = products;
        this.loading = false;
      },
      error: (err: HttpErrorResponse) => {
        this.loading = false;
        this.errorMessage = err.error?.message || '無法載入商品列表，請稍後再試。';
      }
    });
  }

  clear(): void {
    this.filterForm.reset();
    this.load();
  }

  toggleActive(product: Product): void {
    if (this.togglingId) {
      return;
    }
    this.togglingId = product.id;
    this.adminProductService.setActive(product.id, !product.active).subscribe({
      next: (updated) => {
        this.togglingId = null;
        Object.assign(product, updated);
        this.loadLowStock();
        this.snackBar.open(`「${updated.name}」已${updated.active ? '上架' : '下架'}`, '關閉', { duration: 3000 });
      },
      error: (err: HttpErrorResponse) => {
        this.togglingId = null;
        this.snackBar.open(err.error?.message || '操作失敗，請稍後再試。', '關閉', { duration: 5000 });
      }
    });
  }
}
