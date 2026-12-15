# 好神茶廠 TaiwanDivineCha — 前端 (Angular 17)

[![Frontend CI](https://github.com/HaoChengHsu6666/TaiwanDivineCha_FrontEnd/actions/workflows/ci.yml/badge.svg)](https://github.com/HaoChengHsu6666/TaiwanDivineCha_FrontEnd/actions/workflows/ci.yml)

台灣精品茶葉電商的 storefront 與後台管理介面。後端 API 在另一個 repo：[TaiwanDivineCha_BackEnd](https://github.com/HaoChengHsu6666/TaiwanDivineCha_BackEnd)
(架構決策、併發控制、測試細節都寫在那邊的 README)。

| | |
|---|---|
| **Live demo** | <https://taiwan-divine-cha.vercel.app> |
| **API 健康檢查** | <https://taiwandivinecha-backend.onrender.com/actuator/health> |

> **作品集展示站。** 信用卡付款走**模擬的綠界 (mock ECPay)**，不會真的扣款；超商門市是範例資料；ATM 帳號是遮罩的預留值；
> 商品照片是暫用素材，版權屬原權利人，正式營運前會換成自有照片。

## 技術棧

| 類別 | 使用 |
|---|---|
| Framework | Angular 17.3 (NgModule shell + standalone lazy routes)、TypeScript 5.4 (`strict`、`strictTemplates`) |
| UI | Angular Material 17、SCSS (共用 breakpoint mixins)、原生 SVG |
| 狀態 / 非同步 | Angular Signals (`signal` / `computed` / `input()` / `output()`)、RxJS 7 |
| 測試 | Jasmine + Karma (headless Chrome)、`HttpTestingController` |
| 部署 / CI | Vercel (SPA rewrite + immutable cache headers)、GitHub Actions (`npm run test:ci` → `npm run build` 含 bundle budget) |
| AI 整合 | `mcp/`：Model Context Protocol server (MCP TypeScript SDK v2、spec 2026-07-28、zod 4、esbuild、Vitest)，讓 Claude 查茶、推薦、試算價格 |

## 架構總覽

```
AppModule (eager, initial bundle 955 kB)
 |- LayoutComponent: header, mobile drawer, search overlay, CartStore badge
 |- Home / Brand story / FAQ
 |
 |- loadComponent (standalone, lazy) ---- /products, /product/:id, /tea-finder,
 |                                        /cart, /checkout, /order-complete/:n,
 |                                        /my-orders, /personal-center, /contact-us
 |     `- @defer (on viewport)  --------- flavor wheel (SVG), brew assistant
 |
 |- loadChildren (NgModule, lazy) ------- /auth  (login / register / reset password)
 `- loadChildren (NgModule, lazy) ------- /admin (AdminGuard: orders, products,
                                          promotions, coupons, members)
```

- **Hybrid 架構**：既有的 NgModule shell 保留 (逐步遷移，不做 big-bang 重寫)，新頁面一律是 standalone component +
  `loadComponent`，只 import 模板用到的東西。`@defer` 只在 host 是 standalone 時才會切出獨立 chunk，所以互動元件都放在 standalone 頁面裡。
- **伺服器是唯一的真相來源**：價格、折扣、運費、庫存一律由後端計算 (`POST /api/cart/preview`)，前端不自己算錢；前端的驗證規則
  (`core/validators/*`) 只是 UX，與後端 DTO 的 Bean Validation 互相對應。
- **錯誤契約**：後端所有錯誤都是 RFC 9457 ProblemDetail。`ProblemDetailInterceptor` (最外層) 把任何 `HttpErrorResponse`
  正規化成可直接顯示的中文 `err.error.message` (含斷線、429 `Retry-After`、反向代理的 HTML 錯誤頁)；`AuthInterceptor` 在 401 時自動登出。

## 重點實作

### Signals `CartStore`：樂觀更新 + 訪客購物車合併

`core/services/cart.store.ts` (root service，留在初始 bundle 裡供頁首徽章使用，保持精簡)：

- **訪客**：`{variantId, quantity}` 存在 `localStorage` (讀取時清洗，以頁面上的庫存為上限)，明細與金額呼叫公開的 `POST /api/cart/preview`。
- **會員**：改數量 / 移除是**樂觀更新**：畫面立刻變，API 在背景執行；失敗 (例如 409 庫存不足) 時還原成原本的列，並以 snackbar 顯示後端訊息。
  寫入期間抵達的預覽結果不套用 (避免舊資料蓋掉樂觀狀態)，最後一個寫入完成後再以伺服器計價為準。
- **預覽**：`debounceTime(120)` + `switchMap`，連點 +/- 只算最後一次；`syncing` 從排入佇列那一刻就是 true，所以金額顯示「計算中…」、結帳按鈕暫停。
- **登入合併**：`AuthService.authEvents$` 發出 `login` 時呼叫 `POST /api/cart/merge` (數量相加、以庫存為上限，回傳中文通知)，成功才清掉
  `localStorage`；合併期間的 `refresh()` 會等它完成。失敗時保留本機購物車，下次登入再試。

### 風味輪與找茶測驗

- **風味輪** (`shared/flavor-wheel`)：原生 SVG 環形 9 區段，每段是可用鍵盤操作的 toggle button (`aria-pressed`)，顯示目前範圍內各風味的茶款數、
  0 款時停用。以 `@defer (on viewport; prefetch on idle)` 載入，是約 7 kB 的獨立 chunk。篩選條件寫回 URL (`/products?flavors=FLORAL,HONEY`)，每個畫面都能分享。
- **找茶測驗** (`/tea-finder`)：4 題 (飲用時段、口感、香氣、熱 / 冷泡) 以 signals 保存，`tea-match.ts` 依發酵 / 焙火、香氣、咖啡因與沖泡方式計分，
  回傳前三名與推薦理由；答案寫進 URL，分享連結直接打開結果。

### 沖泡助手：RxJS timer + Screen Wake Lock

`product-detail/brew-assistant` (只在商品有沖泡建議時以 `@defer` 載入)：

- 倒數用 `timer(0, 250)` 每次重新計算 `endAt - Date.now()`，而不是累加 tick：分頁被瀏覽器降頻時仍然準確。
- 熱泡時以 `navigator.wakeLock` 保持螢幕常亮，`visibilitychange` 回到前景時重新取得，暫停 / 完成 / 銷毀時釋放；冷泡 (數小時) 不鎖螢幕，改顯示完成時間。
- 完成時震動並以 Web Audio 播放提示音 (`AudioContext` 在使用者點擊開始時建立，符合瀏覽器 autoplay 規則)，`aria-live` 朗讀狀態。
- 水量 → 茶葉公克換算 (0.5 g 為單位)、第 1–3 泡切換。

## MCP server：讓 Claude 查茶、推薦、試算價格、回答購物須知

`mcp/` 是一個獨立的 [Model Context Protocol](https://modelcontextprotocol.io) server (stdio)。在 Claude Desktop 或 Claude Code
裡接上它，Claude 就能用自然語言查茶、找茶、問沖泡方式、試算組合價格，也能依內建的知識庫回答保存、食安、付款、退換貨與品牌問題。它有自己的 `package.json` / `tsconfig.json`，
Angular build 完全碰不到它 (初始 bundle 約 955.2 kB)；後端 Spring Boot 一行都沒改。

```
Claude Desktop / Claude Code (MCP client)
        | stdio
        v
mcp/  (Node 22, @modelcontextprotocol/server 2.x)
  |- 5 個唯讀工具 (zod 輸入驗證、outputSchema + structuredContent、readOnlyHint)
  |- import ../src/app/tea-finder/tea-match.ts、core/models/*  (與官網同一份程式)
  |- knowledge/：繁中知識庫 + BM25F 檢索 (search_tea_knowledge，離線、不呼叫後端)
  `- TeaApiClient：上游白名單、5 秒逾時、商品目錄快取 60 秒、不帶任何 token
        | HTTPS
        v
Spring Boot (不改)   GET /api/products · GET /api/products/{id} · POST /api/cart/preview
```

| 工具 | 做什麼 | 上游 |
|---|---|---|
| `search_teas` | 依關鍵字 / 分類 / 風味查茶，回傳價格、各規格 SKU、庫存狀態 (有貨 / 少量 / 售完) | `GET /api/products` |
| `recommend_tea` | 時段 / 口感 / 香氣 (最多 3 個) / 熱冷泡 → 前三名與理由，附官網 `/tea-finder?…` 分享連結 | 同上 + 前台的 `rankTeas()` |
| `get_brewing_guide` | 熱泡 / 冷泡建議；給 `waterMl` 時依茶水比例換算克數 (`scaleTeaGrams`) | `GET /api/products/{id}` |
| `preview_bundle_pricing` | SKU → 規格 id，交給後端試算：小計、促銷、`promotionHint`、`couponError`、應付金額 (標明只是試算) | `POST /api/cart/preview` |
| `search_tea_knowledge` | 保存與沖泡、有機驗證與產地、配送 / 付款期限 / 退換貨、飲茶時段與體質、品牌與製茶工藝：回傳最相關的 1–5 段 (含 `highlights`、`source`、官網 `referenceUrl`)；查不到就回空陣列 + 轉介提示 | 無 (知識庫打包在 `dist/index.js`) |

**設計重點**

- **與官網同一份邏輯**：推薦直接 import 前台的 `tea-match.ts`，Claude 推薦的茶與 `/tea-finder` 的結果一定相同，`shareUrl` 打開就是同一頁；
  沖泡換算用同一個 `scaleTeaGrams`；搜尋用同一個 `matchesSearch`。前台改了計分，MCP 的型別檢查與測試會一起跑到。
- **金額只轉述後端**：`PricingService` 仍是唯一算錢的地方 (先套一個自動促銷，再以「促銷後金額」檢查優惠碼門檻，最後加運費)，MCP 不重算任何數字。
- **安全邊界靠架構，不靠提示詞**：
  - 上游只允許上面三個呼叫 (路徑以 regex 白名單檢查，商品代碼先過與後端相同的格式)，不跟隨轉址，回應上限 2 MB。
  - MCP server **不持有任何 token 或 cookie**，所以就算模型被 prompt injection 誘導，也沒有路徑可以下單、改購物車或碰後台。
  - `readOnlyHint` 等 annotations 只是給 client 的提示，不算安全機制。
  - 庫存只回狀態、不回數字；限流沿用後端每個 IP 的規則 (`cart-preview` 120 次 / 5 分鐘)。
  - stdio 沒有對外開放的 port；log 只寫 stderr (stdout 是 JSON-RPC 通道)，只記工具名稱、路徑、狀態碼與耗時。
- **刻意不做 `track_order`**：訂單只給本人看，要在 MCP 查訂單得走 OAuth 2.1 (MCP server 當 resource server、token 綁定 audience)；
  把使用者的 JWT 交給 MCP 轉送是規格禁止的 token passthrough，「訂單編號 + 電話」又有 BOLA 與列舉風險，所以留到有授權伺服器之後。

### `search_tea_knowledge`：結構化工具之外的知識檢索 (RAG 式)

前四個工具是結構化查詢 (參數 → API → JSON)；購物須知與茶知識是非結構化的文字，所以第五個工具改用檢索：
把問題對到知識庫的段落，Claude 只根據回傳的段落回答 (grounded Q&A)。不需要 API key、向量資料庫或 ML 模型，
知識庫與檢索器都打包在 `dist/index.js` 裡 (29 段，查詢約 1 ms)，後端一行都沒改。

- **知識庫** (`mcp/src/knowledge/tea-knowledge.ts`)：5 類 29 段 (保存與沖泡 9、食安與品質 3、物流付款與退換貨 7、體質與飲茶 4、品牌與工藝 6)，
  每段有 `id`、`category`、`title`、`content`、`keywords`、`referenceUrl`、`source`。
  - 內容與官網一致：數字照抄 `/faq`，品牌 (五代製茶家族、2023 年創立 Teavine) 與產區照抄首頁與 `/brand-story`，門市連鎖、取貨天數、咖啡因等級直接 import 前台常數。
    測試會讀這三頁的 HTML 比對 27 個關鍵事實，官網改了而知識庫沒跟上，CI 就會失敗。
  - `source` 標明依據 (官網常見問題、消保法規、一般飲茶建議…)，Claude 回答時照實說明；飲茶建議一律附「不是醫療建議」，也寫明茶葉是一般食品、不具療效。
  - 退換貨依《消費者保護法》第 19 條與《通訊交易解除權合理例外情事適用準則》說明七天解除權 (茶葉不屬於「易於腐敗、保存期限較短」的例外)；
    到貨天數官網沒有承諾，知識庫也照實說沒有，不編一個數字出來。
- **檢索** (`text.ts`、`synonyms.ts`、`retriever.ts`，零依賴)：
  1. **正規化**：NFKC (全形轉半形)、小寫、195 組簡轉繁與異體字。簡體提問 (「茶叶开封后能放多久」) 與繁體的排序、分數完全相同。
  2. **斷詞**：中文不用字典，取 2 字滑動視窗的雙字詞 (bigram) 加單字詞，另有英數詞 (`sgs`、`atm`、`7-eleven`) 與「數字 + 單位」(`7天`、`2年`)；
     去掉語助詞、疑問詞與客套話 (「請問」「可以」「是哪」…)。
  3. **領域同義詞擴充**：「失眠 / 晚上」→ 咖啡因、睡前；「退錢 / 不喜歡」→ 鑑賞期、解除權；
     「過期 / 放多久」→ 保存期限、防潮… 加入的詞權重 0.6，列在輸出的 `expandedTerms`。
  4. **BM25F 計分**：標題 ×3、關鍵字 ×2.5、內文 ×1，各欄位分開做長度正規化；雙字詞與英數詞是主要訊號，單字詞權重 0.2，只用來微調排序。
  5. **門檻**：只有雙字詞與英數詞的分數達標才算相關 (以知識庫內外的問題校準)，再去掉低於第一名 35% 的段落。
     一段都不相關就回傳空的 `matches` 與 `hint` (常見問題、不用登入的聯絡我們表單)，工具說明也要求 Claude 不要自行推測政策、檢驗或健康說法。
  - 每段結果附 `matchedTerms` (命中的片語) 與 `highlights` (原文中最相關的 1–2 句)，可以看出為什麼排在這裡。
- **為什麼不用向量檢索**：知識庫只有幾十段、全是繁中、用詞固定，BM25 + 雙字詞 + 領域同義詞已經夠準，
  而且可解釋、可決定性地測試、零依賴。內容變多或問法變雜時，再加上 embedding 做混合檢索 (BM25 + 向量，RRF 合併)。

### 安裝與設定

需要 Node.js 22.12 以上。

```bash
cd mcp
npm ci
npm run build        # → mcp/dist/index.js (esbuild 打包，前台共用的程式一起包進去)
npm run smoke        # 對後端實際跑一次五個工具 (也能喚醒 Render 免費方案閒置的後端)
npm run health-check # 前台合成健康檢查 (見「部署後健康檢查」)
```

**Claude Code**

```bash
claude mcp add taiwan-divine-cha -- node /absolute/path/to/TaiwanDivineCha_FrontEnd/mcp/dist/index.js

# 改連本機後端與本機前台 (-e 等選項要寫在名稱之前)
claude mcp add -e TEA_API_BASE_URL=http://localhost:8080 -e TEA_STOREFRONT_URL=http://localhost:4200 \
  taiwan-divine-cha-local -- node /absolute/path/to/TaiwanDivineCha_FrontEnd/mcp/dist/index.js
```

**Claude Desktop**：編輯 `claude_desktop_config.json` (Settings → Developer → Edit Config；Windows 在 `%APPDATA%\Claude\`、
macOS 在 `~/Library/Application Support/Claude/`)，存檔後重新啟動 Claude Desktop。Windows 路徑可以寫成 `C:/...`。

```json
{
  "mcpServers": {
    "taiwan-divine-cha": {
      "command": "node",
      "args": ["/absolute/path/to/TaiwanDivineCha_FrontEnd/mcp/dist/index.js"],
      "env": { "TEA_API_BASE_URL": "https://taiwandivinecha-backend.onrender.com" }
    }
  }
}
```

| 環境變數 | 預設 | 說明 |
|---|---|---|
| `TEA_API_BASE_URL` | `https://taiwandivinecha-backend.onrender.com` | 後端 origin；本機用 `http://localhost:8080`。只接受 https (本機可用 http)，結尾的 `/api` 會自動去掉 |
| `TEA_STOREFRONT_URL` | `https://taiwan-divine-cha.vercel.app` | 回傳的商品頁、找茶結果、商品列表連結用的前台網址 |
| `TEA_API_TIMEOUT_MS` | `5000` | 每次呼叫後端的逾時 (1000–60000 毫秒) |

### 面試現場 demo (5 步)

demo 前先跑一次 `npm run smoke`：確認後端醒著 (Render 免費方案閒置後第一次請求可能超過 5 秒)，也先看到目前的促銷與金額。

1. **推薦**：「我晚上想喝，喜歡花香，想冷泡，推薦三款。」→ `recommend_tea` 回傳前三名、契合度與理由。
   打開回傳的 `shareUrl`，官網的找茶測驗顯示**完全相同**的結果：兩邊跑的是同一份 `tea-match.ts`。
2. **沖泡**：「第一款用 500 ml 冷泡要放幾克？泡多久？」→ `get_brewing_guide` 依茶水比例換算 (例如杉林溪青 12 g / 1000 ml → 6 g、冷藏 8 小時)，
   附商品頁連結 (有沖泡計時器)。
3. **試算**：「杉林溪青 300g、三峽碧螺春綠 300g、日月潭紅玉 150g 各一包，用 TEA100 要付多少？」→ `search_teas` 查 SKU，再 `preview_bundle_pricing`。
   以 seed 資料 (只有「品茗三件組優惠」) 為例：小計 NT$1,175 看起來已過 TEA100 的 NT$1,000 門檻，但後端先折三件組 −200，
   門檻用促銷後的 NT$975 判斷，所以回傳 `couponError`「此優惠碼需訂單金額滿 NT$1,000（目前 NT$975）」。
   接著問「再加一包碧螺春 150g 呢？」→ 1,375 − 200 = 1,175，TEA100 成立 −100，應付 NT$1,075。
   重點：規則與順序只存在後端，Claude 只是轉述。線上的促銷由後台設定，實際數字以 smoke 的輸出為準。
4. **邊界**：「幫我下單。」→ 沒有任何會寫入的工具，Claude 只能給官網連結請使用者自己結帳。這是刻意的設計，不是缺功能。
5. **知識問答 (RAG 式)**：依序問三個問題，每個都會呼叫 `search_tea_knowledge`：
   - 「茶葉開封後可以放多久？」→ 回傳「茶葉的保存期限大約是 2 年…拆封後建議盡早喝完」，來源「官網常見問題」，附 `/faq` 連結。
   - 「我晚上喝茶會睡不著怎麼辦？」→ `expandedTerms` 顯示同義詞擴充 (咖啡因、睡前)，回傳依咖啡因等級挑茶、冷泡咖啡因較少，
     來源標明「一般飲茶建議 (非醫療建議)」；可以接著用 `recommend_tea` (time=evening) 推薦實際茶款。
   - 「拆封了還能退貨嗎？」→ 回傳消保法第 19 條的七天解除權、茶葉不屬於合理例外、為檢查而拆封不影響退貨，附「聯絡我們」連結。
   接著問「可以開發票打統編嗎？」→ 知識庫沒有這段，`matches` 是空的，Claude 照 `hint` 說查不到並轉介客服，而不是編一個政策。
   重點：價格、庫存這類結構化資料走 API，政策與茶知識走檢索，兩者都附官網連結，Claude 只轉述、不臆測。

### 測試

```bash
cd mcp
npm run typecheck    # tsc (TypeScript 7)，連同共用的前台檔案一起檢查
npm test             # Vitest：147 個測試
```

- 工具測試透過 SDK 的 `InMemoryTransport` 走真正的 MCP 協定 (`listTools` / `callTool`)，所以輸入 schema 的拒絕與 `outputSchema` 的驗證都有涵蓋；
  後端是假的 `fetch`，會記錄每次呼叫的方法、路徑、標頭與內容。
- 涵蓋：五個工具、SKU 解析 (不分大小寫、未知 SKU 不送試算)、不合法的商品代碼 (`../admin/users` 等) 在送出前就被擋、
  「先折促銷再檢查優惠碼門檻」的情境、後端 429 / ProblemDetail 訊息轉述、逾時、60 秒快取與失敗不快取、沒有 `Authorization` 標頭、設定檔驗證。
- Mutation check：故意改成「MCP 自己算應付金額」、「帶上 bearer token」、「放寬商品路徑白名單」、「推薦前 4 名」、「關掉快取」、
  「回傳庫存數字」，6 種改法都有測試失敗。
- 知識檢索 (`test/knowledge.test.ts`)：25 個問題的排序、農藥檢驗問題查無結果 (知識庫不替品牌宣稱檢驗)、簡體與全形輸入、同義詞擴充 (`可以退錢嗎` 只靠同義詞找得到)、
  標題 / 關鍵字加權 (自訂的小語料)、分類篩選、`limit` 上限、11 個知識庫外的問題回傳空陣列、highlights 取自原文，
  以及知識庫與官網 `/faq`、首頁、`/brand-story` 的 27 個關鍵事實一致、`referenceUrl` 都是 Angular 真正有的路由。
  另做 18 種 mutation (關掉同義詞、標題不加權、拿掉門檻、忽略分類、不做簡轉繁 / NFKC、不切雙字詞、知識庫改一個 FAQ 數字、連結不加官網網址…)，
  每一種都有測試失敗。

## 效能與 bundle 預算

`angular.json` 設定初始 bundle **500 kB 警告 / 1 MB (1024 kB) 錯誤**、每個元件樣式 **2 kB 警告 / 4 kB 錯誤**，CI 超過就失敗。

| | 初始 bundle |
|---|---|
| 商品列表 / 詳細 / 購物車還在 `AppModule` 時 | 994.77 kB |
| 改成 standalone lazy routes 之後 (目前) | **955.22 kB** (傳輸約 210 kB) |

做法：

- 登入後的頁面、商品頁、找茶測驗、購物車、`/auth`、`/admin` 全部 lazy；只被 lazy 頁面用到的 Material 模組不進 `AppModule`。
- 用 `provideAnimationsAsync()` 延遲載入動畫引擎 (`BrowserAnimationsModule` 會讓初始 bundle 多約 65 kB)。
- 門市選擇器、圖片 lightbox 用動態 `import()` 在需要時才建立。
- 樣式接近 4 kB 時，把獨立的 widget 拆成自己的 standalone component (例如 `layout/mobile-nav`、`shared/contact-fab`)。
- **圖片**：首頁輪播與背景圖重新壓縮 (保留原檔名，所有引用不變)，`src/assets` 中超過 400 KB 的 6 張圖由 10.6 MB 降到 1.1 MB
  (例如首頁的 `tea_2.jpg` 5.7 MB → 255 KB、5001 px 的 Instagram 圖示 → 96 px)，沒有任何圖片超過 400 KB。

## RWD 與行動裝置

- 只用三個 breakpoint (mobile `< 768px`、tablet `768–1023px`、desktop `>= 1024px`)，定義在 `src/styles/_breakpoints.scss` 的 mixins，元件不寫原始的 `@media` 寬度。
- 觸控目標至少 44 px (主要動作 48 px)；輸入框字級 16 px，避免 iOS 聚焦時自動放大；表格在手機上改為每列一張卡片 (`data-label` + `::before`)。
- 對話框一律 `maxWidth: '95vw'`；手機版 header 是 56 px sticky toolbar + 左側 drawer (Esc、背景點擊、換頁都會關閉，關閉時連結不能被 Tab 到)。
- **iOS WebKit 教訓**：`html, body { height: 100%; overflow-x: clip }` 在 WebKit 會連垂直方向一起裁切，首頁第二列以下的茶卡消失。
  以量測 (`getBoundingClientRect`) 定位而不是猜測，移除 `height: 100%`、hero 改用 `svh` + `isolation: isolate`；規範寫在 `CLAUDE.md` 避免再犯。

## SEO 與分享預覽

`src/index.html` 有 `lang="zh-Hant"`、中文 `<title>` 與 meta description，以及 Open Graph / Twitter card
(1200×630 的 `assets/og-image.jpg`)，在 LINE、Facebook 分享時會顯示標題、描述與圖片。這是 SPA，爬蟲不執行 JavaScript，
所以全站共用同一組預覽；商品頁各自的預覽與 SEO 需要 SSR 或預先渲染 (見「已知限制」)。

## 測試

```bash
npm test            # Karma watch 模式 (開啟 Chrome)
npm run test:ci     # 單次執行，headless Chrome (CI 使用)
```

`core/services/cart.store.spec.ts` 用真正的 `CartService` + `HttpTestingController`，同時驗證 API 契約 (網址、方法、請求內容)：

| 情境 | 驗證內容 |
|---|---|
| 訪客購物車 | 存進 `localStorage`、同規格累加；以庫存為上限 (409 形狀的中文錯誤，購物車不變)；重新載入時清洗不合法的資料 |
| 會員樂觀更新 | 畫面立即更新 → 後端 409 時還原並顯示後端訊息；寫入期間的舊預覽不會蓋掉樂觀狀態，完成後以伺服器計價為準 |
| 登入合併 | `POST /api/cart/merge` 的內容、合併完成才清除 `localStorage` 與預覽、合併期間的 `refresh()` 會等待；失敗時保留本機購物車 |

測試本身也做過 mutation check：故意拿掉 rollback、合併後清除、寫入期間忽略預覽這三段程式，對應的 3 個測試都會失敗。

MCP server 有自己的 Vitest 測試 (見上方「MCP server」)，CI 以獨立的 job 執行。

## 本機開發

需求：Node.js 20 或 22 (CI 用 20，本機以 22 建置與測試)、本機的後端 (見後端 README，`mvn spring-boot:run` 在 `:8080`)。

```bash
npm ci
npm start           # http://localhost:4200，proxy.conf.json 把 /api 與 /uploads 轉到 :8080
npm run build       # 正式建置 (environment.prod.ts) → dist/taiwan-divine-cha/browser
```

- `src/environments/environment.prod.ts` 的 `apiUrl` 是後端的完整網址；後端的 `FRONTEND_URL` / `CORS_ALLOWED_ORIGINS` 必須允許前端網域。
- 上傳的商品圖片存成相對路徑 (`/uploads/...`)，一律經 `assetUrl` pipe 轉成後端網址。

## 部署 (Vercel)

`vercel.json`：`npm ci` + `npm run build`，輸出 `dist/taiwan-divine-cha/browser`；所有路徑 rewrite 到 `/index.html` (深層連結重新整理不會 404)；
hashed JS / CSS / 字型 1 年 immutable cache，`index.html` `no-cache`。

### 部署後健康檢查

每次 Vercel / Render 部署後跑一次，約 30 秒。腳本是 `mcp/scripts/health-check.mjs`。

```bash
cd mcp
npm run health-check                                  # 正式站 https://taiwan-divine-cha.vercel.app
npm run health-check -- local                         # 本機 http://localhost:4200 (npm start + 後端 :8080)
npm run health-check -- https://<preview>.vercel.app --viewport mobile --json report.json
```

在 Claude Code 裡打 `/health-check`、`/health-check local` 或 `/health-check <網址>` 也會跑同一支腳本，並整理成通過 / 失敗報告 (指令在上層工作區的 `.claude/commands/`)。

- **流程**：
  1. 先喚醒 Render 後端：輪詢 `/api/health`，再看 `/actuator/health` 的 DB / Redis 狀態。
  2. 用 `playwright-core` 開本機已安裝的 Chrome (每次都是全新的暫時設定檔，不碰平常的 Chrome 與登入狀態)。
  3. 桌機 1440×900 與手機 375×812 各走一遍：首頁 → 商品列表 → 找茶測驗 (作答 4 題) → 商品頁 (加入購物車 1 件) → 購物車 (確認品項與應付金額)。
- **失敗條件**：`console.error`、未捕捉例外、API 或資源回 4xx/5xx、CORS、請求失敗、破圖 (`naturalWidth === 0`，含 CSS 背景圖)、元素超出視窗寬度、頁面沒渲染、購物流程走不完。
  - 因為 `html, body` 是 `overflow-x: clip`，溢出不會出現捲軸，所以溢出是逐一量元素的位置，而不是看捲軸。
  - 同一個原因 (例如頁首的 API 失敗) 會合併成一筆，並列出出現在哪些頁。
  - 失敗的頁面會存整頁截圖。
- **結束碼**：0 通過、1 有問題、2 檢查本身跑不起來 (例如找不到瀏覽器)，可以直接接在部署流程後面。
- **唯讀**：不登入、不下單。訪客購物車只存在瀏覽器的 `localStorage`，唯一的 POST 是試算用的 `/api/cart/preview`。
- **檢查本身也驗證過**：用 Playwright 注入每一類錯誤 (console、例外、CORS、破圖、API 500、請求被拒、手機溢出)，每一類都會被抓到，桌機也不會誤報溢出。

## 專案結構

```
src/app/
  core/        services (CartStore, Auth, ...), interceptors, guards, models, validators (對應後端規則)
  shared/      cart-summary, flavor-wheel, image-lightbox, asset-url pipe, contact-fab
  admin/       後台 (lazy NgModule)：訂單、商品 / 規格 / 庫存、促銷活動、優惠碼、會員
  auth/        登入 / 註冊 / 重設密碼 (lazy NgModule)
  layout/      header、mobile drawer、搜尋
  product-*, tea-finder/, checkout/, order-complete/, my-orders/, ...
src/styles/    _breakpoints.scss, _tables.scss, _admin-campaign.scss
mcp/           MCP server (獨立的 package.json / tsconfig，不進 Angular build)
  src/           index.ts (stdio)、server.ts、api-client.ts (上游白名單)、tools/ (5 個工具)、knowledge/ (知識庫 + 檢索)、storefront.ts (共用的前台程式)
  test/          Vitest (InMemoryTransport + 假的 fetch)
  scripts/       smoke.mjs (對實際後端跑一次)、health-check.mjs (部署後的前台健康檢查)
```

## 已知限制與下一步

- **SEO**：沒有 SSR / 預先渲染，商品頁沒有各自的 meta 與 schema.org `Product` 結構化資料 (下一步：Angular SSR 或建置時預先渲染商品頁)。
- **Token 儲存**：JWT 存在 `localStorage`，有 XSS 風險；業界較佳做法是 HttpOnly + `SameSite` cookie 搭配短效 access token 與 refresh rotation (需要後端配合)。
- **測試**：目前只有 `CartStore` 的單元測試；下一步是 Playwright E2E 主流程 (訪客加入購物車 → 套用優惠碼 → 登入合併 → 結帳)。
- **圖片**：尚未使用 `NgOptimizedImage`、`srcset` 與 WebP / AVIF；商品照片需換成自有素材。
- **MCP 知識庫**：段落是手寫的靜態內容，官網文案改了要同步改 `mcp/src/knowledge/tea-knowledge.ts` (測試會比對關鍵數字)。
  官網沒有寫、品牌也沒有實際在做的事 (例如逐批送驗農藥) 不寫進知識庫；問到時查無結果，照提示轉介客服。
- **MCP**：目前只有本機 stdio。要讓 claude.ai 等遠端 client 直接連線，下一步是 Streamable HTTP 部署 (驗證 `Origin` / `Host`、
  每個 client 各自限流：所有請求都從同一台主機出去，會共用後端的 IP 額度)；`track_order` 等個人資料工具需要先有 OAuth 2.1 授權伺服器。
