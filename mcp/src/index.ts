import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { TeaApiClient } from './api-client';
import { StorefrontLinks } from './catalog';
import { readConfig, type TeaMcpConfig } from './config';
import { stderrLogger } from './log';
import { createTeaServer } from './server';

// stdout 是 JSON-RPC 通道：任何意外的 console 輸出都改寫到 stderr，避免弄壞協定。
console.log = console.error;
console.info = console.error;
console.debug = console.error;

let config: TeaMcpConfig;
try {
  config = readConfig();
} catch (err) {
  stderrLogger(`設定錯誤：${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}

// 共用一個 client，讓 60 秒的商品目錄快取跨工具呼叫有效
const api = new TeaApiClient({ baseUrl: config.apiBaseUrl, timeoutMs: config.timeoutMs, log: stderrLogger });
const links = new StorefrontLinks(config.storefrontUrl);

const handle = serveStdio(() => createTeaServer({ api, links, log: stderrLogger }));
stderrLogger(`ready (api ${config.apiBaseUrl}, storefront ${config.storefrontUrl}, timeout ${config.timeoutMs} ms)`);

const shutdown = (): void => {
  void Promise.resolve(handle.close()).finally(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
