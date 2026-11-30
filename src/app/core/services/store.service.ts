import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { CityDistricts, ConvenienceStore, StoreChain, StoreSearch } from '../models/store.model';

/**
 * 超商門市查詢 (後端 GET /api/stores，公開)。只有門市選擇視窗 (動態載入) 使用，不進初始 bundle。
 * 不直接呼叫各超商的網站 (CORS / 防爬蟲)；門市目錄由後端提供。
 */
@Injectable({
  providedIn: 'root'
})
export class StoreService {
  private apiUrl = `${environment.apiUrl}/stores`;

  constructor(private http: HttpClient) { }

  /** 有門市的縣市與行政區 (可依連鎖篩選)。 */
  getCities(chain?: StoreChain | ''): Observable<CityDistricts[]> {
    const params = chain ? new HttpParams().set('chain', chain) : undefined;
    return this.http.get<CityDistricts[]>(`${this.apiUrl}/cities`, { params });
  }

  search(criteria: StoreSearch): Observable<ConvenienceStore[]> {
    let params = new HttpParams();
    Object.entries(criteria).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        params = params.set(key, String(value));
      }
    });
    return this.http.get<ConvenienceStore[]>(this.apiUrl, { params });
  }
}
