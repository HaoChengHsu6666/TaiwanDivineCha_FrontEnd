import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { PRODUCT_ID_PATTERN } from '../api-client';
import { profileLabels, profileSchema } from '../catalog';
import { categoryLabel, scaleTeaGrams, type ColdBrew, type HotBrew } from '../storefront';
import { READ_ONLY, ok, runTool, toolError, type ToolDeps } from './common';

const BREW_METHODS = ['hot', 'cold'] as const;
const METHOD_LABELS = { hot: '熱泡', cold: '冷泡' } as const;

const inputSchema = z.object({
  productId: z.string()
    .regex(PRODUCT_ID_PATTERN, '商品代碼格式不正確 (英數字、- 或 _，例如 Lishan_Green_Tea)；請先用 search_teas 查詢。')
    .describe('商品代碼 (search_teas 回傳的 id)，例如 Lishan_Green_Tea'),
  method: z.enum(BREW_METHODS).optional().describe('只要熱泡 (hot) 或冷泡 (cold)；省略則兩種都回傳'),
  waterMl: z.number().int().min(50).max(3000).optional()
    .describe('想用的水量 (ml)。依建議的茶水比例換算茶葉克數 (0.5 g 為單位)；省略則用建議水量'),
});

const ratioSchema = z.object({ teaGrams: z.number(), waterMl: z.number() }).describe('建議的茶水比例 (換算的依據)');

const hotSchema = z.object({
  waterTempC: z.number(),
  teaGrams: z.number(),
  waterMl: z.number(),
  infusionSeconds: z.array(z.number()).describe('第 1、2、3 泡的浸泡秒數'),
  baseRatio: ratioSchema,
  steps: z.array(z.string()),
});

const coldSchema = z.object({
  teaGrams: z.number(),
  waterMl: z.number(),
  steepHours: z.number(),
  baseRatio: ratioSchema,
  steps: z.array(z.string()),
});

const outputSchema = z.object({
  productId: z.string(),
  name: z.string(),
  category: z.string(),
  profile: profileSchema.nullable(),
  hot: hotSchema.nullable(),
  cold: coldSchema.nullable(),
  productUrl: z.string().describe('商品頁，有沖泡計時器'),
});

export function registerBrewingGuide(server: McpServer, { api, links, log }: ToolDeps): void {
  server.registerTool('get_brewing_guide', {
    title: '沖泡建議',
    description: '取得一款茶的熱泡 / 冷泡建議：水溫、茶葉克數、水量、每泡秒數或冷泡時數。'
      + '提供 waterMl 時，依建議比例換算茶葉克數 (與官網商品頁的沖泡助手相同算法)。',
    inputSchema,
    outputSchema,
    annotations: READ_ONLY,
  }, async ({ productId, method, waterMl }) => runTool('get_brewing_guide', log, async () => {
    const product = await api.getProduct(productId);
    if (!product) {
      return toolError(`找不到商品「${productId}」，可能代碼有誤或已下架。請先用 search_teas 查詢商品代碼。`);
    }
    const guide = product.brewGuide;
    if (!guide || (!guide.hot && !guide.cold)) {
      return toolError(`「${product.name}」沒有沖泡建議 (例如禮盒)。`);
    }
    if (method && !guide[method]) {
      const other = method === 'hot' ? 'cold' : 'hot';
      return toolError(`「${product.name}」沒有${METHOD_LABELS[method]}建議，只有${METHOD_LABELS[other]}。`);
    }

    return ok({
      productId: product.id,
      name: product.name,
      category: categoryLabel(product.category),
      profile: profileLabels(product.teaProfile),
      hot: guide.hot && method !== 'cold' ? hotBrew(guide.hot, waterMl) : null,
      cold: guide.cold && method !== 'hot' ? coldBrew(guide.cold, waterMl) : null,
      productUrl: links.product(product.id),
    });
  }));
}

function hotBrew(hot: HotBrew, targetMl: number | undefined): z.infer<typeof hotSchema> {
  const waterMl = targetMl ?? hot.waterMl;
  const teaGrams = targetMl ? scaleTeaGrams(hot.teaGrams, hot.waterMl, targetMl) : hot.teaGrams;
  return {
    waterTempC: hot.waterTempC,
    teaGrams,
    waterMl,
    infusionSeconds: hot.infusionSeconds,
    baseRatio: { teaGrams: hot.teaGrams, waterMl: hot.waterMl },
    steps: [
      `水溫 ${hot.waterTempC}°C`,
      `茶葉 ${teaGrams} g、熱水 ${waterMl} ml`,
      ...hot.infusionSeconds.map((seconds, i) => `第 ${i + 1} 泡浸泡 ${seconds} 秒`),
    ],
  };
}

function coldBrew(cold: ColdBrew, targetMl: number | undefined): z.infer<typeof coldSchema> {
  const waterMl = targetMl ?? cold.waterMl;
  const teaGrams = targetMl ? scaleTeaGrams(cold.teaGrams, cold.waterMl, targetMl) : cold.teaGrams;
  return {
    teaGrams,
    waterMl,
    steepHours: cold.steepHours,
    baseRatio: { teaGrams: cold.teaGrams, waterMl: cold.waterMl },
    steps: [
      `茶葉 ${teaGrams} g 放入 ${waterMl} ml 冷開水`,
      `冷藏浸泡 ${cold.steepHours} 小時後濾掉茶葉`,
    ],
  };
}
