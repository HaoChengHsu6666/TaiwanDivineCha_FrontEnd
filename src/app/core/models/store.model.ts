/**
 * 超商門市 (超商取貨)。對應後端 constant/StoreChain、store/ConvenienceStore、store/CityDistricts。
 * 門市資料來自後端 GET /api/stores (目前為示範目錄，正式上線前會換成官方門市清單 / 綠界物流地圖)。
 */
export type StoreChain = 'SEVEN_ELEVEN' | 'FAMILY_MART' | 'HI_LIFE';

/** 與後端 StoreChain.label 一致。 */
export const STORE_CHAIN_LABELS: Record<StoreChain, string> = {
  SEVEN_ELEVEN: '7-ELEVEN',
  FAMILY_MART: '全家便利商店',
  HI_LIFE: '萊爾富',
};

export const STORE_CHAINS = Object.keys(STORE_CHAIN_LABELS) as StoreChain[];

export interface ConvenienceStore {
  /** 6 位數店號 (同一連鎖內唯一)。 */
  storeId: string;
  chain: StoreChain;
  /** 含品牌的門市名稱，例如「7-ELEVEN 博愛門市」。 */
  name: string;
  city: string;
  district: string;
  address: string;
}

export interface CityDistricts {
  city: string;
  districts: string[];
}

export interface StoreSearch {
  chain?: StoreChain | '';
  city?: string;
  district?: string;
  q?: string;
  limit?: number;
}
