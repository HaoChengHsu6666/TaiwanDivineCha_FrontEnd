// src/environments/environment.prod.ts
// 正式環境設定：production build (`npm run build`) 會透過 angular.json 的 fileReplacements 以本檔取代 environment.ts。

export const environment = {
  production: true,
  // 前後端分開部署 (前端 Vercel、後端 Render / Railway)：後端 API 的完整網址，**部署前改成實際的後端網址**。
  // 後端要把 FRONTEND_URL (或 CORS_ALLOWED_ORIGINS) 設成前端網址，CORS 才會放行。
  // 上傳的圖片 (/uploads/...) 會自動指向同一個後端 (core/utils/asset-url.ts)。
  // 若改回同網域部署 (反向代理把 /api/** 與 /uploads/** 轉給後端)，這裡改回 '/api' 即可。
  apiUrl: 'https://taiwandivinecha-backend.onrender.com/api'
};
