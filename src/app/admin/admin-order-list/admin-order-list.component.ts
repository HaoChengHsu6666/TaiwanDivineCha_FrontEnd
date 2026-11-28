import { Component, OnInit } from '@angular/core';
import { NonNullableFormBuilder } from '@angular/forms';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AdminOrderService } from '../../core/services/admin-order.service';
import {
  AdminOrderSummary, DELIVERY_METHOD_LABELS, DeliveryMethod, ORDER_STATUS_LABELS, OrderStatus,
  PAYMENT_METHOD_LABELS, PageResponse
} from '../../core/models/order.model';

const DEFAULT_PAGE_SIZE = 20;

/**
 * 後台訂單列表 /admin/orders。篩選條件與頁碼放在網址查詢參數，
 * 從詳情頁返回時會保留原本的篩選結果，也方便分享連結。
 */
@Component({
  selector: 'app-admin-order-list',
  templateUrl: './admin-order-list.component.html',
  styleUrls: ['./admin-order-list.component.scss']
})
export class AdminOrderListComponent implements OnInit {
  result?: PageResponse<AdminOrderSummary>;
  loading = false;
  errorMessage = '';

  readonly statusLabels = ORDER_STATUS_LABELS;
  readonly deliveryLabels = DELIVERY_METHOD_LABELS;
  readonly paymentLabels = PAYMENT_METHOD_LABELS;
  readonly statusOptions = Object.keys(ORDER_STATUS_LABELS) as OrderStatus[];
  readonly deliveryOptions = Object.keys(DELIVERY_METHOD_LABELS) as DeliveryMethod[];

  readonly filterForm = this.fb.group({
    status: '',
    deliveryMethod: '',
    q: '',
    from: '',
    to: '',
  });

  private page = 0;
  private size = DEFAULT_PAGE_SIZE;

  constructor(
    private fb: NonNullableFormBuilder,
    private adminOrderService: AdminOrderService,
    private route: ActivatedRoute,
    private router: Router
  ) { }

  ngOnInit(): void {
    this.route.queryParamMap.subscribe(params => {
      this.filterForm.setValue({
        status: params.get('status') ?? '',
        deliveryMethod: params.get('deliveryMethod') ?? '',
        q: params.get('q') ?? '',
        from: params.get('from') ?? '',
        to: params.get('to') ?? '',
      });
      this.page = Math.max(Number(params.get('page')) || 0, 0);
      this.size = Number(params.get('size')) || DEFAULT_PAGE_SIZE;
      this.load();
    });
  }

  search(): void {
    this.navigate({ ...this.filterParams(), page: null });
  }

  clear(): void {
    this.filterForm.reset();
    this.navigate({ status: null, deliveryMethod: null, q: null, from: null, to: null, page: null });
  }

  goToPage(page: number): void {
    this.navigate({ ...this.filterParams(), page: page > 0 ? page : null });
  }

  /** 待付款的 ATM 訂單超過付款期限 (排程每小時取消一次，期間內會顯示「已逾期」)。 */
  isOverdue(order: AdminOrderSummary): boolean {
    return !!order.paymentDeadline && new Date(order.paymentDeadline).getTime() < Date.now();
  }

  private load(): void {
    this.loading = true;
    this.errorMessage = '';
    const filters = this.filterForm.getRawValue();
    this.adminOrderService.search({
      status: filters.status as OrderStatus | '',
      deliveryMethod: filters.deliveryMethod as DeliveryMethod | '',
      q: filters.q.trim(),
      from: filters.from,
      to: filters.to,
      page: this.page,
      size: this.size,
    }).subscribe({
      next: (result) => {
        this.result = result;
        this.loading = false;
      },
      error: (err: HttpErrorResponse) => {
        this.loading = false;
        this.errorMessage = err.error?.message || '無法載入訂單列表，請稍後再試。';
      }
    });
  }

  /** 空白條件不放進網址。 */
  private filterParams(): Params {
    const params: Params = {};
    Object.entries(this.filterForm.getRawValue()).forEach(([key, value]) => {
      params[key] = value.trim() || null;
    });
    return params;
  }

  /** 網址不變時 (例如再按一次搜尋) 路由不會觸發，直接重新載入。 */
  private navigate(queryParams: Params): void {
    const target = this.router.createUrlTree([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge' });
    if (this.router.serializeUrl(target) === this.router.url) {
      this.load();
    } else {
      this.router.navigateByUrl(target);
    }
  }
}
