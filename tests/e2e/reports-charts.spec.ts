import { mkdir } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { tonnes } from '@wms/contracts';
import { test } from './list-test';
import { chartReports, seedChartEvidence, openChart, reportResponse, setReportRange } from './report-chart-helpers';

test.beforeAll(seedChartEvidence);

const gramsText = (value: number | null | undefined) =>
  value === null || value === undefined ? '—' : tonnes(value);

async function expandSummaryTrend(page: Page) {
  await page.getByRole('button', { name: '展开趋势' }).click();
}

for (const report of chartReports) {
  test(`B7a-2 ${report.kind} basis updates chart, cards and table together`, async ({ page }) => {
    const posted = await openChart(page, report);
    const cards = page.getByTestId('report-kpi-cards');
    await expect(cards.locator('strong')).toHaveCount(report.cards);
    await expect(cards.getByRole('button')).toHaveCount(0);
    await expect(page.getByTestId('report-visualization')).toHaveAttribute('data-view-token', posted.viewToken);
    let release!: () => void;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(`**/web/reports/${report.kind}?**`, async (route) => {
      if (new URL(route.request().url()).searchParams.get('basis') === 'restated') await hold;
      await route.continue();
    });
    const response = reportResponse(page, report.kind, 'restated');
    await page.getByText('按更正后的业务日期统计', { exact: true }).click();
    await expect(page.getByTestId('chart')).toHaveAttribute('data-state', 'loading');
    await expect(page.getByTestId(`report-${report.kind}-list`)).toHaveCount(0);
    await expect(cards.locator('strong')).toHaveText(Array(report.cards).fill('—'));
    release();
    const restated = (await (await response).json()).data;
    await expect(page.getByTestId('report-visualization')).toHaveAttribute('data-view-token', restated.viewToken);
    await expect(page.getByTestId(`report-${report.kind}-list`)).toBeVisible();
    expect(new URL(page.url()).searchParams.get('basis')).toBe('restated');
    await expect(page.getByTestId('report-watermarks')).not.toContainText(String(restated.watermarks.journalMaxId));
    await expect(page.getByTestId('report-watermarks')).not.toContainText('流水水位');
    if (report.kind === 'stock-summary')
      await expect(page.getByTestId('chart')).not.toHaveAttribute('data-state', 'loading');
    else {
      // 库龄完整五档改为紧凑构成条，不再渲染 ECharts。
      await expect(page.getByTestId('report-aging-five')).toBeVisible();
      await expect(page.getByTestId('chart')).toHaveCount(0);
    }
  });

  test(`P18-3 ${report.kind} empty data and request errors show no axes`, async ({ page }) => {
    await page.goto(`/reports/${report.kind}?basis=posted&${report.query}&warehouse=no-such-chart-warehouse`);
    if (report.kind === 'stock-summary') await expandSummaryTrend(page);
    await expect(page.getByTestId('chart')).toHaveAttribute('data-state', 'empty');
    await expect(page.getByTestId('chart').locator('div[role="img"]')).toBeHidden();
    await expect(page.getByTestId('chart')).toContainText('暂无可展示数据');
    await page.route(`**/web/reports/${report.kind}?**`, (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'TEMPORARY', message: '报表暂不可用' } }),
      }),
    );
    await page.reload();
    if (report.kind === 'stock-summary') {
      // 图表在结果区之后按需展开；请求错误由页级错误提示承担，不画坐标轴。
      await expect(page.getByRole('alert').first()).toBeVisible({ timeout: 15000 });
      await expect(page.getByTestId('chart')).toHaveCount(0);
    } else {
      await expect(page.getByTestId('chart')).toHaveAttribute('data-state', 'error', { timeout: 15000 });
      await expect(page.getByTestId('chart').locator('div[role="img"]')).toBeHidden();
      await expect(page.getByTestId('chart')).toContainText('图表暂不可用');
    }
  });
}

test('P18-3 stock-summary shortening the date range keeps 12 aligned trend months', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-04-07T04:00:00Z'));
  const product = 'RPT-P';
  const defaultResponse = reportResponse(page, 'stock-summary');
  await page.goto(`/reports/stock-summary?basis=posted&product=${product}`);
  const original = (await (await defaultResponse).json()).data;
  expect(original.chart.points.length).toBe(12);
  expect(original.chart.points[11].month).toBe('2026-03');
  const fromDay = '2026-02-01';
  const toDay = '2026-02-28';
  const shortenedResponse = reportResponse(page, 'stock-summary', 'posted', { fromDay, toDay });
  await setReportRange(page, fromDay, toDay);
  const response = await shortenedResponse;
  expect(response.status()).toBe(200);
  const requested = new URL(response.url()).searchParams;
  expect(requested.get('fromDay')).toBe(fromDay);
  expect(requested.get('toDay')).toBe(toDay);
  expect(requested.get('trendMonths')).toBe('12');
  const shortened = (await response.json()).data;
  expect(shortened.report.fromDay).toBe(fromDay);
  expect(shortened.report.toDay).toBe(toDay);
  // 趋势窗口与表格本期解耦：仍为 12 个完整月，末月 = 本期月份。
  expect(shortened.chart.points).toHaveLength(12);
  expect(shortened.chart.points[11].month).toBe(fromDay.slice(0, 7));
  expect(shortened.chart.points[0].month).toBe('2025-03');
  const current = new URL(page.url()).searchParams;
  expect(current.get('fromDay')).toBe(fromDay);
  expect(current.get('toDay')).toBe(toDay);
  await expandSummaryTrend(page);
  await expect(page.getByTestId('chart')).toHaveAttribute('data-state', 'ready');
  await expect(page.getByTestId('report-trend-range')).toContainText(
    `${shortened.chart.points[0].month} 至 ${shortened.chart.points[11].month}`,
  );
  await expect(page.getByTestId('report-trend-range')).toContainText('与表格本期 2026-02 对齐');
  const trendTotals = page.getByTestId('report-trend-totals');
  await expect(trendTotals).toBeVisible();
  await expect(trendTotals).toContainText(`趋势期间合计：入库 ${tonnes(shortened.chart.totals.inboundGrams)} 吨`);
  await expect(trendTotals).toContainText(`出库 ${tonnes(shortened.chart.totals.outboundGrams)} 吨`);
  await expect(trendTotals).toContainText(`净入库 ${tonnes(shortened.chart.totals.netGrams)} 吨`);
  await expect(page.getByTestId('chart').getByRole('img')).toHaveAttribute(
    'aria-label',
    new RegExp(shortened.chart.points[0].month),
  );
  await expect(page.getByTestId('report-visualization')).toHaveAttribute('data-view-token', shortened.viewToken);
  const rows = page.getByTestId('report-stock-summary-list').locator('tbody tr[data-row-key]:has(td[data-export-field])');
  await expect(rows).toHaveCount(shortened.items.length);
});

test('B7a-2 turnover shortening the default date preset uses compact state', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-04-07T04:00:00Z'));
  const defaultResponse = reportResponse(page, 'turnover');
  await page.goto('/reports/turnover?basis=posted&product=B3C-DAY');
  const original = (await (await defaultResponse).json()).data;
  expect(original.chart.points.length).toBe(6);
  const fromDay = '2026-04-01';
  const toDay = '2026-04-06';
  const shortenedResponse = reportResponse(page, 'turnover', 'posted', { fromDay, toDay });
  await setReportRange(page, fromDay, toDay);
  const response = await shortenedResponse;
  expect(response.status()).toBe(200);
  const shortened = (await response.json()).data;
  // P9 §0.7 / P18 §0.11.6：不足 2 个完整月用紧凑状态，不画空坐标轴、不补 0。
  expect(shortened.chart.points).toHaveLength(1);
  expect(shortened.chart.emptyReason).toBe('insufficient-points');
  await expect(page.getByTestId('report-turnover-compact')).toBeVisible();
  await expect(page.getByTestId('report-turnover-compact')).toContainText('不足 2 个完整月');
  await expect(page.getByTestId('chart')).toHaveCount(0);
  await expect(page.getByTestId('report-kpi-cards').locator('[data-kpi-value]')).toHaveCount(4);
  await expect(page.getByTestId('report-visualization')).toHaveAttribute('data-view-token', shortened.viewToken);
  const rows = page.getByTestId('report-turnover-list').locator('tbody tr[data-row-key]:has(td[data-export-field])');
  await expect(rows).toHaveCount(shortened.items.length);
});

test('B7a-2 charts and cards fit 1440/1280 and resize the same ECharts instance', async ({ page }) => {
  await mkdir('.local/evidence/p18-visual', { recursive: true });
  for (const report of chartReports) {
    await page.setViewportSize({ width: 1440, height: 960 });
    const data = await openChart(page, report);
    if (report.kind === 'aging') {
      await expect(page.getByTestId('report-aging-five')).toBeVisible();
      await expect(page.getByTestId('report-aging-legend-age0To30Grams')).toContainText('0–30 天 3.0000 吨');
      await expect(page.getByTestId('report-aging-legend-unagedGrams')).toContainText('不可归龄 0.0000 吨');
      await expect(page.getByTestId('chart')).toHaveCount(0);
      await expect(page.getByTestId('report-kpi-cards').locator('strong')).toHaveCount(4);
      for (const width of [1440, 1280]) {
        await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
        await expect(page.getByTestId('report-aging-five')).toBeVisible();
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
        await page.screenshot({
          path: `.local/evidence/p18-visual/aging-compact-${width}.png`,
          fullPage: false,
          animations: 'disabled',
        });
      }
      await page
        .getByTestId('report-kpi-cards')
        .locator('[tabindex="0"]')
        .first()
        .hover();
      await expect(page.getByRole('tooltip')).toContainText('来源');
      continue;
    }
    const graph = page.getByTestId('chart').getByRole('img');
    const instanceId = await graph.getAttribute('_echarts_instance_');
    expect(instanceId).toBeTruthy();
    if (report.kind === 'stock-summary') {
      const reconciliation = data.summary.reconciliation ?? data.report.reconciliation;
      const expected = [
        gramsText(reconciliation.openingGrams),
        gramsText(reconciliation.inboundGrams),
        gramsText(reconciliation.outboundGrams),
        gramsText(reconciliation.adjustmentGrams),
        gramsText(reconciliation.closingGrams),
      ];
      await expect(page.getByTestId('report-kpi-cards').locator('[data-kpi-value]')).toHaveText(expected);
    }
    for (const width of [1440, 1280]) {
      await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
      await expect(graph).toHaveAttribute('_echarts_instance_', instanceId!);
      await expect(page.getByTestId('chart')).toHaveCSS('height', '320px');
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
      await page.screenshot({
        path: `.local/evidence/p18-visual/${report.kind}-${width}.png`,
        fullPage: false,
        animations: 'disabled',
      });
    }
    await page
      .getByTestId('report-kpi-cards')
      .locator('[tabindex="0"]')
      .first()
      .hover();
    await expect(page.getByRole('tooltip')).toContainText('来源');
  }
});

test('B7a-2 turnover with only one non-empty point uses compact state instead of a near-empty chart', async ({
  page,
}) => {
  const pending = reportResponse(page, 'turnover');
  await page.goto(
    '/reports/turnover?scope=inventory&basis=posted&fromDay=2026-02-02&toDay=2026-03-31&product=B3C-FIFO',
  );
  const data = (await (await pending).json()).data;
  expect(data.chart.points.length).toBeGreaterThanOrEqual(2);
  expect(data.chart.points.filter((point: { turnoverDays: string | null }) => point.turnoverDays !== null)).toHaveLength(
    1,
  );
  await expect(page.getByTestId('report-turnover-compact')).toBeVisible();
  await expect(page.getByTestId('chart')).toHaveCount(0);
  await expect(page.getByTestId('report-kpi-cards').locator('[data-kpi-value]')).toHaveCount(4);
});
