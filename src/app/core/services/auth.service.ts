import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, Subject, of, throwError } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators'; // 導入 tap
import { environment } from '../../../environments/environment';

// 定義登入回應的介面，使其與後端 AuthenticationResponse 匹配
interface AuthResponse {
  token: string; // 後端回傳的 JWT Token
  isProfileCompleted: boolean; // 是否已填寫姓名；false 時登入後導向個人中心
  role?: string; // 'USER' | 'ADMIN'：只用來決定是否顯示後台入口，實際權限由後端判斷
}

// 定義註冊成功的介面，後端可能只返回一個訊息
interface RegisterResponse {
  message: string;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private apiUrl = environment.apiUrl + '/auth';
  /**
   * 最近一次 GET /captcha 回應標頭 X-Captcha-Id 的值，登入時一起送出。
   * 前後端不同網域 (Vercel + Render) 時 captchaId cookie 屬於第三方 cookie 會被瀏覽器擋下，所以不能只靠 cookie。
   */
  private captchaId: string | null = null;

  /** 是否已登入 (signal 版本，供購物車徽章等畫面使用；與 isLoggedIn() 一致)。 */
  readonly loggedIn = signal(!!localStorage.getItem('token'));
  private readonly authEvents = new Subject<'login' | 'logout'>();
  /** 登入成功 / 登出 (含 401 自動登出) 的事件：CartStore 據此合併訪客購物車或清空狀態。 */
  readonly authEvents$ = this.authEvents.asObservable();

  constructor(private http: HttpClient) { }

  /**
   * 註冊新用戶並發送驗證郵件 (Email Only!)
   * @param email 用戶的電子郵件
   */
  register(email: string): Observable<RegisterResponse> {
    return this.http.post<RegisterResponse>(`${this.apiUrl}/register`, { email }).pipe(
    catchError((error: any): Observable<never> => {
          return this.handleError(error);
        })    
    );
  }

  /**
   * 檢查電子郵件是否已註冊
   * @param email 用戶的電子郵件
   * @returns Observable<boolean> true if email exists, false otherwise
   * 後端 API 應返回 { exists: true/false } 或直接 200/409 (Conflict)
   */
  checkEmailExists(email: string): Observable<boolean> {
    return this.http.get<{ exists: boolean }>(`${this.apiUrl}/check-email?email=${email}`).pipe(
      map(response => response.exists),
      catchError(error => {
        // 如果後端在Email存在時返回 409 Conflict，也可以這樣處理
        if (error.status === 409) {
          return of(true); // 視為Email已存在
        }
        console.error('Error checking email existence:', error);
        return of(false); // 其他錯誤或不存在
      })
    );
  }

  /**
   * 獲取驗證碼圖片 URL
   * 假設後端 /api/auth/captcha 返回一個圖片 URL (data:image/png;base64,...)
   */
  getCaptchaImageUrl(): Observable<string> {
    return this.http.get(`${this.apiUrl}/captcha`, { responseType: 'text', observe: 'response' }).pipe(
      tap(res => this.captchaId = res.headers.get('X-Captcha-Id')),
      map(res => res.body ?? ''),
      map(response => {
        // 如果後端返回的是 base64 編碼的圖片字串，您需要確保它是 'data:image/png;base64,' 開頭
        // 否則，如果後端直接返回圖片 URL，則直接返回 response
        // 這裡假設後端返回的就是可以直接用於 img src 的字符串
        return response;
      }),
      catchError(this.handleError)
    );
  }


  /**
   * 登入方法
   * @param email
   * @param password
   * @param captcha
   * 後端 API 應返回包含 JWT Token 的 AuthResponse
   */
  login(credentials: { email: string, password: string, captcha: string}): Observable<AuthResponse> {
    const body = this.captchaId ? { ...credentials, captchaId: this.captchaId } : credentials;
    return this.http.post<AuthResponse>(`${this.apiUrl}/login`, body).pipe(
      tap(response => {
        if (response && response.token) {
          localStorage.setItem('token', response.token);
          this.setProfileCompleted(response.isProfileCompleted === true);
          this.setRole(response.role);
          this.loggedIn.set(true);
          this.authEvents.next('login');
        }
      }),
      catchError(this.handleError)
    );
  }

  /**
   * 發送重設密碼 Email
   * @param email 用戶的電子郵件
   */
  sendResetPasswordEmail(email: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/forgot-password`, { email }).pipe(
      catchError(this.handleError)
    );
  }

  /**
   * 重設密碼
   * @param token 重設密碼 Token
   * @param newPassword 新密碼
   */
  resetPassword(token: string, newPassword: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/reset-password`, { token, newPassword }).pipe(
      catchError(this.handleError)
    );
  }

  // 輔助錯誤處理
  private handleError(error: any): Observable<never> {
    let errorMessage = '發生未知錯誤。';
    if (error.error instanceof ErrorEvent) {
      // Client-side error
      errorMessage = `錯誤: ${error.error.message}`;
    } else {
      // Server-side error
      if (error.status) {
        errorMessage = `錯誤碼: ${error.status}`;
      }
      if (error.error && error.error.message) {
        errorMessage = error.error.message;
      } else if (error.message) {
        errorMessage = error.message;
      }
    }
    console.error('API 請求失敗:', errorMessage, error);
    return throwError(() => new Error(errorMessage)); // 使用工廠函數返回錯誤
  }

  validateToken(): Observable<boolean> {
    return this.http.post<{ isValid: boolean }>(`${this.apiUrl}/validate-token`, {}).pipe(
      map(response => response.isValid),
      catchError(() => of(false))
    );
  }

  // 取得 JWT Token
  getToken(): string | null {
    return localStorage.getItem('token');
  }

  // 檢查用戶是否登入
  isLoggedIn(): boolean {
    return !!this.getToken();
  }

  // 個人中心儲存資料後同步 isProfileCompleted 狀態
  setProfileCompleted(completed: boolean): void {
    localStorage.setItem('isProfileCompleted', completed ? 'true' : 'false');
  }

  // 獲取 isProfileCompleted 狀態
  getIsProfileCompleted(): boolean {
    const isCompleted = localStorage.getItem('isProfileCompleted');
    return isCompleted === 'true';
  }

  /**
   * 記住角色，只用於畫面 (例如選單是否顯示「後台管理」)。
   * 真正的權限每次請求都由後端依資料庫判斷；AdminGuard 也會向後端重新確認。
   */
  setRole(role: string | null | undefined): void {
    if (role) {
      localStorage.setItem('role', role);
    } else {
      localStorage.removeItem('role');
    }
  }

  isAdmin(): boolean {
    return this.isLoggedIn() && localStorage.getItem('role') === 'ADMIN';
  }

  // 登出
  logout(): void {
    localStorage.removeItem('token');
    localStorage.removeItem('isProfileCompleted');
    localStorage.removeItem('role');
    localStorage.removeItem('currentUser'); // 保留移除 currentUser，以防舊資料殘留
    if (this.loggedIn()) {
      this.loggedIn.set(false);
      this.authEvents.next('logout');
    }
    // 您可能還需要導航到登入頁面或主頁
  }
}