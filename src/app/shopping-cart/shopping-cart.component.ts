import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { CartStore } from '../core/services/cart.store';
import { AuthService } from '../core/services/auth.service';
import { CartItem } from '../core/models/cart-item.model';
import { categoryLabel } from '../core/models/product.model';
import { AssetUrlPipe } from '../shared/asset-url.pipe';
import { CartSummaryComponent } from '../shared/cart-summary/cart-summary.component';
import { AuthModalComponent } from '../auth/auth-modal/auth-modal.component';

/**
 * 購物車 /cart (standalone、惰性載入)，訪客與會員共用：狀態都在 CartStore。
 * 數量 +/- 與移除是樂觀更新 (失敗時還原並顯示原因)；金額與優惠由伺服器預覽計算。
 * 訪客按「前往結帳」→ 開啟登入視窗，登入後自動合併購物車並前往結帳。
 */
@Component({
  selector: 'app-shopping-cart',
  standalone: true,
  imports: [DecimalPipe, MatIconModule, MatButtonModule, AssetUrlPipe, CartSummaryComponent],
  templateUrl: './shopping-cart.component.html',
  styleUrls: ['./shopping-cart.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShoppingCartComponent implements OnInit {
  readonly store = inject(CartStore);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);

  readonly categoryLabel = categoryLabel; // API 回傳列舉名稱 (GREEN_TEA)，畫面顯示中文

  /** 已下架的商品：必須先移除才能結帳 (後端建立訂單時也會回 409)。 */
  readonly delisted = computed(() => this.store.items().filter(item => !item.active));
  /** 數量超過目前庫存 (加入後被別人買走)。 */
  readonly overStock = computed(() => this.store.items().filter(item => item.active && item.quantity > item.stock));
  readonly blockedReason = computed(() => {
    if (this.delisted().length > 0) {
      return `${names(this.delisted())}已下架，請先移除後再結帳。`;
    }
    if (this.overStock().length > 0) {
      return `${names(this.overStock())}庫存不足，請先調整數量。`;
    }
    if (this.store.couponCode() && this.store.pricing()?.couponError) {
      return '已套用的優惠碼目前無法使用，請移除優惠碼或增加商品後再結帳。';
    }
    return '';
  });

  ngOnInit(): void {
    this.store.refresh();
  }

  decrease(item: CartItem): void {
    if (item.quantity > 1) {
      this.store.setQuantity(item.variantId, item.quantity - 1);
    }
  }

  increase(item: CartItem): void {
    if (item.active && item.quantity < item.stock) {
      this.store.setQuantity(item.variantId, item.quantity + 1);
    }
  }

  remove(item: CartItem): void {
    this.store.remove(item.variantId);
  }

  onCheckoutClick(): void {
    if (this.blockedReason()) {
      this.snackBar.open(this.blockedReason(), '關閉', { duration: 6000 });
      return;
    }
    if (!this.auth.isLoggedIn()) {
      // 登入成功後 CartStore 會合併訪客購物車，登入視窗再導向結帳頁
      this.snackBar.open('請先登入，購物車內的商品會保留並合併到您的帳號。', '關閉', { duration: 5000 });
      this.dialog.open(AuthModalComponent, {
        width: '450px',
        maxWidth: '95vw',
        data: { selectedTabIndex: 0, returnUrl: '/checkout' }
      });
      return;
    }
    this.router.navigate(['/checkout']);
  }
}

function names(items: CartItem[]): string {
  return items.map(item => `「${item.productName}」`).join('、');
}
