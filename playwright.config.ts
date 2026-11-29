import { defineConfig } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { E2E_API_ORIGIN, E2E_WEB_ORIGIN, E2E_WEB_PORT } from './scripts/e2e-endpoints';

// 失败证据持久化目录（.gitignore 已忽略 .local/）：失败用例的 trace/error-context/screenshot、
// 本轮 JSON 报告与 E2E API 服务端日志都落在这里，供 flake 台账与复盘引用。
const ARTIFACT_DIR = fileURLToPath(new URL('.local/e2e-artifacts', import.meta.url));
mkdirSync(ARTIFACT_DIR, { recursive: true });
const API_LOG_FILE = path.join(ARTIFACT_DIR, 'e2e-api.log');

export default defineConfig({
  testDir: './tests/e2e',
  testIgnore: /catalog-.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  outputDir: path.join(ARTIFACT_DIR, 'main'),
  // 正常结束回收本轮临时库；异常终止的残留由 scripts/e2e-api.ts 启动时 sweep。
  globalTeardown: './scripts/e2e-teardown.ts',
  reporter: [['list'], ['json', { outputFile: path.join(ARTIFACT_DIR, 'report.json') }]],
  use: {
    baseURL: E2E_WEB_ORIGIN,
    headless: true,
    viewport: { width: 1440, height: 960 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      // stdout/stderr 重定向落盘：进程静默死亡（FL-07）与 401/429/500 都能从日志复盘。
      command: `npx tsx scripts/e2e-api.ts > "${API_LOG_FILE}" 2>&1`,
      url: `${E2E_API_ORIGIN}/api/v1/health`,
      reuseExistingServer: false,
      env: { LOG_LEVEL: 'info' },
    },
    {
      command: 'npm run dev:e2e -w @wms/web',
      url: E2E_WEB_ORIGIN,
      reuseExistingServer: false,
      env: { API_TARGET: E2E_API_ORIGIN, PORT: String(E2E_WEB_PORT) },
    },
  ],
});
