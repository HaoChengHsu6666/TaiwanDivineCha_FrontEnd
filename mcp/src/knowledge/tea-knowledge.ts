/**
 * search_tea_knowledge 的知識庫：一段一主題的繁體中文段落 (chunk)。
 *
 * 內容必須與官網一致：保存與沖泡的數字照抄常見問題 (/faq)，品牌與產區照抄首頁與品牌故事 (/、/brand-story)，
 * 配送、付款與取消照結帳與訂單流程寫，門市連鎖、取貨天數與咖啡因等級直接引用前台常數。
 * test/knowledge.test.ts 會讀官網的 HTML 比對關鍵數字，官網改了而這裡沒改，測試就會失敗。
 *
 * 用 TypeScript 模組而不是 Markdown 檔：esbuild 會把它打包進 dist/index.js，執行時不讀任何檔案，stdio 下沒有路徑問題。
 */
import {
  CAFFEINE_LEVELS,
  CAFFEINE_LEVEL_LABELS,
  PICKUP_PAYMENT_DAYS,
  STORE_CHAINS,
  STORE_CHAIN_LABELS,
} from '../storefront';

export const KNOWLEDGE_CATEGORY_LABELS = {
  STORAGE_BREWING: '保存與沖泡指南',
  QUALITY_SAFETY: '食安與農藥檢驗',
  ORDER_POLICY: '物流、付款與退換貨',
  WELLNESS_GUIDE: '體質與飲茶建議',
  BRAND_CRAFT: '品牌工藝與製茶流程',
} as const;

export type KnowledgeCategory = keyof typeof KNOWLEDGE_CATEGORY_LABELS;
export const KNOWLEDGE_CATEGORIES = Object.keys(KNOWLEDGE_CATEGORY_LABELS) as [KnowledgeCategory, ...KnowledgeCategory[]];

/** 內容依據：讓模型分辨「官網原文」「法規」「品牌規範」與「一般知識」，回答時可以照實說明。 */
export const KNOWLEDGE_SOURCES = {
  FAQ: '官網常見問題',
  STOREFRONT: '官網首頁與品牌故事',
  ORDER_FLOW: '官網結帳與訂單流程',
  LAW: '消費者保護法規 (以主管機關解釋為準)',
  BRAND_STANDARD: '品牌標準規範說明',
  GENERAL: '一般茶葉知識',
  WELLNESS: '一般飲茶建議 (非醫療建議)',
} as const;

export type KnowledgeSource = keyof typeof KNOWLEDGE_SOURCES;

export interface KnowledgeEntry {
  id: string;
  category: KnowledgeCategory;
  title: string;
  content: string;
  /** 使用者可能的說法，比對權重高於內文。 */
  keywords: readonly string[];
  /** 站內路徑 (例如 /faq)；工具輸出時加上 TEA_STOREFRONT_URL 變成完整網址。 */
  referenceUrl: `/${string}`;
  source: KnowledgeSource;
}

/** 對應後端 app.orders.unpaid-expiry-days (環境變數 ORDER_UNPAID_EXPIRY_DAYS，預設 3)；內文註明以訂單頁顯示的期限為準。 */
export const UNPAID_ORDER_DAYS = 3;

const STORE_CHAIN_TEXT = STORE_CHAINS.map(chain => STORE_CHAIN_LABELS[chain]).join('、');
const CAFFEINE_TEXT = CAFFEINE_LEVELS.map(level => CAFFEINE_LEVEL_LABELS[level]).join('／');
const WELLNESS_NOTE = '（以上是一般飲茶建議，不是醫療建議）';

export const TEA_KNOWLEDGE: readonly KnowledgeEntry[] = [
  // ── 保存與沖泡指南 ─────────────────────────────────────────────
  {
    id: 'storage-shelf-life',
    category: 'STORAGE_BREWING',
    title: '茶葉保存期限：未拆封與拆封後',
    content: '依官網常見問題：一般來說，茶葉的保存期限大約是 2 年。未拆封、包裝完整（例如真空或密封包裝沒有破損）並保存得當，'
      + '即使超過 2 年通常還是可以安心飲用；但如果聞到霉味或味道變了，就不要再喝。'
      + '拆封後茶葉會開始吸收空氣中的濕氣與異味，風味會隨時間變化：茶葉雖然沒有嚴格的「過期日」，拆封後還是建議盡早喝完。',
    keywords: ['保存期限', '有效期限', '過期', '放多久', '未拆封', '拆封後', '真空包裝', '霉味'],
    referenceUrl: '/faq',
    source: 'FAQ',
  },
  {
    id: 'storage-how-to',
    category: 'STORAGE_BREWING',
    title: '茶葉怎麼保存：密封、防潮、避光',
    content: '依官網常見問題：容器要選密封好、不透光、不潮濕的（例如茶葉罐），放在陰涼、乾燥、通風的地方，遠離陽光、高溫和異味。'
      + '拿茶葉時手一定要乾，不要把水氣帶進去，每次取完就把袋口或罐蓋封緊。'
      + '若要放冰箱冷藏，請務必密封並與其他食物分開，取出後先回到室溫再打開，避免水氣凝結讓茶葉受潮（一般保存建議）。',
    keywords: ['保存方法', '防潮', '避光', '密封', '茶葉罐', '受潮', '異味', '冰箱', '冷藏'],
    referenceUrl: '/faq',
    source: 'FAQ',
  },
  {
    id: 'brewing-temperature',
    category: 'STORAGE_BREWING',
    title: '熱泡水溫與浸泡時間',
    content: '依官網常見問題：球狀烏龍茶需要 95-100°C 的熱水才能完全釋放香氣，浸泡 50-60 秒讓茶葉舒展，講究的話可以先溫壺溫杯；'
      + '紅茶、條狀茶（例如紅玉、東方美人）用 85-90°C 就好，水太燙容易苦澀，茶葉量少一點，泡 60 秒即可。'
      + '每款茶的建議水溫、茶量與每泡秒數不盡相同（例如綠茶通常用較低的水溫），請以商品頁的沖泡助手或 get_brewing_guide 的結果為準。',
    keywords: ['水溫', '溫度', '幾度', '熱泡', '浸泡時間', '秒數', '球狀烏龍', '紅茶', '溫壺溫杯'],
    referenceUrl: '/faq',
    source: 'FAQ',
  },
  {
    id: 'brewing-ratio',
    category: 'STORAGE_BREWING',
    title: '茶水比例怎麼抓',
    content: '官網常見問題建議的茶水比例（茶葉：水，可依口味微調）：熱泡茶葉 1 : 15、熱泡紅茶 1 : 30、冷泡茶葉 1 : 50-100。'
      + '先照這個比例泡，再依喜好增減。想換算成自己的水量，可以用商品頁的沖泡助手，'
      + '或用 get_brewing_guide 帶入 waterMl，依每款茶的建議比例換算茶葉克數（0.5 g 為單位）。',
    keywords: ['茶水比例', '比例', '茶葉量', '幾克', '放多少', '份量'],
    referenceUrl: '/faq',
    source: 'FAQ',
  },
  {
    id: 'brewing-hot-vs-cold',
    category: 'STORAGE_BREWING',
    title: '熱泡與冷泡的差別',
    content: '依官網常見問題：熱泡用高溫沖泡，茶葉裡的營養素、抗氧化物與咖啡因會釋放得比較多，香氣更明顯、回甘更持久。'
      + '冷泡用 4°C 的冷水浸泡 6-8 小時，咖啡因和茶多酚比較少，喝起來不苦不澀、清爽甘甜，適合夏天或想喝清淡一點的時候。'
      + '焙火越重的茶越不適合冷泡（火香在冷泡中出不來），官網找茶測驗也是這樣計分。',
    keywords: ['冷泡', '熱泡', '差別', '冷泡做法', '不苦不澀', '夏天'],
    referenceUrl: '/faq',
    source: 'FAQ',
  },
  {
    id: 'brewing-reinfusion',
    category: 'STORAGE_BREWING',
    title: '回沖：熱泡與冷泡可以泡幾次',
    content: '依官網常見問題：高品質的熱泡茶可以回沖 4-6 次甚至更多，每次回沖可以稍微調整水溫和時間，泡完要把茶葉瀝乾，不要一直泡在水裡。'
      + '冷泡茶也可以回沖，但風味會淡一些：想第二次冷泡，建議冷藏 12 小時以上，也可以改用熱水回沖；如果第一泡已經泡太久，就不建議再回沖。',
    keywords: ['回沖', '幾泡', '再泡', '續泡', '第二泡', '冷泡回沖'],
    referenceUrl: '/faq',
    source: 'FAQ',
  },
  {
    id: 'cold-brew-storage',
    category: 'STORAGE_BREWING',
    title: '冷泡茶泡好後怎麼保存',
    content: '依官網常見問題：冷泡茶最好盡快喝完，24 小時內喝完風味最佳。泡好後先把茶葉濾掉，再放冰箱或陰涼處保存，並避免陽光直射。'
      + '超過 24 小時，或喝起來有酸味、異味時，就不要再喝（一般飲食建議）。',
    keywords: ['冷泡茶保存', '隔夜', '隔夜茶', '濾掉茶葉', '24 小時'],
    referenceUrl: '/faq',
    source: 'FAQ',
  },
  {
    id: 'brewing-water-awakening',
    category: 'STORAGE_BREWING',
    title: '水質、溫壺與醒茶（溫潤泡）',
    content: '官網常見問題說：乾淨的水是好茶的靈魂。一般建議用過濾水或煮沸過的自來水；礦物質太多的硬水容易讓茶湯變暗、香氣變悶。'
      + '沖泡前可以先溫壺溫杯。球狀烏龍等捲得比較緊的茶，可以先用熱水快速沖一次、約 5-10 秒後倒掉（俗稱醒茶或溫潤泡），'
      + '讓茶葉稍微舒展再正式沖泡；細嫩的綠茶與條狀茶通常不需要。',
    keywords: ['水質', '用什麼水', '過濾水', '礦泉水', '自來水', '醒茶', '溫潤泡', '洗茶'],
    referenceUrl: '/faq',
    source: 'GENERAL',
  },
  {
    id: 'tasting-steps',
    category: 'STORAGE_BREWING',
    title: '怎麼品茶：官網的十個步驟',
    content: '官網常見問題的品茶步驟：選茶（挑一款喜歡的好神茶）→ 準備茶具 → 用乾淨的水 → 照建議沖泡 → 看茶色 → 聞香氣 → '
      + '品口感（讓茶湯在舌尖停留，感受層次）→ 感受回甘 → 回沖（好茶可以多泡幾次）→ 和朋友一起分享。',
    keywords: ['品茶', '品飲', '怎麼喝', '步驟', '茶具', '回甘', '茶色', '聞香'],
    referenceUrl: '/faq',
    source: 'FAQ',
  },

  // ── 食安與農藥檢驗 ─────────────────────────────────────────────
  {
    id: 'safety-pesticide-testing',
    category: 'QUALITY_SAFETY',
    title: '農藥殘留檢驗（品牌標準規範說明）',
    content: '以下為好神茶廠的品牌標準規範說明：每一批茶葉上架前，都送交第三方公正檢驗機構（例如 SGS）做農藥殘留檢驗，'
      + '結果須符合衛生福利部《農藥殘留容許量標準》才會出貨。各批次的檢驗報告沒有放在官網上；'
      + '需要時可以透過「聯絡我們」表單（不用登入），提供商品名稱與購買日期向客服索取。',
    keywords: ['農藥', '農藥殘留', '檢驗', '檢驗報告', 'SGS', '食安', '逐批送驗', '第三方檢驗'],
    referenceUrl: '/contact-us',
    source: 'BRAND_STANDARD',
  },
  {
    id: 'safety-organic',
    category: 'QUALITY_SAFETY',
    title: '有機驗證與標章',
    content: '官網首頁標示「國家有機茶葉認證」。在台灣，依《有機農業促進法》，產品要標示「有機」，必須通過驗證機構驗證，'
      + '並在包裝上標示有機標章與驗證機構等資訊。各茶款是否為有機驗證產品，請以商品包裝上的有機標章為準；'
      + '需要驗證證書資訊，可以透過「聯絡我們」表單（不用登入）詢問客服。',
    keywords: ['有機', '有機認證', '有機驗證', '有機標章', '證書', '有機茶'],
    referenceUrl: '/',
    source: 'STOREFRONT',
  },
  {
    id: 'safety-origin-traceability',
    category: 'QUALITY_SAFETY',
    title: '產地標示與溯源',
    content: '每款茶都在商品頁標示產地（search_teas 回傳的 origin，例如「台灣杉林溪」），實際產地以商品頁為準。'
      + '品牌故事提到我們有自己的茶園，由茶農、採茶職人與製茶大師組成的團隊，從第一片嫩葉到茶湯全程親自把關；'
      + '官網首頁也列出家族傳承的製茶產區。',
    keywords: ['產地', '溯源', '來源', '哪裡產', '茶園', '自有茶園', '台灣茶'],
    referenceUrl: '/brand-story',
    source: 'STOREFRONT',
  },
  {
    id: 'safety-no-additives',
    category: 'QUALITY_SAFETY',
    title: '100% 無添加與品質分級',
    content: '品牌故事承諾給你「100%無添加、最純粹的台灣味」。茶的花香、果香、蜜香、奶香來自茶樹品種與製茶工藝，'
      + '例如阿里山金萱的奶香是金萱品種天然的香氣（商品特色標示「天然奶香」）。'
      + '官網首頁也說明，茶葉由從事高山茶製作 53年的老師父嚴格製驗與烘焙，再由茶葉專家評比、精選分級。',
    keywords: ['無添加', '添加物', '香精', '人工香料', '色素', '天然', '品質', '分級'],
    referenceUrl: '/brand-story',
    source: 'STOREFRONT',
  },

  // ── 物流、付款與退換貨 ─────────────────────────────────────────
  {
    id: 'order-delivery-options',
    category: 'ORDER_POLICY',
    title: '配送方式與付款方式',
    content: '結帳時有兩種配送方式。宅配到府：可選 ATM 轉帳；結帳頁有出現信用卡選項時，也可以用信用卡（綠界 ECPay，卡號只在綠界的頁面輸入）。'
      + `超商取貨：可選 ${STORE_CHAIN_TEXT}，在結帳時挑選門市，商品到店後 ${PICKUP_PAYMENT_DAYS} 日內到門市付款取貨。`
      + '運費以購物車與結帳頁的試算為準，可以用 preview_bundle_pricing 試算。',
    keywords: ['配送方式', '寄送', '宅配', '超商取貨', '7-ELEVEN', '全家', '萊爾富', '付款方式', '信用卡', '取貨付款', '運費'],
    referenceUrl: '/cart',
    source: 'ORDER_FLOW',
  },
  {
    id: 'order-shipping-time',
    category: 'ORDER_POLICY',
    title: '出貨、到貨與取貨期限',
    content: '官網目前沒有承諾固定的到貨天數。ATM 轉帳的訂單在我們確認入帳後盡快出貨；出貨時會寄 email 通知，'
      + '並可在「我的訂單」看到物流單號。超商取貨的訂單，商品送達門市後「我的訂單」會顯示到店時間，'
      + `請在到店後 ${PICKUP_PAYMENT_DAYS} 日內到門市付款取貨，逾期未取包裹會被退回，訂單也會取消。`
      + '需要指定到貨日期或想確認進度，可以透過「聯絡我們」表單（不用登入）詢問。',
    keywords: ['出貨', '到貨', '幾天到', '多久到', '物流', '物流單號', '追蹤', '到店', '取貨期限', '未取貨', '指定到貨日期'],
    referenceUrl: '/my-orders',
    source: 'ORDER_FLOW',
  },
  {
    id: 'order-atm-payment',
    category: 'ORDER_POLICY',
    title: 'ATM 轉帳：付款期限與對帳',
    content: '宅配選 ATM 轉帳時，結帳要填轉出帳號後五碼，只用來對帳，不需要提供完整帳號。下單後請轉帳到訂單頁顯示的帳戶；'
      + `付款期限會顯示在訂單完成頁與「我的訂單」，目前為下單後 ${UNPAID_ORDER_DAYS} 天（以訂單頁顯示的期限為準）。`
      + '逾期未付款的訂單會自動取消、商品庫存釋出，信用卡未完成付款的訂單也一樣。我們確認入帳後會寄付款確認 email，並盡快出貨。',
    keywords: ['ATM', '轉帳', '匯款', '付款期限', '繳費期限', '對帳', '後五碼', '轉出帳號', '未付款', '自動取消', '入帳'],
    referenceUrl: '/my-orders',
    source: 'ORDER_FLOW',
  },
  {
    id: 'order-cancel',
    category: 'ORDER_POLICY',
    title: '取消訂單',
    content: '尚未付款的訂單，可以在「我的訂單」按「取消訂單」自行取消（可選擇取消原因），商品庫存會釋出，用過的優惠碼次數也會退回。'
      + '已付款但還沒出貨的訂單，請透過「聯絡我們」表單（不用登入，洽詢項目選「訂單／退換貨問題」）請客服協助取消，取消後會辦理退款，訂單狀態變成「已退款」。'
      + '宅配訂單出貨後就不能取消，請改走退貨流程（見七天解除權說明）。',
    keywords: ['取消訂單', '取消', '不想買了', '下錯單', '改訂單', '已退款', '優惠碼'],
    referenceUrl: '/my-orders',
    source: 'ORDER_FLOW',
  },
  {
    id: 'order-return-7day',
    category: 'ORDER_POLICY',
    title: '七天解除權（俗稱七天鑑賞期）',
    content: '依《消費者保護法》第 19 條，網路購物（通訊交易）的消費者收到商品後 7 天內，可以不說明理由、不負擔任何費用，'
      + '以退回商品或書面通知的方式解除契約。這段期間常被叫作「七天鑑賞期」，法律上其實是猶豫期，不是試用期。'
      + '《通訊交易解除權合理例外情事適用準則》列出可以排除這項權利的例外，例如易於腐敗或保存期限較短的商品、客製化商品、'
      + '已拆封的個人衛生用品；茶葉保存期限約 2 年，不屬於這些例外，所以好神茶廠的茶葉同樣適用七天解除權。'
      + '實際權益以法規與主管機關的解釋為準。',
    keywords: ['退貨', '七天鑑賞期', '鑑賞期', '猶豫期', '7 天', '解除權', '消保法', '不喜歡', '退款'],
    referenceUrl: '/contact-us',
    source: 'LAW',
  },
  {
    id: 'order-return-opened',
    category: 'ORDER_POLICY',
    title: '拆封後還能退嗎？退貨怎麼辦理',
    content: '為了確認商品內容而拆封，不影響七天內的退貨權利，不能只因為「已拆封」就拒絕退貨；'
      + '但已沖泡飲用等超出檢查必要的使用，退貨權利可能受影響，請先和客服確認。'
      + '要退貨（或想詢問換貨），請在收到商品後 7 天內透過「聯絡我們」表單（不用登入，洽詢項目選「訂單／退換貨問題」）告知訂單編號與原因；'
      + '收到破損或寄錯的商品，請保留外箱與商品並拍照，一併告知客服。'
      + '依消保法第 19 條之 2，店家應在收到退回商品的次日起 15 日內，退還已支付的款項。',
    keywords: ['拆封', '已拆封', '拆封退貨', '退貨流程', '換貨', '破損', '寄錯', '瑕疵', '退款時間'],
    referenceUrl: '/contact-us',
    source: 'LAW',
  },
  {
    id: 'order-member-guest',
    category: 'ORDER_POLICY',
    title: '不登入可以買嗎？會員與購物車',
    content: '不登入也可以把商品加入購物車並看到試算金額；結帳時需要登入。註冊只要 email，收到驗證信後設定密碼即可登入'
      + '（驗證連結過期時，可以用「忘記密碼」重新寄送）。登入後，訪客購物車會自動合併到會員購物車，數量超過庫存時會自動調整並提示。'
      + '「我的訂單」也需要登入後才能查看；「聯絡我們」表單不用登入就能填寫。',
    keywords: ['會員', '註冊', '登入', '訪客', '不登入', '購物車', '驗證信', '忘記密碼'],
    referenceUrl: '/cart',
    source: 'ORDER_FLOW',
  },

  // ── 體質與飲茶建議 ─────────────────────────────────────────────
  {
    id: 'wellness-caffeine-timing',
    category: 'WELLNESS_GUIDE',
    title: '依咖啡因與時段挑茶（睡前怎麼喝）',
    content: `官網每款茶都標示咖啡因等級（${CAFFEINE_TEXT}，即 search_teas 回傳的 profile.caffeine）。`
      + '早上可以選咖啡因較高、比較提神的茶；下午選中等即可；晚上或睡前建議選低咖啡因或無咖啡因的茶，'
      + '這也是官網找茶測驗（recommend_tea 的 time=evening）的計分方式。依官網常見問題，冷泡茶的咖啡因比熱泡少，'
      + `對咖啡因敏感、怕睡不著的人，可以改喝冷泡、把茶泡淡一點，或在傍晚前喝。${WELLNESS_NOTE}`,
    keywords: ['咖啡因', '失眠', '睡前', '晚上', '睡不著', '提神', '早上', '下午', '低咖啡因'],
    referenceUrl: '/tea-finder',
    source: 'WELLNESS',
  },
  {
    id: 'wellness-roast-stomach',
    category: 'WELLNESS_GUIDE',
    title: '重焙火的茶比較溫和嗎',
    content: '重焙火的茶（例如木柵鐵觀音）喝起來比較溫潤，很多人覺得對腸胃比較溫和；'
      + '不焙火、不發酵或輕發酵、口感較「生」的茶（例如綠茶、清香型高山茶），對腸胃的刺激感通常比較明顯。'
      + `不過焙火並不會明顯降低咖啡因，睡前想避開咖啡因，請看咖啡因等級，而不是只看焙火程度。${WELLNESS_NOTE}`,
    keywords: ['焙火', '重焙火', '生茶', '熟茶', '傷胃', '腸胃', '溫和', '刺激'],
    referenceUrl: '/products',
    source: 'WELLNESS',
  },
  {
    id: 'wellness-empty-stomach',
    category: 'WELLNESS_GUIDE',
    title: '空腹、飯後與喝茶不適',
    content: '空腹時避免喝太濃的茶，特別是口感較生的綠茶與清香型烏龍，容易感到胃部不適、心悸或頭暈（俗稱「茶醉」）；'
      + '可以先吃點東西，或把茶泡淡一點。如果出現不適，請先停止飲用並補充食物。'
      + `剛吃完飯不建議馬上喝濃茶，茶中的多酚可能影響鐵質吸收，飯後隔一段時間再喝比較好。${WELLNESS_NOTE}`,
    keywords: ['空腹', '胃痛', '胃部不適', '心悸', '頭暈', '茶醉', '飯後', '鐵質', '濃茶'],
    referenceUrl: '/faq',
    source: 'WELLNESS',
  },
  {
    id: 'wellness-special-groups',
    category: 'WELLNESS_GUIDE',
    title: '孕期、哺乳、慢性病與服藥；茶沒有療效',
    content: '茶含有咖啡因。懷孕、哺乳、有心血管疾病或胃食道逆流、正在服藥，或對咖啡因特別敏感的人，'
      + '喝茶前請先諮詢醫師或藥師，並留意每天的咖啡因總量。'
      + `好神茶廠的茶葉是一般食品，不具減重、降血壓、降血糖或治療疾病等療效。${WELLNESS_NOTE}`,
    keywords: ['懷孕', '孕婦', '哺乳', '慢性病', '高血壓', '服藥', '諮詢醫師', '療效', '減肥', '降血壓'],
    referenceUrl: '/products',
    source: 'WELLNESS',
  },

  // ── 品牌工藝與製茶流程 ─────────────────────────────────────────
  {
    id: 'brand-heritage',
    category: 'BRAND_CRAFT',
    title: '品牌故事：五代傳承的好神製茶廠',
    content: '依官網首頁，好神製茶廠做茶已有二百多年的歷史，傳承至今已有五代；茶葉由從事高山茶製作 53年的老師父嚴格製驗及烘焙，'
      + '再由茶葉專家評比、精選分級。品牌故事則說，「好神茶 (Teavine)」在 2023 年起步，目標是帶大家重新認識並愛上台灣高山的純粹好茶：'
      + '我們有自己的茶園，集結懂山懂茶的茶農、採茶職人與製茶大師，從第一片嫩葉到你手中的茶湯全程親自把關。',
    keywords: ['品牌故事', '歷史', '五代傳承', '傳承', '老師父', '好神茶', 'Teavine', '創立', '茶園'],
    referenceUrl: '/brand-story',
    source: 'STOREFRONT',
  },
  {
    id: 'brand-values',
    category: 'BRAND_CRAFT',
    title: '好神三部曲：好交流、好神韻、好舒心',
    content: '品牌故事裡的三個核心精神。好交流（#全世界交個朋友吧）：茶是共通語言，一杯茶就能開啟新對話。'
      + '好神韻（#品質天花板）：每片茶葉都有獨一無二的風土故事，從種植到沖泡追求極致的口感與香氣。'
      + '好舒心（#一秒到位的療癒感）：第一口喝下的那聲「啊～」，是忙碌生活中的暫停鍵。',
    keywords: ['品牌理念', '核心精神', '好交流', '好神韻', '好舒心', '三部曲', '品牌價值'],
    referenceUrl: '/brand-story',
    source: 'STOREFRONT',
  },
  {
    id: 'brand-regions',
    category: 'BRAND_CRAFT',
    title: '家族製茶產區',
    content: '官網首頁列出的家族製茶產區：阿里山（頂湖茶區）、龍鳳峽（華崗茶區）、大禹嶺（105K原始森林茶區）、杉林溪，'
      + '以及坪林文山包種茶（雪山龍膽旁茶區）。各茶款的實際產地請看商品頁標示（search_teas 回傳的 origin）。',
    keywords: ['產區', '茶區', '阿里山', '大禹嶺', '杉林溪', '龍鳳峽', '坪林', '文山包種', '高山茶'],
    referenceUrl: '/',
    source: 'STOREFRONT',
  },
  {
    id: 'craft-process',
    category: 'BRAND_CRAFT',
    title: '製茶流程：萎凋、殺青、揉捻、乾燥、烘焙',
    content: '台灣茶的製程大致是：採摘 → 萎凋 → 殺青 → 揉捻 → 乾燥 → 烘焙。'
      + '萎凋：讓鮮葉散失水分並開始氧化（俗稱發酵），香氣在這一步形成，烏龍茶還會「浪菁」（攪動茶葉）促進發酵。'
      + '殺青：用高溫破壞酵素，讓發酵停止、固定風味。揉捻：揉破葉片細胞並塑形，條狀茶揉成條索，球狀烏龍則反覆布球團揉，讓茶汁容易泡出。'
      + '乾燥：降低含水量，方便保存。烘焙：依茶種用不同溫度與時間焙火，形成焙火香、讓口感更圓潤。',
    keywords: ['製茶', '製程', '製茶流程', '工藝', '萎凋', '殺青', '揉捻', '乾燥', '浪菁', '團揉'],
    referenceUrl: '/brand-story',
    source: 'GENERAL',
  },
  {
    id: 'craft-oxidation',
    category: 'BRAND_CRAFT',
    title: '發酵程度：綠茶、烏龍、紅茶的差別',
    content: '茶葉的「發酵」其實是酵素造成的氧化，不是微生物發酵（普洱等後發酵茶才是）。依發酵程度：'
      + '綠茶不發酵，採摘後很快殺青，保留青草香，例如三峽碧螺春；包種茶與清香型高山烏龍是輕發酵，花香、清香明顯；'
      + '凍頂烏龍、鐵觀音是中到重發酵，口感較醇厚；東方美人是重發酵，茶菁經小綠葉蟬叮咬，帶有蜜香與熟果香；'
      + '紅茶全發酵，不經殺青，萎凋、揉捻後充分發酵再乾燥。',
    keywords: ['發酵', '發酵程度', '綠茶', '烏龍茶', '紅茶', '包種茶', '東方美人', '小綠葉蟬', '不發酵', '全發酵'],
    referenceUrl: '/products',
    source: 'GENERAL',
  },
  {
    id: 'craft-roasting',
    category: 'BRAND_CRAFT',
    title: '焙火：輕焙到重焙的風味差異',
    content: '焙火是精製的關鍵：不焙火或輕焙火保留清香與花果香；中焙火帶出熟果與堅果香，口感圓潤（例如凍頂烏龍）；'
      + '重焙火有明顯的焙火香與木質調，口感醇厚（例如木柵鐵觀音），適合熱泡，比較不適合冷泡。'
      + '官網首頁提到，好神茶廠的焙火由從事高山茶製作 53年的老師父把關；每款茶的焙火程度標示在商品資料中（search_teas 回傳的 profile.roast）。',
    keywords: ['焙火', '烘焙', '炭焙', '輕焙火', '中焙火', '重焙火', '焙火香', '火香', '木質'],
    referenceUrl: '/products',
    source: 'GENERAL',
  },
];
