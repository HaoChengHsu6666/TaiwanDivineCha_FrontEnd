import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { CreateOrderRequest, Order } from '../models/order.model';

@Injectable({
  providedIn: 'root'
})
export class OrderService {
  private apiUrl = `${environment.apiUrl}/orders`;

  constructor(private http: HttpClient) { }

  /** 以目前購物車建立訂單；成功後後端會清空購物車。錯誤時 error.error.message 為中文訊息。 */
  createOrder(request: CreateOrderRequest): Observable<Order> {
    return this.http.post<Order>(this.apiUrl, request);
  }

  /** 我的訂單 (新到舊，含明細)。 */
  getMyOrders(): Observable<Order[]> {
    return this.http.get<Order[]>(this.apiUrl);
  }

  /** 查詢自己的訂單 (別人的訂單回 404)。 */
  getOrder(orderNumber: string): Observable<Order> {
    return this.http.get<Order>(`${this.apiUrl}/${encodeURIComponent(orderNumber)}`);
  }
}
