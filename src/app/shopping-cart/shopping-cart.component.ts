import { Router } from '@angular/router';
import { Component, OnInit } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { CartService } from '../core/services/cart.service';
import { Cart } from '../core/models/cart.model';
import { CartItem } from '../core/models/cart-item.model';
import { categoryLabel } from '../core/models/product.model';

@Component({
  selector: 'app-shopping-cart',
  templateUrl: './shopping-cart.component.html',
  styleUrls: ['./shopping-cart.component.scss']
})
export class ShoppingCartComponent implements OnInit {
  cart: Cart | undefined;
  readonly categoryLabel = categoryLabel; // API 回傳列舉名稱 (GREEN_TEA)，畫面顯示中文

  constructor(private cartService: CartService, private router: Router, private snackBar: MatSnackBar) { }

  /** 已下架的商品：必須先移除才能結帳 (後端建立訂單時也會回 409)。 */
  get delistedItems(): CartItem[] {
    return this.cart?.cartItems.filter(item => !item.active) ?? [];
  }

  get delistedNames(): string {
    return this.delistedItems.map(item => `「${item.productName}」`).join('、');
  }

  ngOnInit(): void {
    this.loadCart();
  }

  loadCart(): void {
    this.cartService.getCart().subscribe({
      next: (data) => {
        this.cart = data;
      },
      error: (err) => {
        console.error('Failed to load cart', err);
      }
    });
  }

  updateQuantity(item: CartItem, newQuantity: number): void {
    if (newQuantity < 0) {
      return; // Prevent negative quantity
    }
    this.cartService.updateCartItem(item.productId, newQuantity, item.weight).subscribe({
      next: () => {
        this.loadCart(); // Reload cart to reflect changes
      },
      error: (err) => {
        console.error('Failed to update cart item', err);
      }
    });
  }

  removeItem(item: CartItem): void {
    this.cartService.removeCartItem(item.productId, item.weight).subscribe({
      next: () => {
        this.loadCart(); // Reload cart to reflect changes
      },
      error: (err) => {
        console.error('Failed to remove cart item', err);
      }
    });
  }

  onCheckoutClick(): void {
    if (this.delistedItems.length > 0) {
      this.snackBar.open(`${this.delistedNames}已下架，請先從購物車移除後再結帳。`, '關閉', { duration: 6000 });
      return;
    }
    this.router.navigate(['/checkout']);
  }
}