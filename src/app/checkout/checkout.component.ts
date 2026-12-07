import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { AssetUrlPipe } from '../shared/asset-url.pipe';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { HttpErrorResponse } from '@angular/common/http';
import { finalize } from 'rxjs';
import { OrderService } from '../core/services/order.service';
import { CartStore } from '../core/services/cart.store';
import { CartSummaryComponent } from '../shared/cart-summary/cart-summary.component';
import { UserService } from '../core/services/user.service';
import { PaymentService } from '../core/services/payment.service';
import {
  CreateOrderRequest, DELIVERY_METHOD_LABELS, DeliveryMethod, PAYMENT_METHOD_LABELS, PaymentMethod, PickupStore
} from '../core/models/order.model';
import {
  ATM_LAST5_PATTERN, DELIVERY_ADDRESS_MAX_LENGTH, MOBILE_PATTERN, ORDER_NOTES_MAX_LENGTH,
  RECIPIENT_EMAIL_MAX_LENGTH, RECIPIENT_NAME_MAX_LENGTH
} from '../core/validators/order-rules';
import { PICKUP_PAYMENT_DAYS, SHOP_ATM_ACCOUNT } from '../core/constants/shop-payment';

/**
 * 結帳頁。寄貨方式決定要填的欄位與付款方式：
 * - 宅配到府 → 宅配地址 + ATM 轉帳 (填轉出帳號後五碼) 或信用卡 (後端開啟金流時；下單後整頁導向綠界付款頁，
 *   卡號只在綠界輸入，本站不經手)
 * - 超商取貨 → 取貨門市 + 取貨付款
 * 用不到的欄位會 disable，因此不影響表單是否有效。商品與金額由後端從購物車計算。
 */
@Component({
  selector: 'app-checkout',
  standalone: true, // 惰性載入 (loadComponent)：結帳頁與它的表單元件不進初始 bundle
  imports: [CommonModule, ReactiveFormsModule, RouterModule, MatButtonModule, MatFormFieldModule, MatInputModule,
    MatSelectModule, AssetUrlPipe, CartSummaryComponent],
  templateUrl: './checkout.component.html',
  styleUrls: ['./checkout.component.scss']
})
export class CheckoutComponent implements OnInit {
  /** 購物車與伺服器計價 (含促銷與優惠碼) 都在 CartStore；送出時帶上已套用的優惠碼。 */
  readonly store = inject(CartStore);
  submitting = false;
  /** 訂單已成立、正在前往付款頁 (整頁導向前不可再送出；finalize 會把 submitting 設回 false，所以另用旗標)。 */
  redirecting = false;
  /** 後端是否開啟信用卡 (綠界)；mock 時提示為模擬付款。 */
  creditCardEnabled = false;
  paymentMode: string | null = null;

  readonly deliveryLabels = DELIVERY_METHOD_LABELS;
  readonly atm = SHOP_ATM_ACCOUNT;
  readonly pickupPaymentDays = PICKUP_PAYMENT_DAYS;
  readonly limits = {
    name: RECIPIENT_NAME_MAX_LENGTH,
    email: RECIPIENT_EMAIL_MAX_LENGTH,
    address: DELIVERY_ADDRESS_MAX_LENGTH,
    notes: ORDER_NOTES_MAX_LENGTH,
  };

  readonly checkoutForm = this.fb.group({
    deliveryMethod: this.fb.control<DeliveryMethod>('HOME_DELIVERY', Validators.required),
    homePayment: this.fb.control<'ATM_TRANSFER' | 'CREDIT_CARD'>('ATM_TRANSFER'),
    recipient: this.fb.group({
      name: ['', [Validators.required, Validators.maxLength(RECIPIENT_NAME_MAX_LENGTH)]],
      email: ['', [Validators.required, Validators.email, Validators.maxLength(RECIPIENT_EMAIL_MAX_LENGTH)]],
      phone: ['', [Validators.required, Validators.pattern(MOBILE_PATTERN)]],
    }),
    deliveryAddress: ['', [Validators.required, Validators.maxLength(DELIVERY_ADDRESS_MAX_LENGTH)]],
    pickupStore: this.fb.control<PickupStore | null>(null, Validators.required),
    atmAccountLast5: ['', [Validators.required, Validators.pattern(ATM_LAST5_PATTERN)]],
    notes: ['', Validators.maxLength(ORDER_NOTES_MAX_LENGTH)],
  });

  constructor(
    private fb: NonNullableFormBuilder,
    private orderService: OrderService,
    private userService: UserService,
    private paymentService: PaymentService,
    private dialog: MatDialog,
    private snackBar: MatSnackBar,
    private router: Router
  ) { }

  ngOnInit(): void {
    this.applyDeliveryMethod(this.deliveryMethod);
    this.checkoutForm.controls.deliveryMethod.valueChanges.subscribe(method => this.applyDeliveryMethod(method));
    this.checkoutForm.controls.homePayment.valueChanges.subscribe(() => this.applyDeliveryMethod(this.deliveryMethod));
    this.paymentService.config().subscribe(config => {
      this.creditCardEnabled = config.creditCardEnabled;
      this.paymentMode = config.mode;
    });
    this.store.refresh();
    this.prefillRecipient();
  }

  get deliveryMethod(): DeliveryMethod {
    return this.checkoutForm.controls.deliveryMethod.value;
  }

  get isHomeDelivery(): boolean {
    return this.deliveryMethod === 'HOME_DELIVERY';
  }

  /** 超商取貨 → 取貨付款；宅配 → ATM 或信用卡 (後端開啟金流時才可選)。 */
  get paymentMethod(): PaymentMethod {
    if (!this.isHomeDelivery) {
      return 'PAY_AT_PICKUP';
    }
    return this.creditCardEnabled && this.checkoutForm.controls.homePayment.value === 'CREDIT_CARD'
      ? 'CREDIT_CARD' : 'ATM_TRANSFER';
  }

  get paymentLabel(): string {
    return PAYMENT_METHOD_LABELS[this.paymentMethod];
  }

  get hasItems(): boolean {
    return this.store.items().length > 0;
  }

  /** 已下架的商品名稱；有值時不能送出訂單 (需回購物車移除)，後端也會回 409。 */
  get delistedNames(): string {
    return this.store.items()
      .filter(item => !item.active)
      .map(item => `「${item.productName}」`)
      .join('、');
  }

  get recipient() {
    return this.checkoutForm.controls.recipient.controls;
  }

  get controls() {
    return this.checkoutForm.controls;
  }


  /** 以會員資料預先帶入收件人 (只填空白欄位，不覆蓋使用者已輸入的內容)。 */
  private prefillRecipient(): void {
    this.userService.getUserProfile().subscribe({
      next: (profile) => {
        const { name, email, phone } = this.recipient;
        if (!name.value && profile.name) { name.setValue(profile.name); }
        if (!email.value && profile.email) { email.setValue(profile.email); }
        if (!phone.value && profile.mobile) { phone.setValue(profile.mobile); }
      },
      error: () => { /* 帶不到資料就讓使用者自行填寫 */ }
    });
  }

  /** 只啟用該寄貨方式需要的欄位；disabled 的欄位不參與驗證，也不會送出。 */
  private applyDeliveryMethod(method: DeliveryMethod): void {
    const { deliveryAddress, atmAccountLast5, pickupStore } = this.checkoutForm.controls;
    const home = method === 'HOME_DELIVERY';
    home ? deliveryAddress.enable() : deliveryAddress.disable();
    const atmNeeded = home && this.paymentMethod === 'ATM_TRANSFER';
    atmNeeded ? atmAccountLast5.enable({ emitEvent: false }) : atmAccountLast5.disable({ emitEvent: false });
    home ? pickupStore.disable() : pickupStore.enable();
  }

  /** 門市選擇視窗在需要時才載入 (不放進初始 bundle)。 */
  openStoreSelection(): void {
    import('../store-selection-modal.component').then(({ StoreSelectionModalComponent }) => {
      const dialogRef = this.dialog.open(StoreSelectionModalComponent, {
        width: '640px',
        maxWidth: '95vw',
        disableClose: true, // 防止點擊外部關閉
        data: { selected: this.checkoutForm.controls.pickupStore.value } // 再次選擇時停在同一縣市 / 行政區
      });

      dialogRef.afterClosed().subscribe((store?: PickupStore) => {
        const control = this.checkoutForm.controls.pickupStore;
        if (store) {
          control.setValue(store);
        }
        control.markAsTouched();
      });
    }).catch(() => {
      this.snackBar.open('無法開啟門市選擇，請重新整理頁面後再試。', '關閉', { duration: 4000 });
    });
  }

  submitOrder(): void {
    if (this.submitting || this.redirecting) {
      return;
    }
    if (!this.hasItems) {
      this.snackBar.open('購物車是空的，請先加入商品。', '關閉', { duration: 4000 });
      return;
    }
    if (this.delistedNames) {
      this.snackBar.open(`${this.delistedNames}已下架，請回購物車移除後再結帳。`, '回購物車', { duration: 8000 })
        .onAction().subscribe(() => this.router.navigate(['/cart']));
      return;
    }
    if (this.store.syncing()) {
      this.snackBar.open('金額計算中，請稍候再送出。', '關閉', { duration: 3000 });
      return;
    }
    const couponError = this.store.couponCode() ? this.store.pricing()?.couponError : null;
    if (couponError) {
      this.snackBar.open(`優惠碼無法使用：${couponError} 請移除優惠碼或調整購物車後再結帳。`, '關閉', { duration: 8000 });
      return;
    }
    if (this.checkoutForm.invalid) {
      this.checkoutForm.markAllAsTouched();
      this.snackBar.open('請檢查標示紅色的欄位。', '關閉', { duration: 4000 });
      return;
    }

    this.submitting = true;
    this.orderService.createOrder(this.buildRequest())
      .pipe(finalize(() => this.submitting = false))
      .subscribe({
        next: (order) => {
          this.store.orderPlaced(); // 伺服器購物車已清空、優惠碼已使用
          order.paymentMethod === 'CREDIT_CARD'
            ? this.payOnline(order.orderNumber)
            : this.router.navigate(['/order-complete', order.orderNumber]);
        },
        error: (err: HttpErrorResponse) => this.handleSubmitError(err)
      });
  }

  private buildRequest(): CreateOrderRequest {
    const value = this.checkoutForm.getRawValue();
    const request: CreateOrderRequest = {
      deliveryMethod: value.deliveryMethod,
      paymentMethod: this.paymentMethod,
      recipientName: value.recipient.name.trim(),
      recipientEmail: value.recipient.email.trim(),
      recipientPhone: value.recipient.phone.trim(),
      notes: value.notes.trim() || null,
      couponCode: this.store.couponCode(),
    };
    if (this.isHomeDelivery) {
      request.deliveryAddress = value.deliveryAddress.trim();
      if (request.paymentMethod === 'ATM_TRANSFER') {
        request.atmAccountLast5 = value.atmAccountLast5;
      }
    } else if (value.pickupStore) {
      // 只送連鎖 + 店號；後端依門市目錄驗證並帶入名稱與地址
      request.pickupStoreChain = value.pickupStore.chain;
      request.pickupStoreId = value.pickupStore.storeId;
    }
    return request;
  }

  /** 訂單已成立 → 取得綠界付款表單並整頁導向；失敗時到訂單頁 (可在那裡重新「前往付款」)。 */
  private payOnline(orderNumber: string): void {
    this.redirecting = true;
    this.paymentService.startCheckout(orderNumber).subscribe({
      next: form => this.paymentService.redirectToGateway(form),
      error: (err: HttpErrorResponse) => {
        this.redirecting = false;
        this.snackBar.open(`訂單已成立，但無法前往付款：${err.error?.message ?? ''}請在訂單頁重新付款。`, '關閉',
          { duration: 8000 });
        this.router.navigate(['/order-complete', orderNumber]);
      }
    });
  }

  private handleSubmitError(err: HttpErrorResponse): void {
    if (err.status === 401) {
      return; // AuthInterceptor 已登出並提示「登入已逾時」
    }
    const message = err.error?.message || '訂單送出失敗，請稍後再試。';
    if (err.error?.retryable) {
      // 很多人同時結帳造成的暫時衝突：訂單沒有成立、購物車不變，直接再送一次即可
      this.snackBar.open(message, '關閉', { duration: 6000 });
      return;
    }
    if (err.status === 409) {
      // 庫存不足：購物車保持原樣，引導回購物車調整數量
      this.snackBar.open(message, '回購物車', { duration: 8000 })
        .onAction().subscribe(() => this.router.navigate(['/cart']));
      this.store.refresh();
      return;
    }
    // 例如優惠碼已過期 / 用完 (400)，或購物車已在別的分頁送出而變空：重新計價讓畫面顯示原因
    this.snackBar.open(message, '關閉', { duration: 6000 });
    this.store.refresh();
  }
}
