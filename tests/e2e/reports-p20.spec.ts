import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { seedChartEvidence } from './report-chart-helpers';

/**
 * P20 Wave 2 T5 报表新行为真实浏览器覆盖（F-05）：
 * R01 月份直入、R05 旧流水 URL/相关链接两类提示、R06 汇总旧 URL、
 * N11 表头排序×差异方向分离、N13 固定数据时点清除、R07/R09 原因入口。
 * 既有 reports-*.spec.ts 覆盖保留；本文件只补 P20 新增交互。
 */
test.beforeAll(seedChartEvidence);

const summaryQuery = 'source=erp-product&fromDay=2026-01-01&toDay=2026-03-31&product=RPT-P';
const detailsRows = (page: Page) =>
  page.getByTestId('report-details-list').locator('tbody tr[data-row-key]:has(td[data-export-field])');
const agingRows = (page: Page) =>
  page.getByTestId('report-aging-list').locator('tbody tr[data-row-key]:has(td[data-export-field])');
const journalRows = (page: Page) =>
  page.getByTestId('stock-journal-list').locator('tbody tr[data-row-key]:has(td[data-export-field])');

function searchOf(url: string): URLSearchParams {
  return new URL(url, 'http://localhost').searchParams;
}

test('P20 R01 点击趋势月份直接进入该月，不与表格本期求交', async ({ page }) => {
  const pending = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/reports/stock-summary') && response.status() === 200,
  );
  await page.goto('/reports/stock-summary?' + summaryQuery);
  await pending;
  await page.getByRole('button', { name: '展开趋势' }).click();
  const links = page.getByTestId('report-trend-drilldowns');
  await expect(links).toBeVisible();
  const link = links.getByRole('link', { name: /2025-12/ });
  await expect(link).toBeVisible();
  // 表格本期是 2026-01 至 2026-03；点击 2025-12 应直接进入完整 2025-12，不被本期求交。
  const detailResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname.endsWith('/web/reports/details') &&
      response.status() === 200 &&
      url.searchParams.get('fromDay') === '2025-12-01' &&
      url.searchParams.get('toDay') === '2025-12-31'
    );
  });
  await link.click();
  await detailResponse;
  await expect(page).toHaveURL(/\/reports\/details\?/);
  const current = new URL(page.url());
  expect(current.pathname).toBe('/reports/details');
  expect(current.searchParams.get('fromDay')).toBe('2025-12-01');
  expect(current.searchParams.get('toDay')).toBe('2025-12-31');
  await expect(page.getByRole('heading', { name: '出入库明细', exact: true })).toBeVisible();
});

test('P20 R05 旧流水 URL types=reversal 提示并规范化，不发送 reversal；mix 保留 correction', async ({ page }) => {
  const journalRequest = page.waitForRequest((request) =>
    new URL(request.url()).pathname.endsWith('/web/stock/journal'),
  );
  const journalResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/stock/journal') && response.status() === 200,
  );
  await page.goto('/reports/stock-ledger?fromDay=2026-01-01&toDay=2026-03-31&product=RPT-P&types=reversal');
  const request = await journalRequest;
  const response = await journalResponse;
  expect(response.status()).toBe(200);
  expect(searchOf(request.url()).get('types')).toBeNull();
  await expect(page.getByTestId('report-notice-ledger-reversal-unsupported')).toContainText(
    '库存流水暂不支持按撤销筛选',
  );
  await expect.poll(() => searchOf(page.url()).get('types')).toBeNull();
  await expect(journalRows(page).first()).toBeVisible({ timeout: 20000 });
  // 默认/无可精确映射类型时，流水→明细链接被抑制并显示类型范围提示。
  await expect(page.locator('[data-related-kind="report-details"]')).toHaveCount(0);
  await expect(page.getByTestId('report-related-notice-details-scope-unsupported')).toContainText(
    '流水的当前类型范围无法在出入库明细中精确筛选',
  );

  // 旧 URL 混合 reversal+correction：规范化后保留 correction，仍不发送 reversal。
  const mixedRequest = page.waitForRequest((request) =>
    new URL(request.url()).pathname.endsWith('/web/stock/journal'),
  );
  const mixedResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/stock/journal') && response.status() === 200,
  );
  await page.goto(
    '/reports/stock-ledger?fromDay=2026-01-01&toDay=2026-03-31&product=RPT-P&types=reversal,correction',
  );
  const mixed = await mixedRequest;
  await mixedResponse;
  expect(searchOf(mixed.url()).get('types')).toBe('correction');
  await expect(page.getByTestId('report-notice-ledger-reversal-unsupported')).toBeVisible();
  await expect.poll(() => searchOf(page.url()).get('types')).toBe('correction');
});

test('P20 R05 明细保留撤销/更正；相关分析缺链按两类提示且不误显示目标链接', async ({ page }) => {
  // 仅 reversal：明细自身查询保留；明细→流水链接被抑制，提示撤销不支持。
  let pending = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/reports/details') && response.status() === 200,
  );
  await page.goto('/reports/details?fromDay=2026-01-01&toDay=2026-03-31&product=RPT-P&types=reversal');
  await pending;
  await expect(detailsRows(page).first()).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId('report-related-notice-journal-reversal-unsupported')).toContainText(
    '库存流水暂不支持按撤销筛选',
  );
  await expect(page.locator('[data-related-kind="stock-journal"]')).toHaveCount(0);
  await expect(page.locator('[data-related-kind="report-stock-summary"]')).toBeVisible();
  await expect.poll(() => searchOf(page.url()).get('types')).toBe('reversal');

  // 仅方向：t29 range-exact 无法精确映射（明细方向含关联更正），提示方向/类型组合不可同范围。
  pending = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/reports/details') && response.status() === 200,
  );
  await page.goto('/reports/details?fromDay=2026-01-01&toDay=2026-03-31&product=RPT-P&movement=inbound');
  await pending;
  await expect(page.getByTestId('report-related-notice-journal-scope-unsupported')).toContainText(
    '当前方向/类型组合无法在库存流水中按相同范围筛选',
  );
  await expect(page.locator('[data-related-kind="stock-journal"]')).toHaveCount(0);
  await expect(page.getByTestId('report-related-notice-journal-reversal-unsupported')).toHaveCount(0);

  // correction 正向：明细保留 correction 查询与相关链接，服务端精确映射 params.types=correction。
  pending = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/reports/details') && response.status() === 200,
  );
  await page.goto('/reports/details?fromDay=2026-01-01&toDay=2026-03-31&product=RPT-P&types=correction');
  await pending;
  const related = page.locator('[data-related-kind="stock-journal"]');
  await expect(related).toBeVisible();
  const href = searchOf((await related.getAttribute('href')) ?? '');
  expect(href.get('types')).toBe('correction');
  await expect(page.getByTestId('report-related-notice-journal-reversal-unsupported')).toHaveCount(0);
  await expect(page.getByTestId('report-related-notice-journal-scope-unsupported')).toHaveCount(0);
});

test('P20 R06 汇总旧 URL 方向/类型条件提示并规范化，筛选与相关链接不再携带', async ({ page }) => {
  const pending = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/reports/stock-summary') && response.status() === 200,
  );
  await page.goto(
    '/reports/stock-summary?source=erp-product&fromDay=2026-01-01&toDay=2026-03-31&product=RPT-P&movement=inbound&movements=outbound&types=correction',
  );
  const response = await pending;
  const requested = searchOf(response.url());
  expect(requested.get('movement')).toBeNull();
  expect(requested.get('movements')).toBeNull();
  expect(requested.get('types')).toBeNull();
  await expect(page.getByTestId('report-notice-summary-legacy')).toContainText(
    '收发存汇总不支持按方向/类型筛选，已忽略该条件',
  );
  await expect.poll(() => {
    const query = searchOf(page.url());
    return [query.get('movement'), query.get('movements'), query.get('types')].join(',');
  }).toBe(',,');
  await expect(page.getByTestId('report-stock-summary-list')).toBeVisible({ timeout: 20000 });

  await page.getByRole('button', { name: '更多筛选' }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByLabel('仓库')).toBeVisible();
  await expect(drawer.getByLabel('方向')).toHaveCount(0);
  await expect(drawer.getByLabel('类型')).toHaveCount(0);
  await drawer.getByRole('button', { name: /^完\s*成$/ }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  const detailsLink = page.locator('[data-related-kind="report-details"]');
  await expect(detailsLink).toBeVisible();
  const href = searchOf((await detailsLink.getAttribute('href')) ?? '');
  expect(href.get('movement')).toBeNull();
  expect(href.get('movements')).toBeNull();
  expect(href.get('types')).toBeNull();
});

test('P20 N11 盘点差异表头排序（鼠标/键盘）与差异方向分离，旧排序 URL 归一化', async ({ page }) => {
  const base = '/reports/count-variance?fromDay=2026-01-01&toDay=2026-01-31&product=NO-SUCH-VARIANCE';
  let pending = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/reports/count-variance') && response.status() === 200,
  );
  await page.goto(base);
  await pending;
  const docHeader = page.locator('thead th[data-column-key="documentNo"]');
  const countHeader = page.locator('thead th[data-column-key="countDate"]');
  await expect(docHeader).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId('report-variance-sort')).toContainText('当前排序：盘点日期 · 降序');

  // 鼠标点击表头：写 sortBy+sortDirection，direction 仍为差异方向默认 all。
  const firstSort = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname.endsWith('/web/reports/count-variance') &&
      response.status() === 200 &&
      url.searchParams.get('sortBy') === 'documentNo' &&
      url.searchParams.get('sortDirection') === 'asc'
    );
  });
  await docHeader.click();
  const firstSorted = await firstSort;
  expect(searchOf(firstSorted.url()).get('direction')).toBe('all');
  await expect(page).toHaveURL(/sortBy=documentNo/);
  await expect(page).toHaveURL(/sortDirection=asc/);
  await expect(page.getByTestId('report-variance-sort')).toContainText('当前排序：盘点单号 · 升序');
  await expect(docHeader).toHaveAttribute('aria-sort', 'ascending');
  await expect(countHeader).toHaveAttribute('aria-sort', 'none');

  // 差异方向切换只改 direction，不覆盖排序。
  const diffPending = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname.endsWith('/web/reports/count-variance') &&
      response.status() === 200 &&
      url.searchParams.get('direction') === 'shortage' &&
      url.searchParams.get('sortBy') === 'documentNo' &&
      url.searchParams.get('sortDirection') === 'asc'
    );
  });
  await page.getByTestId('report-filter-section').getByText('盘亏', { exact: true }).click();
  await diffPending;
  await expect(page).toHaveURL(/direction=shortage/);
  await expect(page).toHaveURL(/sortDirection=asc/);
  await expect(page.getByTestId('report-variance-sort')).toContainText('当前排序：盘点单号 · 升序');

  // 键盘 Enter 切换表头排序（N17/A9），保留差异方向。
  const keyboardSort = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname.endsWith('/web/reports/count-variance') &&
      response.status() === 200 &&
      url.searchParams.get('sortBy') === 'countDate' &&
      url.searchParams.get('sortDirection') === 'asc' &&
      url.searchParams.get('direction') === 'shortage'
    );
  });
  await countHeader.focus();
  await page.keyboard.press('Enter');
  await keyboardSort;
  await expect(countHeader).toHaveAttribute('aria-sort', 'ascending');
  await expect(docHeader).toHaveAttribute('aria-sort', 'none');
  await expect(page.getByTestId('report-variance-sort')).toContainText('当前排序：盘点日期 · 升序');
  await expect(page).toHaveURL(/direction=shortage/);

  // 旧 URL direction=asc|desc（旧排序方向）迁移为 sortDirection，direction 回差异方向默认 all。
  const legacy = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname.endsWith('/web/reports/count-variance') &&
      response.status() === 200 &&
      url.searchParams.get('sortBy') === 'countDate' &&
      url.searchParams.get('sortDirection') === 'asc' &&
      url.searchParams.get('direction') === 'all'
    );
  });
  await page.goto(
    '/reports/count-variance?fromDay=2026-01-01&toDay=2026-01-31&product=NO-SUCH-VARIANCE&direction=asc&sortBy=countDate',
  );
  await legacy;
  await expect(page.getByTestId('report-notice-variance-sort-normalized')).toContainText('旧排序条件已归一化');
  await expect.poll(() => {
    const query = searchOf(page.url());
    return [query.get('direction'), query.get('sortDirection')].join(',');
  }).toBe('all,asc');
  await expect(page.getByTestId('report-variance-sort')).toContainText('当前排序：盘点日期 · 升序');
});

test('P20 N13 固定数据时点下非报表跳转禁用，显式清除 asOf 后恢复普通链接', async ({ page }) => {
  const asOf = new Date(Date.now() - 60_000).toISOString();
  const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  const pending = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname.endsWith('/web/reports/aging') &&
      response.status() === 200 &&
      url.searchParams.get('asOf') === asOf
    );
  });
  await page.goto(
    `/reports/aging?scope=inventory&fromDay=2026-02-02&toDay=2026-03-03&cutoffDay=${today}&product=B3C-COMP&basis=posted&pageSize=20&asOf=${encodeURIComponent(asOf)}`,
  );
  await pending;
  await expect(agingRows(page).first()).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId('report-asof-notice')).toContainText('当前为固定数据时点（asOf）视图');
  // 非报表目标（库存查询）链接禁用并说明，不静默回当前数据时点。
  const productCell = agingRows(page).first().locator('td[data-export-field="productName"]');
  await expect(productCell.locator('a')).toHaveCount(0);
  await expect(productCell.locator('[aria-disabled="true"]')).toBeVisible();
  // 报表间相关链接保留 asOf。
  const detailsRelated = page.locator('[data-related-kind="report-details"]');
  await expect(detailsRelated).toBeVisible();
  expect(searchOf((await detailsRelated.getAttribute('href')) ?? '').get('asOf')).toBe(asOf);

  const restored = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname.endsWith('/web/reports/aging') &&
      response.status() === 200 &&
      url.searchParams.get('asOf') === null &&
      url.searchParams.get('cutoffDay') === today
    );
  });
  await page.getByRole('button', { name: '清除 asOf，回到当前数据时点' }).click();
  await restored;
  await expect.poll(() => searchOf(page.url()).get('asOf')).toBeNull();
  await expect(page.getByTestId('report-asof-notice')).toHaveCount(0);
  const link = agingRows(page).first().locator('td[data-export-field="productName"] a');
  await expect(link).toBeVisible({ timeout: 20000 });
  const href = (await link.getAttribute('href')) ?? '';
  expect(href).toContain('/stock/query?');
  expect(href).toContain('productCode=B3C-COMP');
});

test('P20 R09/R07 库龄原因入口与周转紧凑原因可展开查看完整说明', async ({ page }) => {
  // R09：首屏一行关键原因 + 可展开完整列表。
  await page.route('**/web/reports/aging?**', async (route) => {
    const response = await route.fetch();
    const payload = await response.json();
    payload.data.chart.reasons = ['库龄证据原因一', '库龄证据原因二'];
    await route.fulfill({ response, json: payload });
  });
  await page.goto(
    '/reports/aging?scope=inventory&fromDay=2026-02-02&toDay=2026-03-03&cutoffDay=2026-03-03&product=B3C-COMP&basis=posted&pageSize=20',
  );
  await expect(page.getByTestId('report-aging-reasons')).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId('report-aging-reason-line')).toContainText('库龄证据原因一');
  const reasonList = page.getByTestId('report-aging-reason-list');
  await reasonList.locator('summary').click();
  await expect(reasonList).toContainText('库龄证据原因一');
  await expect(reasonList).toContainText('库龄证据原因二');
  await page.unroute('**/web/reports/aging?**');

  // R07：紧凑态先给状态结论，具体原因按需展开；展开趋势面板显示完整原因。
  await page.goto('/reports/turnover?scope=inventory&fromDay=2026-02-02&toDay=2026-03-31&product=B3C-FIFO');
  const compact = page.getByTestId('report-turnover-compact');
  await expect(compact).toBeVisible({ timeout: 20000 });
  await expect(compact).toContainText('可计算周转天数的月份不足 2 个（数据不足），不绘制趋势');
  const compactReasons = page.getByTestId('report-turnover-compact-reasons');
  await expect(compactReasons).toBeVisible();
  await expect(compactReasons).toContainText('查看具体原因（1）');
  await compactReasons.locator('summary').click();
  // B3C-FIFO 夹具在该范围只有一个不可计算点，服务端具体原因为「无出库，周转天数无法估计」。
  await expect(compactReasons).toContainText('无出库，周转天数无法估计');
  await page.getByRole('button', { name: '展开趋势' }).click();
  const state = page.getByTestId('report-turnover-state');
  await expect(state).toHaveAttribute('data-state', 'unverifiable');
  await expect(state).toContainText('可计算周转天数的月份不足 2 个（数据不足），不绘制趋势');
  await expect(state).toContainText('无出库，周转天数无法估计');
});
