import { expect, type Page } from '@playwright/test';
import { tonnes } from '@wms/contracts';
import { test } from './list-test';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';

const summaryQuery = 'source=erp-product&fromDay=2026-01-01&toDay=2026-03-31&product=RPT-P&direction=asc';
const rows = (page: Page) =>
  page.getByTestId('report-stock-summary-list').locator('tbody tr[data-row-key]:has(td[data-export-field])');

test('P9-1 收发存汇总：5 个结论、期初-期末-差额列、同快照图表、1440/1280 无横滚', async ({ page }) => {
  const pending = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/web/reports/stock-summary') && response.status() === 200,
  );
  await page.goto('/reports/stock-summary?' + summaryQuery);
  const data = (await (await pending).json()).data;
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  await expect(rows(page)).toHaveCount(data.items.length);
  expect(data.items.length).toBeGreaterThanOrEqual(5);

  const cards = page.getByTestId('report-kpi-cards').locator('[data-kpi-key]');
  await expect(cards).toHaveCount(5);
  for (const [key, kpiKey] of [
    ['inboundGrams', 'inboundGrams'],
    ['outboundGrams', 'outboundGrams'],
    ['netGrams', 'netGrams'],
    ['closingGrams', 'closingGrams'],
    ['differenceGrams', 'differenceGrams'],
  ] as const) {
    const kpi = data.summary.kpis.find((item: { key: string }) => item.key === kpiKey);
    const expected = kpi?.value === null || kpi?.value === undefined ? '—' : tonnes(kpi.value);
    await expect(page.locator(`[data-kpi-key="${key}"] [data-kpi-value]`)).toHaveText(expected);
  }
  await expect(page.getByTestId('report-visualization')).toHaveAttribute('data-view-token', data.viewToken);
  await expect(page.getByTestId('chart')).toHaveAttribute('data-state', 'ready');

  const shell = page.getByTestId('report-stock-summary-table-shell');
  for (const [key, label] of [
    ['period', '入账月份'],
    ['warehouseName', '仓库'],
    ['productName', '商品名称'],
    ['openingGrams', '期初（吨）'],
    ['inboundGrams', '入库（吨）'],
    ['outboundGrams', '出库（吨）'],
    ['adjustmentGrams', '调整（吨）'],
    ['otherMovementGrams', '其他库存变动（吨）'],
    ['closingGrams', '期末（吨）'],
    ['differenceGrams', '差额（吨）'],
    ['checkState', '完整性'],
  ])
    await expect(shell.locator(`thead th[data-column-key="${key}"]`)).toContainText(label);
  await expect(page.getByTestId('resize-period')).toBeVisible();
  await expect(page.getByTestId('report-table-reconciliation')).toBeVisible();
  await expect(page.getByTestId('report-related')).toBeVisible();

  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({
      path: `.local/evidence/p9-visual/reports-summary-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
});

test('P9-1 收发存汇总：对账默认折叠，hash/KPI 链接展开', async ({ page }) => {
  await page.goto('/reports/stock-summary?' + summaryQuery);
  const reconciliation = page.getByTestId('report-reconciliation');
  await expect(reconciliation.locator('details').first()).not.toHaveAttribute('open', '');
  await expect(reconciliation).toContainText('展开对账明细');

  await page.goto('/reports/stock-summary?' + summaryQuery + '#report-reconciliation');
  await expect(page.getByTestId('report-reconciliation').locator('details').first()).toHaveAttribute('open', '');
  await expect(page.getByTestId('report-reconciliation').locator('table')).toBeVisible();

  await page.goto('/reports/stock-summary?' + summaryQuery);
  await page.locator('[data-kpi-key="differenceGrams"] a').click();
  await expect(page.getByTestId('report-reconciliation').locator('details').first()).toHaveAttribute('open', '');
});

test('P9-1 收发存汇总：groupBy 商品/仓库/货主三口径写 URL，切换分组保留期间与筛选', async ({ page }) => {
  await page.goto('/reports/stock-summary?' + summaryQuery + '&basis=posted');
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  for (const [label, groupBy, emptyField] of [
    ['按仓库', 'warehouse', 'productCode'],
    ['按货主', 'owner', 'warehouseCode'],
    ['按商品', 'product', 'period'],
  ] as const) {
    const pending = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/web/reports/stock-summary') &&
        new URL(response.url()).searchParams.get('groupBy') === groupBy,
    );
    await page.getByText(label, { exact: true }).click();
    const data = (await (await pending).json()).data;
    await expect(page).toHaveURL(new RegExp(`groupBy=${groupBy}`));
    expect(new URL(page.url()).searchParams.get('fromDay')).toBe('2026-01-01');
    expect(new URL(page.url()).searchParams.get('product')).toBe('RPT-P');
    expect(new URL(page.url()).searchParams.get('basis')).toBe('posted');
    expect(data.meta.groupBy).toBe(groupBy);
    expect(data.items.length).toBeGreaterThan(0);
    for (const row of data.items) {
      expect(row.groupBy).toBe(groupBy);
      if (groupBy === 'warehouse') expect(row.productCode).toBe('');
      if (groupBy === 'owner') {
        expect(row.warehouseCode).toBe('');
        expect(row.productCode).toBe('');
      }
      if (groupBy === 'product') expect(row[emptyField]).not.toBe('');
    }
    await expect(rows(page)).toHaveCount(data.items.length);
  }
});

test('P9-1 旧 /reports/monthly 重定向到收发存汇总并保留筛选参数与 hash', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto('/reports/monthly?' + summaryQuery + '&page=1&pageSize=20&sortBy=period&basis=posted#report-reconciliation');
  await expect(page).toHaveURL(/\/reports\/stock-summary\?/);
  const url = new URL(page.url());
  expect(url.hash).toBe('#report-reconciliation');
  for (const [key, value] of new URLSearchParams(summaryQuery)) expect(url.searchParams.get(key)).toBe(value);
  expect(url.searchParams.get('pageSize')).toBe('20');
  expect(url.searchParams.get('sortBy')).toBe('period');
  expect(url.searchParams.get('basis')).toBe('posted');
  await expect(page.getByRole('heading', { name: '收发存汇总', exact: true })).toBeVisible();
  expect(requests.some((item) => new URL(item).pathname.endsWith('/web/reports/monthly'))).toBe(false);
});

test('P9-1 收发存汇总导出使用 report-stock-summary kind 且与页面同筛选', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/reports/stock-summary?' + summaryQuery);
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: '导出', exact: true }).click();
  await page.getByRole('radio', { name: /^全部筛选结果/ }).check();
  const created = page.waitForResponse(
    (response) => response.url().endsWith('/web/exports') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: '生成 XLSX' }).click();
  const response = await created;
  expect(response.status()).toBe(202);
  const body = response.request().postDataJSON() as { kind: string; query: Record<string, string> };
  expect(body.kind).toBe('report-stock-summary');
  expect(body.query.product).toBe('RPT-P');
  const job = (await response.json()).data as { id: string; kind: string };
  expect(job.kind).toBe('report-stock-summary');
  await page.request.post(`/api/v1/web/exports/${job.id}/cancel`, { headers: { Origin: E2E_WEB_ORIGIN } });
});
