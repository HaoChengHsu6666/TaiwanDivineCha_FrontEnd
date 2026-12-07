import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { finalize } from 'rxjs';
import { CartStore } from '../../core/services/cart.store';

/**
 * 購物車 / 結帳共用的金額明細：商品小計、自動促銷 (或還差多少的提示)、優惠碼 (輸入 / 套用 / 移除)、運費、應付金額。
 * 金額都來自伺服器預覽 (CartStore.pricing)；樂觀更新尚未同步時顯示「計算中」。standalone，隨購物車 / 結帳頁惰性載入。
 */
@Component({
  selector: 'app-cart-summary',
  standalone: true,
  imports: [DecimalPipe],
  templateUrl: './cart-summary.component.html',
  styleUrls: ['./cart-summary.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CartSummaryComponent {
  readonly store = inject(CartStore);
  /** 是否可以輸入 / 移除優惠碼。 */
  readonly couponEditable = input(true);

  readonly code = signal('');
  readonly applying = signal(false);
  readonly error = signal('');

  onInput(value: string): void {
    this.code.set(value);
    this.error.set('');
  }

  apply(): void {
    const code = this.code().trim();
    if (!code || this.applying()) {
      return;
    }
    this.applying.set(true);
    this.store.applyCoupon(code).pipe(finalize(() => this.applying.set(false))).subscribe({
      next: error => {
        this.error.set(error ?? '');
        if (!error) {
          this.code.set('');
        }
      },
      error: () => this.error.set('無法確認優惠碼，請稍後再試。')
    });
  }

  remove(): void {
    this.error.set('');
    this.store.removeCoupon();
  }
}
