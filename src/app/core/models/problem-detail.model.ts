/**
 * 後端的錯誤回應：RFC 9457 ProblemDetail (application/problem+json，後端 web/Problems)。
 * ProblemDetailInterceptor 保證每個 HttpErrorResponse 的 error 都符合這個形狀，且 message 一定有可顯示的中文。
 */
export interface ProblemDetail {
  type?: string;
  title?: string;
  status?: number;
  /** 給使用者看的中文說明。 */
  detail?: string;
  instance?: string;
  /** 與 detail 相同 (舊版前端讀 error.message)；攔截器會補上各狀態的預設訊息。 */
  message: string;
  /** 驗證錯誤：欄位 → 訊息。 */
  errors?: Record<string, string>;
  /** 鎖競爭等暫時性衝突，可直接重試。 */
  retryable?: boolean;
  retryAfterSeconds?: number;
}

/** 特定錯誤的 type (與後端 web/Problems 常數一致)。 */
export const PROBLEM_TYPES = {
  validation: 'https://taiwandivinecha.example/problems/validation',
  concurrentUpdate: 'https://taiwandivinecha.example/problems/concurrent-update',
  lockConflict: 'https://taiwandivinecha.example/problems/lock-conflict',
  serviceUnavailable: 'https://taiwandivinecha.example/problems/service-unavailable',
  tooManyRequests: 'https://taiwandivinecha.example/problems/too-many-requests',
} as const;
