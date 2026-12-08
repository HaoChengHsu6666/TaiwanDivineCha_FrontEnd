import { AssetUrlPipe } from '../shared/asset-url.pipe';
import { AdminTeaProfilePanelComponent } from './admin-tea-profile-panel/admin-tea-profile-panel.component';
import { AdminPromotionListComponent } from './admin-promotion-list/admin-promotion-list.component';
import { AdminCouponListComponent } from './admin-coupon-list/admin-coupon-list.component';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AdminRoutingModule } from './admin-routing.module';
import { AdminShellComponent } from './admin-shell/admin-shell.component';
import { AdminOrderListComponent } from './admin-order-list/admin-order-list.component';
import { AdminOrderDetailComponent } from './admin-order-detail/admin-order-detail.component';
import { AdminProductListComponent } from './admin-product-list/admin-product-list.component';
import { AdminProductFormComponent } from './admin-product-form/admin-product-form.component';
import { AdminUserListComponent } from './admin-user-list/admin-user-list.component';
import { AdminVariantPanelComponent } from './admin-variant-panel/admin-variant-panel.component';

/**
 * 後台 (惰性載入於 /admin，路由由 AdminGuard 保護)。一般使用者不會下載這個模組的程式碼。
 * 不可匯入 AppModule。
 */
@NgModule({
  declarations: [
    AdminShellComponent,
    AdminOrderListComponent,
    AdminOrderDetailComponent,
    AdminProductListComponent,
    AdminProductFormComponent,
    AdminUserListComponent,
    AdminVariantPanelComponent,
    AdminTeaProfilePanelComponent,
    AdminPromotionListComponent,
    AdminCouponListComponent,
  ],
  imports: [
    CommonModule,
    ReactiveFormsModule,
    AdminRoutingModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatProgressSpinnerModule,
    AssetUrlPipe,
  ]
})
export class AdminModule { }
