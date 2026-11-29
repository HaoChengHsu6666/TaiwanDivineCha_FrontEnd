import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ProductService } from '../core/services/product.service';
import { LOW_STOCK_THRESHOLD, Product, categoryLabel } from '../core/models/product.model';
import { Observable, EMPTY, of } from 'rxjs';
import { catchError, switchMap, tap } from 'rxjs/operators';
import { HttpErrorResponse } from '@angular/common/http';
import { Location } from '@angular/common';
import { CartService } from '../core/services/cart.service'; // Import CartService
import { MatSnackBar } from '@angular/material/snack-bar'; // Import MatSnackBar

@Component({
  selector: 'app-product-detail',
  templateUrl: './product-detail.component.html',
  styleUrls: ['./product-detail.component.scss']
})
export class ProductDetailComponent implements OnInit {

  product$: Observable<Product | undefined> = EMPTY;
  quantity: number = 1; // Default quantity for adding to cart
  selectedWeight: number = 600; // Default weight to one jin
  basePrice: number = 0;
  displayPrice: number = 0;
  loading = true;
  notFound = false;
  readonly lowStock = LOW_STOCK_THRESHOLD;
  readonly categoryLabel = categoryLabel;

  constructor(
    private route: ActivatedRoute,
    private productService: ProductService,
    private location: Location,
    private cartService: CartService, // Inject CartService
    private snackBar: MatSnackBar // Inject MatSnackBar
  ) { }

  ngOnInit(): void {
    this.product$ = this.route.paramMap.pipe(
      switchMap(params => {
        const productId = params.get('id');
        if (productId) {
          this.loading = true;
          return this.productService.getProductById(productId).pipe(
            catchError(() => of(undefined))
          );
        }
        return EMPTY;
      }),
      tap(product => {
        this.loading = false;
        this.notFound = !product; // 不存在或已下架
        if (product) {
          this.basePrice = product.price;
          this.quantity = 1;
          this.calculatePrice();
        }
      })
    );
  }

  calculatePrice(): void {
    let multiplier = 1;
    if (this.selectedWeight === 300) {
      multiplier = 0.5;
    } else if (this.selectedWeight === 150) {
      multiplier = 0.25;
    }
    this.displayPrice = Math.round(this.basePrice * multiplier);
  }

  closeProductDetail(): void {
    this.location.back();
  }

  addToCart(product: Product): void {
    if (!product.id) {
      this.snackBar.open('商品ID缺失，無法加入購物車', '關閉', { duration: 3000 });
      return;
    }

    if (this.quantity <= 0) {
      this.snackBar.open('數量必須大於0', '關閉', { duration: 3000 });
      return;
    }

    if (product.stock !== undefined && this.quantity > product.stock) {
      this.snackBar.open(`庫存不足，目前剩 ${product.stock} 件`, '關閉', { duration: 3000 });
      return;
    }

    this.cartService.addToCart(product.id, this.quantity, this.selectedWeight).subscribe({
      next: () => {
        this.snackBar.open('已加入購物車', '關閉', { duration: 3000 });
      },
      error: (err: HttpErrorResponse) => {
        // 未登入 → 401；庫存不足 (含購物車內已有的數量) / 已下架 → 後端回中文 message
        const message = err.status === 401
          ? '請先登入後再加入購物車。'
          : err.error?.message || '加入購物車失敗，請稍後再試。';
        this.snackBar.open(message, '關閉', { duration: 4000 });
      }
    });
  }

  /** 數量上限為目前庫存 (後端加入購物車時會再檢查一次，包含購物車內已有的數量)。 */
  increaseQuantity(stock: number): void {
    if (this.quantity < stock) {
      this.quantity++;
    }
  }

  decreaseQuantity(): void {
    if (this.quantity > 1) {
      this.quantity--;
    }
  }
}
