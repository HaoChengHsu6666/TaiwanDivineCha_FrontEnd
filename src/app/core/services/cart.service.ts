import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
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

  addToCart(productId: string, quantity: number, weight: number): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/items`, { productId, quantity, weight });
  }

  updateCartItem(productId: string, quantity: number, weight: number): Observable<void> {
    return this.http.put<void>(`${this.apiUrl}/items`, { productId, quantity, weight });
  }

  removeCartItem(productId: string, weight: number): Observable<void> {
    const params = new HttpParams().set('weight', weight.toString());
    return this.http.delete<void>(`${this.apiUrl}/items/${productId}`, { params });
  }
}