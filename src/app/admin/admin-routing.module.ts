import { AdminPromotionListComponent } from './admin-promotion-list/admin-promotion-list.component';
import { AdminCouponListComponent } from './admin-coupon-list/admin-coupon-list.component';
import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AdminShellComponent } from './admin-shell/admin-shell.component';
import { AdminOrderListComponent } from './admin-order-list/admin-order-list.component';
import { AdminOrderDetailComponent } from './admin-order-detail/admin-order-detail.component';
import { AdminProductListComponent } from './admin-product-list/admin-product-list.component';
import { AdminProductFormComponent } from './admin-product-form/admin-product-form.component';
import { AdminUserListComponent } from './admin-user-list/admin-user-list.component';

// 掛在 /admin 底下 (AdminGuard 設在 app-routing 的 lazy route 上)
const routes: Routes = [
  {
    path: '',
    component: AdminShellComponent,
    children: [
      { path: '', redirectTo: 'orders', pathMatch: 'full' },
      { path: 'orders', component: AdminOrderListComponent },
      { path: 'orders/:orderNumber', component: AdminOrderDetailComponent },
      { path: 'products', component: AdminProductListComponent },
      { path: 'products/new', component: AdminProductFormComponent },
      { path: 'products/:id', component: AdminProductFormComponent },
      { path: 'users', component: AdminUserListComponent },
      { path: 'promotions', component: AdminPromotionListComponent },
      { path: 'coupons', component: AdminCouponListComponent },
    ]
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class AdminRoutingModule { }
