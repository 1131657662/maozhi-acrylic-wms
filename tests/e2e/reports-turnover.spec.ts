import { mkdir } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { tonnes } from '@wms/contracts';
import { test } from './list-test';
import { fullyVisibleRows, padReportRows } from './report-helpers';
import { seedChartEvidence } from './report-chart-helpers';

const multiMonth = 'scope=inventory&fromDay=2026-02-02&toDay=2026-03-31&product=B3C-FIFO';
const singleMonth = 'scope=inventory&fromDay=2026-04-01&toDay=2026-04-06&product=B3C-DAY';
const noOutbound = 'scope=inventory&fromDay=2026-04-01&toDay=2026-04-06&product=B3C-NOOUT';
const rows = (page: Page) =>
  page.getByTestId('report-turnover-list').locator('tbody tr[data-row-key]:has(td[data-export-field])');

test.beforeAll(seedChartEvidence);

function expectedKpi(
  data: { summary: { kpis: { key: string; value: number | null; unit: string }[] } },
  key: string,
) {
  const kpi = data.summary.kpis.find((item) => item.key === key);
  if (kpi?.value === null || kpi?.value === undefined) return '—';
  if (kpi.unit === 'grams') return tonnes(kpi.value);
  // P20-27/N12：周转次数 KPI 4 位小数，与表格/导出一致。
  if (kpi.unit === 'times') return kpi.value.toFixed(4);
  if (kpi.unit === 'days') return kpi.value.toFixed(1);
  return kpi.value.toLocaleString('zh-CN');
}

function categoryOf(row: {
  netOutboundGrams: number | null;
  averageInventory: string | null;
  turns: string | null;
  turnoverDays: string | null;
}) {
  const average = row.averageInventory === null ? null : Number(row.averageInventory);
  if (row.netOutboundGrams === 0 && average !== null && average > 0) return 'noOutbound';
  if (row.turns !== null && row.turnoverDays !== null) return 'calculable';
  return 'empty';
}

test('P18-3 周转率：4 个整体指标（null+原因保留）、分类计数 chips、趋势默认折叠、表列与 1440/1280 无横滚', async ({
  page,
}) => {
  await mkdir('.local/evidence/p18-visual', { recursive: true });
  const pending = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/web/reports/turnover') && response.status() === 200,
  );
  await page.goto('/reports/turnover?' + multiMonth);
  const response = await pending;
  const data = (await response.json()).data;
  const requested = new URL(response.url()).searchParams;
  expect(requested.get('sortBy')).toBe('risk');
  expect(requested.get('direction')).toBe('desc');
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  await expect(rows(page)).toHaveCount(data.items.length);
  expect(data.chart.points.length).toBeGreaterThanOrEqual(2);
  expect(data.chart.points.filter((point: { turnoverDays: string | null }) => point.turnoverDays !== null)).toHaveLength(1);

  const cards = page.getByTestId('report-kpi-cards').locator('[data-kpi-key]');
  await expect(cards).toHaveCount(4);
  for (const key of ['turns', 'turnoverDays', 'netOutboundGrams', 'averageInventoryGrams'])
    await expect(page.locator(`[data-kpi-key="${key}"] [data-kpi-value]`)).toHaveText(expectedKpi(data, key));

  await expect(page.getByTestId('report-visualization')).toHaveAttribute('data-view-token', data.viewToken);
  // P20 R07：≥2 个月点但仅 1 个可计算点归 unverifiable（数据不足），不画近空坐标轴、不套用「完整月不足」。
  await expect(page.getByTestId('report-turnover-compact')).toBeVisible();
  await expect(page.getByTestId('report-turnover-compact')).toContainText(
    '可计算周转天数的月份不足 2 个（数据不足），不绘制趋势',
  );
  await expect(page.getByTestId('report-turnover-compact')).not.toContainText('不足 2 个完整月');
  await expect(page.getByTestId('report-turnover-compact-reasons')).toBeVisible();
  await expect(page.getByTestId('chart')).toHaveCount(0);
  await expect(page.getByTestId('report-turnover-check')).toContainText('本期含调整');
  await expect(page.getByTestId('report-related')).toBeVisible();

  // 分类计数来自服务端 summary.categories，合计 = 行总数。
  const categories = data.summary.categories;
  const total = categories.noOutbound + categories.calculable + categories.empty;
  await expect(page.getByText(`全部 ${total}`, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(`无出库 ${categories.noOutbound}`, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(`可计算 ${categories.calculable}`, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(`次数为空 ${categories.empty}`, { exact: true }).first()).toBeVisible();

  const shell = page.getByTestId('report-turnover-table-shell');
  for (const [key, label] of [
    ['warehouseName', '仓库'],
    ['productName', '商品名称'],
    ['netOutboundGrams', '净出库（吨）'],
    ['averageInventory', '平均库存（吨）'],
    ['turns', '周转次数'],
    ['turnoverDays', '周转天数'],
    ['status', '状态'],
    ['statusNote', '说明'],
    ['checkState', '完整性'],
  ])
    await expect(shell.locator(`thead th[data-column-key="${key}"]`)).toContainText(label);
  await expect(rows(page).first()).toContainText('正常');
  await expect(rows(page).first().locator('td[data-export-field="productName"] .report-cell-secondary')).not.toHaveText('');
  await expect(page.getByTestId('resize-productName')).toBeVisible();
  await expect(page.getByTestId('report-table-reconciliation')).toBeVisible();

  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({
      path: `.local/evidence/p18-visual/reports-turnover-${width}.png`,
      fullPage: false,
      animations: 'disabled',
    });
  }
});

test('P18-3 周转率：单月为紧凑状态，无出库保留未知天数与原因/说明', async ({ page }) => {
  const pending = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/web/reports/turnover') && response.status() === 200,
  );
  await page.goto('/reports/turnover?' + singleMonth);
  const data = (await (await pending).json()).data;
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  expect(data.chart.points).toHaveLength(1);
  expect(data.chart.emptyReason).toBe('insufficient-points');
  await expect(page.getByTestId('report-turnover-compact')).toBeVisible();
  await expect(page.getByTestId('report-turnover-compact')).toContainText('不足 2 个完整月');
  await expect(page.getByTestId('chart')).toHaveCount(0);
  await expect(page.getByTestId('report-kpi-cards').locator('[data-kpi-key]')).toHaveCount(4);

  const noOutboundPending = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/reports/turnover') &&
      new URL(response.url()).searchParams.get('product') === 'B3C-NOOUT',
  );
  await page.goto('/reports/turnover?' + noOutbound);
  const noOutboundData = (await (await noOutboundPending).json()).data;
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  await expect(page.locator('[data-kpi-key="turnoverDays"] [data-kpi-value]')).toHaveText('—');
  await expect(page.locator('[data-kpi-key="turnoverDays"]')).toContainText('查看原因');
  await expect(page.locator('[data-kpi-key="turns"] [data-kpi-value]')).toHaveText(
    expectedKpi(noOutboundData, 'turns'),
  );
  await expect(rows(page).first()).toContainText('无出库');
  await expect(rows(page).first()).toContainText('无出库，天数无法估计');
  expect(noOutboundData.totals).toBeTruthy();
});

test('P18-3 周转率：无数据不画假趋势，KPI 保留未知而不是 0，紧凑说明可见', async ({ page }) => {
  const pending = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/web/reports/turnover') && response.status() === 200,
  );
  await page.goto('/reports/turnover?scope=inventory&fromDay=2026-03-01&toDay=2026-04-06&product=NO-SUCH-TURNOVER');
  const data = (await (await pending).json()).data;
  expect(data.chart.empty).toBe(true);
  expect(data.chart.emptyReason).toBe('no-data');
  await expect(page.getByTestId('report-turnover-compact')).toBeVisible();
  await expect(page.getByTestId('report-turnover-compact')).toContainText('当前筛选范围没有可绘制数据');
  await expect(page.getByTestId('chart')).toHaveCount(0);
  await expect(page.getByTestId('report-kpi-cards').locator('[data-kpi-value]')).toHaveText(
    Array(4).fill('—'),
  );
});

test('P9-3 周转率：≥2 个非空点时展开趋势绘制折线（ready + canvas）', async ({ page }) => {
  await page.route('**/web/reports/turnover?**', async (route) => {
    const response = await route.fetch();
    const payload = await response.json();
    payload.data.chart.empty = false;
    payload.data.chart.emptyReason = null;
    payload.data.chart.points = payload.data.chart.points.map(
      (point: Record<string, unknown>, index: number) =>
        index < 2
          ? {
              ...point,
              turnoverDays: '14.3',
              netOutboundGrams: 4_000_000,
              dailyClosingGramsSum: 20_000_000,
            }
          : point,
    );
    await route.fulfill({ response, json: payload });
  });
  await page.goto('/reports/turnover?' + multiMonth);
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  // 趋势默认折叠；可绘制时才出现展开按钮。
  await expect(page.getByTestId('chart')).toHaveCount(0);
  await page.getByRole('button', { name: '展开趋势' }).click();
  await expect(page.getByTestId('chart')).toHaveAttribute('data-state', 'ready');
  await expect(page.getByTestId('chart').locator('canvas')).toBeVisible();
  await expect(page.getByTestId('report-turnover-compact')).toHaveCount(0);
});

test('P18-3 周转率：分类默认顺序无出库→可计算→次数为空，chips 走服务端过滤', async ({ page }) => {
  const query = 'scope=inventory&fromDay=2026-02-02&toDay=2026-04-06&pageSize=20';
  const pending = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/web/reports/turnover') && response.status() === 200,
  );
  await page.goto('/reports/turnover?' + query);
  const data = (await (await pending).json()).data;
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  const categories = data.summary.categories;
  expect(categories.noOutbound + categories.calculable + categories.empty).toBe(data.total);
  const rank = { noOutbound: 0, calculable: 1, empty: 2 } as const;
  const ranks = data.items.map((row: Record<string, unknown>) =>
    rank[categoryOf(row)],
  );
  expect([...ranks].sort((a: number, b: number) => a - b)).toEqual(ranks);
  const firstNoOutbound = data.items.filter((row: Record<string, unknown>) => categoryOf(row) === 'noOutbound');
  for (let i = 1; i < firstNoOutbound.length; i += 1)
    expect(Number(firstNoOutbound[i - 1].averageInventory)).toBeGreaterThanOrEqual(
      Number(firstNoOutbound[i].averageInventory),
    );
  const calculables = data.items.filter((row: Record<string, unknown>) => categoryOf(row) === 'calculable');
  for (let i = 1; i < calculables.length; i += 1)
    expect(Number(calculables[i - 1].turnoverDays)).toBeGreaterThanOrEqual(Number(calculables[i].turnoverDays));

  for (const [label, value] of [
    ['无出库', 'noOutbound'],
    ['可计算', 'calculable'],
    ['次数为空', 'empty'],
  ] as const) {
    const count = categories[value];
    if (count === 0) continue;
    const filtered = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/web/reports/turnover') &&
        new URL(response.url()).searchParams.get('category') === value,
    );
    await page.getByText(`${label} ${count}`, { exact: true }).first().click();
    const result = (await (await filtered).json()).data;
    expect(result.summary.categories).toEqual(categories);
    expect(result.total).toBe(count);
    for (const row of result.items) expect(categoryOf(row)).toBe(value);
    await expect(page).toHaveURL(new RegExp(`category=${value}`));
  }
});

test('P18-3 周转率：分类计数 61/16/49 与原因说明由服务端驱动展示', async ({ page }) => {
  const multi = 'scope=inventory&fromDay=2026-02-02&toDay=2026-04-06';
  await page.route('**/web/reports/turnover?**', async (route) => {
    const response = await route.fetch();
    const payload = await response.json();
    payload.data.summary.categories = {
      noOutbound: 16,
      calculable: 61,
      empty: 49,
      emptyNotApplicable: 6,
      emptyUnverifiable: 43,
    };
    const kpi = (key: string) =>
      payload.data.summary.kpis.find((item: { key: string }) => item.key === key);
    Object.assign(kpi('turns'), {
      value: null,
      reason: '净出库或平均库存证据不足，周转次数不适用',
    });
    Object.assign(kpi('turnoverDays'), {
      value: null,
      reason: '净出库或平均库存证据不足，周转天数不适用',
    });
    await route.fulfill({ response, json: payload });
  });
  await page.goto('/reports/turnover?' + multi);
  await expect(page.getByText('全部 126', { exact: true }).first()).toBeVisible({ timeout: 20000 });
  await expect(page.getByText('无出库 16', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('可计算 61', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('次数为空 49', { exact: true }).first()).toBeVisible();
  const band = page.getByTestId('report-kpi-cards');
  await expect(band).toContainText('61 行可算天数、16 行无出库、49 行次数为空');
  await expect(band).toContainText('不适用 6 行、不可验证 43 行');
  await expect(band).toContainText('整体周转不可验证');
});

test('P18-3 周转率首屏容量：1440 ≥7 行、1280 ≥4 行且无横滚', async ({ page }) => {
  test.setTimeout(90000);
  await mkdir('.local/evidence/p18-visual', { recursive: true });
  const query = 'scope=inventory&fromDay=2026-02-02&toDay=2026-04-06';
  await padReportRows(page, '**/web/reports/turnover?**', 20);
  await page.goto('/reports/turnover?' + query);
  await expect(rows(page)).toHaveCount(20, { timeout: 20000 });
  const measured: Record<string, number>[] = [];
  for (const [width, height, minimum] of [
    [1440, 960, 7],
    [1280, 800, 4],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    const first = await rows(page).first().boundingBox();
    const visible = await fullyVisibleRows(page, 'turnover', height);
    measured.push({ width, firstTop: Math.round(first!.y), visible });
    expect(visible).toBeGreaterThanOrEqual(minimum);
    await page.screenshot({
      path: `.local/evidence/p18-visual/reports-turnover-layout-${width}.png`,
      fullPage: false,
      animations: 'disabled',
    });
  }
  console.log('P18_TURNOVER_LAYOUT', JSON.stringify(measured));
});
