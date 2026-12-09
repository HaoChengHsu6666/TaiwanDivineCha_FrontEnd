import { McpServer } from '@modelcontextprotocol/server';
import { registerBrewingGuide } from './tools/brewing-guide';
import { registerBundlePricing } from './tools/bundle-pricing';
import type { ToolDeps } from './tools/common';
import { registerRecommendTea } from './tools/recommend-tea';
import { registerSearchTeas } from './tools/search-teas';

export const SERVER_INFO = { name: 'taiwan-divine-cha', title: '好神茶廠 (來品神茶)', version: '0.1.0' };

export const SERVER_INSTRUCTIONS = [
  '好神茶廠 (來品神茶) 官方的唯讀工具：查茶、找茶推薦、沖泡建議與價格試算。',
  '商品代碼與 SKU 先用 search_teas 取得。價格、折扣、運費與應付金額一律引用 preview_bundle_pricing 的結果，不要自行計算。',
  '這些工具不能下單、付款、修改購物車或查詢訂單；需要時請提供官網連結，讓使用者自己操作。',
].join('\n');

/** 建立一個 MCP server 實例 (四個唯讀工具)。deps 由呼叫端提供，測試時換成假的 fetch。 */
export function createTeaServer(deps: ToolDeps): McpServer {
  const server = new McpServer(SERVER_INFO, { instructions: SERVER_INSTRUCTIONS });
  registerSearchTeas(server, deps);
  registerRecommendTea(server, deps);
  registerBrewingGuide(server, deps);
  registerBundlePricing(server, deps);
  return server;
}
