/**
 * 與 Angular 前台共用的程式碼。這些檔案是純 TypeScript，沒有 Angular 依賴，也是這個 MCP server 唯一 import 前台的地方。
 * 找茶推薦直接用前台 /tea-finder 的 rankTeas()，所以 Claude 推薦的茶和官網測驗的結果一定相同。
 * 前台改了計分或列舉值，`npm run typecheck` 與測試會一起檢查到這裡。
 */
export {
  MAX_AROMAS,
  parseAnswers,
  rankTeas,
  type BodyPreference,
  type BrewPreference,
  type DrinkTime,
  type QuizAnswers,
  type TeaMatch,
} from '../../src/app/tea-finder/tea-match';
export {
  LOW_STOCK_THRESHOLD,
  PRODUCT_CATEGORIES,
  VARIANT_TYPE_LABELS,
  categoryLabel,
  matchesSearch,
  priceText,
  type Product,
  type ProductCategory,
  type ProductVariant,
} from '../../src/app/core/models/product.model';
export {
  CAFFEINE_LEVELS,
  CAFFEINE_LEVEL_LABELS,
  FLAVOR_TAGS,
  FLAVOR_TAG_LABELS,
  OXIDATION_LEVEL_LABELS,
  ROAST_LEVEL_LABELS,
  scaleTeaGrams,
  type ColdBrew,
  type FlavorTag,
  type HotBrew,
  type TeaProfile,
} from '../../src/app/core/models/tea-profile.model';
// 知識庫的配送與取貨說明直接引用前台常數，官網改了門市連鎖或取貨天數，知識庫跟著變
export { STORE_CHAINS, STORE_CHAIN_LABELS } from '../../src/app/core/models/store.model';
export { PICKUP_PAYMENT_DAYS } from '../../src/app/core/constants/shop-payment';
