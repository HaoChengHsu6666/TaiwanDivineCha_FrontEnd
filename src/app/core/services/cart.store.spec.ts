import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject } from 'rxjs';
import { CartStore } from './cart.store';
import { AuthService } from './auth.service';
import { CartItem } from '../models/cart-item.model';
import { CartPreview } from '../models/cart.model';

/**
 * CartStore 單元測試：真正的 CartService + HttpTestingController (同時驗證 API 契約：網址、方法、請求內容)，
 * AuthService 與 MatSnackBar 以替身取代。Karma 在自己的網域與暫存的 Chrome 設定檔執行，不會碰到開發站的 localStorage。
 */
describe('CartStore', () => {
  const GUEST_KEY = 'guestCart';
  const PREVIEW = { method: 'POST', url: '/api/cart/preview' };
  const DEBOUNCE_MS = 120;

  /** AuthService 替身：只提供 CartStore 用到的登入狀態與登入 / 登出事件。 */
  class FakeAuth {
    readonly loggedIn = signal(false);
    readonly events = new Subject<'login' | 'logout'>();
    readonly authEvents$ = this.events.asObservable();

    logIn(): void {
      this.loggedIn.set(true);
      this.events.next('login');
    }
  }

  let auth: FakeAuth;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.removeItem(GUEST_KEY);
    sessionStorage.removeItem('cartCoupon');
    auth = new FakeAuth();
    snackBar = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: auth },
        { provide: MatSnackBar, useValue: snackBar }
      ]
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify(); // 沒有預期之外或沒處理的請求
    localStorage.removeItem(GUEST_KEY);
    sessionStorage.removeItem('cartCoupon');
  });

  function guestLines(): unknown {
    return JSON.parse(localStorage.getItem(GUEST_KEY) ?? 'null');
  }

  function item(variantId: number, quantity: number, price = 325): CartItem {
    return {
      productId: 'Lishan_Green_Tea', productName: '梨山高山青', imageUrl: 'assets/products/Lishan_Green_Tea.jpg',
      category: 'CHIN_TEA', variantId, sku: `Lishan_Green_Tea-${variantId}`, variantType: 'LOOSE_LEAF',
      variantLabel: '150g (四兩)', price, stock: 10, quantity, subtotal: price * quantity, active: true
    };
  }

  function preview(lines: CartItem[]): CartPreview {
    const subtotal = lines.reduce((sum, line) => sum + line.subtotal, 0);
    return {
      lines, totalQuantity: lines.reduce((sum, line) => sum + line.quantity, 0), itemsSubtotal: subtotal,
      promotion: null, promotionDiscount: 0, promotionHint: null, coupon: null, couponDiscount: 0, couponError: null,
      shippingFee: 0, finalTotal: subtotal
    };
  }

  /** 訪客加入購物車失敗時的錯誤 (與 HTTP 錯誤同形狀，元件一律讀 err.error.message)。 */
  function addError(store: CartStore, variantId: number, quantity: number, stock: number): HttpErrorResponse | undefined {
    let error: HttpErrorResponse | undefined;
    store.add(variantId, quantity, stock).subscribe({ error: (err: HttpErrorResponse) => error = err });
    return error;
  }

  /** 已登入的會員：建立時會向伺服器取得購物車 (頁首徽章)。 */
  function memberStoreWith(lines: CartItem[]): CartStore {
    auth.loggedIn.set(true);
    const store = TestBed.inject(CartStore);
    tick(DEBOUNCE_MS);
    const req = http.expectOne(PREVIEW);
    expect(req.request.body).withContext('會員只送優惠碼，計價伺服器購物車').toEqual({ couponCode: null });
    req.flush(preview(lines));
    return store;
  }

  describe('guest cart', () => {
    it('keeps guest lines in localStorage and adds repeat adds of a variant to the same line', () => {
      const store = TestBed.inject(CartStore);

      store.add(11, 2, 5).subscribe();
      store.add(11, 1, 5).subscribe();
      store.add(12, 1, 3).subscribe();

      expect(guestLines()).toEqual([{ variantId: 11, quantity: 3 }, { variantId: 12, quantity: 1 }]);
      expect(store.totalCount()).withContext('頁首徽章').toBe(4);
      // 購物車頁還沒載入過：不呼叫 API (afterEach 的 http.verify())
    });

    it('caps quantities at the stock shown on the page and leaves the cart unchanged', () => {
      const store = TestBed.inject(CartStore);
      store.add(11, 4, 5).subscribe();

      const overStock = addError(store, 11, 2, 5);
      expect(overStock?.status).toBe(409);
      expect(overStock?.error.message).toBe('購物車內已有 4 件，庫存只剩 5 件。');
      expect(addError(store, 12, 6, 5)?.error.message).toBe('庫存只剩 5 件。');
      expect(addError(store, 13, 1, 0)?.error.message).toBe('此規格已售完。');

      expect(guestLines()).toEqual([{ variantId: 11, quantity: 4 }]);
      expect(store.totalCount()).toBe(4);
    });

    it('restores the guest cart after a reload, dropping lines the backend would reject', () => {
      localStorage.setItem(GUEST_KEY, JSON.stringify([
        { variantId: 11, quantity: 2 }, { variantId: 0, quantity: 1 }, { variantId: 12, quantity: 1000 },
        { variantId: 13, quantity: 1.5 }, 'x', null, { variantId: 14, quantity: 1 }
      ]));

      expect(TestBed.inject(CartStore).totalCount()).toBe(3);
    });
  });

  describe('member optimistic updates', () => {
    it('changes the quantity at once, then rolls back and shows the backend message when it is rejected (409)', fakeAsync(() => {
      const store = memberStoreWith([item(11, 1)]);
      expect(store.syncing()).toBeFalse();

      store.setQuantity(11, 3);

      // 樂觀更新：畫面先變，背景同步中
      expect(store.items()[0]).toEqual(jasmine.objectContaining({ quantity: 3, subtotal: 975 }));
      expect(store.totalCount()).toBe(3);
      expect(store.syncing()).toBeTrue();
      const put = http.expectOne({ method: 'PUT', url: '/api/cart/items' });
      expect(put.request.body).toEqual({ variantId: 11, quantity: 3 });

      put.flush({ message: '「梨山高山青（150g (四兩)）」庫存不足，目前只剩 2 件。' }, { status: 409, statusText: 'Conflict' });

      // 還原成原本的列，顯示後端的中文訊息
      expect(store.items()[0]).toEqual(jasmine.objectContaining({ quantity: 1, subtotal: 325 }));
      expect(store.totalCount()).toBe(1);
      expect(snackBar.open).toHaveBeenCalledOnceWith(
        '「梨山高山青（150g (四兩)）」庫存不足，目前只剩 2 件。', '關閉', jasmine.objectContaining({ duration: 5000 }));

      // 寫入結束後重新預覽：以伺服器的明細與金額為準
      tick(DEBOUNCE_MS);
      http.expectOne(PREVIEW).flush(preview([item(11, 1)]));
      expect(store.syncing()).toBeFalse();
    }));

    it('ignores a preview that lands while a write is pending, then re-prices from the server', fakeAsync(() => {
      const store = memberStoreWith([item(11, 1)]);

      store.setQuantity(11, 2);
      store.refresh(); // 例如另一個元件要求重新整理：寫入還沒完成
      tick(DEBOUNCE_MS);
      http.expectOne(PREVIEW).flush(preview([item(11, 1)])); // 寫入前的舊資料

      expect(store.items()[0].quantity).withContext('不被舊的預覽蓋掉').toBe(2);

      http.expectOne({ method: 'PUT', url: '/api/cart/items' }).flush(null);
      tick(DEBOUNCE_MS);
      http.expectOne(PREVIEW).flush(preview([item(11, 2)]));

      expect(store.items()[0].quantity).toBe(2);
      expect(store.pricing()?.finalTotal).toBe(650);
      expect(store.syncing()).toBeFalse();
      expect(snackBar.open).not.toHaveBeenCalled();
    }));
  });

  describe('login merge', () => {
    it('merges the guest cart on login, clears localStorage and prices the member cart afterwards', fakeAsync(() => {
      localStorage.setItem(GUEST_KEY, JSON.stringify([{ variantId: 11, quantity: 2 }, { variantId: 12, quantity: 1 }]));
      const store = TestBed.inject(CartStore);
      expect(store.totalCount()).toBe(3);

      auth.logIn();
      store.refresh(); // 例如登入後立刻打開購物車頁：要等合併完成才預覽
      tick(500);
      http.expectNone(PREVIEW);

      const merge = http.expectOne({ method: 'POST', url: '/api/cart/merge' });
      expect(merge.request.body).toEqual({ items: [{ variantId: 11, quantity: 2 }, { variantId: 12, quantity: 1 }] });
      merge.flush({
        cart: { cartId: 1, userId: 1, cartItems: [], totalAmount: 0 },
        mergedCount: 2,
        notices: ['「梨山高山青（150g (四兩)）」庫存不足，已調整為 1 件。']
      });
      tick(DEBOUNCE_MS);

      expect(localStorage.getItem(GUEST_KEY)).toBeNull();
      expect(snackBar.open).toHaveBeenCalledOnceWith(
        '已將登入前的 2 項商品加入您的購物車。 「梨山高山青（150g (四兩)）」庫存不足，已調整為 1 件。',
        '關閉', jasmine.objectContaining({ duration: 8000 }));
      const req = http.expectOne(PREVIEW); // 合併後與 refresh() 的兩次要求被 debounce 合成一次
      expect(req.request.body).withContext('會員：不再送本機品項').toEqual({ couponCode: null });
      req.flush(preview([item(11, 2), item(12, 1)]));
      expect(store.totalCount()).toBe(3);
    }));

    it('keeps the guest cart when the merge fails, so the next login can retry', fakeAsync(() => {
      localStorage.setItem(GUEST_KEY, JSON.stringify([{ variantId: 11, quantity: 2 }]));
      TestBed.inject(CartStore);

      auth.logIn();
      http.expectOne({ method: 'POST', url: '/api/cart/merge' })
        .flush({ message: '系統忙碌中' }, { status: 503, statusText: 'Service Unavailable' });
      tick(DEBOUNCE_MS);

      expect(guestLines()).toEqual([{ variantId: 11, quantity: 2 }]);
      expect(snackBar.open).toHaveBeenCalledOnceWith(
        '無法合併登入前加入的商品，請稍後重新登入再試。', '關閉', jasmine.objectContaining({ duration: 6000 }));
      http.expectOne(PREVIEW).flush(preview([]));
    }));
  });
});
