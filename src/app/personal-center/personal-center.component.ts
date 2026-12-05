import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { Component, OnInit } from '@angular/core';
import { UserService } from '../core/services/user.service';
import { User } from '../core/models/user.model';
import { MatSnackBar } from '@angular/material/snack-bar'; // For showing messages
import { AuthService } from '../core/services/auth.service';

@Component({
  selector: 'app-personal-center',
  standalone: true, // 惰性載入 (loadComponent)
  imports: [CommonModule, FormsModule, MatButtonModule],
  templateUrl: './personal-center.component.html',
  styleUrls: ['./personal-center.component.scss']
})
export class PersonalCenterComponent implements OnInit {

  userProfile: User = { email: '' }; // Initialize with an empty email
  profileLoaded = false; // 載入完成前不顯示「請填寫姓名」提示，避免閃爍
  saving = false;

  constructor(
    private userService: UserService,
    private authService: AuthService,
    private snackBar: MatSnackBar
  ) { }

  ngOnInit(): void {
    this.getUserProfile();
  }

  getUserProfile(): void {
    this.userService.getUserProfile().subscribe({
      next: (data: User) => {
        this.userProfile = data;
        this.profileLoaded = true;
        this.authService.setProfileCompleted(!!data.isProfileCompleted);
        this.authService.setRole(data.role); // 例如剛被設為管理員，不必重新登入即可看到後台入口
        // Format birth date for input type="date"
        if (this.userProfile.birth) {
          this.userProfile.birth = this.formatDateForInput(this.userProfile.birth);
        }
      },
      error: (error) => {
        console.error('Error fetching user profile:', error);
        this.snackBar.open('無法載入個人資料，請稍後再試。', '關閉', { duration: 3000 });
      }
    });
  }

  saveProfile(): void {
    // 姓名為必填：後端以「是否有姓名」判定會員資料是否完成
    if (!this.userProfile.name?.trim()) {
      this.snackBar.open('請填寫姓名。', '關閉', { duration: 3000 });
      return;
    }

    // Ensure birth date is in YYYY-MM-DD format before sending to backend
    const profileToSave = { ...this.userProfile };
    if (profileToSave.birth) {
      profileToSave.birth = this.formatDateForBackend(profileToSave.birth);
    }

    this.saving = true;
    this.userService.updateUserProfile(profileToSave).subscribe({
      next: (data: User) => {
        this.saving = false;
        this.userProfile = data;
        this.authService.setProfileCompleted(!!data.isProfileCompleted);
        // Re-format birth date for display after successful save
        if (this.userProfile.birth) {
          this.userProfile.birth = this.formatDateForInput(this.userProfile.birth);
        }
        this.snackBar.open('個人資料已成功更新！', '關閉', { duration: 3000 });
      },
      error: (error) => {
        this.saving = false;
        console.error('Error updating user profile:', error);
        this.snackBar.open('更新個人資料失敗，請檢查輸入。', '關閉', { duration: 3000 });
      }
    });
  }

  // Helper to format date string for input type="date" (YYYY-MM-DD)
  private formatDateForInput(dateString: string | Date): string {
    if (!dateString) return '';
    const date = new Date(dateString);
    const year = date.getFullYear();
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const day = date.getDate().toString().padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  // Helper to format date string for backend (YYYY-MM-DD or null)
  private formatDateForBackend(dateString: string | Date): string | null {
    if (!dateString) return null;
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return null; // Invalid date
    const year = date.getFullYear();
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const day = date.getDate().toString().padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
