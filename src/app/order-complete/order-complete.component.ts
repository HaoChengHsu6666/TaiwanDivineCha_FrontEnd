import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ActivatedRoute } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { OrderService } from '../core/services/order.service';
import { PaymentService } from '../core/services/payment.service';
import {
  DELIVERY_METHOD_LABELS, ORDER_STATUS_LABELS, Order, PAYMENT_METHOD_LABELS, needsOnlinePayment
} from '../core/models/order.model';
import { PICKUP_PAYMENT_DAYS, SHOP_ATM_ACCOUNT } from '../core/constants/shop-payment';

/** 訂單完成頁 /order-complete/:orderNumber：顯示訂單內容與付款說明 (重新整理也能從後端重新載入)。 */
@Component({
  selector: 'app-order-complete',
  standalone: true, // 惰性載入 (loadComponent)
  imports: [CommonModule, RouterModule, MatButtonModule, MatProgressSpinnerModule],
  templateUrl: './order-complete.component.html',
  styleUrls: ['./order-complete.component.scss']
})
export class OrderCompleteComponent implements OnInit {
  order?: Order;
  loading = true;
  errorMessage = '';
  paying = false;
  payError = '';
  readonly needsOnlinePayment = needsOnlinePayment;

  readonly deliveryLabels = DELIVERY_METHOD_LABELS;
  readonly paymentLabels = PAYMENT_METHOD_LABELS;
  readonly statusLabels = ORDER_STATUS_LABELS;
  readonly atm = SHOP_ATM_ACCOUNT;
  readonly pickupPaymentDays = PICKUP_PAYMENT_DAYS;

  constructor(private route: ActivatedRoute, private orderService: OrderService,
              private paymentService: PaymentService) { }

  ngOnInit(): void {
    this.load();
  }

  /** 信用卡待付款：重新取得綠界付款表單並前往 (每次都是新的一筆交易)。 */
  pay(): void {
    if (!this.order || this.paying) {
      return;
    }
    this.paying = true;
    this.payError = '';
    this.paymentService.startCheckout(this.order.orderNumber).subscribe({
      next: form => this.paymentService.redirectToGateway(form),
      error: (err: HttpErrorResponse) => {
        this.paying = false;
        this.payError = err.error?.message || '無法前往付款，請稍後再試。';
        this.load(); // 例如已付款 (409) → 顯示最新狀態
      }
    });
  }

  /** 從付款頁回來時，付款通知可能稍晚才到：讓顧客重新讀取狀態。 */
  load(): void {
    const orderNumber = this.route.snapshot.paramMap.get('orderNumber') ?? '';
    this.orderService.getOrder(orderNumber).subscribe({
      next: (order) => {
        this.order = order;
        this.loading = false;
      },
      error: (err: HttpErrorResponse) => {
        this.loading = false;
        this.errorMessage = err.error?.message || '無法載入訂單，請稍後再試。';
      }
    });
  }
}
