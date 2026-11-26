/**
 * 本店 ATM 收款帳戶，顯示在結帳頁與訂單完成頁。
 * 注意：目前是遮蔽過的示範帳號 (沿用原結帳頁內容)，正式上線前需換成實際收款帳戶。
 */
export const SHOP_ATM_ACCOUNT = {
  bankCode: '013',
  bankName: '國泰世華',
  accountNumber: 'XXXXXXXX9876',
  accountName: '好神茶廠股份有限公司',
} as const;

/** 超商取貨付款期限 (到店後天數)。 */
export const PICKUP_PAYMENT_DAYS = 3;
