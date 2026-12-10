import { expect, type Page } from '@playwright/test';
import { tonnes } from '@wms/contracts';
import { test } from './list-test';
import { reportQuery, recordRows } from './report-helpers';

const detailRows = (page: Page) => recordRows(page, 'details');

test('P9-1 出入库明细：4 个结论、关键列、原单号可点、1440/1280 无横滚', async ({ page }) => {
  const pending = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/web/reports/details') && response.status() === 200,
  );
  await page.goto('/reports/details?' + reportQuery);
  const data = (await (await pending).json()).data;
  await expect(detailRows(page).first()).toBeVisible({ timeout: 20000 });
  expect(await detailRows(page).count()).toBeGreaterThanOrEqual(5);

  const cards = page.getByTestId('report-kpi-cards').locator('[data-kpi-key]');
  await expect(cards).toHaveCount(4);
  for (const [key, kpiKey] of [
    ['inbound', 'inboundGrams'],
    ['outbound', 'outboundGrams'],
    ['netGrams', 'netGrams'],
    ['differenceGrams', 'differenceGrams'],
  ] as const) {
    const kpi = data.summary.kpis.find((item: { key: string }) => item.key === kpiKey);
    const expected = kpi?.value === null || kpi?.value === undefined ? '—' : tonnes(kpi.value);
    await expect(page.locator(`[data-kpi-key="${key}"] [data-kpi-value]`)).toHaveText(expected);
  }

  const shell = page.getByTestId('report-details-table-shell');
  for (const [key, label] of [
    ['postedAt', '入账时间（上海）'],
    ['directionLabel', '方向'],
    ['orderNo', '原单号'],
    ['operationLabel', '类型'],
    ['warehouseName', '仓库'],
    ['productName', '商品名称'],
    ['packages', '业务包数'],
    ['weightGrams', '业务重量（吨）'],
    ['checkState', '区间完整性'],
  ])
    await expect(shell.locator(`thead th[data-column-key="${key}"]`)).toContainText(label);
  // 合成历史流水没有来源单据时显示「未关联原单」，有来源时原单号可点。
  await expect(detailRows(page).locator('td[data-export-field="orderNo"]').first()).toContainText(
    /未关联原单|RK-|CK-/,
  );
  await expect(page.getByTestId('resize-postedAt')).toBeVisible();

  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    const box = await detailRows(page).first().locator('td[data-export-field="weightGrams"]').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    await page.screenshot({
      path: `.local/evidence/p9-visual/reports-details-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
});

test('P9-1 出入库明细：对账默认折叠，异常/hash/KPI 链接自动展开', async ({ page }) => {
  await page.goto('/reports/details?' + reportQuery);
  const reconciliation = page.getByTestId('report-reconciliation');
  const details = reconciliation.locator('details').first();
  await expect(details).not.toHaveAttribute('open', '');
  await expect(reconciliation).toContainText('展开对账明细');
  await expect(reconciliation.locator('table')).toHaveCount(0);
  await reconciliation.locator('summary').click();
  await expect(details).toHaveAttribute('open', '');
  await expect(reconciliation.locator('table')).toBeVisible();

  await page.goto('/reports/details?' + reportQuery + '#report-reconciliation');
  await expect(page.getByTestId('report-reconciliation').locator('details').first()).toHaveAttribute('open', '');
  await expect(page.getByTestId('report-reconciliation').locator('table')).toBeVisible();

  await page.goto('/reports/details?' + reportQuery);
  await page.locator('[data-kpi-key="differenceGrams"] a').click();
  await expect(page).toHaveURL(/#report-reconciliation/);
  await expect(page.getByTestId('report-reconciliation').locator('details').first()).toHaveAttribute('open', '');

  await page.goto('/reports/details?' + reportQuery.replace('RPT-P', 'RPT-GAP'));
  await expect(page.getByTestId('report-reconciliation').locator('details').first()).toHaveAttribute('open', '');
  await expect(page.getByTestId('report-reconciliation')).toContainText('不可验证');
});

test('P9-1 出入库明细：快捷筛选最多两行，方向筛选不裁剪全范围对账，相关分析带条件', async ({ page }) => {
  await page.goto('/reports/details?' + reportQuery);
  await expect(detailRows(page).first()).toBeVisible({ timeout: 20000 });
  const filterSection = page.getByTestId('report-filter-section');
  const tops = await filterSection
    .locator('.ant-form-item')
    .evaluateAll((items) =>
      [...new Set(items.map((item) => Math.round(item.getBoundingClientRect().top)))].sort((a, b) => a - b),
    );
  const rows = tops.filter((top, index) => index === 0 || top - tops[index - 1]! > 16);
  expect(rows.length).toBeLessThanOrEqual(2);

  const reconciliation = page.getByTestId('report-reconciliation');
  const full = await reconciliation.innerText();
  await page.getByLabel('明细方向', { exact: true }).click();
  await page.getByText('入库（含撤销）', { exact: true }).click();
  const filtered = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/reports/details') &&
      new URL(response.url()).searchParams.get('movement') === 'inbound',
  );
  await page.getByRole('button', { name: /查\s*询/ }).click();
  await filtered;
  await expect(page).toHaveURL(/movement=inbound/);
  await expect.poll(() => reconciliation.innerText()).toBe(full);
  await expect
    .poll(async () => detailRows(page).count())
    .toBeGreaterThan(0);
  for (const cell of await detailRows(page).locator('td[data-export-field="directionLabel"]').all())
    await expect(cell).toHaveText('入库');

  const related = page.locator('[data-related-kind="report-stock-summary"]');
  await expect(related).toBeVisible();
  const href = await related.getAttribute('href');
  expect(href).toContain('/reports/stock-summary?');
  expect(href).toContain('fromDay=2026-01-01');
  expect(href).not.toContain('viewToken');
  await related.click();
  await expect(page).toHaveURL(/\/reports\/stock-summary\?/);
  await expect(page.getByRole('heading', { name: '收发存汇总', exact: true })).toBeVisible();
});

test('P9-1 出入库明细：空结果显示空态而不是补 0 的结论', async ({ page }) => {
  await page.goto('/reports/details?' + reportQuery.replace('RPT-P', 'RPT-NO-MATCH'));
  await expect(page.getByText('没有符合条件的记录，可调整筛选条件或重置后重试')).toBeVisible();
  await expect(page.getByTestId('report-kpi-cards').locator('[data-kpi-key]')).toHaveCount(4);
});
