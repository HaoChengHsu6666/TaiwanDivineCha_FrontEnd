import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { finalize } from 'rxjs';
import { OrderService } from '../core/services/order.service';
import {
  DELIVERY_METHOD_LABELS, ORDER_STATUS_LABELS, Order, PAYMENT_METHOD_LABELS
} from '../core/models/order.model';

/** 取消原因選項；選「其他」時可自行填寫 (選填，最多 200 字，與後端 CancelOrderRequest 一致)。 */
const CANCEL_REASONS = ['不想買了', '想修改訂單內容', '付款方式不方便', '其他'];
const OTHER_REASON = '其他';
export const CANCEL_REASON_MAX_LENGTH = 200;

/**
 * 我的訂單 /my-orders：狀態、付款期限、物流單號、取消原因，可展開明細。
 * 待付款訂單 (customerCancellable) 可自行取消：先在卡片內確認並選原因，再呼叫 POST /api/orders/{n}/cancel。
 * standalone + 路由惰性載入 (app-routing 的 loadComponent)，不放進初始 bundle (接近 1 MB 上限)；
 * 也刻意用原生 select / input，不引入新的 Material 模組。不要再加回 AppModule 的 declarations。
 */
@Component({
  selector: 'app-my-orders',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MatButtonModule, MatProgressSpinnerModule],
  templateUrl: './my-orders.component.html',
  styleUrls: ['./my-orders.component.scss']
})
export class MyOrdersComponent implements OnInit {
  orders: Order[] = [];
  loading = true;
  errorMessage = '';
  private expanded = new Set<string>();

  /** 正在確認取消的訂單 (同時只開一張)。 */
  confirmingNumber: string | null = null;
  /** 取消請求進行中的訂單 (停用按鈕，避免重複送出)。 */
  cancellingNumber: string | null = null;
  reasonChoice = CANCEL_REASONS[0];
  reasonOther = '';

  readonly cancelReasons = CANCEL_REASONS;
  readonly otherReason = OTHER_REASON;
  readonly reasonMaxLength = CANCEL_REASON_MAX_LENGTH;
  readonly statusLabels = ORDER_STATUS_LABELS;
  readonly deliveryLabels = DELIVERY_METHOD_LABELS;
  readonly paymentLabels = PAYMENT_METHOD_LABELS;

  constructor(private orderService: OrderService, private snackBar: MatSnackBar) { }

  ngOnInit(): void {
    this.loadOrders();
  }

  loadOrders(): void {
    this.orderService.getMyOrders().subscribe({
      next: (orders) => {
        this.orders = orders;
        this.loading = false;
        this.errorMessage = '';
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

  startCancel(orderNumber: string): void {
    this.confirmingNumber = orderNumber;
    this.reasonChoice = CANCEL_REASONS[0];
    this.reasonOther = '';
  }

  abortCancel(): void {
    if (!this.cancellingNumber) {
      this.confirmingNumber = null;
    }
  }

  confirmCancel(order: Order): void {
    if (this.cancellingNumber) {
      return;
    }
    const reason = this.reasonChoice === OTHER_REASON
      ? this.reasonOther.trim().slice(0, CANCEL_REASON_MAX_LENGTH) || OTHER_REASON
      : this.reasonChoice;

    this.cancellingNumber = order.orderNumber;
    this.orderService.cancelOrder(order.orderNumber, reason)
      .pipe(finalize(() => this.cancellingNumber = null))
      .subscribe({
        next: () => {
          this.confirmingNumber = null;
          this.snackBar.open(`訂單 ${order.orderNumber} 已取消`, '關閉', { duration: 4000 });
          this.loadOrders(); // 重新載入以顯示最新狀態與取消原因
        },
        error: (err: HttpErrorResponse) => {
          if (err.status === 401) {
            return; // AuthInterceptor 已登出並提示
          }
          this.confirmingNumber = null;
          // 409：狀態已變 (例如剛被確認付款或已取消)，顯示後端原因並重新載入
          this.snackBar.open(err.error?.message || '取消失敗，請稍後再試。', '關閉', { duration: 6000 });
          this.loadOrders();
        }
      });
  }
}
