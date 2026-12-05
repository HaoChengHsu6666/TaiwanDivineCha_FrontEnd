import { Component, OnInit } from '@angular/core';
import { Location } from '@angular/common';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { finalize } from 'rxjs';
import { AdminOrderService } from '../../core/services/admin-order.service';
import { PaymentService } from '../../core/services/payment.service';
import {
  AdminOrderDetail, DELIVERY_METHOD_LABELS, ORDER_ACTION_LABELS, ORDER_ACTOR_LABELS, ORDER_STATUS_LABELS,
  OrderAction, PAYMENT_METHOD_LABELS
} from '../../core/models/order.model';

/**
 * 後台訂單詳情 /admin/orders/:orderNumber：訂單內容、異動紀錄與狀態操作。
 * 只顯示後端 allowedActions 允許的按鈕；出貨需物流單號，取消需填原因 (顯示給顧客) 並再確認一次。
 */
@Component({
  selector: 'app-admin-order-detail',
  templateUrl: './admin-order-detail.component.html',
  styleUrls: ['./admin-order-detail.component.scss']
})
export class AdminOrderDetailComponent implements OnInit {
  detail?: AdminOrderDetail;
  loading = true;
  errorMessage = '';
  working = false;
  confirmingCancel = false;
  /** 後端為模擬金流模式時，已出貨的超商訂單可模擬物流通知。 */
  mockMode = false;
  readonly logisticsSimulations = [
    { event: 'ARRIVED', label: '模擬到店' },
    { event: 'PICKED_UP', label: '模擬取貨' },
    { event: 'RETURNED', label: '模擬退回' },
  ] as const;

  readonly statusLabels = ORDER_STATUS_LABELS;
  readonly deliveryLabels = DELIVERY_METHOD_LABELS;
  readonly paymentLabels = PAYMENT_METHOD_LABELS;
  readonly actionLabels = ORDER_ACTION_LABELS;
  readonly actorLabels = ORDER_ACTOR_LABELS;

  readonly actionForm = this.fb.group({
    trackingNumber: ['', Validators.maxLength(50)],
    note: ['', Validators.maxLength(200)],
  });

  private orderNumber = '';

  constructor(
    private fb: NonNullableFormBuilder,
    private adminOrderService: AdminOrderService,
    private route: ActivatedRoute,
    private router: Router,
    private location: Location,
    private snackBar: MatSnackBar,
    private paymentService: PaymentService
  ) { }

  ngOnInit(): void {
    this.orderNumber = this.route.snapshot.paramMap.get('orderNumber') ?? '';
    this.load();
    this.paymentService.config().subscribe(config => this.mockMode = config.mode === 'mock');
  }

  get canSimulateLogistics(): boolean {
    const order = this.detail?.order;
    return this.mockMode && order?.deliveryMethod === 'STORE_PICKUP' && order.status === 'SHIPPED';
  }

  simulateLogistics(event: 'ARRIVED' | 'PICKED_UP' | 'RETURNED', label: string): void {
    if (this.working) {
      return;
    }
    this.working = true;
    this.adminOrderService.simulateLogistics(this.orderNumber, event)
      .pipe(finalize(() => this.working = false))
      .subscribe({
        next: () => {
          this.snackBar.open(`已送出${label}通知`, '關閉', { duration: 3000 });
          this.load();
        },
        error: (err: HttpErrorResponse) => {
          this.snackBar.open(err.error?.message || '模擬失敗。', '關閉', { duration: 6000 });
          this.load();
        }
      });
  }

  can(action: OrderAction): boolean {
    return !!this.detail?.allowedActions.includes(action);
  }

  /** 從列表進來就返回列表 (保留篩選)，直接開啟網址則回到列表首頁。 */
  back(): void {
    if (window.history.length > 1) {
      this.location.back();
    } else {
      this.router.navigate(['/admin/orders']);
    }
  }

  run(action: OrderAction): void {
    if (this.working || this.actionForm.invalid) {
      return;
    }
    const trackingNumber = this.actionForm.controls.trackingNumber.value.trim();
    const note = this.actionForm.controls.note.value.trim();
    if (action === 'SHIP' && !trackingNumber) {
      this.snackBar.open('請填寫物流單號。', '關閉', { duration: 4000 });
      return;
    }
    if (action === 'CANCEL') {
      if (!note) {
        this.snackBar.open('請在備註欄填寫取消原因 (會顯示給顧客)。', '關閉', { duration: 4000 });
        return;
      }
      if (!this.confirmingCancel) {
        this.confirmingCancel = true; // 第一次按下先要求確認
        return;
      }
    }

    this.working = true;
    this.adminOrderService.applyAction(this.orderNumber, {
      action,
      trackingNumber: action === 'SHIP' ? trackingNumber : undefined,
      note: note || undefined,
    }).pipe(finalize(() => this.working = false))
      .subscribe({
        next: (detail) => {
          this.detail = detail;
          this.confirmingCancel = false;
          this.actionForm.reset();
          this.snackBar.open(`已${this.actionLabels[action]}`, '關閉', { duration: 3000 });
        },
        error: (err: HttpErrorResponse) => {
          this.snackBar.open(err.error?.message || '操作失敗，請稍後再試。', '關閉', { duration: 6000 });
          this.confirmingCancel = false;
          if (err.status === 409) {
            this.load(); // 狀態已被其他人或排程改變，重新載入最新狀態
          }
        }
      });
  }

  private load(): void {
    this.loading = true;
    this.adminOrderService.getDetail(this.orderNumber).subscribe({
      next: (detail) => {
        this.detail = detail;
        this.loading = false;
      },
      error: (err: HttpErrorResponse) => {
        this.loading = false;
        this.errorMessage = err.error?.message || '無法載入訂單，請稍後再試。';
      }
    });
  }
}
