import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AdminOrderDetail, AdminOrderSearch, AdminOrderSummary, OrderActionRequest, PageResponse
} from '../models/order.model';

/** 後台訂單管理 API (/api/admin/orders，後端只允許 ADMIN；一般會員會收到 403)。 */
@Injectable({
  providedIn: 'root'
})
export class AdminOrderService {
  private apiUrl = `${environment.apiUrl}/admin/orders`;

  constructor(private http: HttpClient) { }

  search(criteria: AdminOrderSearch): Observable<PageResponse<AdminOrderSummary>> {
    let params = new HttpParams();
    Object.entries(criteria).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        params = params.set(key, String(value));
      }
    });
    return this.http.get<PageResponse<AdminOrderSummary>>(this.apiUrl, { params });
  }

  getDetail(orderNumber: string): Observable<AdminOrderDetail> {
    return this.http.get<AdminOrderDetail>(`${this.apiUrl}/${encodeURIComponent(orderNumber)}`);
  }

  /** 模擬超商物流通知 (後端 mock 金流模式才有；到店 / 取貨 / 退回)。 */
  simulateLogistics(orderNumber: string, event: 'ARRIVED' | 'PICKED_UP' | 'RETURNED'): Observable<unknown> {
    return this.http.post(`${this.apiUrl}/${encodeURIComponent(orderNumber)}/logistics-simulations`, { event });
  }

  /** 執行狀態操作，回傳更新後的詳情。不允許的操作回 409 (例如別人剛改過狀態)。 */
  applyAction(orderNumber: string, request: OrderActionRequest): Observable<AdminOrderDetail> {
    return this.http.post<AdminOrderDetail>(`${this.apiUrl}/${encodeURIComponent(orderNumber)}/actions`, request);
  }
}
