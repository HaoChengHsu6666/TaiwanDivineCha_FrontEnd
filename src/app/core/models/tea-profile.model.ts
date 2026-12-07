/**
 * 茶品屬性與沖泡建議，對應後端 dto/TeaProfileDto、dto/BrewGuideDto 與 constant/RoastLevel、OxidationLevel、
 * CaffeineLevel、FlavorTag (列舉名稱與中文標籤需與後端一致)。
 * 只有惰性載入的頁面 (商品列表 / 細節、找茶測驗、後台) 會匯入這個檔案，不進初始 bundle。
 */
export type RoastLevel = 'NONE' | 'LIGHT' | 'MEDIUM' | 'HEAVY';
export type OxidationLevel = 'UNFERMENTED' | 'LIGHT' | 'MEDIUM' | 'HEAVY' | 'FULL' | 'POST_FERMENTED';
export type CaffeineLevel = 'CAFFEINE_FREE' | 'LOW' | 'MEDIUM' | 'HIGH';
export type FlavorTag =
  'FLORAL' | 'FRUITY' | 'HONEY' | 'CREAMY' | 'ROASTED' | 'WOODSY' | 'FRESH_GRASS' | 'NUTTY' | 'SPICED';

export interface TeaProfile {
  roastLevel: RoastLevel;
  oxidationLevel: OxidationLevel;
  caffeineLevel: CaffeineLevel;
  flavorTags: FlavorTag[];
}

export interface HotBrew {
  waterTempC: number;
  teaGrams: number;
  waterMl: number;
  /** 第 1、2、3 泡的浸泡秒數。 */
  infusionSeconds: number[];
}

export interface ColdBrew {
  teaGrams: number;
  waterMl: number;
  steepHours: number;
}

/** 熱泡與冷泡各自可能沒有 (null)。 */
export interface BrewGuide {
  hot: HotBrew | null;
  cold: ColdBrew | null;
}

export const ROAST_LEVEL_LABELS: Record<RoastLevel, string> = {
  NONE: '不焙火', LIGHT: '輕焙火', MEDIUM: '中焙火', HEAVY: '重焙火',
};

export const OXIDATION_LEVEL_LABELS: Record<OxidationLevel, string> = {
  UNFERMENTED: '不發酵', LIGHT: '輕發酵', MEDIUM: '中發酵', HEAVY: '重發酵', FULL: '全發酵', POST_FERMENTED: '後發酵',
};

export const CAFFEINE_LEVEL_LABELS: Record<CaffeineLevel, string> = {
  CAFFEINE_FREE: '無咖啡因', LOW: '低', MEDIUM: '中', HIGH: '高',
};

/** 風味輪的順序 (相鄰的風味顏色相近) 與配色；label 與後端 FlavorTag 相同。 */
export const FLAVOR_TAGS: readonly { tag: FlavorTag; label: string; color: string }[] = [
  { tag: 'FRESH_GRASS', label: '青草香', color: '#7cb342' },
  { tag: 'FLORAL', label: '花香', color: '#d48fb4' },
  { tag: 'FRUITY', label: '果香', color: '#ef8a4c' },
  { tag: 'HONEY', label: '蜜香', color: '#e0a526' },
  { tag: 'CREAMY', label: '奶香', color: '#c9a77c' },
  { tag: 'NUTTY', label: '堅果香', color: '#a1785a' },
  { tag: 'ROASTED', label: '焙火香', color: '#8d4f2c' },
  { tag: 'WOODSY', label: '木質香', color: '#6d6046' },
  { tag: 'SPICED', label: '辛香', color: '#b5473a' },
];

export const FLAVOR_TAG_LABELS = Object.fromEntries(FLAVOR_TAGS.map(f => [f.tag, f.label])) as Record<FlavorTag, string>;

export const ROAST_LEVELS = Object.keys(ROAST_LEVEL_LABELS) as RoastLevel[];
export const OXIDATION_LEVELS = Object.keys(OXIDATION_LEVEL_LABELS) as OxidationLevel[];
export const CAFFEINE_LEVELS = Object.keys(CAFFEINE_LEVEL_LABELS) as CaffeineLevel[];

/** 網址參數 (?flavors=FLORAL,HONEY) → 風味標籤 (忽略不認得的值與重複)。 */
export function parseFlavorTags(value: string | null | undefined): FlavorTag[] {
  const known = new Set<string>(FLAVOR_TAGS.map(f => f.tag));
  return [...new Set((value ?? '').split(',').map(v => v.trim()).filter(v => known.has(v)))] as FlavorTag[];
}

/** 依比例換算茶葉量 (四捨五入到 0.5 公克)。 */
export function scaleTeaGrams(teaGrams: number, waterMl: number, targetMl: number): number {
  if (waterMl <= 0 || targetMl <= 0) {
    return 0;
  }
  return Math.round((teaGrams * targetMl / waterMl) * 2) / 2;
}
