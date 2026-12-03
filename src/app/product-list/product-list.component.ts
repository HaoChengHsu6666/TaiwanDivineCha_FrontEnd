import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';
import { ProductService } from '../core/services/product.service';
import { CartService } from '../core/services/cart.service';
import { LOW_STOCK_THRESHOLD, Product, categoryLabel, matchesSearch } from '../core/models/product.model';
import { ProductOptionsComponent } from '../product-options/product-options.component';

/**
 * 商品列表 /products。查詢參數：
 * - category：中文 (綠茶) 或列舉名稱，交給後端篩選
 * - q：關鍵字 (頁首搜尋)，在前端比對名稱 / 分類 / 描述 / 產地 / 特色
 */
@Component({
  selector: 'app-product-list',
  templateUrl: './product-list.component.html',
  styleUrls: ['./product-list.component.scss']
})
export class ProductListComponent implements OnInit {
  products: Product[] = [];
  loading = true;
  errorMessage = '';
  title = '所有茶品';

  readonly lowStock = LOW_STOCK_THRESHOLD;
  readonly categoryLabel = categoryLabel;

  constructor(
    private productService: ProductService,
    private route: ActivatedRoute,
    private cartService: CartService,
    private snackBar: MatSnackBar,
    private dialog: MatDialog
  ) { }

  ngOnInit(): void {
    this.route.queryParamMap.pipe(
      tap(() => {
        this.loading = true;
        this.errorMessage = '';
      }),
      switchMap(params => {
        const category = params.get('category');
        const term = (params.get('q') ?? '').trim();
        this.title = category ? categoryLabel(category) : term ? `「${term}」的搜尋結果` : '所有茶品';
        const source = category
          ? this.productService.getProductsByCategory(category)
          : this.productService.getProducts();
        return source.pipe(
          map(products => term ? products.filter(p => matchesSearch(p, term)) : products),
          catchError(() => {
            this.errorMessage = '無法載入商品，請稍後再試。';
            return of([] as Product[]);
          })
        );
      })
    ).subscribe(products => {
      this.products = products;
      this.loading = false;
    });
  }

  openOptionsDialog(product: Product): void {
    const dialogRef = this.dialog.open(ProductOptionsComponent, {
      width: '400px',
      maxWidth: '95vw', // 手機上不超出畫面 (Material 預設上限 80vw)
      data: { product }
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        this.addToCart(result.product, result.quantity, result.weight);
      }
    });
  }

  addToCart(product: Product, quantity: number, weight: number): void {
    if (product.stock <= 0) {
      this.snackBar.open('商品已售完', '關閉', { duration: 3000 });
      return;
    }

    this.cartService.addToCart(product.id, quantity, weight).subscribe({
      next: () => {
        this.snackBar.open('已加入購物車', '關閉', { duration: 3000 });
      },
      error: (err: HttpErrorResponse) => {
        // 未登入 → 401；庫存不足 / 已下架 → 後端回中文 message
        const message = err.status === 401
          ? '請先登入後再加入購物車。'
          : err.error?.message || '加入購物車失敗，請稍後再試。';
        this.snackBar.open(message, '關閉', { duration: 4000 });
      }
    });
  }
}
