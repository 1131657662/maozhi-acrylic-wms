import { mkdir } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { tonnes } from '@wms/contracts';
import { test } from './list-test';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { fullyVisibleRows, padReportRows } from './report-helpers';

const summaryQuery = 'source=erp-product&fromDay=2026-01-01&toDay=2026-03-31&product=RPT-P';
const rows = (page: Page) =>
  page.getByTestId('report-stock-summary-list').locator('tbody tr[data-row-key]:has(td[data-export-field])');
const gramsText = (value: number | null | undefined) =>
  value === null || value === undefined ? '—' : tonnes(value);
const hasMovement = (row: Record<string, number | null>) =>
  ['inboundPackages', 'inboundGrams', 'outboundPackages', 'outboundGrams', 'adjustmentPackages', 'adjustmentGrams', 'otherMovementPackages', 'otherMovementGrams'].some(
    (key) => Math.abs(Number(row[key] ?? 0)) > 0,
  );

test('P18-3 收发存汇总：5 个指标、期初/调整/期末表列、有变动计数 chips、趋势默认折叠且月份对齐、1440/1280 无横滚', async ({
  page,
}) => {
  test.setTimeout(90000);
  await mkdir('.local/evidence/p18-visual', { recursive: true });
  const pending = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/reports/stock-summary') && response.status() === 200,
  );
  await page.goto('/reports/stock-summary?' + summaryQuery);
  const response = await pending;
  const data = (await response.json()).data;
  const requested = new URL(response.url()).searchParams;
  // P18：Web 显式传有变动优先排序、trendMonths=12 与 activity 默认值。
  expect(requested.get('sortBy')).toBe('activity');
  expect(requested.get('direction')).toBe('desc');
  expect(requested.get('activity')).toBe('all');
  expect(requested.get('trendMonths')).toBe('12');
  expect(data.summary.movementCounts).toBeTruthy();
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  await expect(rows(page)).toHaveCount(data.items.length);
  expect(data.items.length).toBeGreaterThanOrEqual(5);

  // 5 个指标：期初/入库/出库/调整/期末；不再出现净入库重复表达。
  const cards = page.getByTestId('report-kpi-cards').locator('[data-kpi-key]');
  await expect(cards).toHaveCount(5);
  await expect(page.locator('[data-kpi-key="netGrams"]')).toHaveCount(0);
  const reconciliation = data.summary.reconciliation ?? data.report.reconciliation;
  const kpi = (key: string) =>
    data.summary.kpis.find((item: { key: string }) => item.key === key)?.value;
  const expected: Record<string, string> = {
    openingGrams: gramsText(reconciliation.openingGrams),
    inboundGrams: gramsText(reconciliation.inboundGrams ?? kpi('inboundGrams')),
    outboundGrams: gramsText(reconciliation.outboundGrams ?? kpi('outboundGrams')),
    adjustmentGrams: gramsText(reconciliation.adjustmentGrams),
    closingGrams: gramsText(reconciliation.closingGrams),
  };
  for (const [key, value] of Object.entries(expected))
    await expect(page.locator(`[data-kpi-key="${key}"] [data-kpi-value]`)).toHaveText(value);
  // 独立审查 06：汇总重量主值标题明确吨单位，aria 与视觉标签/数值一致。
  for (const [key, label] of [
    ['openingGrams', '期初（吨）'],
    ['inboundGrams', '入库（吨）'],
    ['outboundGrams', '出库（吨）'],
    ['adjustmentGrams', '调整（吨）'],
    ['closingGrams', '期末（吨）'],
  ])
    await expect(page.locator(`[data-kpi-key="${key}"]`)).toContainText(label);
  await expect(page.locator('[data-kpi-key="inboundGrams"] a')).toHaveAttribute(
    'aria-label',
    new RegExp(`入库（吨） ${gramsText(reconciliation.inboundGrams ?? kpi('inboundGrams'))} 吨`),
  );
  if (reconciliation.differenceGrams !== null)
    await expect(page.locator('[data-kpi-key="closingGrams"]')).toContainText(
      `差额 ${gramsText(reconciliation.differenceGrams)} 吨`,
    );
  await expect(page.getByTestId('report-visualization')).toHaveAttribute('data-view-token', data.viewToken);

  // 有变动/无变动计数取服务端 summary.movementCounts（不受分页影响）。
  const counts = data.summary.movementCounts;
  for (const label of [
    `全部 ${counts.total.toLocaleString('zh-CN')}`,
    `本期有变动 ${counts.moved.toLocaleString('zh-CN')}`,
    `无变动 ${counts.unmoved.toLocaleString('zh-CN')}`,
  ])
    await expect(page.getByText(label, { exact: true }).first()).toBeVisible();

  // 趋势默认完全折叠；展开后 12 个完整月与表格本期对齐。
  await expect(page.getByTestId('chart')).toHaveCount(0);
  await expect(page.getByTestId('report-trend-panel')).toHaveCount(0);
  await page.getByRole('button', { name: '展开趋势' }).click();
  await expect(page.getByTestId('chart')).toHaveAttribute('data-state', 'ready');
  const points = data.chart.points;
  expect(points).toHaveLength(12);
  expect(points[points.length - 1].month).toBe('2026-03');
  expect(points[0].month).toBe('2025-04');
  await expect(page.getByTestId('report-trend-title')).toHaveText('近 12 个月收发趋势');
  await expect(page.getByTestId('report-trend-range')).toContainText(
    `${points[0].month} 至 ${points[points.length - 1].month}`,
  );
  await expect(page.getByTestId('report-trend-range')).toContainText('与表格本期 2026-01 至 2026-03 对齐');
  // P18-A6：趋势期间合计在面板内单独可见，不与本期 KPI 混用。
  const trendTotals = page.getByTestId('report-trend-totals');
  await expect(trendTotals).toBeVisible();
  await expect(trendTotals).toContainText(`趋势期间合计：入库 ${tonnes(data.chart.totals.inboundGrams)} 吨`);
  await expect(trendTotals).toContainText(`出库 ${tonnes(data.chart.totals.outboundGrams)} 吨`);
  await expect(trendTotals).toContainText(`净入库 ${tonnes(data.chart.totals.netGrams)} 吨`);
  const img = page.getByTestId('chart').getByRole('img');
  await expect(img).toHaveAttribute('aria-label', new RegExp(points[0].month));
  await expect(img).toHaveAttribute('aria-label', new RegExp(points[points.length - 1].month));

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
  // 商品列同时显示名称 + 规格（服务端 productModel；缺失显示「规格未记录」）。
  const productCell = rows(page).first().locator('td[data-export-field="productName"]');
  await expect(productCell.locator('.report-cell-secondary')).not.toHaveText('');
  await expect(page.getByTestId('resize-period')).toBeVisible();
  await expect(page.getByTestId('report-table-reconciliation')).toBeVisible();
  await expect(page.getByTestId('report-related')).toBeVisible();
  // 只有一个导出入口（页头）。
  await expect(page.getByRole('button', { name: '导出', exact: true })).toHaveCount(1);

  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({
      path: `.local/evidence/p18-visual/reports-summary-${width}.png`,
      fullPage: false,
      animations: 'disabled',
    });
  }
});

test('P18-3 收发存汇总：默认上一个完整月、单月隐藏期间列、趋势仍为 12 个完整月', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-04-07T04:00:00Z'));
  const pending = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/reports/stock-summary') && response.status() === 200,
  );
  await page.goto('/reports/stock-summary?product=RPT-P');
  const response = await pending;
  const data = (await response.json()).data;
  const requested = new URL(response.url()).searchParams;
  expect(requested.get('fromDay')).toBe('2026-03-01');
  expect(requested.get('toDay')).toBe('2026-03-31');
  expect(data.report.fromDay).toBe('2026-03-01');
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  const shell = page.getByTestId('report-stock-summary-table-shell');
  await expect(shell.locator('thead th[data-column-key="period"]')).toHaveCount(0);
  // 趋势窗口与本期对齐：2025-04..2026-03。
  await expect(page.getByRole('button', { name: '展开趋势' })).toBeVisible();
  await page.getByRole('button', { name: '展开趋势' }).click();
  const points = data.chart.points;
  expect(points).toHaveLength(12);
  expect(points[points.length - 1].month).toBe('2026-03');
  await expect(page.getByTestId('report-trend-range')).toContainText('与表格本期 2026-03 对齐');
});

test('P18-3 收发存汇总：本期有变动/无变动 chips 走服务端过滤，计数保持全量', async ({ page }) => {
  const pending = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/reports/stock-summary') && response.status() === 200,
  );
  await page.goto('/reports/stock-summary?' + summaryQuery);
  const data = (await (await pending).json()).data;
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  const counts = data.summary.movementCounts;
  if (counts.moved > 0) {
    const movedPending = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/web/reports/stock-summary') &&
        new URL(response.url()).searchParams.get('activity') === 'moved',
    );
    await page.getByText(`本期有变动 ${counts.moved.toLocaleString('zh-CN')}`, { exact: true }).first().click();
    const moved = (await (await movedPending).json()).data;
    expect(moved.summary.movementCounts).toEqual(counts);
    expect(moved.total).toBe(counts.moved);
    for (const item of moved.items) expect(hasMovement(item)).toBeTruthy();
    await expect(page).toHaveURL(/activity=moved/);
  }
  if (counts.unmoved > 0) {
    const unmovedPending = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/web/reports/stock-summary') &&
        new URL(response.url()).searchParams.get('activity') === 'unmoved',
    );
    await page.getByText(`无变动 ${counts.unmoved.toLocaleString('zh-CN')}`, { exact: true }).first().click();
    const unmoved = (await (await unmovedPending).json()).data;
    expect(unmoved.summary.movementCounts).toEqual(counts);
    expect(unmoved.total).toBe(counts.unmoved);
    for (const item of unmoved.items) expect(hasMovement(item)).toBeFalsy();
  }
});

test('P18-3 收发存汇总：提示条展示期初不足并可打开原因，null 保持 —', async ({ page }) => {
  await page.route('**/web/reports/stock-summary?**', async (route) => {
    const response = await route.fetch();
    const payload = await response.json();
    const reconciliation = payload.data.summary.reconciliation;
    Object.assign(reconciliation, {
      openingGrams: null,
      openingPackages: null,
      closingGrams: null,
      closingPackages: null,
      differenceGrams: null,
      differencePackages: null,
      checkState: '不可验证',
      reasons: ['测试原因：期初余额缺失'],
    });
    payload.data.report.reconciliation = reconciliation;
    await route.fulfill({ response, json: payload });
  });
  await page.goto('/reports/stock-summary?' + summaryQuery);
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  await expect(page.getByText('期初证据不足', { exact: true })).toBeVisible();
  await expect(page.getByText('期末及对账差额无法验证，不补 0', { exact: true })).toBeVisible();
  await expect(page.locator('[data-kpi-key="closingGrams"] [data-kpi-value]')).toHaveText('—');
  await page.getByTestId('report-chart-slot').getByRole('link', { name: '查看原因' }).click();
  const reconciliation = page.getByTestId('report-reconciliation');
  await expect(reconciliation.locator('details').first()).toHaveAttribute('open', '');
  await expect(reconciliation).toContainText('测试原因：期初余额缺失');
});

test('P18-3 收发存汇总：对账默认折叠，hash 展开', async ({ page }) => {
  await page.goto('/reports/stock-summary?' + summaryQuery);
  const reconciliation = page.getByTestId('report-reconciliation');
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  await expect(reconciliation.locator('details').first()).not.toHaveAttribute('open', '');
  await expect(reconciliation).toContainText('展开对账明细');
  await reconciliation.locator('summary').click();
  await expect(reconciliation.locator('details').first()).toHaveAttribute('open', '');
  await expect(reconciliation.locator('table')).toBeVisible();

  await page.goto('/reports/stock-summary?' + summaryQuery + '#report-reconciliation');
  await expect(reconciliation.locator('details').first()).toHaveAttribute('open', '');
  await expect(reconciliation.locator('table')).toBeVisible();
});

test('P18-3 收发存汇总：groupBy 商品/仓库/货主三口径写 URL，切换分组保留期间与筛选', async ({ page }) => {
  await page.goto('/reports/stock-summary?' + summaryQuery + '&basis=posted');
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  const shell = page.getByTestId('report-stock-summary-table-shell');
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
    if (groupBy === 'owner') {
      // P18-7：货主分组只保留一列货主（无重复 dataIndex/key/表头）。
      const keys = await shell
        .locator('thead th[data-column-key]')
        .evaluateAll((headers) => headers.map((header) => header.getAttribute('data-column-key')));
      expect(keys.filter((key) => key === 'ownerName')).toHaveLength(1);
      expect(new Set(keys).size).toBe(keys.length);
      await expect(shell.locator('thead th[data-column-key="ownerName"]')).toHaveCount(1);
      await expect(shell.locator('thead th[data-column-key="ownerName"]')).toContainText('货主');
      await expect(rows(page).first().locator('td[data-export-field="ownerName"]')).toHaveCount(1);
      await expect(rows(page).first().locator('td[data-export-field="ownerName"]')).toContainText(/\S/);
    }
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

test('P18-3 收发存汇总首屏容量：1440 ≥7 行、1280 ≥4 行且页面无横滚', async ({ page }) => {
  test.setTimeout(90000);
  await mkdir('.local/evidence/p18-visual', { recursive: true });
  await padReportRows(page, '**/web/reports/stock-summary?**', 20);
  await page.goto('/reports/stock-summary?' + summaryQuery);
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
    const visible = await fullyVisibleRows(page, 'stock-summary', height);
    measured.push({ width, firstTop: Math.round(first!.y), visible });
    expect(visible).toBeGreaterThanOrEqual(minimum);
    await page.screenshot({
      path: `.local/evidence/p18-visual/reports-summary-layout-${width}.png`,
      fullPage: false,
      animations: 'disabled',
    });
  }
  console.log('P18_SUMMARY_LAYOUT', JSON.stringify(measured));
});
