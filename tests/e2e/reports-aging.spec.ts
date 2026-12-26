import { mkdir } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { agingBandLabels, tonnes } from '@wms/contracts';
import { test } from './list-test';
import { fullyVisibleRows, padReportRows } from './report-helpers';
import { seedChartEvidence } from './report-chart-helpers';

const fifoQuery =
  'scope=inventory&fromDay=2026-02-02&toDay=2026-03-03&cutoffDay=2026-03-03&product=B3C-FIFO&basis=posted&pageSize=20';
const compQuery =
  'scope=inventory&fromDay=2026-02-02&toDay=2026-03-03&cutoffDay=2026-03-03&product=B3C-COMP&basis=posted&pageSize=20';
const rows = (page: Page) =>
  page.getByTestId('report-aging-list').locator('tbody tr[data-row-key]:has(td[data-export-field])');

test.beforeAll(seedChartEvidence);

function expectedKpi(data: {
  summary: { kpis: { key: string; value: number | null; unit: string }[] };
}, key: string) {
  const kpi = data.summary.kpis.find((item) => item.key === key);
  if (kpi?.value === null || kpi?.value === undefined) return '—';
  return kpi.unit === 'ratio' ? `${(kpi.value * 100).toFixed(1)}%` : tonnes(kpi.value);
}
// P20-27/N12：超 90 天占比由超龄克数 ÷ 截止库存全精度计算，最终显示 1 位小数。
function expectedOver90(data: {
  summary: { kpis: { key: string; value: number | null }[] };
  chart: { closingGrams: number | null };
}): string {
  const over90 = data.summary.kpis.find((kpi) => kpi.key === 'over90Grams')?.value;
  const closing = data.chart.closingGrams;
  return over90 == null || closing == null || closing <= 0
    ? '—'
    : `${((over90 / closing) * 100).toFixed(1)}%`;
}

test('P18-3 库存库龄：4 个指标、五档完整时恢复紧凑五档构成条、短表头/规格、三快捷计数、1440/1280 无横滚', async ({
  page,
}) => {
  await mkdir('.local/evidence/p18-visual', { recursive: true });
  const pending = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/web/reports/aging') && response.status() === 200,
  );
  await page.goto('/reports/aging?' + fifoQuery);
  const data = (await (await pending).json()).data;
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  await expect(rows(page)).toHaveCount(data.items.length);
  await expect(page.getByTestId('report-visualization')).toHaveAttribute('data-view-token', data.viewToken);

  const cards = page.getByTestId('report-kpi-cards').locator('[data-kpi-key]');
  await expect(cards).toHaveCount(4);
  for (const key of ['closingGrams', 'unagedGrams', 'coverage'])
    await expect(page.locator(`[data-kpi-key="${key}"] [data-kpi-value]`)).toHaveText(expectedKpi(data, key));
  await expect(page.locator('[data-kpi-key="over90"] [data-kpi-value]')).toHaveText(
    expectedOver90(data),
  );
  // 独立审查 06：库龄重量主值标题明确吨单位；可访问名与视觉单位一致。
  await expect(page.locator('[data-kpi-key="closingGrams"]')).toContainText('截止库存（吨）');
  await expect(page.locator('[data-kpi-key="unagedGrams"]')).toContainText('不可归龄（吨）');
  await expect(page.locator('[data-kpi-key="unagedGrams"] a')).toHaveAttribute(
    'aria-label',
    new RegExp('不可归龄（吨） .* 吨，查看存在不可归龄库存的库龄'),
  );

  // 五档完整 → 紧凑五档 + 不可归龄构成条（不再用 320px 图表把表格挤出首屏）。
  await expect(page.getByTestId('report-aging-five')).toBeVisible();
  await expect(page.getByTestId('chart')).toHaveCount(0);
  await expect(page.locator('[data-testid^="report-aging-legend-"]')).toHaveCount(6);
  await expect(page.getByTestId('report-aging-legend-age0To30Grams')).toContainText('0–30 天 3.0000 吨');
  await expect(page.getByTestId('report-aging-legend-unagedGrams')).toContainText('不可归龄 0.0000 吨');
  await expect(page.locator('[data-segment="age0To30Grams"]')).toBeVisible();
  await expect(page.getByTestId('report-aging-compact')).toHaveCount(0);
  await expect(page.getByTestId('report-stat-cards')).toHaveCount(0);

  // 快捷入口三计数取服务端 summary.quickCounts。
  const quick = data.summary.quickCounts;
  await expect(page.getByText(`全部库存 ${quick.all}`, { exact: true })).toBeVisible();
  await expect(page.getByText(`存在超 90 天库存 ${quick.over90}`, { exact: true })).toBeVisible();
  await expect(page.getByText(`存在不可归龄库存 ${quick.unaged}`, { exact: true })).toBeVisible();

  const shell = page.getByTestId('report-aging-table-shell');
  for (const [key, label] of [
    ['warehouseName', '仓库'],
    ['productName', '商品名称'],
    ['closingGrams', '截止库存（吨）'],
    ['age0To30Grams', '0–30'],
    ['age31To90Grams', '31–90'],
    ['age91To180Grams', '91–180'],
    ['age181To365Grams', '181–365'],
    ['ageOver365Grams', '>365'],
    ['unagedGrams', '不可归龄'],
    ['coverage', '覆盖率'],
    ['checkState', '完整性'],
  ])
    await expect(shell.locator(`thead th[data-column-key="${key}"]`)).toContainText(label);
  // 商品列带规格（缺失显示安全中文占位）。
  await expect(rows(page).first().locator('td[data-export-field="productName"] .report-cell-secondary')).not.toHaveText('');
  await expect(page.getByTestId('report-related')).toBeVisible();
  await expect(page.getByTestId('report-table-reconciliation')).toBeVisible();
  await expect(page.getByRole('button', { name: '导出', exact: true })).toHaveCount(1);

  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({
      path: `.local/evidence/p18-visual/reports-aging-${width}.png`,
      fullPage: false,
      animations: 'disabled',
    });
  }
});

test('P18-3 库存库龄：两段可核验构成（已归龄 / 不可归龄，分档不可汇总），不画旧灰色假分布', async ({
  page,
}) => {
  await page.route('**/web/reports/aging?**', async (route) => {
    const response = await route.fetch();
    const payload = await response.json();
    const data = payload.data;
    data.chart.buckets = [null, null, null, null, null];
    data.chart.unagedGrams = 1_000_000;
    data.chart.closingGrams = 5_000_000;
    data.chart.over90Percent = null;
    data.chart.empty = false;
    data.chart.emptyReason = null;
    const kpi = (key: string) => data.summary.kpis.find((item: { key: string }) => item.key === key);
    Object.assign(kpi('closingGrams'), { value: 5_000_000 });
    Object.assign(kpi('unagedGrams'), { value: 1_000_000 });
    Object.assign(kpi('coverage'), { value: 0.8 });
    Object.assign(kpi('over90Grams'), { value: null, reason: '库龄分段证据不足，超 90 天吨数不补 0' });
    await route.fulfill({ response, json: payload });
  });
  await page.goto('/reports/aging?' + fifoQuery);
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  const composition = page.getByTestId('report-aging-composition');
  await expect(composition).toBeVisible();
  await expect(composition).toContainText('已归龄 4.0000 吨');
  await expect(composition).toContainText('分档不可汇总');
  await expect(composition).toContainText('不可归龄 1.0000 吨');
  await expect(page.getByTestId('chart')).toHaveCount(0);
  await expect(page.getByTestId('report-aging-five')).toHaveCount(0);
  await expect(page.locator('[data-testid^="report-aging-legend-"]')).toHaveCount(0);
  await expect(page.getByTestId('report-aging-compact')).toHaveCount(0);
  // 整体超 90 天占比仍为 — + 原因，不补 0、不推测。
  await expect(page.locator('[data-kpi-key="over90"] [data-kpi-value]')).toHaveText('—');
  await expect(page.locator('[data-kpi-key="unagedGrams"] [data-kpi-value]')).toHaveText('1.0000');
});

test('P18-3 库存库龄：快捷入口走服务端 quick 过滤与全量计数', async ({ page }) => {
  const pending = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/web/reports/aging') && response.status() === 200,
  );
  await page.goto('/reports/aging?' + compQuery);
  const data = (await (await pending).json()).data;
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  const counts = data.summary.quickCounts;
  expect(counts.unaged).toBeGreaterThan(0);
  const filtered = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/reports/aging') &&
      new URL(response.url()).searchParams.get('quick') === 'unaged',
  );
  await page.getByText(`存在不可归龄库存 ${counts.unaged}`, { exact: true }).click();
  const unaged = (await (await filtered).json()).data;
  expect(unaged.summary.quickCounts).toEqual(counts);
  expect(unaged.total).toBe(counts.unaged);
  for (const row of unaged.items) expect(row.unagedGrams).toBeGreaterThan(0);
  await expect(page).toHaveURL(/quick=unaged/);
  await expect(rows(page)).toHaveCount(unaged.items.length);
  // 回到全部库存：清除 quick，计数保持全量。
  const allPending = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/reports/aging') &&
      new URL(response.url()).searchParams.get('quick') === null,
  );
  await page.getByText(`全部库存 ${counts.all}`, { exact: true }).click();
  const all = (await (await allPending).json()).data;
  expect(all.summary.quickCounts).toEqual(counts);
  expect(all.total).toBe(counts.all);
  await expect(page).not.toHaveURL(/quick=/);
});

test('P9-2 库存库龄：全部不可归龄用紧凑态，不画空图、不补 0', async ({ page }) => {
  const pending = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/web/reports/aging') && response.status() === 200,
  );
  await page.goto('/reports/aging?' + compQuery);
  const data = (await (await pending).json()).data;
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });

  await expect(page.getByTestId('report-aging-compact')).toBeVisible();
  await expect(page.getByTestId('report-aging-compact')).toContainText('全部无法归龄');
  await expect(page.getByTestId('chart')).toHaveCount(0);
  await expect(page.getByTestId('report-kpi-cards').locator('[data-kpi-key]')).toHaveCount(4);
  await expect(page.locator('[data-kpi-key="unagedGrams"] [data-kpi-value]')).toHaveText(
    expectedKpi(data, 'unagedGrams'),
  );
  await expect(page.locator('[data-kpi-key="over90"] [data-kpi-value]')).toHaveText(
    expectedOver90(data),
  );
  // 未知五档保留空值（—），不得补 0；不可归龄独立列示。
  for (const key of [
    'age0To30Grams',
    'age31To90Grams',
    'age91To180Grams',
    'age181To365Grams',
    'ageOver365Grams',
  ])
    await expect(rows(page).first().locator(`td[data-export-field="${key}"]`)).toHaveText('-');
});

test('P9-2 库存库龄：相关分析带条件且不含 token；P20 流水链接已收敛条件、不产生无效提示', async ({ page }) => {
  await page.goto('/reports/aging?' + fifoQuery);
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  const related = page.locator('[data-related-kind="stock-journal"]');
  await expect(related).toBeVisible();
  const href = await related.getAttribute('href');
  expect(href).toContain('/reports/stock-ledger?');
  expect(href).toContain('fromDay=2026-02-02');
  expect(href).not.toMatch(/viewToken|rowTokens|asOf=/);
  // P20/t29：库龄→流水相关链接按目标 schema 白名单产出，不再携带 basis/cutoffDay 等专属条件。
  expect(href).not.toMatch(/basis=|cutoffDay=/);
  const ledgerResponse = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/web/stock/journal'),
  );
  await related.click();
  await expect(page).toHaveURL(/\/reports\/stock-ledger\?/);
  const ledgerUrl = new URL((await ledgerResponse).url());
  expect(ledgerUrl.searchParams.get('basis')).toBeNull();
  expect(ledgerUrl.searchParams.get('cutoffDay')).toBeNull();
  await expect(page.getByTestId('ledger-dropped-conditions')).toHaveCount(0);
});

test('P18-3 库存库龄首屏容量：两段构成下 1440 ≥7 行、1280 ≥4 行且无横滚', async ({ page }) => {
  test.setTimeout(90000);
  await mkdir('.local/evidence/p18-visual', { recursive: true });
  await padReportRows(page, '**/web/reports/aging?**', 20, (payload) => {
    const data = payload.data as {
      chart: Record<string, unknown>;
      summary: { kpis: { key: string; value: number | null; reason?: string }[] };
    };
    data.chart.buckets = [null, null, null, null, null];
    data.chart.unagedGrams = 1_000_000;
    data.chart.closingGrams = 5_000_000;
    data.chart.over90Percent = null;
    data.chart.empty = false;
    data.chart.emptyReason = null;
    const kpi = (key: string) => data.summary.kpis.find((item) => item.key === key);
    Object.assign(kpi('closingGrams') ?? {}, { value: 5_000_000 });
    Object.assign(kpi('unagedGrams') ?? {}, { value: 1_000_000 });
    Object.assign(kpi('coverage') ?? {}, { value: 0.8 });
    Object.assign(kpi('over90Grams') ?? {}, { value: null, reason: '库龄分段证据不足，超 90 天吨数不补 0' });
  });
  await page.goto('/reports/aging?' + fifoQuery);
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
    const visible = await fullyVisibleRows(page, 'aging', height);
    measured.push({ width, firstTop: Math.round(first!.y), visible });
    expect(visible).toBeGreaterThanOrEqual(minimum);
    await page.screenshot({
      path: `.local/evidence/p18-visual/reports-aging-layout-${width}.png`,
      fullPage: false,
      animations: 'disabled',
    });
  }
  console.log('P18_AGING_LAYOUT', JSON.stringify(measured));
});

test('P18-7 库存库龄首屏容量：五档完整态 1440 ≥7 行、1280 ≥4 行且无横滚', async ({ page }) => {
  test.setTimeout(90000);
  await mkdir('.local/evidence/p18-visual', { recursive: true });
  await padReportRows(page, '**/web/reports/aging?**', 20);
  await page.goto('/reports/aging?' + fifoQuery);
  await expect(rows(page)).toHaveCount(20, { timeout: 20000 });
  await expect(page.getByTestId('report-aging-five')).toBeVisible();
  await expect(page.getByTestId('chart')).toHaveCount(0);
  const measured: Record<string, number>[] = [];
  for (const [width, height, minimum] of [
    [1440, 960, 7],
    [1280, 800, 4],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    const first = await rows(page).first().boundingBox();
    const visible = await fullyVisibleRows(page, 'aging', height);
    measured.push({ width, firstTop: Math.round(first!.y), visible });
    expect(visible).toBeGreaterThanOrEqual(minimum);
    await page.screenshot({
      path: `.local/evidence/p18-visual/reports-aging-five-layout-${width}.png`,
      fullPage: false,
      animations: 'disabled',
    });
  }
  console.log('P18_AGING_FIVE_LAYOUT', JSON.stringify(measured));
});

test('P18-7 库存库龄：行存在但截止库存合计 0 时走紧凑态，不画 0% 条或假分布', async ({ page }) => {
  const pending = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/web/reports/aging') && response.status() === 200,
  );
  await page.goto(
    '/reports/aging?scope=inventory&fromDay=2026-04-01&toDay=2026-04-08&cutoffDay=2026-04-08&product=B3C-ZERO&basis=posted&pageSize=20',
  );
  const data = (await (await pending).json()).data;
  expect(data.chart.closingGrams).toBe(0);
  expect(data.items.length).toBeGreaterThan(0);
  await expect(rows(page)).toHaveCount(data.items.length, { timeout: 20000 });
  await expect(page.getByTestId('report-aging-compact')).toBeVisible();
  await expect(page.getByTestId('report-aging-compact')).toContainText('截止库存为 0');
  await expect(page.getByTestId('chart')).toHaveCount(0);
  await expect(page.getByTestId('report-aging-five')).toHaveCount(0);
  await expect(page.getByTestId('report-aging-composition')).toHaveCount(0);
});

test('P20 F-01 库存库龄：全部不可归龄紧凑态 1440 ≥7 行、1280 ≥4 行且保留 R09 原因', async ({
  page,
}) => {
  test.setTimeout(90000);
  await mkdir('.local/evidence/p20-wave4/t5', { recursive: true });
  await padReportRows(page, '**/web/reports/aging?**', 20, (payload) => {
    const data = payload.data as {
      chart: Record<string, unknown>;
      summary: { kpis: { key: string; value: number | null; reason?: string }[] };
    };
    data.chart.buckets = [null, null, null, null, null];
    data.chart.unagedGrams = 5_000_000;
    data.chart.closingGrams = 5_000_000;
    data.chart.over90Percent = null;
    data.chart.empty = false;
    data.chart.emptyReason = null;
    data.chart.reasons = ['入账顺序与本地时间不单调，FIFO 年龄不可验证'];
    const kpi = (key: string) => data.summary.kpis.find((item) => item.key === key);
    Object.assign(kpi('closingGrams') ?? {}, { value: 5_000_000 });
    Object.assign(kpi('unagedGrams') ?? {}, { value: 5_000_000 });
    Object.assign(kpi('coverage') ?? {}, { value: 0 });
    Object.assign(kpi('over90Grams') ?? {}, { value: null, reason: '库龄分段证据不足，超 90 天吨数不补 0' });
  });
  await page.goto('/reports/aging?' + fifoQuery);
  await expect(rows(page)).toHaveCount(20, { timeout: 20000 });
  await expect(page.getByTestId('report-aging-compact')).toBeVisible();
  await expect(page.getByTestId('report-aging-reason-line')).toContainText('FIFO 年龄不可验证');
  await expect(page.getByTestId('report-aging-reason-list')).toBeVisible();
  const measured: Record<string, number>[] = [];
  for (const [width, height, minimum] of [
    [1440, 960, 7],
    [1280, 800, 4],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    const first = await rows(page).first().boundingBox();
    const visible = await fullyVisibleRows(page, 'aging', height);
    measured.push({ width, firstTop: Math.round(first!.y), visible });
    expect(visible).toBeGreaterThanOrEqual(minimum);
    await page.screenshot({
      path: `.local/evidence/p20-wave4/t5/reports-aging-compact-${width}.png`,
      fullPage: false,
      animations: 'disabled',
    });
  }
  console.log('P20_AGING_COMPACT_LAYOUT', JSON.stringify(measured));
});

test('P18-7 库存库龄：quick 与 band 互斥（切换清空对方，quickCounts 回到全量）', async ({ page }) => {
  test.setTimeout(90000);
  const base =
    'scope=inventory&fromDay=2026-02-02&toDay=2026-03-03&cutoffDay=2026-03-03&basis=posted';
  const fullPending = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname.endsWith('/web/reports/aging') &&
      !url.searchParams.get('quick') &&
      !url.searchParams.get('band')
    );
  });
  await page.goto('/reports/aging?' + base);
  const full = (await (await fullPending).json()).data;
  const fullCounts = full.summary.quickCounts;
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });

  // 先设 band（URL/更多筛选）：quick 不存在。
  const bandPending = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname.endsWith('/web/reports/aging') &&
      url.searchParams.get('band') === 'over90' &&
      !url.searchParams.get('quick')
    );
  });
  await page.goto('/reports/aging?' + base + '&band=over90');
  const banded = (await (await bandPending).json()).data;
  await expect(page).toHaveURL(/band=over90/);
  await expect(page).not.toHaveURL(/quick=/);
  const unagedLabel = `存在不可归龄库存 ${banded.summary.quickCounts.unaged}`;
  await expect(page.getByText(unagedLabel, { exact: true })).toBeVisible();

  // 点 quick → 清空 band；请求不再带 band，计数回到全量。
  const quickPending = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname.endsWith('/web/reports/aging') && url.searchParams.get('quick') === 'unaged'
    );
  });
  await page.getByText(unagedLabel, { exact: true }).click();
  const quickResponse = await quickPending;
  expect(new URL(quickResponse.url()).searchParams.get('band')).toBeNull();
  const quickData = (await quickResponse.json()).data;
  expect(quickData.summary.quickCounts).toEqual(fullCounts);
  await expect(page).toHaveURL(/quick=unaged/);
  await expect(page).not.toHaveURL(/band=/);

  // 反向：更多筛选改 band → 清空 quick。
  const bandAgain = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname.endsWith('/web/reports/aging') &&
      url.searchParams.get('band') === 'over90' &&
      !url.searchParams.get('quick')
    );
  });
  await page.getByRole('button', { name: '更多筛选' }).click();
  const drawer = page.getByRole('dialog');
  // 键盘选中 band：从当前值「全部库龄」按契约选项顺序下移到「超 90 天」再回车。
  // 不点击浮层选项，避免 Playwright 为滚动页面触发 rc-select 浮层重定位导致点击丢失。
  const bandSelect = drawer.getByRole('combobox', { name: '库龄分段' });
  const activeBandOption = page.locator('.ant-select-dropdown:visible .ant-select-item-option-active');
  await bandSelect.click();
  await expect(bandSelect).toBeFocused();
  await expect(activeBandOption).toHaveText(agingBandLabels.all);
  for (let step = 0; step < Object.keys(agingBandLabels).indexOf('over90'); step += 1)
    await bandSelect.press('ArrowDown');
  await expect(activeBandOption).toHaveText(agingBandLabels.over90);
  await bandSelect.press('Enter');
  const bandResponse = await bandAgain;
  expect(new URL(bandResponse.url()).searchParams.get('quick')).toBeNull();
  await expect(page).toHaveURL(/band=over90/);
  await expect(page).not.toHaveURL(/quick=/);
  await drawer.getByRole('button', { name: /^完\s*成$/ }).click();
  await expect(page.locator('.ant-segmented-item-selected').filter({ hasText: '全部库存' })).toBeVisible();

  // 直接带二者 URL：请求与提交查询都不得同时携带 quick+band（quick 优先）。
  const bothPending = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname.endsWith('/web/reports/aging') && url.searchParams.get('quick') === 'unaged'
    );
  });
  await page.goto('/reports/aging?' + base + '&band=over90&quick=unaged');
  const bothResponse = await bothPending;
  expect(new URL(bothResponse.url()).searchParams.get('band')).toBeNull();
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  // 参数未变化的查询保持幂等：不强制刷新、不等待无意义请求；断言规范化 URL 与生效状态。
  await page.getByRole('button', { name: /查\s*询/ }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('quick')).toBe('unaged');
  await expect.poll(() => new URL(page.url()).searchParams.get('band')).toBeNull();
  await expect(page.getByRole('button', { name: /查\s*询/ })).toBeVisible();
  await expect(page.locator('.ant-segmented-item-selected').filter({ hasText: '存在不可归龄库存' })).toBeVisible();
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
});
