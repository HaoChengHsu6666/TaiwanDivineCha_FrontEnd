import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AdminUser, AdminUserSearch, UserRole } from '../models/admin-user.model';
import { PageResponse } from '../models/order.model';

/**
 * 後台會員與權限管理 API (/api/admin/users，後端只允許 ADMIN)。
 * 只有後台 (惰性載入的 AdminModule) 會用到，不會進入初始 bundle。
 */
@Injectable({
  providedIn: 'root'
})
export class AdminUserService {
  private apiUrl = `${environment.apiUrl}/admin/users`;

  constructor(private http: HttpClient) { }

  search(criteria: AdminUserSearch): Observable<PageResponse<AdminUser>> {
    let params = new HttpParams();
    Object.entries(criteria).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        params = params.set(key, String(value));
      }
    });
    return this.http.get<PageResponse<AdminUser>>(this.apiUrl, { params });
  }

  /** 變更其他會員的角色。改自己或降級最後一位管理員 → 409 (error.error.message 為中文原因)。 */
  changeRole(userId: number, role: UserRole): Observable<AdminUser> {
    return this.http.put<AdminUser>(`${this.apiUrl}/${userId}/role`, { role });
  }
}
