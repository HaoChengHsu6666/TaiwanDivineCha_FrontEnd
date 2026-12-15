// 前台合成健康檢查 (synthetic check)：用無頭瀏覽器實際走一遍
//   首頁 → 商品列表 → 找茶測驗 (作答 4 題) → 商品頁 (加入購物車 1 件) → 購物車 (確認品項與應付金額)，
// 桌機 1440×900 與手機 375×812 各一次 (兩個獨立的瀏覽器 context 同時跑)。
// 失敗條件：console.error、未捕捉的例外 (pageerror)、API 4xx/5xx、其他資源 4xx/5xx、CORS、請求失敗、
//           破圖 (naturalWidth === 0，含 CSS 背景圖)、橫向溢出 (元素超出視窗寬度)、頁面沒渲染、購物流程走不完。
//
// 用法 (在 mcp/)：npm run health-check                     正式站 https://taiwan-divine-cha.vercel.app
//                npm run health-check -- local            本機 http://localhost:4200 (前端 npm start + 後端 :8080)
//                npm run health-check -- https://<preview>.vercel.app --viewport mobile --json report.json
// 結束碼：0 全部通過｜1 發現問題 (報告列在最後)｜2 檢查本身跑不起來 (參數錯誤或找不到瀏覽器)。
//
// 安全：不登入、不下單、不寫入任何資料。訪客購物車只存在這個瀏覽器的 localStorage，唯一的 POST 是唯讀試算 /api/cart/preview。
// 每次都由 Playwright 啟動全新的暫時設定檔，不會碰到平常使用的 Chrome 設定檔、登入狀態或 localhost:4200 的 ADMIN token。
import { chromium, devices } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const PROD_URL = 'https://taiwan-divine-cha.vercel.app';
const LOCAL_URL = 'http://localhost:4200';
const LOCAL_BACKEND = 'http://localhost:8080';
/** 讀不到 src/environments/environment.prod.ts 時的備援 (與 mcp/src/config.ts 的預設相同)。 */
const FALLBACK_PROD_API = 'https://taiwandivinecha-backend.onrender.com/api';

const NAV_TIMEOUT_MS = 30_000;
const READY_TIMEOUT_MS = 20_000;
const SETTLE_MS = 6_000;
const IMAGE_WAIT_MS = 10_000;

const VIEWPORTS = {
  desktop: { label: 'desktop 1440×900', options: { viewport: { width: 1440, height: 900 } } },
  mobile: {
    label: 'mobile 375×812',
    options: {
      viewport: { width: 375, height: 812 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
      ...(devices['iPhone X']?.userAgent ? { userAgent: devices['iPhone X'].userAgent } : {}),
    },
  },
};

/** 每個 viewport 依序走的頁面；ready 是「頁面真的渲染出來」的選擇器 (對應各元件的 template)。 */
const STEPS = [
  { id: 'home', label: '首頁', path: () => '/', ready: '.hero-section' },
  { id: 'products', label: '商品列表', path: () => '/products', ready: '.product-card' },
  { id: 'tea-finder', label: '找茶測驗', path: () => '/tea-finder', ready: '.tea-finder .choices button', action: takeQuiz },
  {
    id: 'product', label: '商品頁', ready: '.add-to-cart-button', action: addToCart,
    path: state => (state.product ? `/product/${encodeURIComponent(state.product.id)}` : null),
    skipReason: '沒有可加入購物車的商品 (商品目錄 API 失敗，或每個規格都售完)',
  },
  { id: 'cart', label: '購物車', path: () => '/cart', ready: '.shopping-cart-container h2', action: verifyCart },
];

const NETWORK_CATEGORIES = new Set(['API_ERROR', 'HTTP_ERROR', 'REQUEST_FAILED']);

const HELP = `用法：npm run health-check -- [目標] [選項]

目標 (擇一，預設正式站)：
  prod | production       ${PROD_URL}
  local                   ${LOCAL_URL} (先在前端 npm start、後端 mvn spring-boot:run)
  <網址>                  其他部署，例如 Vercel preview：https://xxx.vercel.app

選項：
  --url <網址>            同上，指定前端網址 (--local 等於 local)
  --api <網址>            喚醒與選商品用的後端 API。預設：本機 ${LOCAL_BACKEND}/api (頁面本身仍走 ng serve 代理)，
                          其他讀 src/environments/environment.prod.ts
  --viewport <名稱>       all (預設) | desktop | mobile
  --browser <名稱>        auto (預設：chrome → msedge → chromium) | chrome | msedge | chromium
  --wake-timeout <秒>     等後端冷啟動的上限 (預設 120，本機 20)
  --json <檔案>           另存完整報告 (JSON)
  --artifacts <資料夾>    失敗截圖存放處 (預設系統暫存資料夾)
  --headed                顯示瀏覽器視窗 (除錯用)
  -h, --help              顯示說明

結束碼：0 全部通過｜1 發現問題｜2 檢查本身無法執行 (參數錯誤、找不到瀏覽器)`;

class UsageError extends Error {}
class SetupError extends Error {}

// ---------------------------------------------------------------- 參數

function parseOptions() {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        url: { type: 'string' }, local: { type: 'boolean' }, api: { type: 'string' },
        viewport: { type: 'string', default: 'all' }, browser: { type: 'string', default: 'auto' },
        'wake-timeout': { type: 'string' }, json: { type: 'string' }, artifacts: { type: 'string' },
        headed: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (err) {
    throw new UsageError(err.message);
  }
  const { values, positionals } = parsed;
  if (values.help) return { help: true };

  if (positionals.length > 1) throw new UsageError(`只能指定一個目標，收到：${positionals.join(' ')}`);
  const picks = [values.url, positionals[0], values.local ? 'local' : undefined].filter(Boolean);
  if (picks.length > 1) throw new UsageError('目標只能指定一次 (local、prod 或網址擇一)');
  const raw = picks[0] ?? 'prod';
  const alias = { local: LOCAL_URL, prod: PROD_URL, production: PROD_URL }[raw.toLowerCase()];
  let frontendUrl;
  try {
    frontendUrl = new URL(alias ?? raw);
  } catch {
    throw new UsageError(`不是有效的網址：${raw}`);
  }
  if (!/^https?:$/.test(frontendUrl.protocol)) throw new UsageError(`只支援 http(s) 網址：${raw}`);

  const viewports = values.viewport === 'all' ? Object.keys(VIEWPORTS) : [values.viewport];
  if (!viewports.every(v => v in VIEWPORTS)) throw new UsageError(`--viewport 只能是 all、desktop 或 mobile：${values.viewport}`);
  if (!['auto', 'chrome', 'msedge', 'chromium'].includes(values.browser)) {
    throw new UsageError(`--browser 只能是 auto、chrome、msedge 或 chromium：${values.browser}`);
  }

  const local = isLocalHost(frontendUrl);
  const wakeSeconds = values['wake-timeout'] === undefined ? (local ? 20 : 120) : Number(values['wake-timeout']);
  if (!Number.isFinite(wakeSeconds) || wakeSeconds < 1 || wakeSeconds > 600) {
    throw new UsageError(`--wake-timeout 要是 1–600 秒：${values['wake-timeout']}`);
  }

  // npm run 會把 cwd 換成 mcp/，相對路徑改以使用者下指令的位置為準
  const userCwd = process.env.INIT_CWD ?? process.cwd();
  return {
    frontend: frontendUrl.origin,
    local,
    ...resolveApi(frontendUrl.origin, local, values.api),
    viewports,
    browser: values.browser,
    headed: Boolean(values.headed),
    wakeTimeoutMs: wakeSeconds * 1000,
    json: values.json ? resolve(userCwd, values.json) : null,
    artifacts: values.artifacts
      ? resolve(userCwd, values.artifacts)
      : join(tmpdir(), 'taiwan-divine-cha-health-check', new Date().toISOString().replace(/[:.]/g, '-')),
  };
}

function isLocalHost(url) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

/** 正式站的後端網址以前端實際打包的設定為準 (environment.prod.ts)，讀不到才用備援值。 */
function productionApi() {
  try {
    const source = readFileSync(fileURLToPath(new URL('../../src/environments/environment.prod.ts', import.meta.url)), 'utf8');
    const apiUrl = source.match(/apiUrl:\s*['"]([^'"]+)['"]/)?.[1];
    if (apiUrl) return { api: apiUrl, apiSource: 'environment.prod.ts' };
  } catch { /* 用備援值 */ }
  return { api: FALLBACK_PROD_API, apiSource: '預設值' };
}

function resolveApi(frontend, local, apiFlag) {
  // 本機直接問 :8080，前端 (ng serve) 沒開時才分得出是哪一邊掛了；瀏覽器裡的頁面仍然經過 ng serve 的 /api 代理
  const { api, apiSource } = apiFlag
    ? { api: apiFlag, apiSource: '--api' }
    : local ? { api: `${LOCAL_BACKEND}/api`, apiSource: '本機後端' } : productionApi();
  let url;
  try {
    url = new URL(api, frontend); // environment.prod.ts 若改回 '/api' (同網域反向代理) 就接在前端網址後面
  } catch {
    throw new UsageError(`不是有效的 API 網址：${api}`);
  }
  url.pathname = url.pathname.replace(/\/+$/, '');
  if (!url.pathname.endsWith('/api')) url.pathname += '/api';
  url.search = '';
  url.hash = '';
  return {
    apiBase: url.href,
    apiSource,
    backendOrigin: url.origin, // /actuator/health 不在 /api 底下
    // 頁面應該呼叫的 API 來源：本機預設是 ng serve 自己 (代理)，其他就是後端
    pageApiOrigin: local && !apiFlag ? frontend : url.origin,
  };
}

// ---------------------------------------------------------------- 後端與前端的前置檢查

function describeFetchError(err) {
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') return '逾時';
  const code = err?.cause?.code ?? err?.code;
  return code ? `${code}${err.cause?.message && !err.cause.message.includes(code) ? ` ${err.cause.message}` : ''}` : (err?.message ?? String(err));
}

const sleep = ms => new Promise(done => setTimeout(done, ms));

/** Render 免費方案閒置會休眠：輪詢 /api/health (不查資料庫) 直到回 {"status":"UP"}。 */
async function wakeBackend(apiBase, timeoutMs) {
  const started = Date.now();
  let attempts = 0;
  let last = '';
  for (;;) {
    attempts++;
    const remaining = timeoutMs - (Date.now() - started);
    try {
      const res = await fetch(`${apiBase}/health`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(Math.max(1000, Math.min(30_000, remaining))),
      });
      const body = await res.text();
      if (res.ok && /"status"\s*:\s*"UP"/.test(body)) return { ok: true, ms: Date.now() - started, attempts, status: res.status };
      last = res.ok ? `HTTP ${res.status}，但回應不是 {"status":"UP"} (API 網址可能指到前端)` : `HTTP ${res.status}`;
    } catch (err) {
      last = describeFetchError(err);
    }
    if (Date.now() - started + 3000 >= timeoutMs) return { ok: false, ms: Date.now() - started, attempts, last };
    await sleep(3000);
  }
}

/** /actuator/health 會檢查資料庫與 Redis (未登入只回 status)。拿不到 JSON 就略過，不算失敗。 */
async function dependencyHealth(backendOrigin) {
  try {
    const res = await fetch(`${backendOrigin}/actuator/health`, {
      headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15_000),
    });
    const type = res.headers.get('content-type') ?? '';
    if (!type.includes('json')) return { status: 'SKIPPED', detail: `HTTP ${res.status}，不是 JSON` };
    const body = await res.json();
    return { status: String(body?.status ?? 'UNKNOWN'), http: res.status };
  } catch (err) {
    return { status: 'UNREACHABLE', detail: describeFetchError(err) };
  }
}

async function probeFrontend(frontend) {
  try {
    const res = await fetch(`${frontend}/`, { signal: AbortSignal.timeout(30_000) });
    const html = await res.text();
    if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` };
    if (!html.includes('<app-root')) return { ok: false, detail: '回應不是 Angular 的 index.html (找不到 <app-root>，可能是部署保護頁或錯誤頁)' };
    return { ok: true };
  } catch (err) {
    return { ok: false, detail: describeFetchError(err) };
  }
}

/** 選第一個有現貨規格的商品；順序與商品頁的 defaultVariant() 相同，所以預設選到的就是這個規格。 */
async function pickProduct(apiBase) {
  try {
    const res = await fetch(`${apiBase}/products`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) return { product: null, detail: `GET /api/products → HTTP ${res.status}` };
    const products = await res.json();
    for (const product of Array.isArray(products) ? products : []) {
      const listed = (product.variants ?? []).filter(v => v.active !== false);
      const variant = listed.find(v => v.stock > 0);
      if (variant) {
        return { product: { id: product.id, name: product.name, variant: variant.label, sku: variant.sku }, count: products.length };
      }
    }
    return { product: null, detail: `${Array.isArray(products) ? products.length : 0} 款商品都沒有現貨規格` };
  } catch (err) {
    return { product: null, detail: `GET /api/products 失敗：${describeFetchError(err)}` };
  }
}

async function launchBrowser(choice, headed) {
  const order = choice === 'auto' ? ['chrome', 'msedge', 'chromium'] : [choice];
  const failures = [];
  for (const name of order) {
    try {
      const browser = await chromium.launch({ headless: !headed, ...(name === 'chromium' ? {} : { channel: name }) });
      return { browser, name: `${{ chrome: 'Chrome', msedge: 'Edge', chromium: 'Chromium' }[name]} ${browser.version()}` };
    } catch (err) {
      failures.push(`${name}: ${firstLine(err.message)}`);
    }
  }
  throw new SetupError(`無法啟動瀏覽器：\n  ${failures.join('\n  ')}\n`
    + '請安裝 Google Chrome，或在 mcp/ 執行 npx playwright-core install chromium 後加 --browser chromium。');
}

// ---------------------------------------------------------------- 各頁的互動

async function takeQuiz(page, rec) {
  for (let question = 1; question <= 4; question++) {
    await page.locator('.tea-finder legend', { hasText: `${question} /` }).waitFor({ timeout: 10_000 });
    await page.locator('.tea-finder .choices button:not([disabled])').first().click();
    await page.locator('.tea-finder .nav button.primary').click();
  }
  await page.locator('.tea-finder .results .matches li, .tea-finder .results .error').first().waitFor({ timeout: 20_000 });
  if (await page.locator('.tea-finder .results .error').count()) throw new Error('作答後結果頁顯示「無法載入茶品」');
  const names = (await page.locator('.tea-finder .results .matches h3').allTextContents()).map(s => s.trim());
  if (names.length === 0) throw new Error('作答後沒有任何推薦');
  rec.notes.push(`作答 4 題 → ${names.join('、')}`);
}

async function addToCart(page, rec, state) {
  const button = page.locator('.add-to-cart-button');
  if (await button.isDisabled()) throw new Error(`「${(await button.textContent())?.trim()}」按鈕無法點擊`);
  await button.click();
  const added = await page.waitForFunction(() => {
    try {
      return (JSON.parse(localStorage.getItem('guestCart') ?? '[]') ?? []).length > 0;
    } catch {
      return false;
    }
  }, null, { timeout: 10_000 }).then(() => true, () => false);
  const snack = (await page.locator('mat-snack-bar-container').first().textContent({ timeout: 3000 }).catch(() => ''))
    .replace(/\s+/g, ' ').trim();
  if (!added) throw new Error(`按下加入購物車後 localStorage.guestCart 還是空的${snack ? `；畫面訊息「${snack}」` : ''}`);
  state.added = true;
  rec.notes.push(`加入 ${state.product.name}（${state.product.variant}）×1${snack ? `，提示「${snack}」` : ''}`);
}

async function verifyCart(page, rec, state) {
  if (!state.added) {
    rec.notes.push('前一步沒有加入商品，只檢查頁面');
    return;
  }
  const rows = page.locator('.cart-table tbody tr');
  try {
    await rows.first().waitFor({ timeout: 15_000 });
  } catch {
    const message = (await page.locator('.empty-cart-message').textContent().catch(() => ''))?.replace(/\s+/g, ' ').trim();
    throw new Error(`購物車沒有顯示剛加入的商品${message ? `：「${message}」` : ''}`);
  }
  await page.waitForFunction(
    () => /NT\$\s*[\d,]+/.test(document.querySelector('app-cart-summary .total dd')?.textContent ?? ''),
    null, { timeout: 15_000 },
  ).catch(() => {
    throw new Error('15 秒內沒有算出應付金額 (POST /api/cart/preview)');
  });
  const count = await rows.count();
  const name = (await rows.first().locator('td').nth(1).textContent())?.replace(/\s+/g, ' ').trim() ?? '';
  const total = (await page.locator('app-cart-summary .total dd').textContent())?.replace(/\s+/g, ' ').trim();
  if (count !== 1) throw new Error(`購物車應該有 1 項，實際 ${count} 項`);
  if (!name.includes(state.product.name)) throw new Error(`購物車的品項「${name}」不是剛加入的 ${state.product.name}`);
  rec.notes.push(`${name} ×1｜應付 ${total}`);
}

// ---------------------------------------------------------------- 在頁面裡執行的檢查 (序列化後送進瀏覽器，不能引用外部變數)

async function scrollThrough() {
  const wait = ms => new Promise(done => setTimeout(done, ms));
  const stride = Math.max(300, Math.floor(innerHeight * 0.75));
  for (let y = 0; y < document.documentElement.scrollHeight; y += stride) {
    scrollTo(0, y);
    await wait(120);
  }
  scrollTo(0, document.documentElement.scrollHeight);
  await wait(250);
}

async function scanImages(waitMs) {
  const wait = ms => new Promise(done => setTimeout(done, ms));
  const srcOf = img => img.currentSrc || img.src || ''; // 還沒開始載入的圖 currentSrc 是空的，src 屬性是絕對網址
  const shown = el => (el.checkVisibility ? el.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true }) : el.getClientRects().length > 0);
  const images = () => [...document.images].filter(img => srcOf(img));
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline && images().some(img => !img.complete && shown(img))) await wait(200);

  const broken = [];
  for (const img of images()) {
    if (!img.complete || img.naturalWidth > 0) continue;
    // 沒有固有尺寸的 SVG naturalWidth 也是 0，但 decode() 會成功；真正的破圖 decode() 會失敗
    if (!(await img.decode().then(() => true, () => false))) broken.push({ src: srcOf(img), alt: img.alt });
  }
  const pending = images().filter(img => !img.complete && shown(img)).map(srcOf);

  const urls = new Set();
  for (const el of document.querySelectorAll('*')) {
    const bg = getComputedStyle(el).backgroundImage;
    if (!bg || bg === 'none') continue;
    for (const m of bg.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/g)) {
      if (m[2] && !m[2].startsWith('data:')) urls.add(new URL(m[2], location.href).href);
    }
  }
  const backgrounds = await Promise.all([...urls].map(url => new Promise(done => {
    const probe = new Image();
    const timer = setTimeout(() => done({ url, ok: null }), 10_000);
    probe.onload = () => { clearTimeout(timer); done({ url, ok: true }); };
    probe.onerror = () => { clearTimeout(timer); done({ url, ok: false }); };
    probe.src = url;
  })));
  scrollTo(0, 0);
  return {
    images: images().length,
    broken,
    pending,
    backgrounds: urls.size,
    brokenBackgrounds: backgrounds.filter(b => b.ok === false).map(b => b.url),
    slowBackgrounds: backgrounds.filter(b => b.ok === null).map(b => b.url),
  };
}

/**
 * html/body 用 overflow-x: clip (styles.scss)，所以溢出不會出現捲軸、scrollWidth 也看不出來：
 * 改成逐一量元素 (getBoundingClientRect 超出視窗)，略過被會裁切 / 捲動的祖先容器包住的 (例如 .table-wrap、輪播)，
 * 只回報最外層的元凶。
 */
function findOverflow() {
  const vw = document.documentElement.clientWidth;
  const tolerance = 1;
  const outside = r => r.right > vw + tolerance || r.left < -tolerance;
  const shown = el => (el.checkVisibility ? el.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true }) : true);
  const offenders = new Set();
  for (const el of document.body.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || !outside(r) || !shown(el)) continue;
    let contained = false;
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      if (getComputedStyle(a).overflowX !== 'visible' && !outside(a.getBoundingClientRect())) {
        contained = true;
        break;
      }
    }
    if (!contained) offenders.add(el);
  }
  const describe = el => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += `#${el.id}`;
    const classes = [...el.classList].filter(c => !/^(ng-|mat-mdc|mdc-|cdk-)/.test(c)).slice(0, 3);
    if (classes.length) s += `.${classes.join('.')}`;
    let host = el.parentElement;
    while (host && !host.tagName.startsWith('APP-')) host = host.parentElement;
    const r = el.getBoundingClientRect();
    const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 24);
    return `${s}${host ? ` (在 <${host.tagName.toLowerCase()}>)` : ''} left ${Math.round(r.left)} / right ${Math.round(r.right)} / 寬 ${Math.round(r.width)}px${text ? ` 「${text}」` : ''}`;
  };
  const roots = [...offenders].filter(el => !offenders.has(el.parentElement));
  return { viewport: vw, count: roots.length, offenders: roots.slice(0, 5).map(describe) };
}

function routedText() {
  // layout 的 <router-outlet> 後面那個元素就是目前路由的元件
  const routed = document.querySelector('router-outlet + *') ?? document.body;
  return (routed.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 100);
}

// ---------------------------------------------------------------- 執行一個 viewport

function firstLine(text) {
  return String(text ?? '').split('\n').find(line => line.trim())?.trim() ?? '';
}

async function runViewport(browser, viewportName, ctx) {
  const viewport = VIEWPORTS[viewportName];
  const context = await browser.newContext({ ...viewport.options, locale: 'zh-TW', timezoneId: 'Asia/Taipei' });
  const page = await context.newPage();
  const result = { name: viewportName, label: viewport.label, steps: [] };
  const state = { product: ctx.product, added: false };
  let rec = null;
  const add = problem => rec?.problems.push(problem);

  page.on('console', msg => {
    if (!rec) return;
    const type = msg.type();
    if (type === 'warning') {
      rec.warnings.push(`console.warn：${firstLine(msg.text()).slice(0, 200)}`);
    } else if (type === 'error') {
      const text = msg.text();
      const cors = /CORS policy/i.test(text);
      let hint;
      if (cors) {
        let blockedOrigin = null;
        try {
          blockedOrigin = new URL(text.match(/at '([^']+)'/)?.[1]).origin;
        } catch { /* 訊息格式不同就給通用提示 */ }
        hint = blockedOrigin === ctx.apiOrigin
          ? `後端的 FRONTEND_URL / CORS_ALLOWED_ORIGINS 要允許 ${ctx.frontend} (Vercel preview 可用萬用字元)`
          : '被擋的是後端以外的網址：確認前端是否該直接呼叫它';
      }
      add({ category: cors ? 'CORS' : 'CONSOLE', text: firstLine(text).slice(0, 300), url: msg.location()?.url, ...(hint ? { hint } : {}) });
    }
  });
  page.on('pageerror', err => {
    const frame = (err.stack ?? '').split('\n').find(line => line.trim().startsWith('at '))?.trim();
    add({ category: 'JS_ERROR', text: `${err.name}: ${err.message}${frame ? ` (${frame})` : ''}`.slice(0, 300) });
  });
  page.on('crash', () => add({ category: 'JS_ERROR', text: '分頁當掉 (page crashed)' }));
  page.on('response', res => {
    if (!rec) return;
    let url;
    try {
      url = new URL(res.url());
    } catch {
      return;
    }
    const method = res.request().method();
    const status = res.status();
    const isApi = url.pathname.startsWith('/api/');
    if (isApi) {
      rec.api.push(`${method} ${url.pathname}${url.search} ${status}`);
      ctx.apiOrigins.add(url.origin);
    }
    if (status < 400) return;
    rec.statusByUrl.set(res.url(), status);
    const problem = { category: isApi ? 'API_ERROR' : 'HTTP_ERROR', text: `${method} ${res.url()} → ${status}`, url: res.url(), status };
    add(problem);
    if (isApi) {
      // ProblemDetail 的中文 detail 對診斷很有用
      rec.pending.push(res.text().then(body => {
        const detail = JSON.parse(body)?.detail;
        if (detail) problem.text += `「${String(detail).slice(0, 120)}」`;
      }).catch(() => {}));
    }
  });
  page.on('requestfailed', req => {
    const error = req.failure()?.errorText ?? 'unknown';
    if (error === 'net::ERR_ABORTED') return; // 換頁或 switchMap 取消的請求，不是錯誤
    add({ category: 'REQUEST_FAILED', text: `${req.method()} ${req.url()} → ${error}`, url: req.url(), netError: error });
  });

  try {
    for (const [index, step] of STEPS.entries()) {
      rec = {
        id: step.id, label: step.label, path: null, url: null, ok: false, readyMs: null, ms: 0,
        images: 0, backgrounds: 0, api: [], notes: [], problems: [], warnings: [], screenshot: null,
        statusByUrl: new Map(), pending: [],
      };
      result.steps.push(rec);
      await runStep(page, step, rec, state, ctx);
      await Promise.allSettled(rec.pending);
      finalizeStep(rec);
      if (!rec.ok) rec.screenshot = await saveScreenshot(page, ctx.artifacts, `${viewportName}-${index + 1}-${step.id}.png`);
      delete rec.statusByUrl;
      delete rec.pending;
    }
  } finally {
    rec = null;
    await context.close().catch(() => {});
  }
  return result;
}

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: SETTLE_MS }).catch(() => {});
}

async function runStep(page, step, rec, state, ctx) {
  const started = Date.now();
  const path = step.path(state);
  rec.path = path ?? '—';
  try {
    if (!path) {
      rec.problems.push({ category: 'FLOW', text: step.skipReason });
      return;
    }
    try {
      await page.goto(ctx.frontend + path, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT_MS });
    } catch (err) {
      rec.problems.push({ category: 'NAVIGATION', text: `${path} 載入失敗：${firstLine(err.message)}` });
      return;
    }
    let ready = false;
    try {
      await page.locator(step.ready).first().waitFor({ state: 'visible', timeout: READY_TIMEOUT_MS });
      rec.readyMs = Date.now() - started;
      ready = true;
    } catch {
      const text = await page.evaluate(routedText).catch(() => '');
      rec.problems.push({ category: 'RENDER', text: `${READY_TIMEOUT_MS / 1000} 秒內沒有出現 ${step.ready}${text ? `；頁面內容「${text}」` : ''}` });
    }
    if (ready && step.action) {
      try {
        await step.action(page, rec, state);
      } catch (err) {
        rec.problems.push({ category: 'FLOW', text: firstLine(err.message) });
      }
    }

    await settle(page);
    await page.evaluate(scrollThrough).catch(() => {});
    await settle(page);
    const scan = await page.evaluate(scanImages, IMAGE_WAIT_MS).catch(err => ({ error: firstLine(err.message) }));
    if (scan.error) {
      rec.warnings.push(`圖片檢查沒跑完：${scan.error}`);
    } else {
      rec.images = scan.images;
      rec.backgrounds = scan.backgrounds;
      for (const img of scan.broken) {
        const status = rec.statusByUrl.get(img.src);
        rec.problems.push({ category: 'BROKEN_IMAGE', text: `<img${img.alt ? ` alt="${img.alt}"` : ''}> ${img.src}${status ? ` (HTTP ${status})` : ''}`, url: img.src, status });
      }
      for (const url of scan.brokenBackgrounds) {
        const status = rec.statusByUrl.get(url);
        rec.problems.push({ category: 'BROKEN_IMAGE', text: `CSS 背景圖 ${url}${status ? ` (HTTP ${status})` : ''}`, url, status });
      }
      const slow = [...scan.pending, ...scan.slowBackgrounds];
      if (slow.length) {
        const names = slow.map(url => decodeURIComponent(new URL(url).pathname.split('/').pop() || url));
        rec.warnings.push(`${slow.length} 張圖片 ${IMAGE_WAIT_MS / 1000} 秒後仍未載完 (網路慢？)：${names.slice(0, 4).join('、')}${slow.length > 4 ? ' 等' : ''}`);
      }
    }
    const overflow = await page.evaluate(findOverflow).catch(err => ({ error: firstLine(err.message) }));
    if (overflow.error) {
      rec.warnings.push(`溢出檢查沒跑完：${overflow.error}`);
    } else if (overflow.count > 0) {
      rec.problems.push({
        category: 'OVERFLOW',
        text: `${overflow.count} 個元素超出 ${overflow.viewport}px 寬的視窗：${overflow.offenders.join('；')}`,
      });
    }
  } finally {
    rec.url = page.url();
    rec.ms = Date.now() - started;
  }
}

/** 同一個原因常常出現好幾次 (網路錯誤 + console 的 Failed to load resource + 破圖)：只留最有用的那一筆。 */
function finalizeStep(rec) {
  const networkUrls = new Set(rec.problems.filter(p => NETWORK_CATEGORIES.has(p.category)).map(p => p.url));
  const imageUrls = new Set(rec.problems.filter(p => p.category === 'BROKEN_IMAGE').map(p => p.url));
  const corsUrls = new Set(rec.problems.filter(p => p.category === 'CORS').map(p => p.text.match(/at '([^']+)'/)?.[1]).filter(Boolean));
  const statuses = new Set(rec.problems.map(p => p.status).filter(Boolean));
  const netErrors = new Set(rec.problems.map(p => p.netError).filter(Boolean));
  // Chrome 對每個失敗的資源再印一行「Failed to load resource: …」，location 不一定是該資源 (例如輪播已換掉的背景圖)
  const echoesNetwork = p => {
    if (p.category !== 'CONSOLE' || !/^Failed to load resource/.test(p.text)) return false;
    if (networkUrls.has(p.url) || imageUrls.has(p.url)) return true;
    const status = Number(p.text.match(/status of (\d{3})/)?.[1]);
    const netError = p.text.match(/net::[A-Z0-9_]+/)?.[0];
    return statuses.has(status) || (netError !== undefined && netErrors.has(netError));
  };
  const kept = rec.problems.filter(p => {
    if (echoesNetwork(p)) return false;
    if (p.category === 'REQUEST_FAILED' && corsUrls.has(p.url)) return false;
    if (p.category === 'HTTP_ERROR' && imageUrls.has(p.url)) return false;
    return true;
  });
  const merged = new Map();
  for (const problem of kept) {
    const key = `${problem.category}\n${problem.text}`;
    const existing = merged.get(key);
    if (existing) existing.count++;
    else merged.set(key, { ...problem, count: 1 });
  }
  rec.problems = [...merged.values()];
  rec.warnings = [...new Set(rec.warnings)];
  rec.ok = rec.problems.length === 0;
}

async function saveScreenshot(page, dir, name) {
  try {
    mkdirSync(dir, { recursive: true });
    const file = join(dir, name);
    await page.screenshot({ path: file, fullPage: true, timeout: 15_000 });
    return file;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- 報告

/** 終端機裡中日韓文字與全形符號佔兩格：補空白時照顯示寬度算。 */
const WIDE_RANGES = [[0x1100, 0x115f], [0x2e80, 0xa4cf], [0xac00, 0xd7a3], [0xf900, 0xfaff], [0xfe30, 0xfe4f], [0xff00, 0xff60], [0xffe0, 0xffe6]];
const isWide = ch => WIDE_RANGES.some(([low, high]) => ch.codePointAt(0) >= low && ch.codePointAt(0) <= high);
function pad(text, width) {
  const s = String(text);
  const used = [...s].reduce((n, ch) => n + (isWide(ch) ? 2 : 1), 0);
  return s + ' '.repeat(Math.max(1, width - used));
}

function seconds(ms) {
  return ms === null || ms === undefined ? '—' : `${(ms / 1000).toFixed(1)}s`;
}

function describeBackend(report) {
  const { wake, dependencies } = report.backend;
  const wakeText = wake.ok
    ? (wake.attempts > 1 ? `/api/health 冷啟動，第 ${wake.attempts} 次 (${seconds(wake.ms)}) 才回應` : `/api/health ${wake.status} ${seconds(wake.ms)}`)
    : `/api/health 沒有回應 (${seconds(wake.ms)}，${wake.attempts} 次，最後：${wake.last})`;
  const depText = dependencies
    ? `/actuator/health ${dependencies.status}${dependencies.detail ? ` (${dependencies.detail})` : ''}`
    : '';
  return [wakeText, depText].filter(Boolean).join('｜');
}

/** 同一個問題常出現在很多頁 (例如頁首的 API 失敗)：合併成一筆，列出出現的位置。 */
function groupFindings(report, kind) {
  const groups = new Map();
  const put = (finding, where) => {
    const text = typeof finding === 'string' ? finding : finding.text;
    const key = `${finding.category ?? ''}\n${text}`;
    const group = groups.get(key) ?? { ...(typeof finding === 'string' ? { text } : finding), where: [], occurrences: 0 };
    group.where.push(where);
    group.occurrences += finding.count ?? 1;
    groups.set(key, group);
  };
  for (const finding of report[kind]) put(finding, null);
  for (const vp of report.viewports) {
    for (const s of vp.steps) for (const finding of s[kind]) put(finding, { viewport: vp.name, label: s.label });
  }
  return [...groups.values()];
}

function describeWhere(where, report) {
  if (where.includes(null)) return '前置檢查';
  const total = report.viewports.reduce((n, vp) => n + vp.steps.length, 0);
  if (total > 1 && where.length === total) return `全部 ${total} 個頁面`;
  const byViewport = new Map();
  for (const w of where) byViewport.set(w.viewport, [...(byViewport.get(w.viewport) ?? []), w.label]);
  return [...byViewport].map(([viewport, labels]) => `${viewport}：${labels.join('、')}`).join('｜');
}

function printReport(report) {
  const lines = [''];
  for (const vp of report.viewports) {
    lines.push(vp.label);
    for (const s of vp.steps) {
      lines.push(`  ${s.ok ? '✓' : '✗'} ${pad(s.label, 10)}${pad(s.path, 30)}${pad(seconds(s.readyMs), 7)}`
        + `img ${pad(s.images, 4)}bg ${pad(s.backgrounds, 3)}api ${s.api.length}`);
      for (const note of s.notes) lines.push(`      ${note}`);
    }
    lines.push('');
  }

  const problems = groupFindings(report, 'problems');
  const warnings = groupFindings(report, 'warnings');
  if (problems.length) {
    lines.push(`問題 (${problems.length})`);
    for (const p of problems) {
      lines.push(`  ✗ [${p.category}] ${p.text}${p.occurrences > p.where.length ? ` (×${p.occurrences})` : ''}`);
      lines.push(`      位置：${describeWhere(p.where, report)}`);
      if (p.hint) lines.push(`      → ${p.hint}`);
    }
    const shots = report.viewports.flatMap(vp => vp.steps.map(s => s.screenshot)).filter(Boolean);
    if (shots.length) lines.push(`  截圖 (${shots.length})：${dirname(shots[0])}`, `      ${shots.map(f => f.slice(dirname(f).length + 1)).join('  ')}`);
    lines.push('');
  }
  if (warnings.length) {
    lines.push(`提醒 (${warnings.length}，不算失敗)`);
    for (const w of warnings) lines.push(`  ! ${w.text}  (${describeWhere(w.where, report)})`);
    lines.push('');
  }

  const steps = report.viewports.flatMap(vp => vp.steps);
  const failedSteps = steps.filter(s => !s.ok).length;
  lines.push(report.ok
    ? `PASS  ${steps.length} 個頁面檢查全部通過 (${report.viewports.map(v => v.name).join(' + ')})，${seconds(report.durationMs)}`
    : `FAIL  ${problems.length} 種問題${steps.length ? `，${failedSteps}/${steps.length} 個頁面檢查失敗` : ''}，${seconds(report.durationMs)}`);
  console.log(lines.join('\n'));
}

// ---------------------------------------------------------------- main

/** 報告印完後才關瀏覽器 (見檔尾)。 */
let openBrowser = null;

async function main() {
  const opts = parseOptions();
  if (opts.help) {
    console.log(HELP);
    return 0;
  }
  const started = Date.now();
  const report = {
    ok: false, startedAt: new Date(started).toISOString(), durationMs: 0,
    frontend: opts.frontend, apiBase: opts.apiBase, apiSource: opts.apiSource, browser: null,
    backend: { wake: null, dependencies: null }, product: null, viewports: [], problems: [], warnings: [],
  };
  console.log(`好神茶廠 health check → ${opts.frontend}`);
  console.log(`  後端   ${opts.apiBase} (${opts.apiSource})，喚醒中…`);

  const [frontend, wake, launched] = await Promise.all([
    probeFrontend(opts.frontend),
    wakeBackend(opts.apiBase, opts.wakeTimeoutMs),
    launchBrowser(opts.browser, opts.headed).catch(err => err),
  ]);
  if (launched instanceof Error) throw launched;
  const { browser } = launched;
  openBrowser = browser;
  report.browser = launched.name;
  report.backend.wake = wake;

  if (!wake.ok) {
    report.problems.push({
      category: 'BACKEND',
      text: `${opts.apiBase}/health 在 ${seconds(wake.ms)} 內沒有回 {"status":"UP"} (${wake.last})`,
      hint: opts.local ? '本機後端：在 TaiwanDivineCha_BackEnd 執行 mvn spring-boot:run (需要 MySQL、Redis 容器)' : '看 Render 的部署狀態與 log；或用 --wake-timeout 拉長等待',
    });
  }
  if (!frontend.ok) {
    report.problems.push({
      category: 'FRONTEND',
      text: `${opts.frontend} 打不開：${frontend.detail}`,
      hint: opts.local ? '本機前端：在 TaiwanDivineCha_FrontEnd 執行 npm start' : '看 Vercel 的部署狀態',
    });
  } else {
    const [dependencies, picked] = await Promise.all([
      wake.ok ? dependencyHealth(opts.backendOrigin) : Promise.resolve(null),
      pickProduct(opts.apiBase),
    ]);
    report.backend.dependencies = dependencies;
    if (dependencies?.status === 'DOWN' || dependencies?.status === 'OUT_OF_SERVICE') {
      report.problems.push({
        category: 'BACKEND',
        text: `${opts.backendOrigin}/actuator/health 回報 ${dependencies.status} (HTTP ${dependencies.http})：資料庫或 Redis 異常`,
        hint: '細節要用 ADMIN JWT 呼叫 /actuator/health 才看得到；/api/products 有記憶體快取，所以列表頁可能看起來正常',
      });
    } else if (dependencies?.status === 'UNREACHABLE') {
      report.warnings.push(`${opts.backendOrigin}/actuator/health 連不上 (${dependencies.detail})`);
    }
    report.product = picked.product;
    if (!picked.product) report.warnings.push(`選不到測試商品：${picked.detail}`);

    console.log(`  狀態   ${describeBackend(report)}`);
    console.log(`  瀏覽器 ${report.browser} (${opts.headed ? '有視窗' : 'headless'}，暫時設定檔)`
      + `｜測試商品 ${picked.product ? `${picked.product.name}（${picked.product.variant}，${picked.product.sku}）` : '無'}`);

    const ctx = {
      frontend: opts.frontend, apiOrigin: opts.pageApiOrigin, product: picked.product,
      artifacts: opts.artifacts, apiOrigins: new Set(),
    };
    report.viewports = await Promise.all(opts.viewports.map(name => runViewport(browser, name, ctx)));

    if (ctx.apiOrigins.size && !ctx.apiOrigins.has(ctx.apiOrigin)) {
      report.warnings.push(`頁面實際呼叫的 API 在 ${[...ctx.apiOrigins].join('、')}，預期是 ${ctx.apiOrigin} (部署的 environment.prod.ts 可能和這份原始碼不同；可用 --api 指定)`);
    }
  }
  report.durationMs = Date.now() - started;

  report.ok = report.problems.length === 0 && report.viewports.length > 0 && report.viewports.every(vp => vp.steps.every(s => s.ok));
  if (!frontend.ok) console.log(`  狀態   ${describeBackend(report)}`);
  printReport(report);
  if (opts.json) {
    mkdirSync(dirname(opts.json), { recursive: true });
    writeFileSync(opts.json, `${JSON.stringify(report, null, 2)}\n`);
    console.log(`報告 ${opts.json}`);
  }
  return report.ok ? 0 : 1;
}

try {
  process.exitCode = await main();
} catch (err) {
  if (err instanceof UsageError) {
    console.error(`參數錯誤：${err.message}\n\n${HELP}`);
  } else if (err instanceof SetupError) {
    console.error(err.message);
  } else {
    console.error(`health check 本身出錯：${err?.stack ?? err}`);
  }
  process.exitCode = 2;
} finally {
  // Chrome 在 Windows 上正常關閉要 4–30 秒，而它沒有東西需要保存：最多等 2 秒就結束程序。
  // Playwright 的 exit handler 會同步強制結束瀏覽器 (taskkill /T /F) 並刪掉暫時設定檔。
  if (openBrowser) await Promise.race([openBrowser.close().catch(() => {}), sleep(2000)]);
  await new Promise(done => process.stdout.write('', done));
  process.exit(process.exitCode ?? 0);
}
