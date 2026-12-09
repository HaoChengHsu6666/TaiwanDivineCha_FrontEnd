import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { SKU_PATTERN, type CartPreview, type CartPreviewItem } from '../api-client';
import { stockStatus, stockStatusSchema } from '../catalog';
import type { Product, ProductVariant } from '../storefront';
import { READ_ONLY, ok, runTool, toolError, type ToolDeps } from './common';

const MAX_LINES = 20;
const MAX_QUANTITY = 99;
/** 與後端 AdminCouponRequest 的優惠碼規則相同 (3–32 個英數字、- 或 _)；大小寫由後端統一。 */
const COUPON_PATTERN = /^[A-Za-z0-9_-]{3,32}$/;

export const PREVIEW_DISCLAIMER =
  '這是伺服器試算，不會建立訂單，也不保留庫存、價格或優惠碼名額；實際金額以結帳時後端重新計算為準。';

const inputSchema = z.object({
  items: z.array(z.object({
    sku: z.string()
      .regex(SKU_PATTERN, 'SKU 格式不正確；請用 search_teas 回傳的 SKU。')
      .describe('規格 SKU (search_teas 回傳)，例如 Lishan_Green_Tea-LL150'),
    quantity: z.number().int().min(1).max(MAX_QUANTITY).describe(`數量 (1–${MAX_QUANTITY})`),
  })).min(1).max(MAX_LINES).describe(`要試算的規格與數量 (最多 ${MAX_LINES} 筆)`),
  couponCode: z.string()
    .regex(COUPON_PATTERN, '優惠碼為 3–32 個英數字、- 或 _。')
    .optional()
    .describe('優惠碼 (可省略)，例如 TEA100'),
});

const outputSchema = z.object({
  nonBinding: z.literal(true).describe('只是試算'),
  disclaimer: z.string(),
  lines: z.array(z.object({
    sku: z.string(),
    productName: z.string(),
    variantLabel: z.string(),
    unitPrice: z.number(),
    quantity: z.number().int(),
    lineSubtotal: z.number(),
    purchasable: z.boolean().describe('false = 已下架，不計入金額'),
    stockStatus: stockStatusSchema,
  })),
  totalQuantity: z.number().int(),
  subtotal: z.number().describe('商品小計 (原價)'),
  promotion: z.object({
    name: z.string(),
    description: z.string().nullable(),
    discount: z.number(),
  }).nullable().describe('套用的自動促銷 (最多一個)'),
  promotionHint: z.string().nullable().describe('還沒達到促銷時，差多少'),
  coupon: z.object({
    code: z.string(),
    description: z.string().nullable(),
    discount: z.number(),
  }).nullable(),
  couponError: z.string().nullable().describe('優惠碼不能用的原因 (門檻以促銷後金額計算)'),
  shippingFee: z.number(),
  finalTotal: z.number().describe('應付金額'),
  notices: z.array(z.string()).describe('下架、售完或數量超過庫存的提醒'),
});

type Quote = z.infer<typeof outputSchema>;

export function registerBundlePricing(server: McpServer, { api, log }: ToolDeps): void {
  server.registerTool('preview_bundle_pricing', {
    title: '組合價格試算',
    description: '用好神茶廠後端 (PricingService，與結帳同一套規則) 試算一組商品的價格：'
      + '先套用一個自動促銷，再以「促銷後金額」檢查優惠碼門檻，最後加運費。'
      + '所有金額都是伺服器算的，請直接引用，不要自行加減。這只是試算：不會下單，也不保留庫存、價格或優惠碼名額。',
    inputSchema,
    outputSchema,
    annotations: READ_ONLY,
  }, async ({ items, couponCode }) => runTool('preview_bundle_pricing', log, async () => {
    const index = skuIndex(await api.listProducts());
    const unknown = [...new Set(items.map(item => item.sku).filter(sku => !index.has(sku.toUpperCase())))];
    if (unknown.length > 0) {
      return toolError(`找不到以下 SKU (可能拼錯或已下架)：${unknown.join('、')}。請先用 search_teas 查詢目前可購買的規格。`);
    }

    const lines = items.map(item => ({ variantId: index.get(item.sku.toUpperCase())!.id, quantity: item.quantity }));
    return ok(toQuote(await api.previewCart(lines, couponCode)));
  }));
}

/** SKU (不分大小寫) → 規格。前台 API 只回傳上架的商品與規格，所以下架的 SKU 會被當成找不到。 */
function skuIndex(products: readonly Product[]): Map<string, ProductVariant> {
  const index = new Map<string, ProductVariant>();
  for (const product of products) {
    for (const variant of product.variants) {
      index.set(variant.sku.toUpperCase(), variant);
    }
  }
  return index;
}

/** 原樣轉述後端的金額，不重算任何一個數字。 */
function toQuote(preview: CartPreview): Quote {
  const lines = (preview.lines ?? []).map(line => ({
    sku: line.sku ?? '',
    productName: line.productName ?? '',
    variantLabel: line.variantLabel ?? '',
    unitPrice: line.price ?? 0,
    quantity: line.quantity ?? 0,
    lineSubtotal: line.subtotal ?? 0,
    purchasable: line.active !== false,
    stockStatus: stockStatus(line.stock),
  }));
  return {
    nonBinding: true,
    disclaimer: PREVIEW_DISCLAIMER,
    lines,
    totalQuantity: preview.totalQuantity,
    subtotal: preview.itemsSubtotal,
    promotion: preview.promotion
      ? { name: preview.promotion.name, description: preview.promotion.description ?? null, discount: preview.promotionDiscount }
      : null,
    promotionHint: preview.promotionHint ?? null,
    coupon: preview.coupon
      ? { code: preview.coupon.code, description: preview.coupon.description ?? null, discount: preview.couponDiscount }
      : null,
    couponError: preview.couponError ?? null,
    shippingFee: preview.shippingFee,
    finalTotal: preview.finalTotal,
    notices: (preview.lines ?? []).flatMap(notice),
  };
}

/** 只說明狀況，不透露實際庫存數字。 */
function notice(line: CartPreviewItem): string[] {
  const name = `「${line.productName ?? line.sku ?? ''}（${line.variantLabel ?? ''}）」`;
  if (line.active === false) {
    return [`${name}已下架，不計入金額。`];
  }
  const stock = line.stock ?? 0;
  if (stock <= 0) {
    return [`${name}目前售完，實際下單會失敗。`];
  }
  if ((line.quantity ?? 0) > stock) {
    return [`${name}數量超過目前庫存，實際下單會失敗。`];
  }
  return [];
}
