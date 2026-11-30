import { Component, OnInit } from '@angular/core';
import { NonNullableFormBuilder } from '@angular/forms';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { finalize } from 'rxjs';
import { AdminUserService } from '../../core/services/admin-user.service';
import { AdminUser, USER_ROLE_LABELS, UserRole } from '../../core/models/admin-user.model';
import { PageResponse } from '../../core/models/order.model';

const DEFAULT_PAGE_SIZE = 20;

/**
 * 後台會員管理 /admin/users：搜尋 (email / 姓名)、角色篩選、分頁 (條件放在網址查詢參數)，
 * 以及「設為管理員 / 降為一般會員」(列內二次確認)。自己那一列只顯示「目前帳號」，不能改自己的權限。
 * 後端另有保護：不能改自己、至少保留一位管理員 (409)。
 */
@Component({
  selector: 'app-admin-user-list',
  templateUrl: './admin-user-list.component.html',
  styleUrls: ['./admin-user-list.component.scss']
})
export class AdminUserListComponent implements OnInit {
  result?: PageResponse<AdminUser>;
  loading = false;
  errorMessage = '';
  /** 正在確認變更權限的會員 (同時只開一列)。 */
  confirmingId: number | null = null;
  /** 請求進行中的會員 (停用按鈕，避免重複送出)。 */
  updatingId: number | null = null;

  readonly roleLabels = USER_ROLE_LABELS;
  readonly roleOptions = Object.keys(USER_ROLE_LABELS) as UserRole[];

  readonly filterForm = this.fb.group({
    q: '',
    role: '',
  });

  private page = 0;
  private size = DEFAULT_PAGE_SIZE;

  constructor(
    private fb: NonNullableFormBuilder,
    private adminUserService: AdminUserService,
    private route: ActivatedRoute,
    private router: Router,
    private snackBar: MatSnackBar
  ) { }

  ngOnInit(): void {
    this.route.queryParamMap.subscribe(params => {
      this.filterForm.setValue({
        q: params.get('q') ?? '',
        role: params.get('role') ?? '',
      });
      this.page = Math.max(Number(params.get('page')) || 0, 0);
      this.size = Number(params.get('size')) || DEFAULT_PAGE_SIZE;
      this.load();
    });
  }

  /** 變更後的目標角色：管理員 → 一般會員，一般會員 → 管理員。 */
  targetRole(user: AdminUser): UserRole {
    return user.role === 'ADMIN' ? 'USER' : 'ADMIN';
  }

  actionLabel(user: AdminUser): string {
    return user.role === 'ADMIN' ? '降為一般會員' : '設為管理員';
  }

  search(): void {
    this.navigate({ ...this.filterParams(), page: null });
  }

  clear(): void {
    this.filterForm.reset();
    this.navigate({ q: null, role: null, page: null });
  }

  goToPage(page: number): void {
    this.navigate({ ...this.filterParams(), page: page > 0 ? page : null });
  }

  startChange(user: AdminUser): void {
    if (!user.self) {
      this.confirmingId = user.userId;
    }
  }

  cancelChange(): void {
    if (this.updatingId === null) {
      this.confirmingId = null;
    }
  }

  confirmChange(user: AdminUser): void {
    if (this.updatingId !== null || user.self) {
      return;
    }
    const role = this.targetRole(user);
    this.updatingId = user.userId;
    this.adminUserService.changeRole(user.userId, role)
      .pipe(finalize(() => this.updatingId = null))
      .subscribe({
        next: (updated) => {
          this.confirmingId = null;
          this.snackBar.open(`已將 ${updated.email} 設為${this.roleLabels[updated.role]}`, '關閉', { duration: 4000 });
          this.load();
        },
        error: (err: HttpErrorResponse) => {
          this.confirmingId = null;
          // 409：改自己 / 最後一位管理員；403：自己已不是管理員 (例如剛被其他管理員降級)
          this.snackBar.open(err.error?.message || '變更權限失敗，請稍後再試。', '關閉', { duration: 6000 });
          this.load();
        }
      });
  }

  private load(): void {
    this.loading = true;
    this.errorMessage = '';
    const filters = this.filterForm.getRawValue();
    this.adminUserService.search({
      q: filters.q.trim(),
      role: filters.role as UserRole | '',
      page: this.page,
      size: this.size,
    }).subscribe({
      next: (result) => {
        this.result = result;
        this.loading = false;
      },
      error: (err: HttpErrorResponse) => {
        this.loading = false;
        this.errorMessage = err.error?.message || '無法載入會員列表，請稍後再試。';
      }
    });
  }

  private filterParams(): Params {
    const { q, role } = this.filterForm.getRawValue();
    return { q: q.trim() || null, role: role || null };
  }

  /** 網址不變時 (例如再按一次搜尋) 路由不會觸發，直接重新載入。 */
  private navigate(queryParams: Params): void {
    const target = this.router.createUrlTree([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge' });
    if (this.router.serializeUrl(target) === this.router.url) {
      this.load();
    } else {
      this.router.navigateByUrl(target);
    }
  }
}
