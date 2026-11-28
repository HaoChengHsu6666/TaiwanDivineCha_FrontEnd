import { Component, OnInit } from '@angular/core';
import { OrderService } from '../core/services/order.service';
import {
  DELIVERY_METHOD_LABELS, ORDER_STATUS_LABELS, Order, PAYMENT_METHOD_LABELS
} from '../core/models/order.model';

/** 我的訂單 /my-orders：狀態、付款期限、物流單號、取消原因，可展開明細。 */
@Component({
  selector: 'app-my-orders',
  templateUrl: './my-orders.component.html',
  styleUrls: ['./my-orders.component.scss']
})
export class MyOrdersComponent implements OnInit {
  orders: Order[] = [];
  loading = true;
  errorMessage = '';
  private expanded = new Set<string>();

  readonly statusLabels = ORDER_STATUS_LABELS;
  readonly deliveryLabels = DELIVERY_METHOD_LABELS;
  readonly paymentLabels = PAYMENT_METHOD_LABELS;

  constructor(private orderService: OrderService) { }

  ngOnInit(): void {
    this.orderService.getMyOrders().subscribe({
      next: (orders) => {
        this.orders = orders;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.errorMessage = '無法載入訂單，請稍後再試。';
      }
    });
  }

  toggle(orderNumber: string): void {
    if (this.expanded.has(orderNumber)) {
      this.expanded.delete(orderNumber);
    } else {
      this.expanded.add(orderNumber);
    }
  }

  isExpanded(orderNumber: string): boolean {
    return this.expanded.has(orderNumber);
  }
}
