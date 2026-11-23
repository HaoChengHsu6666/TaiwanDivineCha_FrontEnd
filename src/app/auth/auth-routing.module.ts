import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ForgotPasswordComponent } from './forgot-password/forgot-password.component';
import { ResetPasswordComponent } from './reset-password/reset-password.component';
import { RegistrationSuccessComponent } from './registration-success/registration-success.component';

const routes: Routes = [
  
        { path: 'forgot-password', component: ForgotPasswordComponent },
        { path: 'reset-password/:token', component: ResetPasswordComponent }, // 忘記密碼 + 註冊驗證信連結共用：設定密碼並完成 Email 驗證
        { path: 'registration-success', component: RegistrationSuccessComponent }, // 註冊成功後的提示頁面
    ];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class AuthRoutingModule { }