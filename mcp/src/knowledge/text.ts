/**
 * 繁體中文檢索用的正規化與斷詞：純 TypeScript，沒有字典檔或 ML 模型。
 * 知識庫內容與使用者查詢都經過同一個 normalize()，所以對照表就算把少數字併在一起 (例如 后→後、制→製)，
 * 兩邊的結果也一致，不影響比對。
 */

/**
 * 常見簡體字 → 繁體 (以茶、購物、付款、健康相關用字為主)，另含幾個異體字 (臺→台、黴→霉…)。
 * 每組兩個字：第一個是要被取代的字，第二個是正規化後的字。
 */
export const CHAR_PAIRS: readonly string[] = (
  '么麼 麽麼 为為 爲為 们們 这這 个個 吗嗎 还還 会會 对對 说說 长長 时時 间間 问問 题題 关關 于於 与與 从從 来來 发發 后後 '
  + '过過 运運 费費 货貨 买買 卖賣 单單 订訂 账帳 帐帳 转轉 汇匯 门門 达達 邮郵 码碼 优優 换換 钱錢 价價 质質 检檢 验驗 农農 '
  + '药藥 残殘 标標 准準 规規 范範 证證 认認 产產 机機 无無 让讓 饮飲 浓濃 叶葉 热熱 气氣 湿濕 冻凍 顶頂 乌烏 龙龍 绿綠 红紅 '
  + '观觀 东東 阳陽 阴陰 凉涼 装裝 开開 储儲 鲜鮮 杀殺 艺藝 传傳 历歷 统統 广廣 区區 园園 场場 厂廠 制製 节節 级級 选選 评評 '
  + '体體 妇婦 医醫 师師 疗療 压壓 脏臟 铁鐵 贫貧 习習 惯慣 减減 头頭 晕暈 饭飯 饿餓 鉴鑑 鑒鑑 赏賞 犹猶 坏壞 损損 错錯 补補 '
  + '偿償 处處 联聯 络絡 员員 页頁 网網 册冊 录錄 号號 递遞 择擇 续續 冲沖 壶壺 温溫 涩澀 坚堅 栅柵 两兩 几幾 礼禮 赠贈 应應 '
  + '该該 样樣 种種 类類 别別 异異 进進 际際 实實 总總 计計 满滿 动動 现現 报報 书書 闻聞 觉覺 给給 帮幫 请請 谢謝 采採 干乾 '
  + '购購 车車 结結 喂餵 颜顏 欢歡 线線 营營 养養 韵韻 蝉蟬 岭嶺 峡峽 凤鳳 华華 岗崗 尔爾 莱萊 注註 记記 胆膽 爱愛 '
  + '臺台 裏裡 里裡 着著 黴霉'
).split(' ');

const CHAR_MAP = new Map(CHAR_PAIRS.map(pair => [pair[0]!, pair[1]!]));

/** 全形轉半形 (NFKC)、英文轉小寫、簡體與異體字轉成知識庫使用的繁體。 */
export function normalize(text: string): string {
  let out = '';
  for (const ch of text.normalize('NFKC').toLowerCase()) {
    out += CHAR_MAP.get(ch) ?? ch;
  }
  return out;
}

export type TermKind = 'bigram' | 'word' | 'unigram';

export interface Term {
  text: string;
  kind: TermKind;
}

/** 語助詞、繫詞與疑問詞：含有這些字的雙字詞不當成詞 (例如「茶的」「好嗎」「茶是」「哪一」)。 */
const PARTICLES = new Set([...'的了嗎呢吧啊喔呀哦嘛啦耶是哪']);

/** 單字詞的停用字：太常見、無法區分段落。 */
const STOP_CHARS = new Set([
  ...PARTICLES,
  ...'是在有和與及或也都就要會我你妳他她它們這那個些什麼怎如何可以能請問一下很還不沒被讓把對於上中等為而且但又再更最得著過來去到說想用後前時',
]);

/** 疑問句與客套話的雙字詞，不代表主題。 */
const STOP_BIGRAMS = new Set([
  '什麼', '怎麼', '如何', '可以', '請問', '是否', '一下', '我們', '你們', '我想', '想問', '問一', '有沒', '沒有', '是不', '不是',
  '這個', '那個', '哪些', '一個', '知道', '謝謝', '你好', '能不', '不能', '可不', '要不', '會不', '不會', '應該', '還是', '或是',
  '以及', '因為', '所以', '但是', '如果', '這樣', '那樣', '多少', '一些', '這些', '那些', '有什', '不要', '不用', '需不',
  '一款', '一支', '一張', '一首', '一杯', '一次', '一點', '比較',
]);

const HAN_RUN = /\p{Script=Han}+/gu;
/** 數字 + 單位，例如「7天」「2 年」「24 小時」→ 7天、2年、24小。 */
const NUMBER_UNIT = /(\d+)\s*(\p{Script=Han})/gu;
/** 英數詞，例如 sgs、atm、ecpay、7-eleven、105k (純數字不算)。 */
const WORD = /[a-z0-9]+(?:-[a-z0-9]+)*/g;

/**
 * 把正規化後的文字切成檢索詞 (會重複，用來算詞頻)：
 * - 中文：每段連續漢字的雙字詞 (2 字滑動視窗) 與單字詞，去掉停用字詞；
 * - 英數詞與「數字 + 單位」。
 */
export function tokenize(normalized: string): Term[] {
  const terms: Term[] = [];
  for (const [run] of normalized.matchAll(HAN_RUN)) {
    const chars = [...run];
    chars.forEach((ch, i) => {
      if (!STOP_CHARS.has(ch)) {
        terms.push({ text: ch, kind: 'unigram' });
      }
      const next = chars[i + 1];
      // 兩個停用字相鄰 (例如「請問可以」裡的「問可」) 也不是詞
      if (next !== undefined && !PARTICLES.has(ch) && !PARTICLES.has(next) && !(STOP_CHARS.has(ch) && STOP_CHARS.has(next))
        && !STOP_BIGRAMS.has(ch + next)) {
        terms.push({ text: ch + next, kind: 'bigram' });
      }
    });
  }
  for (const [, digits, unit] of normalized.matchAll(NUMBER_UNIT)) {
    terms.push({ text: `${digits}${unit}`, kind: 'word' });
  }
  for (const [word] of normalized.matchAll(WORD)) {
    if (word.length >= 2 && !/^\d+$/.test(word)) {
      terms.push({ text: word, kind: 'word' });
    }
  }
  return terms;
}

/** 有沒有至少一個雙字詞或英數詞 (只有單字或停用詞的片語不算命中)。 */
export function hasStrongTerm(normalized: string): boolean {
  return tokenize(normalized).some(term => term.kind !== 'unigram');
}
