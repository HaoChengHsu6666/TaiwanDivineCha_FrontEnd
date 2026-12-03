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
  styleUrl: './admin-shell.component.scss'
})
export class AdminShellComponent { }
