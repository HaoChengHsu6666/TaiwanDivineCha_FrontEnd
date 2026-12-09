import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { FLAVOR_TAG_GUIDE, FLAVOR_TAG_VALUES, stockStatus, stockStatusSchema } from '../catalog';
import {
  MAX_AROMAS,
  categoryLabel,
  priceText,
  rankTeas,
  type BodyPreference,
  type BrewPreference,
  type DrinkTime,
  type QuizAnswers,
} from '../storefront';
import { READ_ONLY, ok, runTool, type ToolDeps } from './common';

/** 官網找茶結果也是前 3 名。 */
const TOP_MATCHES = 3;

const TIMES = ['morning', 'afternoon', 'evening'] as const satisfies readonly DrinkTime[];
const BODIES = ['fresh', 'floral', 'mellow', 'bold'] as const satisfies readonly BodyPreference[];
const BREWS = ['hot', 'cold', 'either'] as const satisfies readonly BrewPreference[];

const inputSchema = z.object({
  time: z.enum(TIMES).describe('飲用時段：morning 早上提神、afternoon 午後悠閒、evening 晚上放鬆 (不想影響睡眠)'),
  body: z.enum(BODIES).describe('喜歡的口感：fresh 清爽鮮綠、floral 花果清香、mellow 醇厚焙火、bold 濃郁甘甜'),
  aromas: z.array(z.enum(FLAVOR_TAG_VALUES)).max(MAX_AROMAS).optional()
    .describe(`喜歡的香氣，最多 ${MAX_AROMAS} 個 (可省略)：${FLAVOR_TAG_GUIDE}`),
  brew: z.enum(BREWS).describe('沖泡方式：hot 熱泡、cold 冷泡、either 都可以'),
});

const outputSchema = z.object({
  answers: z.object({
    time: z.enum(TIMES),
    body: z.enum(BODIES),
    aromas: z.array(z.enum(FLAVOR_TAG_VALUES)),
    brew: z.enum(BREWS),
  }),
  matches: z.array(z.object({
    rank: z.number().int(),
    id: z.string(),
    name: z.string(),
    category: z.string(),
    score: z.number().describe('契合度 0–100'),
    reasons: z.array(z.string()),
    priceText: z.string(),
    stockStatus: stockStatusSchema,
    productUrl: z.string(),
  })),
  shareUrl: z.string().describe('官網找茶測驗的同一份結果 (/tea-finder?…)，可分享'),
  catalogUrl: z.string().nullable().describe('在官網商品列表標示「為你推薦」'),
});

export function registerRecommendTea(server: McpServer, { api, links, log }: ToolDeps): void {
  server.registerTool('recommend_tea', {
    title: '找茶推薦',
    description: '依飲用時段、口感、香氣與沖泡方式推薦 3 款茶 (契合度 0–100 與理由)。'
      + '計分程式與官網 /tea-finder 測驗共用，所以結果相同；shareUrl 打開就是官網上的同一份推薦。',
    inputSchema,
    outputSchema,
    annotations: READ_ONLY,
  }, async ({ time, body, aromas, brew }) => runTool('recommend_tea', log, async () => {
    const answers: QuizAnswers = { time, body, brew, aromas: [...new Set(aromas ?? [])] };
    const top = rankTeas(await api.listProducts(), answers).slice(0, TOP_MATCHES);

    return ok({
      answers: { time, body, aromas: answers.aromas, brew },
      matches: top.map(({ product, score, reasons }, index) => ({
        rank: index + 1,
        id: product.id,
        name: product.name,
        category: categoryLabel(product.category),
        score,
        reasons,
        priceText: priceText(product),
        stockStatus: stockStatus(product.totalStock),
        productUrl: links.product(product.id),
      })),
      shareUrl: links.teaFinder(answers),
      catalogUrl: top.length > 0 ? links.productList({ recommended: top.map(match => match.product.id) }) : null,
    });
  }));
}
