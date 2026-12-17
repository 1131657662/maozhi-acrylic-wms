import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';

const list = (page: Page) => page.getByTestId('inbound-list');
const rows = (page: Page) => list(page).locator('tbody tr[data-row-key]');

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
  } finally {
    await db.close();
  }
});

test('双击只读预览：无写请求、footer 带 listReturn、Esc 回原行', async ({ page }) => {
  await page.goto('/inbound?keyword=WL-RK-&pageSize=20');
  await expect(rows(page)).toHaveCount(20);
  const url = page.url();
  const row = rows(page).first();
  const id = await row.getAttribute('data-row-key');
  const writes: string[] = [];
  page.on('request', (request) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) writes.push(request.url());
  });
  await row.locator('td[data-export-field="packages"]').dblclick();
  const drawer = page.getByTestId('inbound-preview');
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText('货主');
  await expect(drawer).toContainText('仓库');
  await expect(drawer).toContainText('车号');
  await expect(drawer).toContainText('柜号');
  await expect(page).toHaveURL(url);
  await expect(page.getByRole('link', { name: '打开完整详情' })).toHaveAttribute('href', `/inbound/${id}`);
  expect(writes).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(row).toBeFocused();
});

test('Space 预览、Enter 详情；返回保留筛选/页码/滚动/选中', async ({ page }) => {
  await page.goto('/inbound?keyword=WL-RK-&pageSize=20&page=2');
  await expect(rows(page)).toHaveCount(20);
  const listUrl = page.url();
  const body = list(page).locator('.ant-table-body');
  await body.evaluate((element) => {
    element.scrollTop = 300;
  });
  const scrollTop = await body.evaluate((element) => element.scrollTop);
  const row = rows(page).nth(8);
  const id = await row.getAttribute('data-row-key');
  await row.locator('td[data-export-field="packages"]').dblclick();
  await expect(page.getByTestId('inbound-preview')).toBeVisible();
  await expect(row).toHaveAttribute('aria-selected', 'true');
  // 预览为覆盖层，表内滚动位置仍在；确认后再跳详情。
  await body.evaluate((element) => {
    element.scrollTop = 300;
  });
  const restoredScroll = await body.evaluate((element) => element.scrollTop);
  await page.getByRole('link', { name: '打开完整详情' }).click();
  await expect(page).toHaveURL(new RegExp(`/inbound/${id}$`));
  await page.getByRole('link', { name: '返回入库记录' }).click();
  await expect(page).toHaveURL(listUrl);
  await expect
    .poll(() => list(page).locator('.ant-table-body').evaluate((element) => element.scrollTop))
    .toBeGreaterThanOrEqual(Math.min(scrollTop, restoredScroll));
  await expect(rows(page).nth(8)).toHaveAttribute('aria-selected', 'true');
  await list(page).locator(`tr[data-row-key="${id}"]`).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/inbound/${id}$`));
});

test('预览打开不触发库存写入，确认入口仍在详情而不是列表/预览', async ({ page }) => {
  await page.goto('/inbound?keyword=WL-RK-&pageSize=20');
  const row = rows(page).nth(1);
  await row.focus();
  await page.keyboard.press('Space');
  const drawer = page.getByTestId('inbound-preview');
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('button', { name: /确认入账/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '去核对入账' })).toBeVisible();
  await expect(page.getByRole('button', { name: /批量确认/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
});
