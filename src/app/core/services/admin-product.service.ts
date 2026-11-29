import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AdminProductRequest, AdminProductSearch, Product } from '../models/product.model';

/** 後台商品管理 API (/api/admin/products，後端只允許 ADMIN)。沒有刪除，用下架代替。 */
@Injectable({
  providedIn: 'root'
})
export class AdminProductService {
  private apiUrl = `${environment.apiUrl}/admin/products`;

  constructor(private http: HttpClient) { }

  search(criteria: AdminProductSearch): Observable<Product[]> {
    let params = new HttpParams();
    Object.entries(criteria).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        params = params.set(key, String(value));
      }
    });
    return this.http.get<Product[]>(this.apiUrl, { params });
  }

  get(id: string): Observable<Product> {
    return this.http.get<Product>(`${this.apiUrl}/${encodeURIComponent(id)}`);
  }

  /** 代碼重複回 409。 */
  create(request: AdminProductRequest): Observable<Product> {
    return this.http.post<Product>(this.apiUrl, request);
  }

  /** 不會改變代碼與庫存。 */
  update(id: string, request: AdminProductRequest): Observable<Product> {
    return this.http.put<Product>(`${this.apiUrl}/${encodeURIComponent(id)}`, request);
  }

  /** 以增減量調整庫存 (入庫為正、盤損為負)；調整後小於 0 回 409。 */
  adjustStock(id: string, delta: number): Observable<Product> {
    return this.http.post<Product>(`${this.apiUrl}/${encodeURIComponent(id)}/stock`, { delta });
  }

  setActive(id: string, active: boolean): Observable<Product> {
    return this.http.put<Product>(`${this.apiUrl}/${encodeURIComponent(id)}/active`, { active });
  }
}
