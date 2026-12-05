import { Component, Inject, computed, signal } from '@angular/core';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { LOW_STOCK_THRESHOLD, Product, ProductVariant, defaultVariant } from '../core/models/product.model';
import { MatSnackBar } from '@angular/material/snack-bar';

/** 選購對話框的結果：選定的規格與數量。 */
export interface ProductOptionsResult {
  variant: ProductVariant;
  quantity: number;
}

@Component({
  selector: 'app-product-options',
  templateUrl: './product-options.component.html',
  styleUrls: ['./product-options.component.scss']
})
export class ProductOptionsComponent {

  /** 前台 API 只回傳上架的規格。 */
  readonly variants: ProductVariant[];
  readonly selected = signal<ProductVariant | undefined>(undefined);
  /** 數量上限為所選規格的庫存 (後端加入購物車時會再檢查一次)。 */
  readonly maxQuantity = computed(() => this.selected()?.stock ?? 0);
  quantity = 1;
  readonly lowStock = LOW_STOCK_THRESHOLD;

  constructor(
    public dialogRef: MatDialogRef<ProductOptionsComponent, ProductOptionsResult>,
    @Inject(MAT_DIALOG_DATA) public data: { product: Product },
    private snackBar: MatSnackBar
  ) {
    this.variants = data.product.variants.filter(v => v.active);
    this.selected.set(defaultVariant(data.product));
  }

  select(variant: ProductVariant): void {
    this.selected.set(variant);
    this.quantity = Math.max(1, Math.min(this.quantity, variant.stock));
  }

  onNoClick(): void {
    this.dialogRef.close();
  }

  incrementQuantity(): void {
    if (this.quantity < this.maxQuantity()) {
      this.quantity++;
    }
  }

  decrementQuantity(): void {
    if (this.quantity > 1) {
      this.quantity--;
    }
  }

  addToCart(): void {
    const variant = this.selected();
    if (!variant) {
      this.snackBar.open('請選擇規格', '關閉', { duration: 3000 });
      return;
    }
    if (!Number.isInteger(this.quantity) || this.quantity <= 0) {
      this.snackBar.open('數量必須是大於 0 的整數', '關閉', { duration: 3000 });
      return;
    }
    if (this.quantity > variant.stock) {
      this.snackBar.open(variant.stock > 0 ? `庫存不足，目前剩 ${variant.stock} 件` : '此規格已售完', '關閉', { duration: 3000 });
      return;
    }
    this.dialogRef.close({ variant, quantity: this.quantity });
  }
}
