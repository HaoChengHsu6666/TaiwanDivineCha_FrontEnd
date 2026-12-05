import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Cart } from '../models/cart.model';

@Injectable({
  providedIn: 'root'
})
export class CartService {
  private apiUrl = `${environment.apiUrl}/cart`; // 開發時經 proxy (proxy.conf.json)；正式環境見 environment.prod.ts

  constructor(private http: HttpClient) { }

  getCart(): Observable<Cart> {
    return this.http.get<Cart>(this.apiUrl);
  }

  addToCart(variantId: number, quantity: number): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/items`, { variantId, quantity });
  }

  /** quantity 為 0 時移除該項目。 */
  updateCartItem(variantId: number, quantity: number): Observable<void> {
    return this.http.put<void>(`${this.apiUrl}/items`, { variantId, quantity });
  }

  removeCartItem(variantId: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/items/${variantId}`);
  }
}