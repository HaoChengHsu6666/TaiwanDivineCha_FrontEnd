import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { HomeComponent } from './home/home.component'; // 導入 HomeComponent
import { BrandStoryComponent } from './brand-story/brand-story.component';
import { FAQComponent } from './faq/faq.component';
import { AdminGuard } from './core/guards/admin.guard';
import { AuthGuard } from './core/guards/auth.guard'; // 導入 AuthGuard
// import { LayoutComponent } from './layout/layout.component';


const routes: Routes = [
  {
      path: '',
      // component: LayoutComponent, // 已使用app.module 宣告 LayoutComponent 作為頂層佈局，故此處不使用
      children: [
        { path: '', component: HomeComponent },
        // 商品列表 / 細節與找茶測驗：standalone + 惰性載入 (風味輪、沖泡助手再以 @defer 延後載入)
        { // 所有商品列表 (?category= ?q= ?flavors= ?recommended=)
          path: 'products',
          loadComponent: () => import('./product-list/product-list.component').then(m => m.ProductListComponent)
        },
        { // 按分類篩選 (舊網址)
          path: 'products/category/:category',
          loadComponent: () => import('./product-list/product-list.component').then(m => m.ProductListComponent)
        },
        { // 商品細節頁
          path: 'product/:id',
          loadComponent: () => import('./product-detail/product-detail.component').then(m => m.ProductDetailComponent)
        },
        { // 找茶小測驗 (?time= &body= &aroma= &brew= 可分享結果)
          path: 'tea-finder',
          loadComponent: () => import('./tea-finder/tea-finder.component').then(m => m.TeaFinderComponent)
        },
        { // 購物車 (訪客也可使用；standalone + 惰性載入，狀態在 CartStore)
          path: 'cart',
          loadComponent: () => import('./shopping-cart/shopping-cart.component').then(m => m.ShoppingCartComponent)
        },
        { path: 'brand-story', component: BrandStoryComponent }, // 品牌故事頁面
        { path: 'faq', component: FAQComponent }, // 常見問題頁面
        // 需登入的頁面都是 standalone + 惰性載入 (loadComponent)，不進初始 bundle
        { // 結帳
          path: 'checkout', canActivate: [AuthGuard],
          loadComponent: () => import('./checkout/checkout.component').then(m => m.CheckoutComponent)
        },
        { // 訂單完成頁 (只看得到自己的訂單；信用卡付款後綠界導回這裡)
          path: 'order-complete/:orderNumber', canActivate: [AuthGuard],
          loadComponent: () => import('./order-complete/order-complete.component').then(m => m.OrderCompleteComponent)
        },
        { // 我的訂單
          path: 'my-orders', canActivate: [AuthGuard],
          loadComponent: () => import('./my-orders/my-orders.component').then(m => m.MyOrdersComponent)
        },
        { // 個人中心
          path: 'personal-center', canActivate: [AuthGuard],
          loadComponent: () => import('./personal-center/personal-center.component').then(m => m.PersonalCenterComponent)
        },
        { // 聯絡我們 (訪客也能填；後端 POST /api/contactUs 本來就公開並有限流)
          path: 'contact-us',
          loadComponent: () => import('./contact-us/contact-us.component').then(m => m.ContactUsComponent)
        },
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