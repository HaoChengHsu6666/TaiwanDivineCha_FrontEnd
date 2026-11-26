/**
 * 結帳表單規則 (前端)。後端對應：TaiwanDivineCha_BackEnd 的 dto/CreateOrderRequest.java，修改時兩邊必須同步。
 */

/** 收件人手機：09 開頭的 10 位數字 (後端 CreateOrderRequest.MOBILE_REGEX)。 */
export const MOBILE_PATTERN = /^09\d{8}$/;

/** ATM 轉出帳號後五碼。 */
export const ATM_LAST5_PATTERN = /^\d{5}$/;

export const RECIPIENT_NAME_MAX_LENGTH = 50;
export const RECIPIENT_EMAIL_MAX_LENGTH = 100;
export const DELIVERY_ADDRESS_MAX_LENGTH = 200;
export const ORDER_NOTES_MAX_LENGTH = 500;
