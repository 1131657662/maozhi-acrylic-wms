import { expect } from '@playwright/test';
import { test } from './list-test';
import { chartReports, seedChartEvidence } from './report-chart-helpers';
import { recordRows } from './report-helpers';
import { screenshotWidths, e2eDatabase, inventoryCell, receipt, post } from './inventory-helpers';

test.beforeAll(seedChartEvidence);
const reports = [{ kind: 'details', query: 'fromDay=2026-01-01&toDay=2026-03-31&product=RPT-P' }, ...chartReports];
for (const report of reports)
  test(`B7a-3 ${report.kind} fixed totals, reconciliation, and 1440/1280 evidence`, async ({ page }) => {
    const response = page.waitForResponse((r) => r.url().includes(`/web/reports/${report.kind}?`));
    await page.goto(`/reports/${report.kind}?${report.query}`);
    const data = (await (await response).json()).data;
    await expect(page.getByTestId('report-table-reconciliation')).toBeVisible();
    await expect(page.getByTestId('report-watermarks')).not.toContainText(/[a-f0-9]{8}-[a-f0-9-]{27}/i);
    const fields =
      report.kind === 'stock-summary'
        ? ['inboundGrams', 'outboundGrams']
        : report.kind === 'details'
          ? ['packages', 'weightGrams']
          : report.kind === 'turnover'
            ? ['netOutboundGrams']
            : ['unagedGrams'];
    for (const key of fields) {
      const value = data.totals[key],
        expected = value === null ? '—' : key === 'packages' ? String(value) : (value / 1_000_000).toFixed(4);
      await expect(page.locator(`[data-summary-field="${key}"]`)).toHaveText(expected);
    }
    if (report.kind === 'stock-summary')
      await expect(page.locator('[data-summary-field="closingGrams"]')).toHaveText('—');
    if (report.kind === 'turnover') await expect(page.locator('[data-summary-field="turns"]')).toHaveText('—');
    await screenshotWidths(page, `b7a3-${report.kind}`);
    const table = page.getByTestId(`report-${report.kind}-table-shell`);
    const container = await table.locator('.ant-table-container').boundingBox();
    const reconciliation = await page.getByTestId('report-table-reconciliation').boundingBox();
    expect(container).not.toBeNull();
    expect(reconciliation).not.toBeNull();
    expect(reconciliation!.x + reconciliation!.width).toBeLessThanOrEqual(container!.x + container!.width);
    await table.locator('.ant-table-body').evaluate(async (el) => {
      el.scrollLeft = el.scrollWidth;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    for (const key of fields) {
      const header = table.locator(`th[data-column-key="${key}"]`),
        footer = table.locator(`[data-summary-field="${key}"]`).locator('..');
      const [a, b] = await Promise.all([header.boundingBox(), footer.boundingBox()]);
      expect(a).not.toBeNull();
      expect(b).not.toBeNull();
      expect(Math.abs(a!.x - b!.x)).toBeLessThan(2);
      expect(Math.abs(a!.width - b!.width)).toBeLessThan(2);
    }
  });

test('B7a-7 aging 五档构成图例打开独立分段 and current cutoff opens exact stock', async ({
  page,
}) => {
  await page.goto(
    '/reports/aging?fromDay=2026-02-02&toDay=2026-03-03&cutoffDay=2026-03-03&product=B3C-FIFO&basis=restated',
  );
  await expect(page.getByTestId('report-aging-five')).toBeVisible();
  const firstBucket = page.getByTestId('report-aging-legend-age0To30Grams');
  await expect(firstBucket).toContainText('0–30 天 3.0000 吨');
  const source = page.url(),
    pages = page.context().pages().length;
  await firstBucket.click();
  await expect(page).toHaveURL(/band=age0To30Grams/);
  await expect(recordRows(page, 'aging')).toHaveCount(1);
  expect(page.context().pages()).toHaveLength(pages);
  await page.goBack();
  await expect(page).toHaveURL(source);
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  await page.goto(
    `/reports/aging?fromDay=2026-02-02&toDay=2026-03-03&cutoffDay=${today}&product=B3C-COMP&basis=restated`,
  );
  await expect(recordRows(page, 'aging')).toHaveCount(1);
  await recordRows(page, 'aging').locator('td[data-export-field="productName"] a').click();
  await expect(page).toHaveURL(/\/stock\/query\?.*productCode=B3C-COMP/);
  await expect(page).toHaveURL(/warehouseCodes=B3C-WH/);
  await expect(page.getByTestId('stock-list')).toBeVisible();
  await expect(page.getByText(/此页显示当前库存/)).toBeVisible();
  expect(page.context().pages()).toHaveLength(pages);
});

test('B7a-3 expired export displays the exact refresh instruction', async ({ page }) => {
  await page.goto('/reports/stock-summary?fromDay=2026-01-01&toDay=2026-03-31&product=RPT-P');
  await expect(recordRows(page, 'stock-summary')).toHaveCount(18);
  await page.route('**/web/exports', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({
            code: 'EXPORT_VIEW_CHANGED',
            message: '数据已变化，请刷新后重新导出',
            data: null,
            traceId: '',
          }),
        })
      : route.continue(),
  );
  await page.getByRole('button', { name: '导出', exact: true }).click();
  await page.getByRole('button', { name: '生成 XLSX' }).click();
  // R1/F25·F26：EXPORT_VIEW_CHANGED 按稳定码呈现具体原因与刷新重选指引，不再直出旧服务端原句。
  await expect(page.getByText('导出范围已变化', { exact: true }).first()).toBeVisible();
  await expect(
    page
      .getByText('部分选中记录已不在当前筛选结果中，本次导出未执行。请刷新列表，重新选择要导出的记录。', {
        exact: true,
      })
      .first(),
  ).toBeVisible();
});

test('B7a-3 detail document link opens the original receipt with source conditions', async ({ page }) => {
  const db = e2eDatabase();
  try {
    const cell = await inventoryCell(db),
      target = await receipt(page, cell);
    const result = await post(page, `/inbound/${target.id}/confirm`, {});
    expect(result.status()).toBe(200);
    const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
    await page.goto(`/reports/details?fromDay=${today}&toDay=${today}&productCode=${cell.productCode}&basis=posted`);
    await expect(recordRows(page, 'details')).toHaveCount(1);
    const source = page.url(),
      pages = page.context().pages().length;
    await recordRows(page, 'details').locator('td[data-export-field="orderNo"] a').click();
    await expect(page).toHaveURL(new RegExp(`/inbound/${target.id}\\?`));
    await expect(page).toHaveURL(/basis=posted/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^RK-/);
    await expect(page.locator('.object-header')).toContainText('已入账，只读；调整请用数量更正');
    expect(page.context().pages()).toHaveLength(pages);
    await page.goBack();
    await expect(page).toHaveURL(source);
  } finally {
    await db.close();
  }
});
