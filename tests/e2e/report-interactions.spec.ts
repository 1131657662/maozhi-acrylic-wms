import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { reportQuery, recordRows } from './report-helpers';
import { e2eDatabase } from './inventory-helpers';
import { seedB3cFixtures } from '../../scripts/report-derived-fixtures';

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    if (!(await db.get("SELECT 1 FROM stock_aggregate WHERE product_code='B3C-DAY' LIMIT 1"))) await seedB3cFixtures(db);
  } finally {
    await db.close();
  }
});

async function samePage(page: Page, action: () => Promise<void>) {
  const original = page.url(),
    pages = page.context().pages().length;
  await page.evaluate(() => {
    Object.assign(window, { b7dNavigationMarker: true });
  });
  await action();
  await expect(page).not.toHaveURL(original);
  expect(page.context().pages()).toHaveLength(pages);
  expect(await page.evaluate(() => Reflect.get(window, 'b7dNavigationMarker'))).toBe(true);
  expect(page.url()).not.toMatch(/viewToken|rowTokens|selected|asOf=/);
  return page;
}

test('B7a-3 more filters and quick conditions share URL selection without clearing basis', async ({ page }) => {
  await page.goto('/reports/details?' + reportQuery + '&basis=restated');
  await expect(recordRows(page, 'details')).not.toHaveCount(0);
  await page.getByRole('button', { name: '更多筛选' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('方向').click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '入库' }).first().click();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/movements=inbound/);
  await expect(page).toHaveURL(/basis=restated/);
  await expect(recordRows(page, 'details').first()).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: '更多筛选' }).click();
  await expect(dialog.locator('.ant-select-selection-item').filter({ hasText: '入库' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByLabel('明细方向', { exact: true }).click();
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: '全部（含撤销）' })
    .click();
  await page.getByRole('button', { name: /查\s*询/ }).click();
  await expect(page).not.toHaveURL(/movements=/);
  await expect(page).toHaveURL(/basis=restated/);
});

test('B7a-3 monthly row and card open automatically queried detail pages with clipped dates and basis', async ({
  page,
}) => {
  await page.goto('/reports/stock-summary?' + reportQuery + '&basis=restated');
  await expect(recordRows(page, 'stock-summary')).toHaveCount(18);
  const source = page.url();
  const rowTarget = await samePage(page, () =>
    recordRows(page, 'stock-summary').first().locator('td[data-export-field="period"] a').click(),
  );
  await expect(rowTarget).toHaveURL(/basis=restated/);
  await expect(rowTarget).toHaveURL(/warehouseCodes=/);
  await expect(rowTarget).toHaveURL(/productCode=/);
  await expect(rowTarget.getByTestId('list-results')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(source);
  await expect(recordRows(page, 'stock-summary')).toHaveCount(18);
  const card = page.getByTestId('report-kpi-cards').getByRole('link').first();
  const target = await samePage(page, () => card.click());
  await expect(target).toHaveURL(/movement=inbound/);
  await expect(target.getByTestId('report-details-list')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(source);
  for (const link of [recordRows(page, 'stock-summary').first().locator('td[data-export-field="period"] a'), card]) {
    const pending = page.context().waitForEvent('page');
    await link.click({ modifiers: ['ControlOrMeta'] });
    const tab = await pending;
    await expect(tab).toHaveURL(/\/reports\/details\?/);
    await expect(page).toHaveURL(source);
    await tab.close();
  }
});

test('B7a-3 turnover row explains numerator and aging band stays independent with historical stock disabled', async ({
  page,
}) => {
  await page.goto('/reports/turnover?fromDay=2026-04-01&toDay=2026-04-06&product=B3C-DAY&basis=restated');
  await expect(recordRows(page, 'turnover')).toHaveCount(1);
  const target = await samePage(page, () =>
    recordRows(page, 'turnover').first().locator('td[data-export-field="productName"] a').click(),
  );
  await expect(target).toHaveURL(/movement=outbound/);
  await expect(target.getByText('周转分子：出库量', { exact: true })).toBeVisible();
  await expect(target.getByTestId('report-details-list')).toBeVisible();
  await page.goBack();
  await page.goto(
    '/reports/aging?fromDay=2026-02-02&toDay=2026-03-03&cutoffDay=2026-03-03&product=B3C-COMP&band=unagedGrams&basis=restated',
  );
  // 旧 band 深链接保持兼容：band=unagedGrams 仍可独立过滤（不与 quick 混用）。
  await expect(page).toHaveURL(/band=unagedGrams/);
  await expect(page).not.toHaveURL(/quick=/);
  await expect(recordRows(page, 'aging')).toHaveCount(1);
  const cell = recordRows(page, 'aging').first().locator('td[data-export-field="productName"]');
  const historical = cell.locator('[aria-disabled="true"]');
  const reason = '仅截止日为今天时可查看库存概览；库存概览显示当前库存';
  await historical.hover();
  await expect(page.getByRole('tooltip')).toHaveText(reason);
  await page.mouse.move(0, 0);
  await expect(page.getByRole('tooltip')).toBeHidden();
  await historical.focus();
  await expect(historical).toBeFocused();
  await expect(page.getByRole('tooltip')).toHaveText(reason);
  await expect(cell.getByRole('link')).toHaveCount(0);
  const bandTarget = await samePage(page, () =>
    page.locator('[data-kpi-key="unagedGrams"]').getByRole('link').click(),
  );
  // P18：库龄 KPI 不可归龄链接走 quick=unaged（并清空旧 band，避免 AND 叠加）。
  await expect(bandTarget).toHaveURL(/quick=unaged/);
  await expect(bandTarget).not.toHaveURL(/band=unagedGrams/);
  await expect(recordRows(bandTarget, 'aging')).toHaveCount(1);
});
