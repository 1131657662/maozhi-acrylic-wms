import { expect, type Page } from '@playwright/test';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { e2eDatabase } from './inventory-helpers';
import { toggleColumn, resetColumns } from './column-helpers';
import { test } from './list-test';

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
  } finally {
    await db.close();
  }
});

const header = (page: Page) => page.getByRole('columnheader', { name: '序号', exact: true });
const cells = (page: Page) => page.locator('tr[data-row-key] td.business-list-row-number');
const numbers = (start: number) => Array.from({ length: 20 }, (_, i) => String(start + i));

for (const kind of ['inbound', 'outbound'] as const) {
  const inbound = kind === 'inbound';
  const numberKey = inbound ? 'receiptNo' : 'orderNo';
  const prefix = inbound ? 'WL-RK-' : 'WL-CK-';
  const url = '/' + kind + '?pageSize=20&keyword=' + prefix;

  for (const width of [1440, 1280]) {
    test(kind + ' 序号 48px、紧跟复选框左固定 ' + width, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
      const old = await page.request.put('/api/v1/me/list-preferences/' + kind, {
        headers: { Origin: E2E_WEB_ORIGIN },
        data: { schemaVersion: 1, columns: { [numberKey]: { width: 220 } } },
      });
      expect(old.ok()).toBe(true);
      await page.goto(url);
      await expect(cells(page)).toHaveText(numbers(1));
      for (const cell of [header(page), cells(page).first()]) {
        expect(await cell.evaluate((el) => el.getBoundingClientRect().width)).toBe(48);
        expect(await cell.evaluate((el) => (el as HTMLTableCellElement).cellIndex)).toBe(1);
        await expect(cell).toHaveCSS('padding-left', '8px');
        await expect(cell).toHaveCSS('padding-right', '8px');
        await expect(cell).toHaveCSS('text-align', 'right');
        await expect(cell).toHaveCSS('font-variant-numeric', 'tabular-nums');
        await expect(cell).toHaveCSS('position', 'sticky');
      }
      await page.screenshot({
        path: '.local/evidence/list-row-number/' + kind + '-' + width + '.png',
        animations: 'disabled',
      });
    });
  }

  test(kind + ' 翻页、排序、筛选按结果行位重新编号', async ({ page }) => {
    await page.goto(url);
    await expect(cells(page)).toHaveText(numbers(1));
    await page.locator('.ant-pagination-next button').click();
    await expect(cells(page)).toHaveText(numbers(21));
    await page.locator('th[data-column-key="' + numberKey + '"]').click();
    await expect(page).toHaveURL(new RegExp('sortBy=' + numberKey));
    await expect(cells(page)).toHaveText(numbers(1));
    await expect(page.locator('td[data-export-field="' + numberKey + '"]').first()).toContainText(prefix + '000000');
    await page.goto(url + '000013');
    await expect(cells(page)).toHaveText(['1']);
    await expect(page.locator('td[data-export-field="' + numberKey + '"]')).toContainText(prefix + '000013');
  });

  test(kind + ' 序号隐藏、取消固定、调宽和视图恢复', async ({ page }) => {
    test.setTimeout(60000);
    const writes: Record<string, unknown>[] = [];
    const leaks: string[] = [];
    page.on('request', (req) => {
      if (!req.url().includes('/api/')) return;
      if ((req.url() + (req.postData() ?? '')).includes('rowNumber')) leaks.push(req.url());
      if (req.method() === 'PUT' && req.url().endsWith('/list-preferences/' + kind))
        writes.push(req.postDataJSON().columns);
    });
    await page.goto(url);
    await expect(cells(page)).toHaveText(numbers(1));
    await toggleColumn(page, kind, '序号');
    await expect(header(page)).toHaveCount(0);
    await expect.poll(() => writes.length).toBeGreaterThan(0);
    await page.reload();
    await expect(page.locator('tr[data-row-key]')).toHaveCount(20);
    await expect(header(page)).toHaveCount(0);
    await toggleColumn(page, kind, '序号');
    await expect(header(page)).toHaveCSS('position', 'sticky');
    // 用户显式取消固定后，刷新不得被默认值悄悄覆盖。
    await page.getByTestId(kind + '-list').getByRole('img', { name: 'setting', exact: true }).click();
    const item = page.getByRole('treeitem').filter({ hasText: /^序号$/ });
    await expect(async () => {
      await item.getByText('序号', { exact: true }).hover();
      await item.locator('.anticon-vertical-align-middle').click({ trial: true, timeout: 1000 });
    }).toPass({ timeout: 8000 });
    await item.locator('.anticon-vertical-align-middle').click();
    await page.getByRole('heading', { name: inbound ? '入库记录' : '出库列表', exact: true }).click();
    await expect(header(page)).not.toHaveCSS('position', 'sticky');
    await page.reload();
    await expect(header(page)).not.toHaveCSS('position', 'sticky');
    const handle = page.getByTestId('resize-rowNumber');
    await handle.press('ArrowRight');
    await expect(handle).toHaveAttribute('aria-valuenow', '58');
    await handle.press('ArrowLeft');
    await expect(handle).toHaveAttribute('aria-valuenow', '48');
    await resetColumns(page, kind);
    await expect(header(page)).toHaveCSS('position', 'sticky');
    await page.reload();
    await expect(header(page)).toHaveCSS('position', 'sticky');
    expect(writes.every((columns) => !('action' in columns) && !('matchedSummary' in columns))).toBe(true);
    expect(leaks).toEqual([]);
  });
}
