import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { Product } from '../models/product.model';

/**
 * 前台商品 (後端 GET /api/products，公開、只回傳上架商品)。
 * 商品資料以後端資料庫為準；後台「商品管理」修改後前台即時反映。
 */
@Injectable({
  providedIn: 'root'
})
export class ProductService {
  private apiUrl = `${environment.apiUrl}/products`;

  constructor(private http: HttpClient) { }

  getProducts(): Observable<Product[]> {
    return this.http.get<Product[]>(this.apiUrl);
  }

  /** 找不到或已下架時回傳 undefined (其他錯誤照常拋出)。 */
  getProductById(id: string): Observable<Product | undefined> {
    return this.http.get<Product>(`${this.apiUrl}/${encodeURIComponent(id)}`).pipe(
      catchError((err: HttpErrorResponse) => err.status === 404 ? of(undefined) : throwError(() => err))
    );
  }

  /** @param category 中文名稱 (綠茶) 或列舉名稱 (GREEN_TEA)，後端兩者皆接受。 */
  getProductsByCategory(category: string): Observable<Product[]> {
    return this.http.get<Product[]>(this.apiUrl, { params: new HttpParams().set('category', category) });
  }
}
