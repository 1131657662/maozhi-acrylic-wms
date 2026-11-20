import { defineConfig } from '@playwright/test';
import { E2E_API_ORIGIN, E2E_WEB_ORIGIN, E2E_WEB_PORT } from './scripts/e2e-endpoints';
export default defineConfig({
  testDir: './tests/e2e',
  testIgnore: /catalog-.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  use: {
    baseURL: E2E_WEB_ORIGIN,
    headless: true,
    viewport: { width: 1440, height: 960 },
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'npx tsx scripts/e2e-api.ts',
      url: `${E2E_API_ORIGIN}/api/v1/health`,
      reuseExistingServer: false,
      env: { LOG_LEVEL: 'silent' },
    },
    {
      command: 'npm run dev:e2e -w @wms/web',
      url: E2E_WEB_ORIGIN,
      reuseExistingServer: false,
      env: { API_TARGET: E2E_API_ORIGIN, PORT: String(E2E_WEB_PORT) },
    },
  ],
});
