import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import {
  CATEGORY_GUIDE,
  CATEGORY_VALUES,
  FLAVOR_TAG_GUIDE,
  FLAVOR_TAG_VALUES,
  profileLabels,
  profileSchema,
  stockStatus,
  stockStatusSchema,
  type StorefrontLinks,
} from '../catalog';
import {
  FLAVOR_TAG_LABELS,
  VARIANT_TYPE_LABELS,
  categoryLabel,
  matchesSearch,
  priceText,
  type FlavorTag,
  type Product,
} from '../storefront';
import { READ_ONLY, ok, runTool, type ToolDeps } from './common';

const MAX_RESULTS = 20;

const inputSchema = z.object({
  keyword: z.string().max(50).optional()
    .describe('關鍵字，比對茶名、分類、描述、產地與特色 (與官網搜尋相同)，例如「梨山」「手工採摘」'),
  category: z.enum(CATEGORY_VALUES).optional().describe(`分類：${CATEGORY_GUIDE}`),
  flavors: z.array(z.enum(FLAVOR_TAG_VALUES)).max(FLAVOR_TAG_VALUES.length).optional()
    .describe(`風味標籤，符合任一即列出、符合越多排越前 (與官網風味輪相同)：${FLAVOR_TAG_GUIDE}`),
});

const variantSchema = z.object({
  sku: z.string().describe('規格 SKU，preview_bundle_pricing 使用'),
  label: z.string(),
  type: z.string().describe('散茶 / 茶包 / 禮盒'),
  price: z.number(),
  stockStatus: stockStatusSchema,
});

const teaSchema = z.object({
  id: z.string().describe('商品代碼，get_brewing_guide 使用'),
  name: z.string(),
  category: z.string(),
  origin: z.string().nullable(),
  priceText: z.string(),
  stockStatus: stockStatusSchema,
  profile: profileSchema.nullable(),
  matchedFlavors: z.array(z.string()),
  variants: z.array(variantSchema),
  productUrl: z.string(),
});

const outputSchema = z.object({
  total: z.number().int().describe('符合的茶款數 (teas 最多列 20 款)'),
  teas: z.array(teaSchema),
  listUrl: z.string().describe('官網上相同篩選條件的商品列表'),
});

export function registerSearchTeas(server: McpServer, { api, links, log }: ToolDeps): void {
  server.registerTool('search_teas', {
    title: '查詢茶品',
    description: '依關鍵字、分類或風味標籤查詢好神茶廠目前上架的茶，回傳價格、各規格的 SKU 與庫存狀態 (有貨 / 少量 / 售完)。'
      + '不帶任何條件即列出全部。preview_bundle_pricing 需要的 SKU、get_brewing_guide 需要的商品代碼都從這裡取得。',
    inputSchema,
    outputSchema,
    annotations: READ_ONLY,
  }, async ({ keyword, category, flavors }) => runTool('search_teas', log, async () => {
    const selected = [...new Set(flavors ?? [])];
    const matches = (await api.listProducts())
      .filter(product => !category || product.category === category)
      .filter(product => matchesSearch(product, keyword ?? ''))
      .map((product, index) => ({ product, index, matched: matchedFlavors(product, selected) }))
      .filter(item => selected.length === 0 || item.matched.length > 0)
      .sort((a, b) => b.matched.length - a.matched.length || a.index - b.index); // 與官網風味輪相同的排序

    return ok({
      total: matches.length,
      teas: matches.slice(0, MAX_RESULTS).map(({ product, matched }) => toTea(product, matched, links)),
      listUrl: links.productList({
        category: category && categoryLabel(category),
        q: keyword?.trim(),
        flavors: selected,
      }),
    });
  }));
}

function matchedFlavors(product: Product, selected: readonly FlavorTag[]): FlavorTag[] {
  const tags = product.teaProfile?.flavorTags ?? [];
  return selected.filter(tag => tags.includes(tag));
}

function toTea(product: Product, matched: readonly FlavorTag[], links: StorefrontLinks): z.infer<typeof teaSchema> {
  return {
    id: product.id,
    name: product.name,
    category: categoryLabel(product.category),
    origin: product.origin ?? null,
    priceText: priceText(product),
    stockStatus: stockStatus(product.totalStock),
    profile: profileLabels(product.teaProfile),
    matchedFlavors: matched.map(tag => FLAVOR_TAG_LABELS[tag]),
    variants: product.variants.map(variant => ({
      sku: variant.sku,
      label: variant.label,
      type: VARIANT_TYPE_LABELS[variant.type] ?? variant.type,
      price: variant.price,
      stockStatus: stockStatus(variant.stock),
    })),
    productUrl: links.product(product.id),
  };
}
