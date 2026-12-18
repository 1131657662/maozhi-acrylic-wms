import { test as base, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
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
/** P24 全页章节：`/catalog?manage=1&section=...`（不新增路由/侧栏）。 */
export const CATALOG_MANAGE_SECTIONS = {
  recovery: '恢复候选',
  import: '导入与文件规则',
  groups: '来源商品对应',
  template: '模板预览与错误',
  publish: '差异与发布',
  correction: '纠错',
  history: '版本历史',
  handoff: '设备交接',
  legacy: '历史全局目录',
} as const;
export type CatalogManageSection = keyof typeof CATALOG_MANAGE_SECTIONS;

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
/** P24：管理目录为 `/catalog?manage=1` 应用主内容区全页（保留根 testid `catalog-manage-panel`）。 */
export async function openCatalogManage(page: Page, section?: CatalogManageSection) {
  const panel = page.getByTestId('catalog-manage-panel');
  // URL 已带 manage=1 时可能仍在首帧渲染：等待面板出现，不能因瞬时不可见而去找已被替换的「管理目录」按钮。
  if (new URL(page.url()).searchParams.get('manage') !== '1') {
    await page.getByRole('button', { name: '管理目录', exact: true }).click();
  }
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('catalog-section-nav')).toBeVisible();
  if (section) await openCatalogSection(page, section);
  return panel;
}
/** 切换全页章节（`?section=`，可分享/浏览器后退恢复）。 */
export async function openCatalogSection(page: Page, section: CatalogManageSection) {
  const panel = await openCatalogManage(page);
  const tab = panel.getByTestId('catalog-section-nav').getByRole('tab', {
    name: CATALOG_MANAGE_SECTIONS[section],
    exact: true,
  });
  // 默认章节 `import` 在 URL 中可省略 `section`；只有切换章节时才点击标签（antd Tabs 对当前标签不触发 onChange）。
  const current = new URL(page.url()).searchParams.get('section') ?? 'import';
  if (current !== section) await tab.click();
  await expect(page.getByTestId(`catalog-section-${section}`).first()).toBeVisible();
  const after = new URL(page.url()).searchParams.get('section');
  if (after !== null) expect(after).toBe(section);
  return panel;
}
export async function closeCatalogManage(page: Page) {
  const panel = page.getByTestId('catalog-manage-panel');
  if (await panel.isVisible()) {
    await page.getByRole('button', { name: '返回查码', exact: true }).click();
    await expect(panel).toBeHidden();
    await expect(page).not.toHaveURL(/manage=1/);
  }
}
export async function selectCatalogEncoding(page: Page, title = 'UTF-8') {
  await openCatalogSection(page, 'import');
  await chooseCatalogEncoding(page, title);
}
async function chooseCatalogEncoding(page: Page, title = 'UTF-8') {
  const upload = page.getByTestId('catalog-section-upload');
  await expect(upload).toBeVisible();
  const select = upload.locator('#catalog-upload-encoding');
  await expect(select).toBeVisible();
  await select.click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: title }).first().click();
  // antd 6 Select 的已选值无障碍文本在隐藏 span 中；以“下拉已关闭”确认选择完成即可。
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
}
export async function uploadFile(page: Page, content: string) {
  await openCatalogSection(page, 'import');
  await chooseCatalogEncoding(page);
  await page
    .getByTestId('catalog-section-upload')
    .locator('input[type=file]')
    .setInputFiles({ name: 'sku.txt', mimeType: 'text/plain', buffer: Buffer.from(content) });
  await page.getByRole('button', { name: '上传并解析' }).click();
}
/** 上传任意文件（XLSX/CSV/TXT）不切换编码，供 P24 规则路径用例使用。 */
export async function uploadCatalogFile(
  page: Page,
  file: { name: string; mimeType: string; buffer: Buffer },
  options: { encoding?: string; scope?: 'full' | 'incremental' } = {},
) {
  await openCatalogSection(page, 'import');
  if (options.encoding) await chooseCatalogEncoding(page, options.encoding);
  if (options.scope) {
    const radio = page.getByTestId('catalog-section-upload').getByRole('radio', {
      name: options.scope === 'full' ? '完整目录' : '新增/修改',
    });
    await radio.check();
  }
  await page
    .getByTestId('catalog-section-upload')
    .locator('input[type=file]')
    .setInputFiles(file);
  await page.getByRole('button', { name: '上传并解析' }).click();
}
export async function publishFile(page: Page) {
  await openCatalogSection(page, 'publish');
  // 等待候选详情加载完成（发布态选择/发布按钮由服务端就绪情况决定）。
  await expect(page.getByTestId('catalog-candidate')).toBeVisible();
  const publish = page.getByRole('button', { name: '发布整版', exact: true });
  await expect(publish).toBeEnabled();
  await publish.click();
  const confirm = page.getByRole('dialog').filter({ hasText: '发布态' }).last();
  await confirm.getByRole('button', { name: '确认发布整版', exact: true }).click();
}
export async function catalogShot(page: Page, name: string) {
  mkdirSync('.local/evidence/p24/e2e', { recursive: true });
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({
      path: `.local/evidence/p24/e2e/${name}-${width}.png`,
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
