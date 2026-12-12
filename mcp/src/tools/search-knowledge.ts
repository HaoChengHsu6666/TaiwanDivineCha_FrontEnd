import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import type { StorefrontLinks } from '../catalog';
import { DEFAULT_LIMIT, MAX_LIMIT, createRetriever } from '../knowledge/retriever';
import {
  KNOWLEDGE_CATEGORIES,
  KNOWLEDGE_CATEGORY_LABELS,
  KNOWLEDGE_SOURCES,
  TEA_KNOWLEDGE,
  type KnowledgeCategory,
} from '../knowledge/tea-knowledge';
import { READ_ONLY, ok, runTool, type ToolDeps } from './common';

/** 知識庫在模組載入時建一次索引 (約 30 段，微秒等級)，所有連線共用。 */
const retriever = createRetriever(TEA_KNOWLEDGE);

const CATEGORY_GUIDE = KNOWLEDGE_CATEGORIES.map(c => `${c} ${KNOWLEDGE_CATEGORY_LABELS[c]}`).join('、');

const inputSchema = z.object({
  query: z.string().trim().min(1, '請輸入問題或關鍵字').max(200, '問題最多 200 字')
    .describe('使用者的問題或關鍵字，繁體或簡體中文皆可，例如「茶葉開封後可以放多久」「晚上喝哪種茶比較不會失眠」「拆封後還能退貨嗎」'),
  category: z.enum(KNOWLEDGE_CATEGORIES).optional().describe(`只查某一類：${CATEGORY_GUIDE}`),
  limit: z.number().int().min(1).max(MAX_LIMIT).optional().describe(`最多回傳幾段 (1–${MAX_LIMIT}，預設 ${DEFAULT_LIMIT})`),
});

const matchSchema = z.object({
  id: z.string(),
  category: z.enum(KNOWLEDGE_CATEGORIES),
  categoryLabel: z.string(),
  title: z.string(),
  content: z.string().describe('整段內容，回答時以此為準'),
  highlights: z.array(z.string()).describe('這段裡與問題最相關的句子 (原文)'),
  matchedTerms: z.array(z.string()).describe('命中的詞 (含同義詞擴充)'),
  score: z.number().describe('BM25F 相關度，只用來排序，不同查詢之間不可比較'),
  source: z.string().describe('內容依據：官網原文、法規或一般知識'),
  referenceUrl: z.string().describe('官網上的相關頁面'),
});

const outputSchema = z.object({
  query: z.string(),
  normalizedQuery: z.string().describe('正規化後的查詢 (全形轉半形、簡體轉繁體)'),
  category: z.string().nullable().describe('套用的分類篩選'),
  expandedTerms: z.array(z.string()).describe('同義詞擴充加入的詞，例如「失眠」→ 咖啡因、睡前'),
  matches: z.array(matchSchema).describe('依相關度排序；空陣列表示知識庫沒有足夠相關的內容'),
  hint: z.string().nullable().describe('matches 為空時的轉介說明'),
});

export function registerSearchKnowledge(server: McpServer, { links, log }: ToolDeps): void {
  server.registerTool('search_tea_knowledge', {
    title: '茶知識與購物須知',
    description: '查詢好神茶廠的知識庫 (繁體中文、離線檢索，不呼叫後端)：茶葉保存與沖泡、有機驗證與產地、配送與付款期限、'
      + '取消與退貨 (七天解除權)、依時段與體質的飲茶建議、品牌故事與製茶工藝。'
      + '回答這類問題時只根據 matches 的 content 與 highlights，並附上 referenceUrl；'
      + 'source 為「一般飲茶建議」時請照實說明。知識庫沒有農藥檢驗報告等檢驗資料，不要替品牌宣稱做過任何檢驗。'
      + 'matches 為空表示知識庫沒有相關資料：照 hint 轉介，不要自行推測政策、檢驗或健康說法。'
      + '個別茶款、價格、庫存與沖泡參數請改用 search_teas、get_brewing_guide、preview_bundle_pricing。',
    inputSchema,
    outputSchema,
    annotations: READ_ONLY,
  }, async ({ query, category, limit }) => runTool('search_tea_knowledge', log, async () => {
    const result = retriever.search(query, { category, limit });
    return ok({
      query,
      normalizedQuery: result.normalizedQuery,
      category: category ? KNOWLEDGE_CATEGORY_LABELS[category] : null,
      expandedTerms: result.expandedTerms,
      matches: result.hits.map(hit => ({
        id: hit.entry.id,
        category: hit.entry.category,
        categoryLabel: KNOWLEDGE_CATEGORY_LABELS[hit.entry.category],
        title: hit.entry.title,
        content: hit.entry.content,
        highlights: hit.highlights,
        matchedTerms: hit.matchedTerms,
        score: hit.score,
        source: KNOWLEDGE_SOURCES[hit.entry.source],
        referenceUrl: links.page(hit.entry.referenceUrl),
      })),
      hint: result.hits.length ? null : noMatchHint(links, category),
    });
  }));
}

function noMatchHint(links: StorefrontLinks, category: KnowledgeCategory | undefined): string {
  const scope = category ? `「${KNOWLEDGE_CATEGORY_LABELS[category]}」分類裡` : '知識庫';
  const retry = category ? '可以不指定 category 再查一次；' : '';
  return `${scope}沒有足夠相關的內容，請不要自行推測政策、檢驗或健康相關的說法。${retry}`
    + `請使用者參考常見問題 ${links.page('/faq')}，或透過「聯絡我們」表單（不用登入）${links.page('/contact-us')} 詢問客服。`
    + '茶款、價格、庫存與沖泡參數請改用 search_teas、get_brewing_guide、preview_bundle_pricing。';
}
