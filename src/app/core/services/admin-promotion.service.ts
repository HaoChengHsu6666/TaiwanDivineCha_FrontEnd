import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AdminCoupon, AdminCouponRequest, AdminPromotion, AdminPromotionRequest
} from '../models/promotion.model';

/** 後台自動促銷 (/api/admin/promotions) 與優惠碼 (/api/admin/coupons)，僅 ADMIN。只有後台使用 (惰性載入)。 */
@Injectable({ providedIn: 'root' })
export class AdminPromotionService {
  private readonly promotionUrl = `${environment.apiUrl}/admin/promotions`;
  private readonly couponUrl = `${environment.apiUrl}/admin/coupons`;

  constructor(private http: HttpClient) { }

  listPromotions(): Observable<AdminPromotion[]> {
    return this.http.get<AdminPromotion[]>(this.promotionUrl);
  }

  createPromotion(request: AdminPromotionRequest): Observable<AdminPromotion> {
    return this.http.post<AdminPromotion>(this.promotionUrl, request);
  }

  updatePromotion(id: number, request: AdminPromotionRequest): Observable<AdminPromotion> {
    return this.http.put<AdminPromotion>(`${this.promotionUrl}/${id}`, request);
  }

  setPromotionActive(id: number, active: boolean): Observable<AdminPromotion> {
    return this.http.patch<AdminPromotion>(`${this.promotionUrl}/${id}/active`, { active });
  }

  listCoupons(): Observable<AdminCoupon[]> {
    return this.http.get<AdminCoupon[]>(this.couponUrl);
  }

  /** 代碼重複 → 409 (後端訊息可直接顯示)。 */
  createCoupon(request: AdminCouponRequest): Observable<AdminCoupon> {
    return this.http.post<AdminCoupon>(this.couponUrl, request);
  }

  /** 不會改代碼、不會重設已使用次數。 */
  updateCoupon(id: number, request: AdminCouponRequest): Observable<AdminCoupon> {
    return this.http.put<AdminCoupon>(`${this.couponUrl}/${id}`, request);
  }

  setCouponActive(id: number, active: boolean): Observable<AdminCoupon> {
    return this.http.patch<AdminCoupon>(`${this.couponUrl}/${id}/active`, { active });
  }
}
