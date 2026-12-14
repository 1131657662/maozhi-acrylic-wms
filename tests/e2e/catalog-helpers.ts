import { test as base, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { createTestDatabase } from '../../scripts/mysql/test-database';
import { seedDemo } from '../../apps/api/src/db/seed-test';
import { createApp } from '../../apps/api/src/app';
import type { Database } from '../../apps/api/src/db/mysql';

export const test = base.extend<{ catalogDb: Database }>({
  catalogDb: [
    async ({}, use) => {
      const { db, dispose } = await createTestDatabase();
      await seedDemo(db, 'e2e-only-password');
      const server = createApp(db, ['http://127.0.0.1:5175', 'http://127.0.0.1:4312'], true).listen(4312, '127.0.0.1');
      await new Promise<void>((resolve) => server.once('listening', resolve));
      try {
        await use(db);
      } finally {
        // 目录套件 teardown 超时：先停止接收新连接，再强制关闭 keep-alive/空闲连接，
        // 避免 server.close 等待浏览器/API 连接自然超时（产品与 API 行为不改）。
        const closed = new Promise<void>((resolve) => server.close(() => resolve()));
        server.closeIdleConnections?.();
        server.closeAllConnections?.();
        await closed;
        await dispose();
      }
    },
    { auto: true },
  ],
});
export { expect };
// 目录套件 teardown（关服务 + 删临时库）计入用例超时；统一给足预算避免负载下 60s 边界抖动。
test.beforeEach(async ({}, testInfo) => {
  testInfo.setTimeout(120000);
});
export const CATALOG_OWNER_CODE = 'DEMO-SUPPLIER';
export const CATALOG_OWNER_NAME = '合成货主';
export async function loginCatalog(page: Page) {
  await page.goto('/user/login');
  await page.getByLabel('用户名', { exact: true }).fill('owner');
  await page.getByLabel('密码', { exact: true }).fill('e2e-only-password');
  await page.getByRole('button', { name: /登\s*录/ }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible();
  await page.goto(`/catalog?owner=${CATALOG_OWNER_CODE}`);
  await expect(page.getByTestId('catalog-section-overview')).toBeVisible();
  await expect(page.getByTestId('catalog-manage-panel')).toHaveCount(0);
}
/** P11：上传/差异/发布/版本历史/交接/旧目录都在「管理目录」面板内（`?manage=1`）。 */
export async function openCatalogManage(page: Page) {
  const panel = page.getByTestId('catalog-manage-panel');
  if (!(await panel.isVisible())) await page.getByRole('button', { name: '管理目录', exact: true }).click();
  await expect(panel).toBeVisible();
  return panel;
}
export async function closeCatalogManage(page: Page) {
  const panel = page.getByTestId('catalog-manage-panel');
  if (await panel.isVisible()) {
    await page.getByRole('button', { name: '关闭管理目录', exact: true }).click();
    await expect(panel).toBeHidden();
  }
}
export async function selectCatalogEncoding(page: Page, title = 'UTF-8') {
  await openCatalogManage(page);
  await chooseCatalogEncoding(page, title);
}
async function chooseCatalogEncoding(page: Page, title = 'UTF-8') {
  const display = page.getByTestId('catalog-section-upload').locator('.ant-select-content-value').first();
  await expect(display).toBeVisible();
  if ((await display.textContent())?.trim() === title) return;
  await page.getByLabel('文件编码', { exact: true }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: title }).click();
  await expect(display).toHaveText(title);
}
export async function uploadFile(page: Page, content: string) {
  await openCatalogManage(page);
  await chooseCatalogEncoding(page);
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'sku.txt', mimeType: 'text/plain', buffer: Buffer.from(content) });
  await page.getByRole('button', { name: '上传并检查' }).click();
}
export async function publishFile(page: Page) {
  await openCatalogManage(page);
  await page.getByRole('button', { name: '发布整版', exact: true }).click();
  await page.getByRole('button', { name: '确认发布整版', exact: true }).click();
}
export async function catalogShot(page: Page, name: string) {
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({
      path: `.local/evidence/b1c1-${name}-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
}
export async function pdaToken(page: Page) {
  const response = await page.request.post('/api/v1/auth/login', {
    data: { username: 'owner', password: 'e2e-only-password', channel: 'pda' },
  });
  expect(response.status()).toBe(200);
  return (await response.json()).data.token as string;
}
export async function catalogPost(page: Page, path: string, data: unknown, token?: string) {
  return page.request.post(`/api/v1${path}`, {
    data,
    headers: {
      Origin: 'http://127.0.0.1:5175',
      'Idempotency-Key': randomUUID(),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
}
