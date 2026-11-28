import { Injectable } from '@angular/core';
import { CanActivate, Router, UrlTree } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { AuthService } from '../services/auth.service';
import { UserService } from '../services/user.service';

/**
 * 後台路由守衛：向後端讀取個人資料確認 role === 'ADMIN' (不只看 localStorage)。
 * 這只是畫面導向；真正的權限由後端 /api/admin/** 規則把關 (非 ADMIN 一律 403)。
 */
@Injectable({
  providedIn: 'root'
})
export class AdminGuard implements CanActivate {

  constructor(
    private authService: AuthService,
    private userService: UserService,
    private router: Router,
    private snackBar: MatSnackBar
  ) { }

  canActivate(): Observable<boolean | UrlTree> | UrlTree {
    if (!this.authService.getToken()) {
      return this.deny('請先登入管理員帳號。');
    }
    return this.userService.getUserProfile().pipe(
      map(profile => {
        this.authService.setRole(profile.role);
        return profile.role === 'ADMIN' ? true : this.deny('此頁面僅限管理員使用。');
      }),
      catchError(() => of(this.deny('無法確認管理員權限，請重新登入。')))
    );
  }

  private deny(message: string): UrlTree {
    this.snackBar.open(message, '關閉', { duration: 4000 });
    return this.router.parseUrl('/');
  }
}
