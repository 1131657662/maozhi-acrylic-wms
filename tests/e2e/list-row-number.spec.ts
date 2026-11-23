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
    test(kind + ' 旧偏好与序号尺寸 ' + width, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
      const old = await page.request.put('/api/v1/me/list-preferences/' + kind, {
        headers: { Origin: E2E_WEB_ORIGIN },
        data: { schemaVersion: 1, columns: { [numberKey]: { width: 220 } } },
      });
      expect(old.ok()).toBe(true);
      await page.goto(url);
      await expect(cells(page)).toHaveText(numbers(1));
      for (const cell of [header(page), cells(page).first()]) {
        expect(await cell.evaluate(el => el.getBoundingClientRect().width)).toBe(56);
        expect(await cell.evaluate(el => (el as HTMLTableCellElement).cellIndex)).toBe(2);
        await expect(cell).toHaveCSS('padding-left', '8px');
        await expect(cell).toHaveCSS('padding-right', '8px');
        await expect(cell).toHaveCSS('text-align', 'right');
        await expect(cell).toHaveCSS('font-variant-numeric', 'tabular-nums');
        await expect(cell).not.toHaveCSS('position', 'sticky');
      }
      await page.screenshot({ path: '.local/evidence/list-row-number/' + kind + '-' + width + '.png', animations: 'disabled' });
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

  test(kind + ' 序号隐藏、固定、调宽和视图恢复', async ({ page }) => {
    test.setTimeout(60000);
    const writes: Record<string, unknown>[] = [];
    const leaks: string[] = [];
    page.on('request', req => {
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
    await page.getByTestId(kind + '-list').getByRole('img', { name: 'setting', exact: true }).click();
    const item = page.getByRole('treeitem').filter({ hasText: /^序号$/ });
    const pin = item.locator('.anticon-vertical-align-top');
    await expect(async () => {
      await item.getByText('序号', { exact: true }).hover();
      await pin.click({ trial: true, timeout: 1000 });
    }).toPass({ timeout: 8000 });
    await pin.click();
    await page.getByRole('heading', { name: inbound ? '入库记录' : '出库列表', exact: true }).click();
    await page.reload();
    await expect(header(page)).toHaveCSS('position', 'sticky');
    await expect(cells(page).first()).toHaveCSS('position', 'sticky');
    const handle = page.getByTestId('resize-rowNumber');
    await handle.press('ArrowLeft');
    await expect(handle).toHaveAttribute('aria-valuenow', '56');
    await handle.press('ArrowRight');
    await expect(handle).toHaveAttribute('aria-valuenow', '66');
    const view = page.getByTestId('list-filters').getByRole('button').filter({ has: page.locator('.document-view-name') });
    await view.click();
    await page.getByRole('menuitem', { name: '保存当前视图…' }).click();
    const name = page.getByRole('textbox', { name: '视图名称' });
    await name.fill('固定序号');
    await name.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await view.click();
    const menu = page.getByRole('menu').filter({ has: page.getByRole('menuitem', { name: '默认视图', exact: true }) });
    const savedView = menu.getByRole('menuitem', { name: '固定序号', exact: true });
    await expect(savedView).toHaveClass(/ant-dropdown-menu-item-selected/);
    await savedView.press('Escape');
    await resetColumns(page, kind);
    await expect(header(page)).not.toHaveCSS('position', 'sticky');
    await page.reload();
    await page.locator('.ant-pagination-next button').click();
    await expect(cells(page)).toHaveText(numbers(21));
    await view.click();
    await savedView.click();
    await expect(header(page)).toHaveCSS('position', 'sticky');
    await expect.poll(() => header(page).evaluate(el => el.getBoundingClientRect().width)).toBe(66);
    await expect(cells(page)).toHaveText(numbers(1));
    await view.click();
    await expect(savedView).toHaveClass(/ant-dropdown-menu-item-selected/);
    await menu.getByRole('menuitem', { name: '删除', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: /^删\s*除$/ }).click();
    await view.click();
    await expect(savedView).toHaveCount(0);
    await expect(menu.getByRole('menuitem', { name: '默认视图' })).toHaveClass(/ant-dropdown-menu-item-selected/);
    expect(writes.every(columns => !('action' in columns) && !('matchedSummary' in columns))).toBe(true);
    expect(leaks).toEqual([]);
  });
}
