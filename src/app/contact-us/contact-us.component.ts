import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { finalize } from 'rxjs';
import { environment } from '../../environments/environment';

export interface ContactUs {
  inquiryItem: string;
  companyName: string;
  contactPerson: string;
  contactPhone: string;
  email: string;
  estimatedQuantity?: number;
  budgetPerUnit?: string;
  deliveryDate?: Date;
  remarks?: string;
}

/** 後端成功回應 ApiResponse；錯誤則是 ProblemDetail (ProblemDetailInterceptor 保證 error.message 為中文)。 */
export interface ApiResponse {
  success: boolean;
  message: string;
}

const EMPTY_CONTACT: ContactUs = {
  inquiryItem: '',
  companyName: '',
  contactPerson: '',
  contactPhone: '',
  email: ''
};

@Component({
  selector: 'app-contact-us',
  standalone: true, // 惰性載入 (loadComponent)
  imports: [CommonModule, FormsModule],
  templateUrl: './contact-us.component.html',
  styleUrls: ['./contact-us.component.scss']
})
export class ContactUsComponent {

  contact: ContactUs = { ...EMPTY_CONTACT };
  submitting = false;

  constructor(private http: HttpClient, private snackBar: MatSnackBar) { }

  submitForm(): void {
    if (this.submitting) {
      return;
    }
    this.submitting = true;
    this.http.post<ApiResponse>(`${environment.apiUrl}/contactUs`, this.contact)
      .pipe(finalize(() => this.submitting = false))
      .subscribe({
        next: response => {
          this.snackBar.open(response.message || '表單已成功提交', '關閉', { duration: 5000 });
          this.contact = { ...EMPTY_CONTACT };
        },
        // 400 欄位驗證、429 太頻繁、斷線等：訊息已由 ProblemDetailInterceptor 整理
        error: (err: HttpErrorResponse) => {
          this.snackBar.open(`提交失敗：${err.error?.message ?? '請稍後再試。'}`, '關閉', { duration: 6000 });
        }
      });
  }
}
