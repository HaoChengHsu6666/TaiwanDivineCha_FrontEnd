/**
 * 紀錄一律寫到 stderr：stdio 模式下 stdout 是 JSON-RPC 通道，多印一行就會弄壞協定。
 * 只記工具名稱、上游路徑、狀態碼與耗時，不記使用者輸入的內容。
 */
export type Logger = (message: string) => void;

export const stderrLogger: Logger = message => {
  process.stderr.write(`[tea-mcp] ${message}\n`);
};

export const silentLogger: Logger = () => {};
