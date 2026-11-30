import { rmSync } from 'node:fs';
import { dropRecordedDatabase } from './mysql/test-database.ts';

// Playwright globalTeardown（在 webServer 关闭前执行）：正常结束也回收本轮 e2e 临时库。
// Windows 下 webServer 是被 taskkill 强制结束的，scripts/e2e-api.ts 的 SIGTERM dispose 不会执行；
// 这里按 .local/e2e-database.json 指针回收，e2e-api 启动时的 sweep 作为异常残留的第二道防线。
export default async function globalTeardown(): Promise<void> {
  try {
    const dropped = await dropRecordedDatabase();
    rmSync('.local/e2e-database.json', { force: true });
    console.log(`[e2e-teardown] dropped database: ${dropped ?? 'nothing recorded'}`);
  } catch (error) {
    // 清理失败时保留指针，下一次 e2e-api 启动的 dropRecordedDatabase 会重试。
    console.error('[e2e-teardown] database cleanup failed, keeping pointer for next startup', error);
  }
}
