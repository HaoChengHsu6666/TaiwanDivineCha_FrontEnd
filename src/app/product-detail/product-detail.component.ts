import { Component, ComponentRef, OnDestroy, OnInit, ViewContainerRef, computed, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ProductService } from '../core/services/product.service';
import { LOW_STOCK_THRESHOLD, Product, ProductVariant, categoryLabel, defaultVariant } from '../core/models/product.model';
import { Observable, EMPTY, of } from 'rxjs';
import { catchError, switchMap, tap } from 'rxjs/operators';
import { HttpErrorResponse } from '@angular/common/http';
import { CommonModule, Location } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { AssetUrlPipe } from '../shared/asset-url.pipe';
import { BrewAssistantComponent } from './brew-assistant/brew-assistant.component';
import { CartStore } from '../core/services/cart.store';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { resolveAssetUrl } from '../core/utils/asset-url';

/** 商品細節頁 /product/:id (standalone、惰性載入)。沖泡助手以 @defer 在捲動到時才載入。 */
@Component({
  selector: 'app-product-detail',
  standalone: true,
  imports: [CommonModule, RouterLink, MatButtonModule, MatIconModule, MatFormFieldModule, MatSelectModule,
            AssetUrlPipe, BrewAssistantComponent],
  templateUrl: './product-detail.component.html',
  styleUrls: ['./product-detail.component.scss']
})
export class ProductDetailComponent implements OnInit, OnDestroy {

  product$: Observable<Product | undefined> = EMPTY;
  quantity = 1;
  /** 所選規格 (售價、庫存都看規格)；預設為第一個有庫存的上架規格。 */
  readonly selected = signal<ProductVariant | undefined>(undefined);
  readonly maxQuantity = computed(() => this.selected()?.stock ?? 0);
  loading = true;
  notFound = false;
  readonly lowStock = LOW_STOCK_THRESHOLD;
  readonly categoryLabel = categoryLabel;

  /** 圖庫：主圖 + 細節圖 (去除重複與空值)。 */
  gallery: string[] = [];
  activeIndex = 0;
  private productName = '';
  /** 燈箱為 standalone 元件，第一次點擊才動態載入 (不進初始 bundle)。 */
  private lightboxRef?: ComponentRef<{ closed: { subscribe(fn: (index: number) => void): unknown } }>;

  constructor(
    private route: ActivatedRoute,
    private productService: ProductService,
    private location: Location,
    private cartStore: CartStore,
    private router: Router,
    private snackBar: MatSnackBar,
    private viewContainer: ViewContainerRef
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
          this.gallery = [...new Set([product.imageUrl, ...(product.detailImages ?? [])].filter(src => !!src?.trim()))];
          this.activeIndex = 0;
          this.productName = product.name;
          this.selected.set(defaultVariant(product));
          this.quantity = 1;
        }
      })
    );
  }

  ngOnDestroy(): void {
    this.lightboxRef?.destroy();
  }

  /** 縮圖滑過 / 取得焦點 / 點擊時切換主圖。 */
  setActive(index: number): void {
    this.activeIndex = index;
  }

  /** 開啟燈箱 (動態 import standalone 元件)；關閉時同步主圖並把焦點還給觸發的元素。 */
  openLightbox(index: number, trigger?: HTMLElement): void {
    if (this.lightboxRef || this.gallery.length === 0) {
      return;
    }
    this.activeIndex = index;
    import('../shared/image-lightbox/image-lightbox.component').then(({ ImageLightboxComponent }) => {
      if (this.lightboxRef) {
        return;
      }
      const ref = this.viewContainer.createComponent(ImageLightboxComponent);
      ref.setInput('images', this.gallery.map(src => resolveAssetUrl(src)));
      ref.setInput('startIndex', index);
      ref.setInput('alt', this.productName);
      ref.instance.closed.subscribe(lastIndex => {
        ref.destroy();
        this.lightboxRef = undefined;
        // 焦點回到「最後檢視那張」的縮圖 (從縮圖開啟時)；縮圖取得焦點會同步主圖
        const thumbs = trigger?.classList.contains('thumbnail')
          ? trigger.parentElement?.querySelectorAll<HTMLElement>('.thumbnail')
          : undefined;
        (thumbs?.[lastIndex] ?? trigger)?.focus();
        this.activeIndex = lastIndex;
      });
      this.lightboxRef = ref;
    }).catch(() => {
      this.snackBar.open('無法開啟圖片檢視，請重新整理頁面後再試。', '關閉', { duration: 4000 });
    });
  }

  selectVariant(variant: ProductVariant): void {
    this.selected.set(variant);
    this.quantity = Math.max(1, Math.min(this.quantity, variant.stock));
  }

  closeProductDetail(): void {
    this.location.back();
  }

  addToCart(): void {
    const variant = this.selected();
    if (!variant) {
      this.snackBar.open('請選擇規格', '關閉', { duration: 3000 });
      return;
    }
    if (this.quantity <= 0) {
      this.snackBar.open('數量必須大於0', '關閉', { duration: 3000 });
      return;
    }
    if (this.quantity > variant.stock) {
      this.snackBar.open(variant.stock > 0 ? `庫存不足，目前剩 ${variant.stock} 件` : '此規格已售完', '關閉', { duration: 3000 });
      return;
    }

    // 未登入也能加入 (存在本機，登入時自動合併)
    this.cartStore.add(variant.id, this.quantity, variant.stock).subscribe({
      next: () => this.snackBar.open('已加入購物車', '查看購物車', { duration: 4000 })
        .onAction().subscribe(() => this.router.navigate(['/cart'])),
      error: (err: HttpErrorResponse) =>
        // 庫存不足 (含購物車內已有的數量) / 已下架 → 後端 (或本機購物車) 的中文 message
        this.snackBar.open(err.error?.message || '加入購物車失敗，請稍後再試。', '關閉', { duration: 4000 })
    });
  }

  /** 數量上限為所選規格的庫存 (後端加入購物車時會再檢查一次，包含購物車內已有的數量)。 */
  increaseQuantity(): void {
    if (this.quantity < this.maxQuantity()) {
      this.quantity++;
    }
  }

  decreaseQuantity(): void {
    if (this.quantity > 1) {
      this.quantity--;
    }
  }
}
