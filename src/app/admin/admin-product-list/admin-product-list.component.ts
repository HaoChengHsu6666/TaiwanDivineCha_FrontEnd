import { Component, OnInit } from '@angular/core';
import { NonNullableFormBuilder } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AdminProductService } from '../../core/services/admin-product.service';
import {
  LOW_STOCK_THRESHOLD, PRODUCT_CATEGORIES, PRODUCT_CATEGORY_LABELS, Product, ProductCategory
} from '../../core/models/product.model';

/** 後台商品列表 /admin/products：篩選、上架 / 下架切換，進入編輯頁調整內容與庫存。 */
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
  readonly lowStock = LOW_STOCK_THRESHOLD;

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
        this.snackBar.open(`「${updated.name}」已${updated.active ? '上架' : '下架'}`, '關閉', { duration: 3000 });
      },
      error: (err: HttpErrorResponse) => {
        this.togglingId = null;
        this.snackBar.open(err.error?.message || '操作失敗，請稍後再試。', '關閉', { duration: 5000 });
      }
    });
  }
}
