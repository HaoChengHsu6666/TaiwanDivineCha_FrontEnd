import { Product } from '../core/models/product.model';
import {
  CaffeineLevel, FLAVOR_TAG_LABELS, FlavorTag, OXIDATION_LEVEL_LABELS, OxidationLevel, ROAST_LEVEL_LABELS, RoastLevel
} from '../core/models/tea-profile.model';

/** 找茶測驗的答案 (都可放進網址分享)。 */
export type DrinkTime = 'morning' | 'afternoon' | 'evening';
export type BodyPreference = 'fresh' | 'floral' | 'mellow' | 'bold';
export type BrewPreference = 'hot' | 'cold' | 'either';

export interface QuizAnswers {
  time: DrinkTime;
  body: BodyPreference;
  aromas: FlavorTag[];
  brew: BrewPreference;
}

export interface TeaMatch {
  product: Product;
  /** 契合度 0–100。 */
  score: number;
  reasons: string[];
}

export const MAX_AROMAS = 3;

/**
 * 計分權重：口感 (發酵 + 焙火) 40、香氣 35、咖啡因 / 飲用時段 15、沖泡方式 10，合計 100。
 * 每項以 0–1 的契合係數乘上權重；香氣沒有選時給一半。
 */
const WEIGHTS = { body: 40, aroma: 35, caffeine: 15, brew: 10 } as const;

const OXIDATION_FIT: Record<BodyPreference, Partial<Record<OxidationLevel, number>>> = {
  fresh: { UNFERMENTED: 1, LIGHT: 0.7, MEDIUM: 0.2 },
  floral: { LIGHT: 1, HEAVY: 0.9, MEDIUM: 0.6, UNFERMENTED: 0.5, FULL: 0.3 },
  mellow: { MEDIUM: 1, HEAVY: 1, LIGHT: 0.4, FULL: 0.4, POST_FERMENTED: 0.8, UNFERMENTED: 0.1 },
  bold: { FULL: 1, HEAVY: 0.9, POST_FERMENTED: 0.8, MEDIUM: 0.4, LIGHT: 0.15, UNFERMENTED: 0.1 },
};

const ROAST_FIT: Record<BodyPreference, Partial<Record<RoastLevel, number>>> = {
  fresh: { NONE: 1, LIGHT: 0.6 },
  floral: { NONE: 1, LIGHT: 0.8, MEDIUM: 0.3 },
  mellow: { HEAVY: 1, MEDIUM: 1, LIGHT: 0.5, NONE: 0.1 },
  bold: { NONE: 0.7, LIGHT: 0.7, MEDIUM: 0.7, HEAVY: 0.7 }, // 濃郁型不挑焙火
};

const CAFFEINE_FIT: Record<DrinkTime, Record<CaffeineLevel, number>> = {
  morning: { HIGH: 1, MEDIUM: 0.8, LOW: 0.4, CAFFEINE_FREE: 0.2 },
  afternoon: { MEDIUM: 1, LOW: 0.9, CAFFEINE_FREE: 0.8, HIGH: 0.7 },
  evening: { CAFFEINE_FREE: 1, LOW: 0.9, MEDIUM: 0.5, HIGH: 0.1 },
};

/** 冷泡適合度：焙火越重越不適合冷泡 (火香在冷泡中出不來)。 */
const COLD_BREW_FIT: Record<RoastLevel, number> = { NONE: 1, LIGHT: 1, MEDIUM: 0.7, HEAVY: 0.5 };

/** 依答案替每款有茶品資料的茶計分，由高到低 (同分維持原本的商品順序)。 */
export function rankTeas(products: Product[], answers: QuizAnswers): TeaMatch[] {
  return products
    .filter(product => product.teaProfile)
    .map((product, index) => ({ ...scoreTea(product, answers), index }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ index, ...match }) => match);
}

export function scoreTea(product: Product, answers: QuizAnswers): TeaMatch {
  const profile = product.teaProfile!;
  const reasons: string[] = [];

  const body = 0.6 * (OXIDATION_FIT[answers.body][profile.oxidationLevel] ?? 0)
    + 0.4 * (ROAST_FIT[answers.body][profile.roastLevel] ?? 0);
  if (body > 0.7) { // 剛好及格 (例如喜歡花果香卻是不發酵綠茶) 不算「符合口感」
    reasons.push(`${OXIDATION_LEVEL_LABELS[profile.oxidationLevel]}、${ROAST_LEVEL_LABELS[profile.roastLevel]}，符合你喜歡的口感`);
  }

  const matched = answers.aromas.filter(tag => profile.flavorTags.includes(tag));
  const aroma = answers.aromas.length === 0 ? 0.5 : matched.length / answers.aromas.length;
  if (matched.length > 0) {
    reasons.push(`帶有你喜歡的${matched.map(tag => FLAVOR_TAG_LABELS[tag]).join('、')}`);
  }

  const caffeine = CAFFEINE_FIT[answers.time][profile.caffeineLevel];
  if (answers.time === 'morning' && profile.caffeineLevel === 'HIGH') {
    reasons.push('咖啡因較高，適合早上提神');
  }

  const hot = !!product.brewGuide?.hot;
  const cold = !!product.brewGuide?.cold;
  const coldFit = cold ? COLD_BREW_FIT[profile.roastLevel] : 0;
  const brew = answers.brew === 'hot' ? (hot ? 1 : 0)
    : answers.brew === 'cold' ? coldFit
    : (hot || cold ? 1 : 0);
  if (answers.brew === 'cold' && coldFit >= 0.9) {
    reasons.push('冷泡清甜不苦澀');
  }
  if (answers.time === 'evening' && cold) {
    reasons.push('晚上喝建議冷泡，咖啡因較低');
  }

  const score = Math.round(WEIGHTS.body * body + WEIGHTS.aroma * aroma + WEIGHTS.caffeine * caffeine
    + WEIGHTS.brew * brew);
  return { product, score: Math.min(100, Math.max(0, score)), reasons };
}

/** 網址參數 → 答案；有任何一項不合法就回傳 null (從第一題開始)。 */
export function parseAnswers(params: { get(name: string): string | null }, knownTags: readonly string[]): QuizAnswers | null {
  const time = params.get('time');
  const body = params.get('body');
  const brew = params.get('brew');
  if (!isOneOf(time, ['morning', 'afternoon', 'evening']) || !isOneOf(body, ['fresh', 'floral', 'mellow', 'bold'])
    || !isOneOf(brew, ['hot', 'cold', 'either'])) {
    return null;
  }
  const aromas = [...new Set((params.get('aroma') ?? '').split(',').filter(tag => knownTags.includes(tag)))]
    .slice(0, MAX_AROMAS) as FlavorTag[];
  return { time, body, brew, aromas };
}

function isOneOf<T extends string>(value: string | null, options: readonly T[]): value is T {
  return value !== null && (options as readonly string[]).includes(value);
}
