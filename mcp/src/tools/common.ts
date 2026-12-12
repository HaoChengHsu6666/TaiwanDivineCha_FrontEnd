import { UpstreamError, type TeaApiClient } from '../api-client';
import type { StorefrontLinks } from '../catalog';
import type { Logger } from '../log';

export interface ToolDeps {
  api: TeaApiClient;
  links: StorefrontLinks;
  log: Logger;
}

/**
 * 五個工具都只讀公開資料或內建的知識庫、不改變任何狀態。這些 annotations 只是給 client 的提示 (例如可免確認執行)，
 * 不是安全邊界；真正的邊界是 TeaApiClient 的上游白名單與「不持有 token」。
 */
export const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

/** 成功結果：structuredContent 給程式讀，同一份 JSON 放進 text 給不支援 structuredContent 的 client。 */
export function ok<T extends Record<string, unknown>>(output: T) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(output) }], structuredContent: output };
}

/** 模型可以處理的錯誤 (isError)：中文說明 + 下一步該怎麼做。 */
export function toolError(message: string) {
  return { content: [{ type: 'text' as const, text: message }], isError: true as const };
}

/** 統一的錯誤處理與紀錄：後端錯誤回傳它的中文 message；其他例外不外洩細節。 */
export async function runTool<R>(name: string, log: Logger, run: () => Promise<R>): Promise<R | ReturnType<typeof toolError>> {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  try {
    const result = await run();
    const rejected = typeof result === 'object' && result !== null && 'isError' in result;
    log(`tool ${name} ${rejected ? 'rejected' : 'ok'} (${elapsed()} ms)`);
    return result;
  } catch (err) {
    if (err instanceof UpstreamError) {
      log(`tool ${name} upstream error${err.status ? ` ${err.status}` : ''} (${elapsed()} ms)`);
      return toolError(err.message);
    }
    log(`tool ${name} failed: ${err instanceof Error ? err.name : typeof err} (${elapsed()} ms)`);
    return toolError('工具執行失敗，請稍後再試。');
  }
}
