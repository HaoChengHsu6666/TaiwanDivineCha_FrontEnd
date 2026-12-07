import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AdminProductRequest, AdminProductSearch, AdminVariantRequest, InventoryMovement, Product, ProductVariant,
  TeaProfileRequest
} from '../models/product.model';
import { PageResponse } from '../models/order.model';

/** 後台商品與規格管理 API (/api/admin/products、/api/admin/variants，後端只允許 ADMIN)。沒有刪除，用下架代替。 */
@Injectable({
  providedIn: 'root'
})
export class AdminProductService {
  private apiUrl = `${environment.apiUrl}/admin/products`;
  private variantUrl = `${environment.apiUrl}/admin/variants`;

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

  /** 新增商品與它的規格 (至少一個)；代碼或料號重複回 409。 */
  create(request: AdminProductRequest): Observable<Product> {
    return this.http.post<Product>(this.apiUrl, request);
  }

  /** 只改商品本身 (不改代碼與規格)。 */
  update(id: string, request: AdminProductRequest): Observable<Product> {
    return this.http.put<Product>(`${this.apiUrl}/${encodeURIComponent(id)}`, request);
  }

  /**
   * 上傳商品圖片 (multipart 欄位 file) → { url: '/uploads/products/<uuid>.<ext>' }。
   * 不要手動設定 Content-Type，讓瀏覽器帶上 multipart boundary。後端錯誤：400 (格式) / 413 (太大)。
   */
  uploadImage(file: File): Observable<{ url: string }> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.http.post<{ url: string }>(`${this.apiUrl}/images`, form);
  }

  setActive(id: string, active: boolean): Observable<Product> {
    return this.http.put<Product>(`${this.apiUrl}/${encodeURIComponent(id)}/active`, { active });
  }

  /** 茶品屬性與沖泡建議 (整組取代，null = 清除)；不動商品其他欄位。 */
  updateTeaProfile(productId: string, request: TeaProfileRequest): Observable<Product> {
    return this.http.put<Product>(`${this.apiUrl}/${encodeURIComponent(productId)}/tea-profile`, request);
  }

  // ---- 規格 (SKU) 與庫存：/api/admin/products/{id}/variants、/api/admin/variants/** ----

  /** 為商品新增規格；料號重複回 409。 */
  addVariant(productId: string, request: AdminVariantRequest): Observable<ProductVariant> {
    return this.http.post<ProductVariant>(`${this.apiUrl}/${encodeURIComponent(productId)}/variants`, request);
  }

  /** 修改規格 (不改料號與庫存)；request.version 需為讀取時的版本，期間被別人改過回 409。 */
  updateVariant(variantId: number, request: AdminVariantRequest): Observable<ProductVariant> {
    return this.http.put<ProductVariant>(`${this.variantUrl}/${variantId}`, request);
  }

  setVariantActive(variantId: number, active: boolean): Observable<ProductVariant> {
    return this.http.put<ProductVariant>(`${this.variantUrl}/${variantId}/active`, { active });
  }

  /** 以增減量調整規格庫存 (入庫為正、盤損為負，記入庫存帳)；調整後小於 0 回 409。 */
  adjustVariantStock(variantId: number, delta: number, note?: string): Observable<ProductVariant> {
    return this.http.post<ProductVariant>(`${this.variantUrl}/${variantId}/stock`, { delta, note: note || null });
  }

  /** 庫存異動紀錄，新的在前。 */
  movements(variantId: number, page = 0, size = 20): Observable<PageResponse<InventoryMovement>> {
    const params = new HttpParams().set('page', page).set('size', size);
    return this.http.get<PageResponse<InventoryMovement>>(`${this.variantUrl}/${variantId}/movements`, { params });
  }

  /** 低庫存提醒：上架規格中庫存小於或等於門檻者 (附商品名稱)。 */
  lowStock(): Observable<ProductVariant[]> {
    return this.http.get<ProductVariant[]>(`${this.variantUrl}/low-stock`);
  }
}
