import { mkdir } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { tonnes } from '@wms/contracts';
import { test } from './list-test';
import { fullyVisibleRows, padReportRows, reportQuery, recordRows } from './report-helpers';

const detailRows = (page: Page) => recordRows(page, 'details');

test('P18-3 出入库明细：4 项合计、关键列、原单号可点、商品规格、1440/1280 无横滚', async ({ page }) => {
  await mkdir('.local/evidence/p18-visual', { recursive: true });
  const pending = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/web/reports/details') && response.status() === 200,
  );
  await page.goto('/reports/details?' + reportQuery);
  const data = (await (await pending).json()).data;
  await expect(detailRows(page).first()).toBeVisible({ timeout: 20000 });
  expect(await detailRows(page).count()).toBeGreaterThanOrEqual(5);

  const cards = page.getByTestId('report-kpi-cards').locator('[data-kpi-key]');
  await expect(cards).toHaveCount(4);
  const kpiOf = (key: string) =>
    data.summary.kpis.find(
      (item: { key: string; value: number | null; unit: string }) => item.key === key,
    ) as { key: string; value: number | null; unit: string } | undefined;
  for (const [key, kpiKey] of [
    ['inbound', 'inboundGrams'],
    ['outbound', 'outboundGrams'],
    ['netGrams', 'netGrams'],
    ['differenceGrams', 'differenceGrams'],
  ] as const) {
    const kpi = kpiOf(kpiKey);
    // P20 R08：明细 KPI 主值带「吨」；null 仍不补 0。
    const expected = kpi?.value == null ? '—' : `${tonnes(kpi.value)} 吨`;
    await expect(page.locator(`[data-kpi-key="${key}"] [data-kpi-value]`)).toHaveText(expected);
  }
  // P20 R08：入库/出库卡副标题同时显示单、包。
  const count = (key: string) => {
    const value = kpiOf(key)?.value;
    return value === null || value === undefined ? '—' : value.toLocaleString('zh-CN');
  };
  await expect(page.locator('[data-kpi-key="inbound"]')).toContainText(
    `${count('inboundDocuments')} 单 · ${count('inboundPackages')} 包`,
  );
  await expect(page.locator('[data-kpi-key="outbound"]')).toContainText(
    `${count('outboundDocuments')} 单 · ${count('outboundPackages')} 包`,
  );
  // 入库/出库指标可点按方向筛明细（1 次操作）。
  await expect(page.locator('[data-kpi-key="inbound"] [data-kpi-value]').locator('xpath=ancestor::a')).toHaveAttribute(
    'href',
    /movement=inbound/,
  );
  await expect(page.locator('[data-kpi-key="outbound"] [data-kpi-value]').locator('xpath=ancestor::a')).toHaveAttribute(
    'href',
    /movement=outbound/,
  );
  await expect(page.getByRole('button', { name: '导出', exact: true })).toHaveCount(1);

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
  // 商品列显示名称 + 规格（缺失显示安全中文占位）。
  await expect(
    detailRows(page).first().locator('td[data-export-field="productName"] .report-cell-secondary'),
  ).not.toHaveText('');
  await expect(page.getByTestId('resize-postedAt')).toBeVisible();

  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    const box = await detailRows(page).first().locator('td[data-export-field="weightGrams"]').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    await page.screenshot({
      path: `.local/evidence/p18-visual/reports-details-${width}.png`,
      fullPage: false,
      animations: 'disabled',
    });
  }
});

test('P18-3 出入库明细：默认本月不自动切期间，空态一键查看上月并写 URL', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-08-07T04:00:00Z'));
  const pending = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/web/reports/details') && response.status() === 200,
  );
  await page.goto('/reports/details?product=RPT-P');
  const response = await pending;
  const requested = new URL(response.url()).searchParams;
  expect(requested.get('fromDay')).toBe('2026-08-01');
  expect(requested.get('toDay')).toBe('2026-08-07');
  // 默认期间只进入请求，不写 URL；不因样本为空自动切到上月。
  expect(new URL(page.url()).searchParams.has('fromDay')).toBe(false);
  const data = (await response.json()).data;
  expect(data.items.length).toBe(0);
  await expect(page.getByText('没有符合条件的记录，可调整筛选条件或重置后重试')).toBeVisible();
  const previous = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/reports/details') &&
      new URL(response.url()).searchParams.get('fromDay') === '2026-07-01',
  );
  await page.getByRole('button', { name: '查看上月' }).click();
  const previousResponse = await previous;
  expect(new URL(previousResponse.url()).searchParams.get('toDay')).toBe('2026-07-31');
  await expect(page).toHaveURL(/fromDay=2026-07-01/);
  await expect(page).toHaveURL(/toDay=2026-07-31/);
});

test('P18-3 出入库明细：期间预设含今天/昨天/本月/上月/近 30 天/自定义，按预设查询', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-04-07T04:00:00Z'));
  await page.goto('/reports/details?product=RPT-P');
  const preset = page.getByLabel('期间预设', { exact: true });
  await preset.click();
  for (const label of ['今天', '昨天', '本月', '上月', '近 30 天', '自定义'])
    await expect(page.locator('.ant-select-item-option').filter({ hasText: label }).first()).toBeVisible();
  await page.locator('.ant-select-item-option').filter({ hasText: /^上月$/ }).first().click();
  const pending = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/reports/details') &&
      new URL(response.url()).searchParams.get('fromDay') === '2026-03-01',
  );
  await page.getByRole('button', { name: /查\s*询/ }).click();
  const response = await pending;
  expect(new URL(response.url()).searchParams.get('toDay')).toBe('2026-03-31');
  await expect(page).toHaveURL(/fromDay=2026-03-01/);
  await expect(detailRows(page).first()).toBeVisible();
  await expect(page.getByTestId('report-kpi-cards').locator('[data-kpi-key="inbound"] [data-kpi-value]')).not.toHaveText(
    '—',
  );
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

test('P18-3 出入库明细首屏容量：1440 ≥9 行、1280 ≥6 行且页面无横滚', async ({ page }) => {
  test.setTimeout(90000);
  await mkdir('.local/evidence/p18-visual', { recursive: true });
  await padReportRows(page, '**/web/reports/details?**', 20);
  await page.goto('/reports/details?' + reportQuery);
  await expect(detailRows(page)).toHaveCount(20, { timeout: 20000 });
  const measured: Record<string, number>[] = [];
  for (const [width, height, minimum] of [
    [1440, 960, 9],
    [1280, 800, 6],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    const first = await detailRows(page).first().boundingBox();
    const visible = await fullyVisibleRows(page, 'details', height);
    measured.push({ width, firstTop: Math.round(first!.y), visible });
    expect(visible).toBeGreaterThanOrEqual(minimum);
    await page.screenshot({
      path: `.local/evidence/p18-visual/reports-details-layout-${width}.png`,
      fullPage: false,
      animations: 'disabled',
    });
  }
  console.log('P18_DETAILS_LAYOUT', JSON.stringify(measured));
});
