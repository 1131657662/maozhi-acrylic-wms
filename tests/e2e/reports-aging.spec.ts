import { expect, type Page } from '@playwright/test';
import { tonnes } from '@wms/contracts';
import { test } from './list-test';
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

test('P9-2 库存库龄：4 个结论、五档横向堆叠条、列设置与 1440/1280 无横滚', async ({ page }) => {
  const pending = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/web/reports/aging') && response.status() === 200,
  );
  await page.goto('/reports/aging?' + fifoQuery);
  const data = (await (await pending).json()).data;
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  await expect(rows(page)).toHaveCount(data.items.length);

  const cards = page.getByTestId('report-kpi-cards').locator('[data-kpi-key]');
  await expect(cards).toHaveCount(4);
  for (const key of ['closingGrams', 'unagedGrams', 'coverage'])
    await expect(page.locator(`[data-kpi-key="${key}"] [data-kpi-value]`)).toHaveText(expectedKpi(data, key));
  await expect(page.locator('[data-kpi-key="over90"] [data-kpi-value]')).toHaveText(
    data.chart.over90Percent === null ? '—' : `${data.chart.over90Percent}%`,
  );

  const chart = page.getByTestId('chart');
  await expect(chart).toHaveAttribute('data-state', 'ready');
  await expect(chart.locator('canvas')).toBeVisible();
  await expect(chart.getByRole('img')).toHaveAttribute('aria-label', /0–30 天 3\.0000 吨/);
  await expect(chart.getByRole('img')).toHaveAttribute('aria-label', /不可归龄 0\.0000 吨/);
  await expect(page.getByTestId('report-aging-compact')).toHaveCount(0);
  await expect(page.getByTestId('report-stat-cards')).toHaveCount(0);

  const shell = page.getByTestId('report-aging-table-shell');
  for (const [key, label] of [
    ['warehouseName', '仓库'],
    ['productName', '商品名称'],
    ['closingGrams', '截止库存（吨）'],
    ['age0To30Grams', '0–30 天（吨）'],
    ['age31To90Grams', '31–90 天（吨）'],
    ['age91To180Grams', '91–180 天（吨）'],
    ['age181To365Grams', '181–365 天（吨）'],
    ['ageOver365Grams', '>365 天（吨）'],
    ['unagedGrams', '无法归龄（吨）'],
    ['coverage', '可归龄覆盖率'],
    ['checkState', '完整性'],
  ])
    await expect(shell.locator(`thead th[data-column-key="${key}"]`)).toContainText(label);
  await expect(page.getByTestId('report-related')).toBeVisible();
  await expect(page.getByTestId('report-table-reconciliation')).toBeVisible();

  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({
      path: `.local/evidence/reports-redesign/reports-aging-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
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
    data.chart.over90Percent === null ? '—' : `${data.chart.over90Percent}%`,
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

test('P9-2 库存库龄：相关分析带条件且不含 token；流水目标页丢弃不支持条件并提示', async ({ page }) => {
  await page.goto('/reports/aging?' + fifoQuery);
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  const related = page.locator('[data-related-kind="stock-journal"]');
  await expect(related).toBeVisible();
  const href = await related.getAttribute('href');
  expect(href).toContain('/reports/stock-ledger?');
  expect(href).toContain('fromDay=2026-02-02');
  expect(href).not.toMatch(/viewToken|rowTokens|asOf=/);
  const ledgerResponse = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/web/stock/journal'),
  );
  await related.click();
  await expect(page).toHaveURL(/\/reports\/stock-ledger\?/);
  const ledgerUrl = new URL((await ledgerResponse).url());
  expect(ledgerUrl.searchParams.get('basis')).toBeNull();
  expect(ledgerUrl.searchParams.get('cutoffDay')).toBeNull();
  await expect(page.getByTestId('ledger-dropped-conditions')).toContainText('统计方式');
});
