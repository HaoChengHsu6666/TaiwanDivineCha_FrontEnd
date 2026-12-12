/**
 * 零依賴的混合式檢索 (給 search_tea_knowledge 用)：
 * 1. normalize()：全形轉半形、簡體轉繁體；tokenize()：中文雙字詞 + 單字詞、英數詞、數字 + 單位。
 * 2. 同義詞擴充：使用者的說法 (失眠、退錢…) → 知識庫的詞 (咖啡因、鑑賞期…)，權重較低。
 * 3. BM25F：標題、關鍵字、內文分開算詞頻與長度正規化，標題與關鍵字的命中權重較高；單字詞權重很低，只用來微調排序。
 * 4. 門檻：只有「雙字詞 / 英數詞」的分數達到 MIN_STRONG_SCORE 才算相關，再去掉低於第一名一定比例的段落；
 *    一段都沒有就回傳空陣列，讓模型照提示轉介，而不是硬湊答案。
 */
import { DOMAIN_SYNONYMS, type SynonymRule } from './synonyms';
import type { KnowledgeCategory, KnowledgeEntry } from './tea-knowledge';
import { hasStrongTerm, normalize, tokenize, type TermKind } from './text';

export const DEFAULT_LIMIT = 3;
export const MAX_LIMIT = 5;

const FIELDS = ['title', 'keywords', 'content'] as const;
type Field = (typeof FIELDS)[number];

export const DEFAULT_FIELD_WEIGHTS: Readonly<Record<Field, number>> = { title: 3, keywords: 2.5, content: 1 };
/** BM25 的長度正規化：標題與關鍵字很短，正規化弱一點；內文用標準的 0.75。 */
const FIELD_B: Readonly<Record<Field, number>> = { title: 0.3, keywords: 0.3, content: 0.75 };
const K1 = 1.2;
const KIND_WEIGHTS: Readonly<Record<TermKind, number>> = { word: 1.2, bigram: 1, unigram: 0.2 };
/** 同義詞擴充進來的詞，權重是原詞的 0.6 倍。 */
const EXPANSION_WEIGHT = 0.6;

/** 只計雙字詞與英數詞的分數，低於此值不算相關 (以知識庫內外的問題校準，見 test/knowledge.test.ts)。 */
export const MIN_STRONG_SCORE = 2.5;
/** 第一名以外的段落，分數至少要有第一名的這個比例，避免列出湊數的段落。 */
export const RELATIVE_CUTOFF = 0.35;

const MAX_HIGHLIGHTS = 2;
const MAX_HIGHLIGHT_CHARS = 120;
const MAX_MATCHED_TERMS = 8;

export interface RetrieverOptions {
  synonyms?: readonly SynonymRule[];
  fieldWeights?: Readonly<Record<Field, number>>;
  minStrongScore?: number;
  relativeCutoff?: number;
}

export interface SearchOptions {
  category?: KnowledgeCategory;
  limit?: number;
}

export interface KnowledgeHit {
  entry: KnowledgeEntry;
  score: number;
  /** 分數中來自雙字詞與英數詞的部分 (門檻依據)。 */
  strongScore: number;
  /** 查詢與同義詞中，出現在這段的詞 (正規化後)。 */
  matchedTerms: string[];
  /** 這段裡最相關的句子 (原文)。 */
  highlights: string[];
}

export interface KnowledgeSearchResult {
  normalizedQuery: string;
  expandedTerms: string[];
  hits: KnowledgeHit[];
}

interface FieldStats {
  tf: Map<string, number>;
  length: number;
}

interface IndexedEntry {
  entry: KnowledgeEntry;
  fields: Record<Field, FieldStats>;
  /** 標題 + 關鍵字 + 內文 (正規化後)，用來找 matchedTerms。 */
  text: string;
  terms: Set<string>;
}

interface QueryTerm {
  weight: number;
  strong: boolean;
}

export interface KnowledgeRetriever {
  search(query: string, options?: SearchOptions): KnowledgeSearchResult;
}

export function createRetriever(entries: readonly KnowledgeEntry[], options: RetrieverOptions = {}): KnowledgeRetriever {
  const fieldWeights = options.fieldWeights ?? DEFAULT_FIELD_WEIGHTS;
  const minStrongScore = options.minStrongScore ?? MIN_STRONG_SCORE;
  const relativeCutoff = options.relativeCutoff ?? RELATIVE_CUTOFF;
  const synonyms = (options.synonyms ?? DOMAIN_SYNONYMS).map(rule => ({
    when: rule.when.map(normalize),
    add: rule.add.map(normalize),
  }));

  const index = entries.map(indexEntry);
  const documentFrequency = new Map<string, number>();
  for (const doc of index) {
    for (const term of doc.terms) {
      documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
    }
  }
  const averageLength = Object.fromEntries(FIELDS.map(field => [
    field,
    Math.max(1, index.reduce((sum, doc) => sum + doc.fields[field].length, 0) / Math.max(1, index.length)),
  ])) as Record<Field, number>;

  const idf = (term: string): number => {
    const df = documentFrequency.get(term) ?? 0;
    return Math.log(1 + (index.length - df + 0.5) / (df + 0.5));
  };

  /** BM25F：先把各欄位的 (加權、長度正規化後) 詞頻加總，再套一次飽和函數。 */
  const scoreDoc = (doc: IndexedEntry, queryTerms: Map<string, QueryTerm>) => {
    let total = 0;
    let strong = 0;
    for (const [term, { weight, strong: isStrong }] of queryTerms) {
      let tf = 0;
      for (const field of FIELDS) {
        const stats = doc.fields[field];
        const count = stats.tf.get(term);
        if (count) {
          tf += fieldWeights[field] * count / (1 - FIELD_B[field] + FIELD_B[field] * stats.length / averageLength[field]);
        }
      }
      if (tf > 0) {
        const score = weight * idf(term) * tf * (K1 + 1) / (tf + K1);
        total += score;
        if (isStrong) {
          strong += score;
        }
      }
    }
    return { total, strong };
  };

  return {
    search(query, { category, limit = DEFAULT_LIMIT } = {}) {
      const normalizedQuery = normalize(query).replace(/\s+/g, ' ').trim();
      const queryTerms = new Map<string, QueryTerm>();
      const addTerms = (text: string, factor: number) => {
        for (const term of tokenize(text)) {
          const weight = KIND_WEIGHTS[term.kind] * factor;
          if (weight > (queryTerms.get(term.text)?.weight ?? 0)) {
            queryTerms.set(term.text, { weight, strong: term.kind !== 'unigram' });
          }
        }
      };
      addTerms(normalizedQuery, 1);

      const expandedTerms: string[] = [];
      for (const rule of synonyms) {
        if (!rule.when.some(trigger => normalizedQuery.includes(trigger))) {
          continue;
        }
        for (const phrase of rule.add) {
          if (!normalizedQuery.includes(phrase) && !expandedTerms.includes(phrase)) {
            expandedTerms.push(phrase);
            addTerms(phrase, EXPANSION_WEIGHT);
          }
        }
      }

      const ranked = index
        .filter(doc => !category || doc.entry.category === category)
        .map(doc => ({ doc, ...scoreDoc(doc, queryTerms) }))
        .filter(item => item.strong >= minStrongScore)
        .sort((a, b) => b.total - a.total);

      const top = ranked[0]?.total ?? 0;
      const max = Math.min(Math.max(Math.trunc(limit), 1), MAX_LIMIT);
      const hits = ranked
        .filter(item => item.total >= top * relativeCutoff)
        .slice(0, max)
        .map(({ doc, total, strong }) => {
          const matchedTerms = findMatchedTerms(doc, normalizedQuery, expandedTerms);
          return {
            entry: doc.entry,
            score: round(total),
            strongScore: round(strong),
            matchedTerms,
            highlights: pickHighlights(doc.entry.content, matchedTerms),
          };
        });

      return { normalizedQuery, expandedTerms, hits };
    },
  };
}

function indexEntry(entry: KnowledgeEntry): IndexedEntry {
  const keywordText = entry.keywords.map(normalize);
  const fieldTerms: Record<Field, string[]> = {
    title: tokenize(normalize(entry.title)).map(t => t.text),
    // 每個關鍵字分開斷詞，雙字詞不會跨越兩個關鍵字
    keywords: keywordText.flatMap(keyword => tokenize(keyword).map(t => t.text)),
    content: tokenize(normalize(entry.content)).map(t => t.text),
  };
  const fields = Object.fromEntries(FIELDS.map(field => [field, countTerms(fieldTerms[field])])) as Record<Field, FieldStats>;
  return {
    entry,
    fields,
    text: [normalize(entry.title), ...keywordText, normalize(entry.content)].join('\n'),
    terms: new Set(FIELDS.flatMap(field => fieldTerms[field])),
  };
}

function countTerms(terms: readonly string[]): FieldStats {
  const tf = new Map<string, number>();
  for (const term of terms) {
    tf.set(term, (tf.get(term) ?? 0) + 1);
  }
  return { tf, length: terms.length };
}

/**
 * 命中的詞，用人看得懂的片語而不是雙字詞：查詢裡每段漢字從左到右找出現在這段的最長子字串 (至少 2 字)，
 * 再加上英數詞與同義詞擴充進來的詞。
 */
function findMatchedTerms(doc: IndexedEntry, normalizedQuery: string, expandedTerms: readonly string[]): string[] {
  const found: string[] = [];
  const push = (term: string) => {
    if (!found.includes(term) && hasStrongTerm(term)) {
      found.push(term);
    }
  };
  for (const [run] of normalizedQuery.matchAll(/\p{Script=Han}+/gu)) {
    const chars = [...run];
    let i = 0;
    while (i < chars.length - 1) {
      let end = 0;
      for (let j = chars.length; j >= i + 2; j--) {
        if (doc.text.includes(chars.slice(i, j).join(''))) {
          end = j;
          break;
        }
      }
      if (end) {
        push(chars.slice(i, end).join(''));
        i = end;
      } else {
        i++;
      }
    }
  }
  for (const term of tokenize(normalizedQuery)) {
    if (term.kind === 'word' && doc.terms.has(term.text)) {
      push(term.text);
    }
  }
  for (const phrase of expandedTerms) {
    if (doc.text.includes(phrase) || tokenize(phrase).some(t => t.kind === 'word' && doc.terms.has(t.text))) {
      push(phrase);
    }
  }
  return found.slice(0, MAX_MATCHED_TERMS);
}

/** 依命中詞的總長度挑出最相關的句子 (保持原文順序)；沒有句子命中時回傳第一句。 */
function pickHighlights(content: string, matchedTerms: readonly string[]): string[] {
  const sentences = splitSentences(content);
  const scored = sentences.map((sentence, index) => {
    const text = normalize(sentence);
    const score = matchedTerms.reduce((sum, term) => sum + (text.includes(term) ? [...term].length : 0), 0);
    return { sentence, index, score };
  });
  const best = scored
    .filter(s => s.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, MAX_HIGHLIGHTS)
    .sort((a, b) => a.index - b.index)
    .map(s => s.sentence);
  return (best.length ? best : sentences.slice(0, 1)).map(truncate);
}

/** 以。！？；斷句 (highlights 的單位)。知識庫的括號與引號裡不放這些標點，測試會檢查。 */
export function splitSentences(content: string): string[] {
  return content.split(/(?<=[。！？；])/).map(s => s.trim()).filter(Boolean);
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function truncate(sentence: string): string {
  const chars = [...sentence];
  return chars.length > MAX_HIGHLIGHT_CHARS ? `${chars.slice(0, MAX_HIGHLIGHT_CHARS - 1).join('')}…` : sentence;
}
