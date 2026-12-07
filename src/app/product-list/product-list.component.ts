import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { catchError, distinctUntilChanged, map, switchMap, tap } from 'rxjs/operators';
import { ProductService } from '../core/services/product.service';
import { CartService } from '../core/services/cart.service';
import { LOW_STOCK_THRESHOLD, Product, categoryLabel, matchesSearch, priceText } from '../core/models/product.model';
import { FlavorTag, parseFlavorTags } from '../core/models/tea-profile.model';
import { AssetUrlPipe } from '../shared/asset-url.pipe';
import { FlavorWheelComponent } from '../shared/flavor-wheel/flavor-wheel.component';
import { ProductOptionsComponent, ProductOptionsResult } from '../product-options/product-options.component';

/**
 * 商品列表 /products (standalone、惰性載入)。查詢參數 (都可分享)：
 * - category：中文 (綠茶) 或列舉名稱，交給後端篩選
 * - q：關鍵字 (頁首搜尋)，在前端比對名稱 / 分類 / 描述 / 產地 / 特色
 * - flavors：風味篩選 (逗號分隔的 FlavorTag)，由風味輪 (@defer 載入) 切換；符合任一風味，相符越多越前面
 * - recommended：找茶測驗推薦的商品代碼 (逗號分隔)，排在最前面並標示「為你推薦」
 */
@Component({
  selector: 'app-product-list',
  standalone: true,
  imports: [RouterLink, AssetUrlPipe, FlavorWheelComponent],
  templateUrl: './product-list.component.html',
  styleUrls: ['./product-list.component.scss']
})
export class ProductListComponent {
  private readonly productService = inject(ProductService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly cartService = inject(CartService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);

  readonly lowStock = LOW_STOCK_THRESHOLD;
  readonly categoryLabel = categoryLabel;
  readonly priceText = priceText;

  readonly products = signal<Product[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal('');
  readonly category = signal<string | null>(null);
  readonly term = signal('');
  readonly flavors = signal<FlavorTag[]>([]);
  readonly recommended = signal<string[]>([]);

  readonly title = computed(() => {
    const category = this.category();
    const term = this.term();
    return category ? categoryLabel(category) : term ? `「${term}」的搜尋結果` : '所有茶品';
  });

  /** 分類 (後端) + 關鍵字 (前端) 的範圍；風味輪的數字也以此計算。 */
  private readonly inScope = computed(() => {
    const term = this.term();
    return term ? this.products().filter(p => matchesSearch(p, term)) : this.products();
  });

  readonly flavorCounts = computed(() => {
    const counts: Partial<Record<FlavorTag, number>> = {};
    for (const product of this.inScope()) {
      for (const tag of product.teaProfile?.flavorTags ?? []) {
        counts[tag] = (counts[tag] ?? 0) + 1;
      }
    }
    return counts;
  });

  private readonly recommendedSet = computed(() => new Set(this.recommended()));

  readonly visible = computed(() => {
    const selected = this.flavors();
    const recommended = this.recommended();
    let list = this.inScope().map((product, index) => ({ product, index, overlap: overlap(product, selected) }));
    if (selected.length > 0) {
      list = list.filter(item => item.overlap > 0);
    }
    const rank = (id: string) => {
      const i = recommended.indexOf(id);
      return i < 0 ? Number.MAX_SAFE_INTEGER : i;
    };
    return list
      .sort((a, b) => rank(a.product.id) - rank(b.product.id) || b.overlap - a.overlap || a.index - b.index)
      .map(item => item.product);
  });

  readonly recommendedCount = computed(() => this.products().filter(p => this.recommendedSet().has(p.id)).length);

  constructor() {
    const params$ = this.route.queryParamMap.pipe(takeUntilDestroyed(inject(DestroyRef)));
    params$.subscribe(params => {
      this.term.set((params.get('q') ?? '').trim());
      this.flavors.set(parseFlavorTags(params.get('flavors')));
      this.recommended.set((params.get('recommended') ?? '').split(',').map(id => id.trim()).filter(Boolean));
    });
    // 只有分類改變時才重新向後端取資料；其他參數都在前端篩選
    params$.pipe(
      map(params => params.get('category')),
      distinctUntilChanged(),
      tap(category => {
        this.category.set(category);
        this.loading.set(true);
        this.errorMessage.set('');
      }),
      switchMap(category => (category
        ? this.productService.getProductsByCategory(category)
        : this.productService.getProducts()).pipe(
        catchError(() => {
          this.errorMessage.set('無法載入商品，請稍後再試。');
          return of([] as Product[]);
        })
      ))
    ).subscribe(products => {
      this.products.set(products);
      this.loading.set(false);
    });
  }

  isRecommended(product: Product): boolean {
    return this.recommendedSet().has(product.id);
  }

  toggleFlavor(tag: FlavorTag): void {
    const current = this.flavors();
    this.setQuery({ flavors: (current.includes(tag) ? current.filter(t => t !== tag) : [...current, tag]).join(',') || null });
  }

  clearFlavors(): void {
    this.setQuery({ flavors: null });
  }

  clearRecommended(): void {
    this.setQuery({ recommended: null });
  }

  /** 篩選條件寫回網址 (可分享)；不新增瀏覽紀錄。 */
  private setQuery(queryParams: Record<string, string | null>): void {
    this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge', replaceUrl: true });
  }

  openOptionsDialog(product: Product): void {
    const dialogRef = this.dialog.open(ProductOptionsComponent, {
      width: '400px',
      maxWidth: '95vw', // 手機上不超出畫面 (Material 預設上限 80vw)
      data: { product }
    });

    dialogRef.afterClosed().subscribe((result?: ProductOptionsResult) => {
      if (result) {
        this.addToCart(result);
      }
    });
  }

  addToCart({ variant, quantity }: ProductOptionsResult): void {
    this.cartService.addToCart(variant.id, quantity).subscribe({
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

/** 商品風味與選取風味的相同數量。 */
function overlap(product: Product, selected: readonly FlavorTag[]): number {
  const tags = product.teaProfile?.flavorTags ?? [];
  return selected.filter(tag => tags.includes(tag)).length;
}
