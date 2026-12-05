import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError, map, shareReplay } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

export interface PaymentConfig {
  creditCardEnabled: boolean;
  /** mock / stage / production；mock 時提示「模擬付款」。 */
  mode: string | null;
}

/** 後端 payment/CheckoutForm：要以 POST 表單整頁送到金流 (綠界) 的已簽章欄位。 */
export interface CheckoutForm {
  action: string;
  params: Record<string, string>;
}

/**
 * 綠界信用卡：卡號只在綠界的付款頁輸入，本站只取得已簽章的表單並整頁導向。
 * 付款結果由綠界通知後端 (server-to-server)，前端回到訂單頁後重新讀取狀態即可。
 */
@Injectable({ providedIn: 'root' })
export class PaymentService {
  private readonly apiUrl = `${environment.apiUrl}/payments`;
  private config$?: Observable<PaymentConfig>;

  constructor(private http: HttpClient) {}

  config(): Observable<PaymentConfig> {
    this.config$ ??= this.http.get<PaymentConfig>(`${this.apiUrl}/config`).pipe(
      catchError(() => of({ creditCardEnabled: false, mode: null })),
      shareReplay(1)
    );
    return this.config$;
  }

  creditCardEnabled(): Observable<boolean> {
    return this.config().pipe(map(c => c.creditCardEnabled));
  }

  startCheckout(orderNumber: string): Observable<CheckoutForm> {
    return this.http.post<CheckoutForm>(`${this.apiUrl}/ecpay/checkout/${encodeURIComponent(orderNumber)}`, {});
  }

  /** 建立隱藏表單並送出 (整頁離開本站前往付款頁)。 */
  redirectToGateway(form: CheckoutForm): void {
    const element = document.createElement('form');
    element.method = 'POST';
    element.action = form.action;
    element.style.display = 'none';
    for (const [name, value] of Object.entries(form.params)) {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = name;
      input.value = value;
      element.appendChild(input);
    }
    document.body.appendChild(element);
    element.submit();
  }
}
