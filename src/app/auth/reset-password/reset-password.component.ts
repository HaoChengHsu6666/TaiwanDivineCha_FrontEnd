import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, FormGroupDirective, NgForm, Validators, ValidatorFn, AbstractControl } from '@angular/forms';
import { ErrorStateMatcher } from '@angular/material/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { AuthModalComponent } from '../auth-modal/auth-modal.component'; // 導入 AuthModalComponent
import {
  PASSWORD_HINT, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, PASSWORD_PATTERN, PASSWORD_PATTERN_ERROR
} from '../../core/validators/password-policy';

@Component({
  selector: 'app-reset-password',
  templateUrl: './reset-password.component.html',
  styleUrls: ['./reset-password.component.scss']
})
export class ResetPasswordComponent implements OnInit {

  resetPasswordForm!: FormGroup;
  token: string | null = null;
  isLoading: boolean = false;
  message: string = ''; // 用於顯示成功或失敗訊息

  // 密碼規則與提示文字 (與後端 PasswordPolicy 一致)
  readonly passwordHint = PASSWORD_HINT;
  readonly passwordPatternError = PASSWORD_PATTERN_ERROR;
  readonly passwordMinLength = PASSWORD_MIN_LENGTH;
  readonly passwordMaxLength = PASSWORD_MAX_LENGTH;

  // 確認密碼欄位：除了自身錯誤外，表單層級的 mismatch 也要讓欄位顯示紅框與 mat-error
  confirmPasswordMatcher: ErrorStateMatcher = {
    isErrorState: (control: AbstractControl | null, form: FormGroupDirective | NgForm | null): boolean =>
      !!control &&
      (control.invalid || !!this.resetPasswordForm?.hasError('mismatch')) &&
      (control.dirty || control.touched || !!form?.submitted)
  };

  constructor(
    private fb: FormBuilder,
    private route: ActivatedRoute,
    private router: Router,
    private authService: AuthService,
    private snackBar: MatSnackBar,
    private dialog: MatDialog
  ) { }

  ngOnInit(): void {
    // 從路由中獲取 token
    this.route.paramMap.subscribe(params => {
      this.token = params.get('token');
      if (!this.token) {
        this.message = '無效的重設密碼連結。';
        this.snackBar.open(this.message, '關閉', { duration: 5000, panelClass: ['error-snackbar'] });
        // 如果沒有 token，可以禁用表單或重定向
        this.resetPasswordForm.disable();
      }
    });

    this.resetPasswordForm = this.fb.group({
      newPassword: ['', [
        Validators.required,
        Validators.minLength(PASSWORD_MIN_LENGTH),
        Validators.maxLength(PASSWORD_MAX_LENGTH),
        Validators.pattern(PASSWORD_PATTERN)
      ]],
      confirmPassword: ['', Validators.required]
    }, { validators: this.passwordMatchValidator });
  }

  // 自定義驗證器：檢查密碼是否匹配
  passwordMatchValidator: ValidatorFn = (control: AbstractControl): { [key: string]: boolean } | null => {
    const newPassword = control.get('newPassword');
    const confirmPassword = control.get('confirmPassword');

    if (newPassword && confirmPassword && newPassword.value !== confirmPassword.value) {
      return { 'mismatch': true };
    }
    return null;
  };

  onSubmit(): void {
    if (this.resetPasswordForm.invalid) {
      this.resetPasswordForm.markAllAsTouched();
      this.snackBar.open('請檢查密碼欄位。', '關閉', { duration: 3000, panelClass: ['error-snackbar'] });
      return;
    }

    if (!this.token) {
      this.message = '重設密碼連結已失效或不存在。';
      this.snackBar.open(this.message, '關閉', { duration: 5000, panelClass: ['error-snackbar'] });
      return;
    }

    this.isLoading = true;
    this.message = ''; // 清空之前的訊息

    const { newPassword } = this.resetPasswordForm.value;

    this.authService.resetPassword(this.token, newPassword).subscribe({
      next: (response) => {
          this.message = response.message || '密碼已成功重設！請使用新密碼登入。';
          this.snackBar.open(this.message, '關閉', { duration: 5000, panelClass: ['success-snackbar'] });
          this.isLoading = false;  
          // 導航到首頁，然後打開登入模態框
          this.router.navigate(['/']).then(() => {
          this.dialog.open(AuthModalComponent, {
            width: '450px',
            maxWidth: '95vw', // 與導覽列開啟的登入視窗相同，手機上幾乎滿版
            data: { selectedTabIndex: 0 }
          });
        });
      },
      error: (error) => {
        this.message = error.message || '重設密碼失敗，連結可能已過期或無效。';
        this.snackBar.open(this.message, '關閉', { duration: 5000, panelClass: ['error-snackbar'] });
        this.isLoading = false;
      }
    });
  }

  get newPasswordControl() {
    return this.resetPasswordForm.get('newPassword');
  }

  get confirmPasswordControl() {
    return this.resetPasswordForm.get('confirmPassword');
  }

    goToLogin(): void {
    this.router.navigate(['/']).then(() => {
      this.dialog.open(AuthModalComponent, {
        width: '450px',
        maxWidth: '95vw', // 與導覽列開啟的登入視窗相同，手機上幾乎滿版
        data: { selectedTabIndex: 0 } // 打開登入頁籤
      });
    });
  }
}