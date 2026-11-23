import { Injectable } from '@angular/core';
import {
  HttpRequest,
  HttpHandler,
  HttpEvent,
  HttpInterceptor,
  HttpErrorResponse
} from '@angular/common/http';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from './auth.service';

@Injectable()
export class AuthInterceptor implements HttpInterceptor {

  // 同時有多個請求回 401 時，只處理一次 (避免重複跳提示 / 導頁)
  private handlingExpiredSession = false;

  constructor(
    private authService: AuthService,
    private router: Router,
    private snackBar: MatSnackBar
  ) {}

  intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    const token = this.authService.getToken();
    const authRequest = token
      ? request.clone({ headers: request.headers.set('Authorization', `Bearer ${token}`) })
      : request;

    return next.handle(authRequest).pipe(
      catchError((error: unknown) => {
        // 後端：未登入 / token 過期或無效 → 401；已登入但權限不足 → 403 (不登出)
        // 登入 API 本身的 401 代表帳密或驗證碼錯誤，交給登入畫面處理
        if (error instanceof HttpErrorResponse && error.status === 401 && token && !this.isLoginRequest(request)) {
          this.handleExpiredSession();
        }
        return throwError(() => error);
      })
    );
  }

  private isLoginRequest(request: HttpRequest<unknown>): boolean {
    return request.url.includes('/auth/login');
  }

  private handleExpiredSession(): void {
    this.authService.logout();
    if (this.handlingExpiredSession) {
      return;
    }
    this.handlingExpiredSession = true;
    this.snackBar.open('登入已逾時，請重新登入。', '關閉', { duration: 5000 });
    this.router.navigate(['/']).finally(() => {
      this.handlingExpiredSession = false;
    });
  }
}
