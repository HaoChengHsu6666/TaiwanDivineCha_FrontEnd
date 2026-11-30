import { Component } from '@angular/core';

/** 後台外框：頁籤 (訂單管理 / 商品管理 / 會員管理) + 子頁面。 */
@Component({
  selector: 'app-admin-shell',
  template: `
    <nav class="admin-tabs">
      <a routerLink="/admin/orders" routerLinkActive="active">訂單管理</a>
      <a routerLink="/admin/products" routerLinkActive="active">商品管理</a>
      <a routerLink="/admin/users" routerLinkActive="active">會員管理</a>
    </nav>
    <router-outlet></router-outlet>
  `,
  styles: [`
    .admin-tabs {
      display: flex;
      gap: 4px;
      max-width: 1200px;
      margin: 16px auto 0;
      padding: 0 16px;
      border-bottom: 1px solid #ddd;
    }
    .admin-tabs a {
      padding: 8px 16px;
      color: #555;
      text-decoration: none;
      border-bottom: 3px solid transparent;
    }
    .admin-tabs a.active {
      color: #3f51b5;
      border-bottom-color: #3f51b5;
      font-weight: bold;
    }
  `]
})
export class AdminShellComponent { }
