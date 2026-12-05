import { Injectable } from '@angular/core';
import { HttpErrorResponse, HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { ProblemDetail } from '../models/problem-detail.model';

/**
 * 把所有 HTTP 錯誤整理成 {@link ProblemDetail}：error.message 一定是可直接顯示的中文。
 * - 後端 ProblemDetail：沿用 detail / message (以及 errors、retryable 等屬性)
 * - 舊格式 {message}、純文字、HTML 錯誤頁 (代理 / 平台回的 502、504)：依狀態碼給預設訊息
 * - status 0 (斷線、CORS、伺服器沒回應)：提示檢查網路
 * - 429：附上 Retry-After 的等待時間
 * 元件照舊用 err.error?.message 顯示即可。
 */
@Injectable()
export class ProblemDetailInterceptor implements HttpInterceptor {

  intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    return next.handle(request).pipe(
      catchError((error: unknown) => throwError(() =>
        error instanceof HttpErrorResponse ? normalizeHttpError(error) : error))
    );
  }
}

export function normalizeHttpError(error: HttpErrorResponse): HttpErrorResponse {
  const body = parseBody(error.error);
  const fromServer = typeof body['detail'] === 'string' && body['detail']
    ? body['detail'] as string
    : typeof body['message'] === 'string' && body['message'] ? body['message'] as string : '';
  // 5xx 只信任後端 ProblemDetail 的訊息 (平台錯誤頁的文字不適合顯示)
  const trusted = error.status >= 500 && typeof body['detail'] !== 'string' ? '' : fromServer;
  const problem: ProblemDetail = {
    ...body,
    status: error.status,
    message: trusted || defaultMessage(error),
  };
  return new HttpErrorResponse({
    error: problem,
    headers: error.headers,
    status: error.status,
    statusText: error.statusText,
    url: error.url ?? undefined,
  });
}

function parseBody(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !(raw instanceof Blob) && !(raw instanceof ProgressEvent)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function defaultMessage(error: HttpErrorResponse): string {
  switch (error.status) {
    case 0:
      return '無法連線到伺服器，請檢查網路連線後再試。';
    case 400:
      return '資料格式不正確，請檢查後再試。';
    case 401:
      return '請先登入。';
    case 403:
      return '您沒有權限執行此操作。';
    case 404:
      return '找不到您要的資料。';
    case 409:
      return '資料已被變更，請重新整理後再試。';
    case 413:
      return '上傳的內容太大。';
    case 429: {
      const seconds = Number(error.headers?.get('Retry-After'));
      return seconds > 0
        ? `操作太頻繁，請於 ${seconds < 60 ? seconds + ' 秒' : Math.ceil(seconds / 60) + ' 分鐘'}後再試。`
        : '操作太頻繁，請稍後再試。';
    }
    case 502:
    case 503:
    case 504:
      return '服務暫時無法使用，請稍後再試。';
    default:
      return error.status >= 500 ? '系統發生錯誤，請稍後再試。' : '處理失敗，請稍後再試。';
  }
}
