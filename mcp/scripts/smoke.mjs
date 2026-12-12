// 對真正的後端跑一次五個工具，走 stdio，和 Claude Desktop / Claude Code 啟動的方式相同 (search_tea_knowledge 不呼叫後端)。
// 用法：npm run build && npm run smoke   (本機後端：TEA_API_BASE_URL=http://localhost:8080)
// 面試 demo 前跑一次，也能順便喚醒 Render 免費方案閒置的後端。
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { fileURLToPath } from 'node:url';

const serverPath = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [serverPath],
  env: Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== undefined)),
  stderr: 'inherit',
});
const client = new Client({ name: 'tea-mcp-smoke', version: '0.1.0' });

async function call(name, args) {
  const result = await client.callTool({ name, arguments: args });
  if (result.isError) {
    throw new Error(`${name} 失敗：${result.content.map(c => c.text).join(' ')}`);
  }
  return result.structuredContent;
}

/** README 的 demo 組合 (seed 售價)：小計 1,175 → 三件組 −200 = 975，TEA100 未達門檻；再加一包 → 1,075。 */
const DEMO = ['shanlinxi-qing-LL300', 'sanxia-biluochun-LL300', 'sun-moon-lake-ruby-LL150'];
const DEMO_EXTRA = 'sanxia-biluochun-LL150';

function describeQuote(quote) {
  const coupon = quote.coupon ? `−${quote.coupon.discount}` : (quote.couponError ?? '—');
  return `小計 ${quote.subtotal}｜促銷 ${quote.promotion ? `${quote.promotion.name} −${quote.promotion.discount}` : (quote.promotionHint ?? '—')}`
    + `｜優惠碼 ${coupon}｜應付 ${quote.finalTotal}${quote.notices.length ? `\n    ${quote.notices.join('\n    ')}` : ''}`;
}

await client.connect(transport);
try {
  const { tools } = await client.listTools();
  console.log(`tools: ${tools.map(t => t.name).join(', ')}`);

  const catalog = await call('search_teas', {});
  console.log(`search_teas: ${catalog.total} 款｜${catalog.teas.map(t => `${t.name} ${t.priceText} (${t.stockStatus})`).join('、')}`);

  const rec = await call('recommend_tea', { time: 'evening', body: 'floral', aromas: ['FLORAL'], brew: 'cold' });
  console.log(`recommend_tea: ${rec.matches.map(m => `${m.name} ${m.score}`).join('、')}\n  ${rec.shareUrl}`);

  const tea = rec.matches[0] ?? catalog.teas[0];
  const guide = await call('get_brewing_guide', { productId: tea.id, waterMl: 500 });
  console.log(`get_brewing_guide (${guide.name}, 500 ml): ${[...(guide.hot?.steps ?? []), ...(guide.cold?.steps ?? [])].join('；')}`);

  const skus = new Set(catalog.teas.flatMap(t => t.variants.map(v => v.sku)));
  const items = DEMO.every(sku => skus.has(sku))
    ? DEMO.map(sku => ({ sku, quantity: 1 }))
    : catalog.teas.flatMap(t => t.variants).filter(v => v.type === '散茶').slice(0, 3).map(v => ({ sku: v.sku, quantity: 1 }));
  console.log(`preview_bundle_pricing ${items.map(i => i.sku).join(' + ')} + TEA100:\n  ${describeQuote(await call('preview_bundle_pricing', { items, couponCode: 'TEA100' }))}`);
  if (skus.has(DEMO_EXTRA)) {
    const more = [...items, { sku: DEMO_EXTRA, quantity: 1 }];
    console.log(`  + ${DEMO_EXTRA}:\n  ${describeQuote(await call('preview_bundle_pricing', { items: more, couponCode: 'TEA100' }))}`);
  }

  for (const query of ['茶葉開封後可以放多久？', '晚上失眠可以喝什麼茶', '拆封後還能退貨嗎', '可以開發票打統編嗎？']) {
    const kb = await call('search_tea_knowledge', { query });
    const top = kb.matches.map(m => `${m.title} (${m.score}, ${m.source})`).join('、') || `無 → ${kb.hint}`;
    const expanded = kb.expandedTerms.length ? ` [+${kb.expandedTerms.join(',')}]` : '';
    console.log(`search_tea_knowledge 「${query}」${expanded}: ${top}${kb.matches[0] ? `\n  ${kb.matches[0].highlights[0]}\n  ${kb.matches[0].referenceUrl}` : ''}`);
  }
} finally {
  await client.close();
}
