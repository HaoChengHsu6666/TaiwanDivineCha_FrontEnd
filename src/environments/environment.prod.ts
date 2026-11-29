// src/environments/environment.prod.ts
// 正式環境設定：production build (`npm run build`) 會透過 angular.json 的 fileReplacements 以本檔取代 environment.ts。

export const environment = {
  production: true,
  // 預設前後端同網域：由反向代理 (例如 nginx) 把 /api/** 轉給 Spring Boot，與開發時的 proxy.conf.json 相同，
  // 不需要 CORS。若後端部署在不同網域，改成完整網址 (例如 'https://api.example.com/api')，
  // 並把後端的 FRONTEND_URL 設成前端網址，CORS 才會放行。
  apiUrl: '/api'
};
