import { CheckoutComponent } from './checkout/checkout.component';
import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { HomeComponent } from './home/home.component'; // 導入 HomeComponent
import { ProductListComponent } from './product-list/product-list.component'; // 導入 ProductListComponent
import { ProductDetailComponent } from './product-detail/product-detail.component'; // 導入 ProductDetailComponent
import { ShoppingCartComponent } from './shopping-cart/shopping-cart.component'; // 導入 ShoppingCartComponent
import { BrandStoryComponent } from './brand-story/brand-story.component';
import { FAQComponent } from './faq/faq.component';
import { PersonalCenterComponent } from './personal-center/personal-center.component';
import { ContactUsComponent } from './contact-us/contact-us.component';
import { OrderCompleteComponent } from './order-complete/order-complete.component';
import { AdminGuard } from './core/guards/admin.guard';
import { AuthGuard } from './core/guards/auth.guard'; // 導入 AuthGuard
// import { LayoutComponent } from './layout/layout.component';


const routes: Routes = [
  {
      path: '',
      // component: LayoutComponent, // 已使用app.module 宣告 LayoutComponent 作為頂層佈局，故此處不使用
      children: [
        { path: '', component: HomeComponent },
        { path: 'products', component: ProductListComponent }, // 所有商品列表 (來品神茶主頁)
        { path: 'products/category/:category', component: ProductListComponent }, // 按分類篩選 (如果需要更精確路由)
        { path: 'product/:id', component: ProductDetailComponent }, // 商品細節頁
        { path: 'cart', component: ShoppingCartComponent }, // 購物車頁面
        { path: 'brand-story', component: BrandStoryComponent }, // 品牌故事頁面
        { path: 'faq', component: FAQComponent }, // 常見問題頁面
        { path: 'checkout', component: CheckoutComponent, canActivate: [AuthGuard] }, // 結帳頁面，需要登入
        { path: 'order-complete/:orderNumber', component: OrderCompleteComponent, canActivate: [AuthGuard] }, // 訂單完成頁 (只看得到自己的訂單)
        { // 我的訂單 (standalone，惰性載入以節省初始 bundle)
          path: 'my-orders', canActivate: [AuthGuard],
          loadComponent: () => import('./my-orders/my-orders.component').then(m => m.MyOrdersComponent)
        },
        { path: 'personal-center', component: PersonalCenterComponent, canActivate: [AuthGuard] }, // 個人中心頁面，需要登入
        { path: 'contact-us', component: ContactUsComponent, canActivate: [AuthGuard] }, // 聯絡我們頁面
      ] 
  },

  // *** 惰性載入後台 (僅 ADMIN；AdminGuard 向後端確認角色，後端 /api/admin/** 另有權限把關) ***
  {
    path: 'admin',
    canActivate: [AdminGuard],
    loadChildren: () => import('./admin/admin.module').then(m => m.AdminModule)
  },

  // *** 惰性載入 AuthModule ***
  // 所有認證相關的路由將會以 '/auth/' 為前綴
  {
    path: 'auth', // 所有 auth 相關路由都會在這個路徑下，例如 /auth/reset-password/:token
    loadChildren: () => import('./auth/auth.module').then(m => m.AuthModule)
  },

  // 捕獲所有未定義路由並重定向到首頁（或者 404 頁面）
  // 確保這個在所有其他路由之後
  { path: '**', redirectTo: '' }
];


@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule]
})
export class AppRoutingModule { }