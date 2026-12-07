import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, Subject, firstValueFrom, of, throwError } from 'rxjs';
import { catchError, debounceTime, finalize, map, switchMap, tap } from 'rxjs/operators';
import { AuthService } from './auth.service';
import { CartService } from './cart.service';
import { CartItem } from '../models/cart-item.model';
import { CartLineRequest, CartPreview, CartPricing } from '../models/cart.model';

const GUEST_KEY = 'guestCart';
const COUPON_KEY = 'cartCoupon';

/**
 * 購物車狀態 (signals)，訪客與會員共用一個入口：
 * - 訪客：品項 {variantId, quantity} 存在 localStorage；明細與金額由 POST /api/cart/preview 計算 (不需登入)。
 *   登入成功 (AuthService.authEvents$) 時自動 POST /api/cart/merge 併入會員購物車，清掉 localStorage。
 * - 會員：伺服器購物車。改數量 / 移除採樂觀更新：畫面先變，背景呼叫 API；失敗 (例如 409 庫存不足) 時還原並顯示
 *   後端訊息。寫入期間的預覽結果不套用，最後一個寫入完成後再以伺服器計價為準。
 * - 金額 (促銷、優惠碼、運費) 一律以伺服器預覽為準；優惠碼存在 sessionStorage，購物車 → 結帳一路沿用。
 * 在初始 bundle 中 (頁首徽章)，保持精簡：畫面元件都是惰性載入的。
 */
@Injectable({ providedIn: 'root' })
export class CartStore {
  private readonly api = inject(CartService);
  private readonly auth = inject(AuthService);
  private readonly snackBar = inject(MatSnackBar);

  private readonly guest = signal<CartLineRequest[]>(sanitizeGuest(readJson<unknown>(localStorage, GUEST_KEY)));
  private readonly pendingWrites = signal(0);
  private readonly previewing = signal(false);
  /** 已要求預覽、還在 debounce 中 (畫面立刻顯示「計算中」)。 */
  private readonly queued = signal(false);
  private readonly previews = new Subject<void>();
  private merging: Promise<void> | null = null;

  /** 購物車明細 (伺服器預覽的結果，樂觀更新時先改這裡)。 */
  readonly items = signal<CartItem[]>([]);
  /** 伺服器計算的金額；尚未取得時為 null。 */
  readonly pricing = signal<CartPricing | null>(null);
  /** 已套用的優惠碼。 */
  readonly couponCode = signal<string | null>(readJson<string>(sessionStorage, COUPON_KEY));
  /** 至少取得過一次預覽 (頁面據此顯示「載入中」)。 */
  readonly loaded = signal(false);
  /** 最近一次預覽失敗 (網路 / 伺服器錯誤)：頁面顯示錯誤與重試，而不是「購物車是空的」。 */
  readonly loadError = signal(false);
  /** 背景同步中：金額可能還沒更新 (畫面顯示「計算中」，結帳按鈕暫停)。 */
  readonly syncing = computed(() => this.pendingWrites() > 0 || this.previewing() || this.queued());
  /** 頁首徽章：訪客看 localStorage，會員看伺服器購物車。 */
  readonly totalCount = computed(() => this.auth.loggedIn()
    ? this.items().reduce((sum, item) => sum + item.quantity, 0)
    : this.guest().reduce((sum, line) => sum + line.quantity, 0));

  constructor() {
    this.previews.pipe(
      debounceTime(120), // 連點 +/- 只算最後一次
      switchMap(() => {
        this.queued.set(false);
        this.previewing.set(true);
        return this.fetchPreview(this.couponCode()).pipe(
          catchError(() => of(null)),
          finalize(() => this.previewing.set(false)));
      })
    ).subscribe(preview => {
      this.loadError.set(!preview);
      if (preview) {
        this.applyPreview(preview);
      }
      this.loaded.set(true);
    });
    this.auth.authEvents$.subscribe(event => event === 'login' ? this.onLogin() : this.onLogout());
    if (this.auth.loggedIn()) {
      this.refresh(); // 頁首徽章
    }
  }

  /** 重新向伺服器取得明細與金額 (登入合併進行中時等它完成)。 */
  refresh(): void {
    (this.merging ?? Promise.resolve()).then(() => this.requestPreview());
  }

  /** 加入購物車：訪客存在本機 (以畫面上的庫存為上限)，會員呼叫 API。錯誤的 message 可直接顯示。 */
  add(variantId: number, quantity: number, stock: number): Observable<void> {
    if (!this.auth.loggedIn()) {
      const current = this.guest().find(line => line.variantId === variantId)?.quantity ?? 0;
      if (current + quantity > stock) {
        return throwError(() => cartError(stock <= 0 ? '此規格已售完。'
          : current > 0 ? `購物車內已有 ${current} 件，庫存只剩 ${stock} 件。` : `庫存只剩 ${stock} 件。`));
      }
      this.saveGuest(current > 0
        ? this.guest().map(line => line.variantId === variantId ? { ...line, quantity: current + quantity } : line)
        : [...this.guest(), { variantId, quantity }]);
      this.refreshIfLoaded();
      return of(undefined);
    }
    return this.api.addToCart(variantId, quantity).pipe(tap(() => this.requestPreview()));
  }

  /** 改數量 (樂觀更新)；小於 1 視為移除。 */
  setQuantity(variantId: number, quantity: number): void {
    if (quantity < 1) {
      this.remove(variantId);
      return;
    }
    const before = this.items();
    this.items.set(before.map(item => item.variantId === variantId
      ? { ...item, quantity, subtotal: item.price * quantity } : item));
    if (!this.auth.loggedIn()) {
      this.saveGuest(this.guest().map(line => line.variantId === variantId ? { ...line, quantity } : line));
      this.requestPreview();
      return;
    }
    this.write(this.api.updateCartItem(variantId, quantity), before);
  }

  /** 移除 (樂觀更新)。 */
  remove(variantId: number): void {
    const before = this.items();
    this.items.set(before.filter(item => item.variantId !== variantId));
    if (!this.auth.loggedIn()) {
      this.saveGuest(this.guest().filter(line => line.variantId !== variantId));
      this.requestPreview();
      return;
    }
    this.write(this.api.removeCartItem(variantId), before);
  }

  /** 套用優惠碼：可以使用 → 回傳 null 並更新金額；不能使用 → 回傳原因 (不改變目前的優惠碼)。 */
  applyCoupon(code: string): Observable<string | null> {
    const normalized = code.trim().toUpperCase();
    return this.fetchPreview(normalized).pipe(map(preview => {
      if (preview.couponError || !preview.coupon) {
        return preview.couponError ?? '此優惠碼無法使用。';
      }
      this.setCoupon(preview.coupon.code);
      this.applyPreview(preview);
      return null;
    }));
  }

  removeCoupon(): void {
    this.setCoupon(null);
    this.requestPreview();
  }

  /** 訂單成立：伺服器購物車已清空，優惠碼也用掉了。 */
  orderPlaced(): void {
    this.items.set([]);
    this.pricing.set(null);
    this.setCoupon(null);
  }

  private write(call: Observable<void>, before: CartItem[]): void {
    this.pendingWrites.update(n => n + 1);
    call.pipe(finalize(() => {
      this.pendingWrites.update(n => n - 1);
      this.requestPreview(); // 以伺服器的明細與計價為準
    })).subscribe({
      error: (err: HttpErrorResponse) => {
        this.items.set(before);
        this.snackBar.open(err.error?.message || '更新購物車失敗，請稍後再試。', '關閉', { duration: 5000 });
      }
    });
  }

  private fetchPreview(couponCode: string | null): Observable<CartPreview> {
    return this.api.preview(this.auth.loggedIn() ? { couponCode } : { items: this.guest(), couponCode });
  }

  private applyPreview(preview: CartPreview): void {
    if (this.pendingWrites() > 0) {
      return; // 還有寫入在進行：等最後一個完成後的預覽
    }
    const { lines, totalQuantity, ...pricing } = preview;
    this.items.set(lines);
    this.pricing.set(pricing);
    if (!this.auth.loggedIn()) {
      // 已不存在的規格 (預覽不會列出) 從本機購物車移除
      const known = new Set(lines.map(line => line.variantId));
      const kept = this.guest().filter(line => known.has(line.variantId));
      if (kept.length < this.guest().length) {
        this.saveGuest(kept);
        this.snackBar.open('購物車中有商品已不存在，已為您移除。', '關閉', { duration: 5000 });
      }
    }
  }

  private onLogin(): void {
    const guest = this.guest();
    if (guest.length === 0) {
      this.requestPreview();
      return;
    }
    this.merging = firstValueFrom(this.api.merge(guest)).then(result => {
      this.saveGuest([]);
      const merged = result.mergedCount > 0 ? `已將登入前的 ${result.mergedCount} 項商品加入您的購物車。` : '';
      const message = [merged, ...result.notices].filter(Boolean).join(' ');
      if (message) {
        this.snackBar.open(message, '關閉', { duration: 8000 });
      }
    }).catch(() => {
      // 留在本機，下次登入再合併
      this.snackBar.open('無法合併登入前加入的商品，請稍後重新登入再試。', '關閉', { duration: 6000 });
    }).finally(() => {
      this.merging = null;
      this.requestPreview();
    });
  }

  private onLogout(): void {
    this.items.set([]);
    this.pricing.set(null);
    this.setCoupon(null);
  }

  private requestPreview(): void {
    this.queued.set(true);
    this.previews.next();
  }

  private refreshIfLoaded(): void {
    if (this.loaded()) {
      this.requestPreview();
    }
  }

  private saveGuest(lines: CartLineRequest[]): void {
    this.guest.set(lines);
    writeJson(localStorage, GUEST_KEY, lines.length > 0 ? lines : null);
  }

  private setCoupon(code: string | null): void {
    this.couponCode.set(code);
    writeJson(sessionStorage, COUPON_KEY, code);
  }
}

/** localStorage 的內容可能被改壞：只留下合法的列 (後端驗證：數量 1–999，最多 100 列)。 */
function sanitizeGuest(value: unknown): CartLineRequest[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((line): line is CartLineRequest => !!line && Number.isInteger(line.variantId) && line.variantId > 0
      && Number.isInteger(line.quantity) && line.quantity >= 1 && line.quantity <= 999)
    .slice(0, 100);
}

/** 與 HTTP 錯誤相同的形狀 (元件一律讀 err.error.message)。 */
function cartError(message: string): HttpErrorResponse {
  return new HttpErrorResponse({ status: 409, error: { message } });
}

function readJson<T>(storage: Storage, key: string): T | null {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) as T : null;
  } catch {
    return null; // 無痕模式、格式損毀：當作沒有
  }
}

function writeJson(storage: Storage, key: string, value: unknown): void {
  try {
    if (value === null) {
      storage.removeItem(key);
    } else {
      storage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // 儲存空間不可用：只保留在記憶體
  }
}
