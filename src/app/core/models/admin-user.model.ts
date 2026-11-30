/**
 * 後台會員管理 (/api/admin/users，僅 ADMIN)。對應後端 dto/admin/AdminUserDto。
 * 不含密碼或任何 token。
 */
export type UserRole = 'USER' | 'ADMIN';

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  USER: '一般會員',
  ADMIN: '管理員',
};

export interface AdminUser {
  userId: number;
  email: string;
  name: string | null;
  mobile: string | null;
  role: UserRole;
  isEmailVerified: boolean;
  createdDate: string;
  /** 目前登入的管理員本人 (不能變更自己的權限)。 */
  self: boolean;
}

export interface AdminUserSearch {
  q?: string;
  role?: UserRole | '';
  page?: number;
  size?: number;
}
