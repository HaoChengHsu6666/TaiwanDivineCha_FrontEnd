import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { createRetriever, MAX_LIMIT, splitSentences, type KnowledgeRetriever } from '../src/knowledge/retriever';
import {
  KNOWLEDGE_CATEGORIES,
  KNOWLEDGE_SOURCES,
  TEA_KNOWLEDGE,
  type KnowledgeEntry,
} from '../src/knowledge/tea-knowledge';
import { CHAR_PAIRS, normalize, tokenize } from '../src/knowledge/text';
import { CAFFEINE_LEVELS, CAFFEINE_LEVEL_LABELS, PICKUP_PAYMENT_DAYS, STORE_CHAINS, STORE_CHAIN_LABELS } from '../src/storefront';
import { STOREFRONT, connectClient, fakeBackend, textOf } from './fake-backend';

const retriever = createRetriever(TEA_KNOWLEDGE);
const ids = (r: KnowledgeRetriever, query: string, options?: Parameters<KnowledgeRetriever['search']>[1]) =>
  r.search(query, options).hits.map(hit => hit.entry.id);

/** 官網頁面的原始碼 (知識庫必須和它們一致)。 */
const page = (path: string) => readFileSync(new URL(`../../src/app/${path}`, import.meta.url), 'utf8');

describe('text normalization and tokenization', () => {
  it('maps simplified and full-width input onto the traditional text of the knowledge base', () => {
    expect(normalize('茶叶开封后能放多久')).toBe('茶葉開封後能放多久');
    expect(normalize('农药残留检验报告')).toBe('農藥殘留檢驗報告');
    expect(normalize('ＡＴＭ转账，ＳＧＳ　７天')).toBe('atm轉帳,sgs 7天');
    expect(normalize('臺灣的茶')).toBe('台灣的茶');
  });

  it('keeps the character table one-directional (no chains, no duplicates)', () => {
    const from = CHAR_PAIRS.map(pair => [...pair][0]!);
    expect(CHAR_PAIRS.every(pair => [...pair].length === 2 && pair[0] !== pair[1])).toBe(true);
    expect(new Set(from).size).toBe(from.length);
    for (const pair of CHAR_PAIRS) {
      expect(from, `${pair[1]} 不應該再被替換`).not.toContain(pair[1]);
    }
  });

  it('emits Chinese bigrams and unigrams, words and number + unit tokens, minus stop words', () => {
    const terms = tokenize(normalize('茶葉保存期限是 2 年嗎？SGS 檢驗、7-ELEVEN 取貨'));
    const of = (kind: string) => terms.filter(t => t.kind === kind).map(t => t.text);

    expect(of('bigram')).toEqual(expect.arrayContaining(['茶葉', '保存', '期限', '檢驗', '取貨']));
    expect(of('bigram')).not.toContain('限是'); // 含繫詞「是」的雙字詞不算詞
    expect(of('word')).toEqual(expect.arrayContaining(['2年', 'sgs', '7-eleven']));
    expect(of('unigram')).toContain('茶');
    expect(of('unigram')).not.toContain('是');
    expect(tokenize(normalize('請問可以嗎？')).filter(t => t.kind !== 'unigram')).toEqual([]);
  });
});

describe('retrieval ranking', () => {
  it.each([
    ['茶葉開封後可以放多久？', 'storage-shelf-life'],
    ['茶葉要怎麼保存才不會受潮', 'storage-how-to'],
    ['冷泡茶隔夜還能喝嗎', 'cold-brew-storage'],
    ['熱泡可以回沖幾次', 'brewing-reinfusion'],
    ['一次要放幾克茶葉', 'brewing-ratio'],
    ['冷泡跟熱泡差在哪', 'brewing-hot-vs-cold'],
    ['金萱的奶香是加香精嗎', 'safety-no-additives'],
    ['ATM 轉帳要在幾天內付款', 'order-atm-payment'],
    ['超商取貨可以選哪些超商', 'order-delivery-options'],
    ['取消訂單', 'order-cancel'],
    ['不登入可以買嗎', 'order-member-guest'],
    ['空腹喝茶會不會傷胃', 'wellness-empty-stomach'],
    ['重焙火的茶比較不傷胃嗎', 'wellness-roast-stomach'],
    ['孕婦可以喝茶嗎', 'wellness-special-groups'],
    ['什麼是殺青', 'craft-process'],
    ['東方美人為什麼有蜜香', 'craft-oxidation'],
    ['好交流好神韻好舒心是什麼', 'brand-values'],
    ['你們的品牌有多久的歷史', 'brand-heritage'],
    ['茶葉過期了還能喝嗎', 'storage-shelf-life'],
    ['泡茶水溫幾度', 'brewing-temperature'],
    ['用什麼水泡茶比較好', 'brewing-water-awakening'],
    ['多久會到貨', 'order-shipping-time'],
    ['可以刷卡嗎', 'order-delivery-options'],
    ['七天鑑賞期', 'order-return-7day'],
    ['喝茶可以減肥嗎', 'wellness-special-groups'],
  ])('%s → %s', (query, expected) => {
    expect(ids(retriever, query)[0]).toBe(expected);
  });

  it('answers the opened-package return question with both return chunks first', () => {
    expect(ids(retriever, '收到茶葉拆封後不喜歡可以退貨嗎').slice(0, 2).sort()).toEqual(['order-return-7day', 'order-return-opened']);
  });

  it('ranks simplified and full-width questions exactly like their traditional form', () => {
    const traditional = retriever.search('茶葉開封後能放多久');
    const simplified = retriever.search('茶叶开封后能放多久');
    expect(simplified.normalizedQuery).toBe('茶葉開封後能放多久');
    expect(simplified.hits.map(h => [h.entry.id, h.score])).toEqual(traditional.hits.map(h => [h.entry.id, h.score]));

    expect(ids(retriever, '有机认证有证书吗')[0]).toBe('safety-organic');
    expect(ids(retriever, 'ＡＴＭ转账期限')[0]).toBe('order-atm-payment');
  });

  it('returns readable matched phrases and highlight sentences taken from the content', () => {
    const [organic] = retriever.search('有机认证有证书吗').hits;
    expect(organic!.matchedTerms).toEqual(['有機認證', '證書', '有機驗證', '有機標章']);

    const [coldBrew] = retriever.search('冷泡茶隔夜還能喝嗎').hits;
    expect(coldBrew!.highlights.length).toBeGreaterThan(0);
    expect(coldBrew!.highlights.length).toBeLessThanOrEqual(2);
    for (const sentence of coldBrew!.highlights) {
      expect(coldBrew!.entry.content).toContain(sentence.replace(/…$/, ''));
    }
    expect(coldBrew!.highlights.join('')).toContain('24 小時內喝完');

    // 最相關的是第二句 (冷泡回沖)，不是第一句
    const [reinfusion] = retriever.search('冷泡茶可以回沖嗎').hits;
    expect(reinfusion!.entry.id).toBe('brewing-reinfusion');
    expect(reinfusion!.highlights.some(sentence => sentence.includes('冷藏 12 小時以上'))).toBe(true);
  });

  it('boosts title matches over the same word in the body (BM25F field weights)', () => {
    const corpus = [
      entry('body', '品飲筆記', '這段內文提到烘焙兩次：烘焙的溫度與時間都很重要。', ['筆記']),
      entry('title', '烘焙', '這段內文完全沒有提到那個詞，只講別的事情。', ['工序']),
    ];
    const boosted = createRetriever(corpus, { synonyms: [], minStrongScore: 0, relativeCutoff: 0 });
    const flat = createRetriever(corpus, { synonyms: [], minStrongScore: 0, relativeCutoff: 0, fieldWeights: { title: 1, keywords: 1, content: 1 } });

    expect(ids(boosted, '烘焙')).toEqual(['title', 'body']);
    expect(ids(flat, '烘焙')).toEqual(['body', 'title']); // 不加權時，內文出現兩次的段落反而排前面
  });

  it('ranks a whole-word (bigram) match above scattered single characters', () => {
    const corpus = [
      entry('word', '說明一', '這段提到烘焙。', ['其他']),
      entry('chars', '說明二', '烘乾的衣服、焙子、香菜與氣球。', ['雜項']),
    ];
    const r = createRetriever(corpus, { synonyms: [], minStrongScore: 0, relativeCutoff: 0 });
    expect(ids(r, '烘焙香氣')).toEqual(['word', 'chars']);
  });

  it('boosts keyword matches over a single body mention', () => {
    const corpus = [
      entry('body', '說明一', '這段內文只提到一次醒茶。', ['其他']),
      entry('keyword', '說明二', '這段內文沒有那個詞。', ['醒茶']),
    ];
    const boosted = createRetriever(corpus, { synonyms: [], minStrongScore: 0, relativeCutoff: 0 });
    expect(ids(boosted, '醒茶')).toEqual(['keyword', 'body']);
  });
});

describe('domain synonym expansion', () => {
  it('bridges everyday wording to the knowledge base terms', () => {
    const result = retriever.search('晚上睡不著');
    expect(result.expandedTerms).toEqual(expect.arrayContaining(['咖啡因', '低咖啡因']));
    expect(result.hits[0]!.entry.id).toBe('wellness-caffeine-timing');
    expect(result.hits[0]!.matchedTerms).toContain('咖啡因');

    expect(retriever.search('茶葉過期了還能喝嗎').expandedTerms).toEqual(expect.arrayContaining(['保存期限', '防潮']));
  });

  it.each([
    ['可以退錢嗎', 'order-return-7day'],
    ['小七可以拿嗎', 'order-delivery-options'],
  ])('finds %s only through the synonyms (→ %s)', (query, expected) => {
    expect(ids(retriever, query)[0]).toBe(expected);
    expect(ids(createRetriever(TEA_KNOWLEDGE, { synonyms: [] }), query)).toEqual([]);
  });

  it('does not report a term the user already typed as an expansion', () => {
    expect(retriever.search('睡前喝什麼').expandedTerms).not.toContain('睡前');
  });
});

describe('category filter, limit and relevance cutoff', () => {
  it('restricts the results to one category', () => {
    const all = ids(retriever, '期限', { limit: MAX_LIMIT });
    expect(all).toEqual(expect.arrayContaining(['storage-shelf-life', 'order-atm-payment']));

    const orders = retriever.search('期限', { category: 'ORDER_POLICY', limit: MAX_LIMIT }).hits;
    expect(orders.length).toBeGreaterThan(0);
    expect(orders.every(hit => hit.entry.category === 'ORDER_POLICY')).toBe(true);
    expect(orders.map(hit => hit.entry.id)).toContain('order-atm-payment');

    expect(ids(retriever, '期限', { category: 'STORAGE_BREWING' })).not.toContain('order-atm-payment');
    expect(ids(retriever, '退貨', { category: 'BRAND_CRAFT' })).toEqual([]);
  });

  it('returns 3 chunks by default, at most 5, sorted by score', () => {
    const many = retriever.search('茶葉保存、冷泡熱泡與回沖', { limit: MAX_LIMIT }).hits;
    expect(many).toHaveLength(MAX_LIMIT);
    expect(many.map(h => h.score)).toEqual([...many.map(h => h.score)].sort((a, b) => b - a));

    expect(retriever.search('茶葉保存、冷泡熱泡與回沖').hits).toHaveLength(3);
    expect(retriever.search('茶葉保存、冷泡熱泡與回沖', { limit: 1 }).hits).toHaveLength(1);
    // 關掉門檻讓每一段都合格，limit 仍然最多 5
    const everything = createRetriever(TEA_KNOWLEDGE, { minStrongScore: 0, relativeCutoff: 0 });
    expect(everything.search('茶葉保存', { limit: 99 }).hits).toHaveLength(MAX_LIMIT);
  });

  it('drops chunks far below the best one instead of padding the list', () => {
    expect(ids(retriever, '有機認證')).toEqual(['safety-organic']);
  });

  it.each([
    '今天台北天氣如何',
    'bitcoin price today',
    '推薦一支手機',
    '明天會不會下雨要不要帶傘出門',
    '幫我寫一首關於秋天的詩',
    '台積電股價多少',
    '我想訂一張去日本的機票',
    '最便宜的茶是哪一款',
    '請問你們幾點營業',
    '你好',
    '???',
  ])('returns nothing for the off-topic question %j', query => {
    expect(retriever.search(query).hits).toEqual([]);
  });
});

describe('knowledge base content', () => {
  it('has unique ids, all five categories and complete entries', () => {
    expect(new Set(TEA_KNOWLEDGE.map(e => e.id)).size).toBe(TEA_KNOWLEDGE.length);
    for (const category of KNOWLEDGE_CATEGORIES) {
      expect(TEA_KNOWLEDGE.filter(e => e.category === category).length, category).toBeGreaterThanOrEqual(3);
    }
    for (const e of TEA_KNOWLEDGE) {
      expect(e.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(e.keywords.length, e.id).toBeGreaterThanOrEqual(5);
      expect([...e.content].length, e.id).toBeGreaterThan(80);
      expect([...e.content].length, e.id).toBeLessThanOrEqual(320);
      expect(KNOWLEDGE_SOURCES[e.source]).toBeDefined();
    }
  });

  it('splits into whole sentences for highlights (no bracket or quote left open)', () => {
    for (const e of TEA_KNOWLEDGE) {
      for (const sentence of splitSentences(e.content)) {
        for (const [open, close] of [['（', '）'], ['「', '」'], ['《', '》']]) {
          expect(sentence.split(open!).length, `${e.id}: ${sentence}`).toBe(sentence.split(close!).length);
        }
      }
    }
  });

  it('links only to routes the Angular app actually has', () => {
    const routes = new Set([...page('app-routing.module.ts').matchAll(/path: '([^']*)'/g)].map(m => m[1]));
    for (const e of TEA_KNOWLEDGE) {
      expect(routes, `${e.id}: ${e.referenceUrl}`).toContain(e.referenceUrl.slice(1));
    }
  });

  it.each([
    // 官網常見問題 (/faq)
    ['faq/faq.component.html', 'storage-shelf-life', '茶葉的保存期限大約是 2 年'],
    ['faq/faq.component.html', 'brewing-temperature', '95-100°C'],
    ['faq/faq.component.html', 'brewing-temperature', '50-60 秒'],
    ['faq/faq.component.html', 'brewing-temperature', '85-90°C'],
    ['faq/faq.component.html', 'brewing-ratio', '1 : 15'],
    ['faq/faq.component.html', 'brewing-ratio', '1 : 30'],
    ['faq/faq.component.html', 'brewing-ratio', '1 : 50-100'],
    ['faq/faq.component.html', 'brewing-hot-vs-cold', '4°C'],
    ['faq/faq.component.html', 'brewing-hot-vs-cold', '6-8 小時'],
    ['faq/faq.component.html', 'brewing-reinfusion', '4-6 次'],
    ['faq/faq.component.html', 'brewing-reinfusion', '12 小時'],
    ['faq/faq.component.html', 'cold-brew-storage', '24 小時'],
    // 首頁 (/)
    ['home/home.component.html', 'brand-heritage', '五代製茶家族，2023 年創立 Teavine 品牌'],
    ['home/home.component.html', 'brand-heritage', '五代'],
    ['home/home.component.html', 'brand-heritage', '53年'],
    ['home/home.component.html', 'safety-organic', '國家有機茶葉認證'],
    ['home/home.component.html', 'brand-regions', '頂湖茶區'],
    ['home/home.component.html', 'brand-regions', '華崗茶區'],
    ['home/home.component.html', 'brand-regions', '105K原始森林茶區'],
    ['home/home.component.html', 'brand-regions', '雪山龍膽旁茶區'],
    // 品牌故事 (/brand-story)
    ['brand-story/brand-story.component.html', 'brand-heritage', '五代製茶家族'],
    ['brand-story/brand-story.component.html', 'brand-heritage', '2023 年創立 Teavine 品牌'],
    ['brand-story/brand-story.component.html', 'brand-heritage', 'Teavine'],
    ['brand-story/brand-story.component.html', 'safety-no-additives', '100%無添加'],
    ['brand-story/brand-story.component.html', 'brand-values', '#全世界交個朋友吧'],
    ['brand-story/brand-story.component.html', 'brand-values', '#品質天花板'],
    ['brand-story/brand-story.component.html', 'brand-values', '#一秒到位的療癒感'],
  ])('stays consistent with %s: %s says %j', (file, id, fact) => {
    expect(page(file)).toContain(fact);
    expect(byId(id).content).toContain(fact);
  });

  it('uses the storefront constants for store chains, pickup days and caffeine levels', () => {
    const delivery = byId('order-delivery-options').content;
    for (const chain of STORE_CHAINS) {
      expect(delivery).toContain(STORE_CHAIN_LABELS[chain]);
    }
    expect(delivery).toContain(`${PICKUP_PAYMENT_DAYS} 日內`);
    expect(byId('order-shipping-time').content).toContain(`${PICKUP_PAYMENT_DAYS} 日內`);

    const caffeine = byId('wellness-caffeine-timing').content;
    for (const level of CAFFEINE_LEVELS) {
      expect(caffeine).toContain(CAFFEINE_LEVEL_LABELS[level]);
    }
  });

  it('makes no testing claim the brand cannot back (no SGS / per-batch pesticide testing)', () => {
    for (const e of TEA_KNOWLEDGE) {
      expect(e.content, e.id).not.toMatch(/sgs|送驗|檢驗報告|農藥殘留/i);
      expect(e.keywords.join(), e.id).not.toMatch(/sgs|送驗|檢驗報告/i);
    }
    // 問到農藥檢驗時查不到，工具會回空陣列並轉介，而不是拿別段湊答案
    for (const query of ['有沒有做農藥檢驗', '农药残留有检验报告吗', '有 SGS 報告嗎']) {
      expect(retriever.search(query).hits, query).toEqual([]);
    }
  });

  it('labels wellness advice for what it is', () => {

    const wellness = TEA_KNOWLEDGE.filter(e => e.category === 'WELLNESS_GUIDE');
    for (const e of wellness) {
      expect(e.source, e.id).toBe('WELLNESS');
      expect(e.content, e.id).toContain('不是醫療建議');
    }
    expect(byId('wellness-special-groups').content).toContain('不具減重、降血壓、降血糖或治療疾病等療效');
  });
});

describe('search_tea_knowledge tool', () => {
  type Session = Awaited<ReturnType<typeof connectClient>>;
  let session: Session | undefined;
  afterEach(async () => {
    await session?.close();
    session = undefined;
  });
  async function open() {
    const backend = fakeBackend();
    session = await connectClient(backend);
    return { ...session, backend };
  }

  it('is registered read-only with an output schema', async () => {
    const { client } = await open();
    const tool = (await client.listTools()).tools.find(t => t.name === 'search_tea_knowledge');
    expect(tool?.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    expect(tool?.outputSchema).toBeDefined();
    expect(tool?.inputSchema.properties).toHaveProperty('query');
  });

  it('answers offline with grounded chunks, absolute links and the expansion it used', async () => {
    const { call, backend } = await open();
    const result = await call('search_tea_knowledge', { query: '晚上失眠可以喝什麼茶？' });
    const out = result.structuredContent as any;

    expect(result.isError).toBeFalsy();
    expect(backend.calls).toHaveLength(0); // 知識庫內建，不呼叫後端
    expect(out.expandedTerms).toEqual(expect.arrayContaining(['咖啡因']));
    expect(out.hint).toBeNull();
    expect(out.matches.length).toBeGreaterThan(0);
    expect(out.matches.length).toBeLessThanOrEqual(3);
    expect(out.matches[0]).toMatchObject({
      id: 'wellness-caffeine-timing',
      category: 'WELLNESS_GUIDE',
      categoryLabel: '體質與飲茶建議',
      source: '一般飲茶建議 (非醫療建議)',
      referenceUrl: `${STOREFRONT}/tea-finder`,
    });
    expect(out.matches[0].content).toBe(byId('wellness-caffeine-timing').content);
    expect(JSON.parse(textOf(result))).toEqual(out); // 不支援 structuredContent 的 client 拿到同一份 JSON
  });

  it('returns no matches and a referral hint instead of guessing', async () => {
    const { call } = await open();
    const out = (await call('search_tea_knowledge', { query: '今天台北天氣如何' })).structuredContent as any;

    expect(out.matches).toEqual([]);
    expect(out.hint).toContain('不要自行推測');
    expect(out.hint).toContain(`${STOREFRONT}/faq`);
    expect(out.hint).toContain(`${STOREFRONT}/contact-us`);

    const filtered = (await call('search_tea_knowledge', { query: '退貨', category: 'BRAND_CRAFT' })).structuredContent as any;
    expect(filtered.matches).toEqual([]);
    expect(filtered.category).toBe('品牌工藝與製茶流程');
    expect(filtered.hint).toContain('不指定 category');
  });

  it('honours category and limit', async () => {
    const { call } = await open();
    const out = (await call('search_tea_knowledge', { query: '期限', category: 'ORDER_POLICY', limit: 1 })).structuredContent as any;
    expect(out.matches).toHaveLength(1);
    expect(out.matches[0].category).toBe('ORDER_POLICY');
    expect(out.category).toBe('物流、付款與退換貨');
  });

  it.each([
    { query: '' },
    { query: '   ' },
    { query: '茶'.repeat(201) },
    { query: '保存', category: 'COFFEE' },
    { query: '保存', limit: 0 },
    { query: '保存', limit: 6 },
    { query: '保存', limit: 2.5 },
  ])('rejects invalid input %j', async args => {
    const { call, backend } = await open();
    const result = await call('search_tea_knowledge', args);
    expect(result.isError).toBe(true);
    expect(backend.calls).toHaveLength(0);
  });
});

function byId(id: string): KnowledgeEntry {
  const found = TEA_KNOWLEDGE.find(e => e.id === id);
  if (!found) {
    throw new Error(`no knowledge entry ${id}`);
  }
  return found;
}

function entry(id: string, title: string, content: string, keywords: string[]): KnowledgeEntry {
  return { id, category: 'BRAND_CRAFT', title, content, keywords, referenceUrl: '/faq', source: 'GENERAL' };
}
