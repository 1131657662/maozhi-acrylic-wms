import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'heatmap-render.spec.ts',
  workers: 1,
  outputDir: '../../../.local/heatmap-offline-results',
  use: {
    viewport: { width: 1440, height: 960 },
    deviceScaleFactor: 1,
    timezoneId: 'Asia/Shanghai',
    serviceWorkers: 'block',
    screenshot: 'off',
    trace: 'off',
    video: 'off',
  },
});
