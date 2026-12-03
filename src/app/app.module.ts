import { AssetUrlPipe } from './shared/asset-url.pipe';
import { ContactFabComponent } from './shared/contact-fab/contact-fab.component';
import { MobileNavComponent } from './layout/mobile-nav/mobile-nav.component';
import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { HttpClientModule, HTTP_INTERCEPTORS } from '@angular/common/http'; // 確保這個也導入了，用於 ProductService
import { AuthInterceptor } from './core/services/auth.interceptor'; // 導入我們的 Interceptor
import { CommonModule } from '@angular/common'; // 導入 CommonModule
import { RouterModule } from '@angular/router'; // 導入 RouterModule
import { ShoppingCartModule } from './shopping-cart/shopping-cart.module'; // 導入 ShoppingCartModule

// Angular Material 模組
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialogModule } from '@angular/material/dialog';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatFormFieldModule } from '@angular/material/form-field'; // 新增
import { MatInputModule } from '@angular/material/input'; // 新增
import { MatSelectModule } from '@angular/material/select';


// 元件
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { LayoutComponent } from './layout/layout.component';
import { HomeComponent } from './home/home.component';
// import { ContactComponent } from './contact/contact.component';
// import { AboutComponent } from './about/about.component';
import { ProductService } from './core/services/product.service'; // 導入 ProductService
import { ProductDetailComponent } from './product-detail/product-detail.component';
import { ProductListComponent } from './product-list/product-list.component';
import { FormsModule } from '@angular/forms';
import { ProductOptionsComponent } from './product-options/product-options.component';
import { BrandStoryComponent } from './brand-story/brand-story.component';
import { FAQComponent } from './faq/faq.component';
import { ReactiveFormsModule } from '@angular/forms';
import { CheckoutComponent } from './checkout/checkout.component';
import { PersonalCenterComponent } from './personal-center/personal-center.component';
import { ContactUsComponent } from './contact-us/contact-us.component';
import { OrderCompleteComponent } from './order-complete/order-complete.component';


@NgModule({
  declarations: [
    AppComponent,
    LayoutComponent,
    HomeComponent,
    // ContactComponent,
    // AboutComponent,
    ProductDetailComponent,
    ProductListComponent,
    ProductOptionsComponent,
    BrandStoryComponent,
    FAQComponent,
    CheckoutComponent,
    PersonalCenterComponent,
    ContactUsComponent,
    OrderCompleteComponent,
  ],
  imports: [
    BrowserModule,
    AssetUrlPipe,
    ContactFabComponent, // 首頁右下角聯絡按鈕 (standalone)
    MobileNavComponent, // 手機抽屜選單 (standalone)
    AppRoutingModule,
    FormsModule,
    HttpClientModule,
    CommonModule, // 添加 CommonModule
    RouterModule, // 添加 RouterModule
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatDialogModule, // **重要：為了使用 MatDialog 服務**
    MatSnackBarModule,
    MatProgressSpinnerModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    // AuthModule, // ** 配合惰性載入(Lazy Loading) 故不使用 AuthModule** 
    ShoppingCartModule,
    ReactiveFormsModule,
    // MatCard / MatTabs 只在惰性載入的 AuthModule 使用 (由 AuthModule 自行匯入)；
    // MatList 只在門市選擇視窗 (standalone、動態載入) 使用 → 都不放在這裡，以免進入初始 bundle
  ],
  providers: [
    // 動畫引擎改為延遲載入 (勿再匯入 BrowserAnimationsModule，否則動畫套件會被打包進初始 bundle)
    provideAnimationsAsync(),
    ProductService, // 提供 ProductService
    { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true } // 註冊我們的 Interceptor
  ],
  bootstrap: [AppComponent]
})
export class AppModule { }