/**
 * 密碼規則 (前端)：設定 / 重設密碼時使用；登入表單不套用 (只檢查必填，由後端比對)。
 * 後端對應檔：TaiwanDivineCha_BackEnd/src/main/java/com/chrishsu/taiwanDivineCha/constant/PasswordPolicy.java，
 * 修改時兩邊必須同步 (後端的 PasswordPolicyTest 列出了各種合法 / 不合法的範例)。
 */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 64;
export const PASSWORD_SPECIAL_CHARS = '@$!%*?&';

/** 8–64 字元，需含小寫、大寫、數字及 @$!%*?& 其一，且不可含其他字元。 */
export const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,64}$/;

export const PASSWORD_HINT =
  `${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} 碼，需包含大寫、小寫英文字母、數字及特殊符號 (${PASSWORD_SPECIAL_CHARS})`;

export const PASSWORD_PATTERN_ERROR =
  `需包含大寫、小寫英文字母、數字及特殊符號 (${PASSWORD_SPECIAL_CHARS})，且不可含其他字元`;
