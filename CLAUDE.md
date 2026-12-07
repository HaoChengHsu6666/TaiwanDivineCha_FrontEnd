# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Angular 17 storefront (NgModule-based shell; the product pages and logged-in pages are standalone and lazy-loaded) for a Taiwanese tea brand ("來品神茶"). UI uses Angular Material (indigo-pink prebuilt theme) and SCSS. Code comments and user-facing strings are mostly Traditional Chinese — keep new UI text in Chinese. The backend is a separate Spring Boot service expected at `http://localhost:8080`.

## Commands

- `npm start` (`ng serve`) — dev server at http://localhost:4200, proxies `/api` → `http://localhost:8080` via `proxy.conf.json`
- `npm run build` — production build (default config) to `dist/taiwan-divine-cha`. It swaps in `environment.prod.ts` (`fileReplacements`). Budgets: 500kb warn / 1mb error initial, 2kb warn / 4kb error per component stylesheet. The initial bundle is about 955 kB (it was 995 kB until the product list/detail and cart pages became lazy). The 1 MB error limit is 1024 kB (Angular counts 1 kB as 1024 bytes), so about 69 kB is left: watch what you add to `AppModule`. New UI goes into standalone components behind `loadComponent` routes or `@defer` blocks. `@defer` only splits code when the **host** component is standalone (an NgModule host keeps the deferred component in its module's static imports). Styles of eagerly declared components are inlined into `main` (with the encapsulation attributes), so CSS added to them also grows the initial bundle. Prefer standalone, lazy-loaded pages (as with checkout, order-complete, my-orders, personal-center, contact-us and the store picker).
  - **Don't** import `BrowserAnimationsModule`. `provideAnimationsAsync()` lazy-loads the animation engine, and the eager module would add about 65 kB back.
  - Material modules used only by lazy modules (Card, Tabs → `AuthModule`; List → the store picker) aren't imported in `AppModule`.
  - The remaining warnings are the 500 kB soft limit and a few component stylesheets over 2 kB (all under 3.2 kB). When a stylesheet nears the 4 kB error, move a self-contained widget into its own standalone component, as with `layout/mobile-nav` and `shared/contact-fab`.
- **CI:** `.github/workflows/ci.yml` runs `npm ci` + `npm run build` (including the budget check) on every push and PR.
- `npm run watch` — dev build in watch mode
- `npm test` — Karma/Jasmine. There are currently **no spec files**, and schematics in `angular.json` set `skipTests: true`, so `ng generate` won't create them.
- Generated components default to `standalone: false` and `scss`; declare new components in the relevant NgModule.

## Responsive design (RWD)

- **Breakpoints** (the only ones to use): mobile `< 768px`, tablet `768–1023px`, desktop `>= 1024px`.
  - They are defined once in `src/styles/_breakpoints.scss` as mixins: `mobile`, `tablet`, `below-desktop`, `tablet-up`, `desktop`. It also holds `$mobile-toolbar-height` (56px).
  - Component stylesheets use them via `@use 'breakpoints' as bp;` and `@include bp.mobile { ... }`. `angular.json` `stylePreprocessorOptions.includePaths` points at `src/styles`.
  - Don't write raw `@media (max-width: …)` widths in components.
- **Global rules** (`src/styles.scss`, kept tiny because it counts toward the initial bundle):
  - `box-sizing: border-box` everywhere.
  - `overflow-x: clip` on `html, body`. It is `clip`, not `hidden`, so the sticky mobile header and Material's dialog scroll lock keep working. Because it hides overflow instead of showing a scrollbar, check for overflowing elements by measuring them (`getBoundingClientRect().right` beyond the viewport), not by looking for a scrollbar.
  - `img, video { max-width: 100% }`, except inside `td`/`th`: in auto-width table cells a percentage max-width collapses fixed-size thumbnails to 0px.
- **Header** (`layout/`):
  - Desktop shows the full nav plus the welcome text, which may wrap to two lines.
  - Tablet hides the welcome text.
  - Mobile:
    - a 56px toolbar, sticky at the top with an opaque background `#e6f2e6`, the same color as the 10% green tint over white;
    - a hamburger that opens `layout/mobile-nav` (standalone, imported in `AppModule`): a left drawer with the same links as the desktop menus plus the welcome text;
    - the drawer closes on a link click, a backdrop click, Esc, any `NavigationStart`, and when the search overlay or login dialog opens; it is `visibility: hidden` when closed, so its links can't be tabbed to;
    - the search overlay sits at the top at `95vw`.
- **Tables:**
  - Customer tables (cart, checkout summary, order complete) become one card per row on mobile, through the `tables.stacked` mixin (`src/styles/_tables.scss`). Each `<td>` needs `data-label="欄名"`; the label is shown with `::before`.
  - Cart and checkout cards put the thumbnail in a left column (`grid-row: span N`). The cart's delete button sits in the top-right corner, so the name row has `min-height: 44px` to stay clear of it.
  - `my-orders` items wrap to two lines.
  - Admin tables keep their columns inside `.table-wrap { overflow-x: auto }`, and the admin filter fields go two per row with the keyword on its own row.
- **Dialogs:** every `dialog.open(...)` sets `maxWidth: '95vw'`, because Material's default cap is 80vw. That covers the auth modal from the layout and auth pages, the product options dialog and the store picker.
  - On mobile, the auth modal drops its 350px `min-width`, and the captcha image + refresh button wrap below the captcha input.
- **Touch and forms (mobile):**
  - Tap targets are at least 44px (48px for primary actions and drawer links).
  - Text inputs use a 16px font so iOS doesn't zoom on focus.
  - Primary buttons go full width.
  - Checkout puts 「送出訂單」 above 「回到購物車」 (`column-reverse`).
- **Contact buttons** (`shared/contact-fab`, standalone, home page only):
  - Desktop shows the five buttons (phone, LINE, Facebook, Instagram, Threads).
  - Below 1024px they collapse into one 48px toggle, and the home page adds `padding-bottom: 80px` so its last content isn't stuck under it.
  - `z-index: 990` keeps them under the mobile drawer (998/999), the toolbar (1000) and dialogs.
  - The buttons don't link anywhere yet; the real phone and social URLs are still missing.
- **Manual check:**
  - Chrome's window can't shrink below desktop width, so load the app in a same-origin `<iframe>` 375px (mobile) or 820px (tablet) wide; media queries follow the iframe's width.
  - Logged-in and admin pages need a token in `localStorage` plus a backend (or a throwaway mock API on `:8080`).
  - Never solve the login captcha.
  - To test as a **guest** without touching the `localhost:4200` login, open `http://[::1]:4200` (`ng serve` listens on IPv6 loopback; a separate origin has its own empty storage). The dev proxy forwards that `Origin`, so the local backend must allow it: run it with `CORS_ALLOWED_ORIGINS=http://localhost:4200,http://[::1]:4200`.

## Architecture

- **Modules**: `AppModule` eagerly declares home, brand story and FAQ and imports the Material modules they and the layout use (no form field / input / select / spinner / reactive forms any more). The product list (`/products`, `/products/category/:category`), product detail (`/product/:id`), the options dialog and the tea finder (`/tea-finder`) are **standalone and lazy-loaded**; don't declare them in `AppModule` again. The logged-in pages (`checkout`, `order-complete`, `my-orders`, `personal-center`, `contact-us`) are **standalone and lazy-loaded** with `loadComponent` in `app-routing.module.ts`, each importing only what its template uses; don't declare them in `AppModule` again. `StoreSelectionModalComponent` is **standalone** and loaded on demand by checkout (`import()`), so `MatList` stays out of the initial bundle; don't add it back to `AppModule`. The cart page (`/cart`, `ShoppingCartComponent`) is standalone and lazy too (`ShoppingCartModule` was removed); only the lean `CartStore` and the header badge are eager. `AuthModule` is **lazy-loaded** at `/auth`, and `AdminModule` at `/admin` (behind `AdminGuard`). Neither may be imported into `AppModule`.
- **Layout**: `AppComponent` renders only `<app-layout>`; `LayoutComponent` holds the header/nav, the mobile drawer (`<app-mobile-nav>`, see **Responsive design**), the product search overlay, and opens `AuthModalComponent` (login/register tabs, via `MatDialog` with `data.selectedTabIndex`). Login and registration happen in this modal; there is no `/auth/login` route, even though guards redirect to it (it hits the `**` → `''` fallback).
- **Routing** (`app-routing.module.ts`): `checkout`, `order-complete/:orderNumber`, `my-orders`, `personal-center`, `contact-us` are protected by `AuthGuard`. `/admin` (→ `admin/orders`, `admin/orders/:orderNumber`) is protected by `core/guards/admin.guard.ts`, which re-checks `role` through `GET /api/auth/profile`. Auth routes: `forgot-password`, `reset-password/:token`, `registration-success`.
- **Auth flow**:
  - Registration is email only. The backend emails a link to `/auth/reset-password/:token`. `ResetPasswordComponent` posts `{token, newPassword}` to `/api/auth/reset-password`, which both sets the password and marks the email verified. Password rules (8–64 characters, upper and lower case, a digit, one of `@$!%*?&`) live in `core/validators/password-policy.ts`, which mirrors the backend `PasswordPolicy`, so change both. The login form only checks that the password is non-empty.
  - The same page and endpoint handle forgot-password reset links. There is no separate activation page or `verify-email` call; it was removed as dead code. Keep activation on this shared route unless the backend adds a dedicated endpoint. Login (with captcha) stores the JWT, `isProfileCompleted` and `role` in `localStorage`. `role` and `AuthService.isAdmin()` only decide whether the 「後台管理」 menu item shows; the backend enforces `/api/admin/**`. The personal center and `AdminGuard` refresh `role` from the profile, so a newly promoted admin doesn't need to log in again. If `isProfileCompleted === false`, the auth modal navigates to `/personal-center` (first login must fill in a name). The page shows a hint while the profile is incomplete, requires a name before saving, and syncs `localStorage` through `AuthService.setProfileCompleted()` after loading or saving. `AuthInterceptor` adds `Authorization: Bearer <token>` to every request. When a request that carried a token gets **401** (expired or invalid JWT), except the login call itself, it logs out, shows 「登入已逾時」, and navigates to `/`. It does not log out on 403, which means the user is logged in but lacks permission.
- **Checkout** (`checkout/`):
  - The delivery method decides which fields are enabled. 宅配到府 needs an address plus a payment choice: ATM transfer with the payer's **last 5 account digits**, or 信用卡 (綠界). 超商取貨 needs a store from `StoreSelectionModalComponent` and pays at pickup. Disabled controls don't affect validity.
  - **Credit card (ECPay):** the radio choice (plain `<input type=radio>`, no MatRadio) appears only when `PaymentService.config()` (`GET /api/payments/config`, cached) reports `creditCardEnabled`; in `mock` mode the page says it's a simulated payment. After `POST /api/orders` returns a card order, checkout calls `POST /api/payments/ecpay/checkout/{n}` and `PaymentService.redirectToGateway()` posts the signed form as a full-page navigation. If that fails, it goes to the order page, which can retry. **Never collect card numbers or full bank accounts here**: cards are entered only on ECPay's page.
  - Checkout reads the cart from `CartStore`, shows `<app-cart-summary>` and sends the applied `couponCode`; the backend re-prices everything and returns 400 with the reason if the coupon can't be used. On success it calls `CartStore.orderPlaced()`. Order pages (`order-complete`, `my-orders`, admin detail) show the discount breakdown (`subtotalAmount`, `promotionName`/`promotionDiscount`, `couponCode`/`couponDiscount`, `shippingFee`).
  - Recipient fields are prefilled from the profile. The page posts `CreateOrderRequest` (`core/models/order.model.ts`; enum values must match the backend). The backend prices the order from the server-side cart and clears the cart.
  - On success it navigates to `/order-complete/:orderNumber`, which reloads the order through `GET /api/orders/:orderNumber` (owner only), so a page refresh still works. For ATM and card orders it shows the backend's `paymentDeadline`; unpaid orders are auto-cancelled after it. ECPay returns the browser here (`ClientBackURL`). An unpaid card order (`needsOnlinePayment()`) shows 「前往付款」 (a new transaction each time) and 「已付款？重新整理狀態」, because the gateway notify can arrive after the redirect. 超商 orders show when the parcel reached the store (`storeArrivedAt`).
  - `/my-orders` (`MyOrdersComponent`, user menu 「我的訂單」) lists `GET /api/orders` with status, deadline, tracking number and cancel reason, plus expandable items.
    - It is **standalone and lazy-loaded** (`loadComponent` in `app-routing.module.ts`) to keep the initial bundle under budget. Don't add it back to `AppModule`.
    - Orders with `customerCancellable` (backend rule: unpaid only) show 「取消訂單」. It opens an inline confirmation with a reason picker (plain `<select>`/`<input>`, no extra Material modules), then posts `POST /api/orders/{n}/cancel`. Buttons are disabled while the request is in flight.
    - On success or a 409 (the status changed meanwhile), it shows a snackbar with the backend `message` and reloads the list.
    - Unpaid card orders link to 「前往付款」 (the order page); it also shows the store-arrival notice and the refund time (`REFUNDED`).
- **Products (storefront):**
  - `core/models/product.model.ts` holds the `Product` type plus `PRODUCT_CATEGORY_LABELS`/`categoryLabel()`. The API sends enum names (`GREEN_TEA`), so always show categories through `categoryLabel` (the list, detail and cart pages do). Menu URLs keep using Chinese (`/products?category=綠茶`), which the backend accepts.
  - `matchesSearch()` is shared by the header search suggestions and `/products?q=`.
  - **Variants (SKUs):** a product has `variants` (`ProductVariant`: id, sku, type `LOOSE_LEAF`/`TEA_BAG`/`GIFT_BOX`, label, price, stock), plus `minPrice` and `totalStock`. The list shows `priceText()` (「NT$ 200 起」); the detail page and options dialog pick a variant (signals; default = first in stock) and show its own price and stock. The cart API takes `variantId` (`CartService.addToCart(variantId, qty)` etc.), and cart/order lines show 「名稱（規格）」. There is no weight multiplier.
  - **Detail-page gallery:** `ProductDetailComponent` builds `gallery` = main image + `detailImages` (deduplicated). With more than one image it shows a thumbnail strip under the main image; hover, focus or click selects a thumbnail, and its image zooms on hover. The main image fades in on change.
  - **Lightbox:** clicking the main image or a thumbnail opens `shared/image-lightbox` (standalone, created via `import()` + `ViewContainerRef.createComponent`, so it isn't in the initial bundle and uses no Material). It is `role=dialog` / `aria-modal`.
    - Each image is preloaded with `new Image()` + `decode()` before it's swapped in, with a spinner meanwhile, a retry button on error, and the neighbours preloaded.
    - ←/→ buttons or keys move between images, with an `n / total` counter. Esc, the backdrop or × closes it.
    - While open it locks body scroll. On close, focus returns to the matching thumbnail.
  - The list, detail page and options dialog show 已售完 or 僅剩 N 件 (`LOW_STOCK_THRESHOLD`, global `.stock-note` style) and cap the quantity at the stock. The backend re-checks, including what is already in the cart, and its 409 `message` is shown.
  - The cart page flags delisted items (`CartItem.active`).
  - **Cart state (`core/services/cart.store.ts`, root, signals):** `items`, `pricing` (server preview), `couponCode` (sessionStorage), `loaded`, `loadError`, `syncing` and `totalCount` (header badge in `layout`).
    - **Guests** can add to the cart without logging in: `{variantId, quantity}` lines live in `localStorage['guestCart']` (sanitized on read, capped at the stock shown on the page); the cart page renders them from `POST /api/cart/preview` (public), and unknown variants are pruned.
    - **Members:** `setQuantity`/`remove` are **optimistic**: the row changes at once, the API call runs in the background, and an error (e.g. 409 stock) restores the previous rows and shows the backend `message` in a snackbar. Previews that arrive while writes are pending are ignored; the last write triggers a fresh preview, which is the source of truth. Previews are debounced (120 ms) and `switchMap`ped; `syncing` is true from the moment one is queued, so totals show 「計算中…」 and checkout waits.
    - **Login merge:** `AuthService` exposes `loggedIn` (signal) and `authEvents$` (`login`/`logout`, including the 401 auto-logout). On `login`, `CartStore` posts the guest lines to `POST /api/cart/merge`, shows the merged count and the backend notices, clears `localStorage`, then refreshes; `refresh()` waits for an in-flight merge. On `logout` it clears its state and the coupon.
    - All prices, discounts and totals come from the backend preview; never compute them in the browser.
  - **Cart summary** (`shared/cart-summary`, standalone, used by `/cart` and `/checkout`): subtotal, 「已享「促銷」」 −NT$, the promotion hint, the applied coupon with 移除, the coupon input (「輸入優惠碼，例如 TEA100」 → `CartStore.applyCoupon`, which only applies a code the backend accepts and otherwise shows its reason), shipping (免運) and 應付金額. If the applied coupon stops qualifying (e.g. below the threshold), it shows why; `/cart` then blocks 「前往結帳」 and checkout refuses to submit.
  - **Guest checkout:** 「前往結帳」 on `/cart` opens `AuthModalComponent` with `data.returnUrl = '/checkout'` (the modal now accepts `returnUrl`); after login the cart merges and the modal navigates to checkout.
  - **Tea attributes** (`core/models/tea-profile.model.ts`, imported only by lazy code; `Product` imports it with `import type`): `teaProfile` (`roastLevel`, `oxidationLevel`, `caffeineLevel`, `flavorTags`) and `brewGuide` (`hot`: water °C, tea g : water ml, `infusionSeconds` ×3; `cold`: tea g : water ml, `steepHours`), each possibly `null`. Enum names and Chinese labels (`ROAST_LEVEL_LABELS`, `OXIDATION_LEVEL_LABELS`, `CAFFEINE_LEVEL_LABELS`, `FLAVOR_TAGS` with wheel colors) must match the backend enums.
  - **Product list** (signals): query params `category` (backend), `q`, `flavors` (comma-separated `FlavorTag`s, any match, more matches first) and `recommended` (product ids from the tea finder, sorted first with a 「為你推薦」 badge and a banner). Filters are written back to the URL with `replaceUrl`, so every view is shareable. Products without a `teaProfile` drop out when a flavor filter is on.
  - **Flavor wheel** (`shared/flavor-wheel`, standalone, `@defer (on viewport; prefetch on idle)` in the list, its own ~7 kB chunk): an SVG ring of 9 segments (keyboard-operable toggle buttons with `aria-pressed`, counts per flavor in the current scope, segments with 0 teas disabled), the centre clears, selected chips below. It uses signal `input()`/`output()`; the URL stays the source of truth. Its panel styles live in the component, not in `product-list.component.scss` (near the 4 kB limit).
  - **Brew assistant** (`product-detail/brew-assistant`, standalone, `@defer (on viewport)` below the detail page's info, only when `brewGuide` exists): profile chips, 熱泡 / 冷泡 switch, a water-volume → tea-grams calculator (`scaleTeaGrams`, 0.5 g steps), infusion steps 1–3 and a countdown ring. The countdown is an RxJS `timer(0, 250)` that computes `endAt - Date.now()` (accurate when the tab is throttled). Hot brews hold a Screen Wake Lock (`navigator.wakeLock`, re-acquired on `visibilitychange`, released on pause/finish/destroy); cold brews (hours) don't, and show the ready time instead. Completion vibrates and plays a Web Audio chime (the `AudioContext` is created in the start click to satisfy autoplay rules), announces via `aria-live`, and offers the next infusion.
  - **Tea finder** (`tea-finder/`, `/tea-finder`, linked from the 來品神茶 menu and the drawer): 4 questions (drinking time, body, up to 3 aromas, hot/cold) held in signals; `tea-match.ts` scores each tea with a profile (body 40 = oxidation + roast fit, aroma 35, caffeine vs time 15, brew 10) and returns the top 3 with reasons. The answers go into the URL (`?time=&body=&aroma=&brew=`), so a shared link opens straight on the results; 「在商品列表查看推薦」 links to `/products?recommended=…`.
  - `product-detail.component.html` must use the class names in its stylesheet (`product-detail-container`, `close-detail-button`, `features-list`, `product-meta`). An older template used classes the stylesheet didn't define, so the page rendered unstyled.
- **Store picker** (`store-selection-modal.component.*`, standalone, loaded via `import()` from checkout):
  - Chain tabs (全部 / 7-ELEVEN / 全家便利商店 / 萊爾富), then cascading 縣市 → 行政區 dropdowns from `GET /api/stores/cities?chain=`.
  - A debounced keyword box (門市名稱 / 路名 / 店號) → `GET /api/stores`. It searches only once a city or keyword is set, shows at most 100 results with a narrow-down hint, and has loading, empty and error states.
  - It returns a `ConvenienceStore` (`core/models/store.model.ts`: chain, 6-digit `storeId`, name, city, district, address). Checkout posts only `pickupStoreChain` + `pickupStoreId`; the backend fills in the name and address from its catalog.
  - Order views show 「名稱（店號 xxxxxx）地址」.
  - `StoreService` (`core/services/store.service.ts`) is used only by the picker, so it stays out of the initial bundle.
  - The store data is backend **sample data** until an official list or ECPay is connected.
- **Back office** (`admin/`, lazy, inside `AdminShellComponent` with 訂單管理 / 商品管理 / 會員管理 tabs):
  - `AdminUserListComponent` (`/admin/users`, `core/services/admin-user.service.ts`, `core/models/admin-user.model.ts`):
    - search (email or name), role filter and paging, all kept in the URL query params;
    - email-verification and role badges;
    - 「設為管理員」 / 「降為一般會員」 with an inline confirmation, then a snackbar and a reload;
    - the admin's own row (`self`) shows 「目前帳號」 and has no button.
    The backend also blocks changing your own role and demoting the last admin (409); the backend `message` is shown.
  - `AdminProductListComponent` filters by keyword, category and status, toggles listed/delisted, shows the price range / variant count and total stock (flagging low stock), and lists low-stock variants (`GET /api/admin/variants/low-stock`) in a panel at the top.
  - `AdminProductFormComponent` (`/admin/products/new` and `/admin/products/:id`):
    - The id can only be set on create. Create sends the product with a `variants` FormArray (`admin/variant-form.ts`), prefilled with the three loose-leaf presets (150/300/600 g); the SKUs follow the product id until edited.
    - `AdminVariantPanelComponent` (`admin/admin-variant-panel`) edits variants: in create mode it edits the FormArray; in edit mode each row saves on its own with the `version` it loaded (409 → the form reloads), toggles listed/delisted, adjusts stock by delta with a note (`POST /api/admin/variants/{id}/stock`), shows the ledger (`movements`), and adds variants. Stock never changes any other way.
    - **風味與沖泡** (`AdminTeaProfilePanelComponent`, `admin/tea-profile-form.ts`): an opt-in checkbox (gift boxes may have no profile), roast / oxidation / caffeine selects, 1–5 flavor toggles, and separately optional hot (temp, g, ml, 3 infusions) and cold (g, ml, hours) sections; unchecked parts are disabled, so they neither validate nor send. On create it's part of the product request; on edit it saves alone via `PUT /api/admin/products/{id}/tea-profile` (whole replace, `null` clears) and updates `product` **in place**, because replacing the object would make the variant panel rebuild its rows and drop unsaved edits. Limits are `TEA_PROFILE_LIMITS`/`BREW_LIMITS` in `product-rules.ts`, mirroring the backend DTOs.
    - Features and detail images are one per line (`linesToList`).
    - **Images:**
      - 「上傳圖片」 next to the main-image field uploads via `AdminProductService.uploadImage` (`POST /api/admin/products/images`, FormData). It fills `imageUrl` with the returned `/uploads/products/...` URL and updates the preview.
      - 「上傳細節圖」 takes multiple files, uploads them one by one with an `n / total` progress label, and appends the URLs to the `detailImages` lines (capped at 10). Thumbnails with × remove buttons sit above the still-editable textarea.
      - Manual paths and URLs still work.
      - The browser checks type (`image/jpeg,png,webp`) and size (5 MB, `IMAGE_UPLOAD` in `product-rules.ts`) first; the backend re-validates the content.
      - `proxy.conf.json` proxies `/uploads` as well as `/api`, so uploaded images render under `ng serve`.
    - Rules mirror the backend in `core/validators/product-rules.ts`.
  - `AdminOrderListComponent` keeps its filters and page in the URL query params (status, delivery method, keyword, date range).
  - `AdminOrderDetailComponent` shows the order, member, status history, **付款紀錄** (`payments`: trade number, status, amount, simulated flag) and **物流通知** (`logisticsEvents`). It renders buttons only for the backend's `allowedActions` (card orders never offer 標記已付款; cancelling a paid order ends in 已退款). In mock ECPay mode a shipped 超商 order also gets 模擬到店／模擬取貨／模擬退回 (`AdminOrderService.simulateLogistics`). Ship needs a tracking number; cancel needs a reason (shown to the customer) and a second confirmation. A 409 means someone else changed the order, so the page reloads.
  - Labels live in `core/models/order.model.ts`; the API client is `core/services/admin-order.service.ts`.
  - Validation rules live in `core/validators/order-rules.ts`, which mirrors backend `CreateOrderRequest`. The shop's ATM account shown to customers lives in `core/constants/shop-payment.ts`; it is still a masked placeholder and must be replaced before launch.
- **Two `AuthGuard` classes exist**: `core/guards/auth.guard.ts` (used by routing; checks the token, then calls backend `POST /auth/validate-token`, which really validates the JWT) and `core/services/auth.guard.ts` (local token check only, unused). Import the one from `core/guards`.
- **Services** (`core/services`, all `providedIn: 'root'`):
  - `AuthService` builds URLs from `environment.apiUrl` (`/api` in dev, so it goes through the proxy).
  - **Every** service (`Order`, `AdminOrder`, `Product`, `AdminProduct`, `Cart`, `User`) builds URLs from `environment.apiUrl`. Never hardcode `http://localhost:8080`.
  - `ProductService` calls the public `GET /api/products` (`environment.apiUrl`). It only returns active products, and `getProductById` maps a 404 (unknown or delisted) to `undefined`. The old hardcoded mock data is gone; the catalog lives in the database (seed: backend `sql/product.sql`).
  - `AdminProductService` calls `/api/admin/products` (ADMIN only).
- **Backend security expectations**: public (no JWT) endpoints are login, register, captcha, check-email, forgot-password, reset-password, validate-reset-token, `/api/contactUs`, product and store GETs, and `GET /api/payments/config`. Everything else returns **401** without a valid `Authorization` header, and **403** when logged in without the required role. Login failures: 401 for a wrong captcha or credentials, 403 for an unverified email. Login, captcha, register, forgot-password and the contact form are rate-limited (429).
- **Errors (ProblemDetail):** every backend error is RFC 9457 `application/problem+json` with a Chinese `detail` and the same text in `message` (plus `errors` for validation and `retryable` for lock contention). `core/interceptors/problem-detail.interceptor.ts` (registered **before** `AuthInterceptor`, so it is the outermost) normalises every `HttpErrorResponse` so that `err.error.message` is always displayable Chinese: the backend's `detail`/`message`, otherwise a default per status (0 → 「無法連線到伺服器…」, 429 → the `Retry-After` wait, 5xx → a generic message; a proxy's HTML error page is never shown). Components keep using `err.error?.message`. Checkout treats `retryable` (409 lock contention) as "the order wasn't created, try again". Types: `core/models/problem-detail.model.ts`. Backend CORS only allows the backend's configured `FRONTEND_URL` (default `http://localhost:4200`), which matters for the services that bypass the proxy.
- **Environments**: the production configuration in `angular.json` replaces `environment.ts` with `environment.prod.ts`.
  - **Dev:** `environment.ts` uses `apiUrl: '/api'`, and `proxy.conf.json` forwards `/api` and `/uploads` to `:8080`.
  - **Production:** the app is deployed on **Vercel** with the backend on Render or Railway. `environment.prod.ts` holds the **absolute** backend URL (`https://taiwan-divine-cha-api.onrender.com/api`, a placeholder to replace with the real one). The backend's `FRONTEND_URL`/`CORS_ALLOWED_ORIGINS` must allow the Vercel origin.
  - **Same-origin alternative:** set `apiUrl` back to `'/api'` and have a reverse proxy forward `/api/**` and `/uploads/**`.
- **Image URLs:** product images are stored as `assets/...` (bundled) or `/uploads/...` (uploaded to the backend). **Every `<img>` showing a product, cart or order image must use the `assetUrl` pipe** (`shared/asset-url.pipe.ts`, standalone, imported in `AppModule`, `ShoppingCartModule` and `AdminModule`).
  - The pipe calls `core/utils/asset-url.ts` `resolveAssetUrl()`. When `apiUrl` is absolute it prefixes `/uploads/...` with the backend origin (the `apiUrl` minus `/api`); everything else passes through unchanged.
  - Code that loads images outside a template (the lightbox's `new Image()`) calls `resolveAssetUrl()` directly.
  - Form values keep the relative path, since that is what the backend stores.
- **Captcha across origins:** `AuthService.getCaptchaImageUrl()` reads the `X-Captcha-Id` response header (`observe: 'response'`), and `login()` adds it to the body as `captchaId`. Cross-origin, the backend's `captchaId` cookie is a third-party cookie that browsers block.
- **Vercel:** `vercel.json` sets `npm ci` / `npm run build` with output `dist/taiwan-divine-cha/browser` (the application builder writes a `browser/` subfolder).
  - It rewrites every path to `/index.html`, so deep links like `/admin/orders` survive a refresh. Real files are served before rewrites apply.
  - Hashed JS, CSS and fonts get an immutable 1-year cache, and `index.html` gets `no-cache`.
