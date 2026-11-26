import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { OrderService } from '../core/services/order.service';
import {
  DELIVERY_METHOD_LABELS, ORDER_STATUS_LABELS, Order, PAYMENT_METHOD_LABELS
} from '../core/models/order.model';
import { PICKUP_PAYMENT_DAYS, SHOP_ATM_ACCOUNT } from '../core/constants/shop-payment';

/** 訂單完成頁 /order-complete/:orderNumber：顯示訂單內容與付款說明 (重新整理也能從後端重新載入)。 */
@Component({
  selector: 'app-order-complete',
  templateUrl: './order-complete.component.html',
  styleUrls: ['./order-complete.component.scss']
})
export class OrderCompleteComponent implements OnInit {
  order?: Order;
  loading = true;
  errorMessage = '';

  readonly deliveryLabels = DELIVERY_METHOD_LABELS;
  readonly paymentLabels = PAYMENT_METHOD_LABELS;
  readonly statusLabels = ORDER_STATUS_LABELS;
  readonly atm = SHOP_ATM_ACCOUNT;
  readonly pickupPaymentDays = PICKUP_PAYMENT_DAYS;

  constructor(private route: ActivatedRoute, private orderService: OrderService) { }

  ngOnInit(): void {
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
