import { mkdir, writeFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { analysisSchema } from '@wms/contracts';
import { test } from './list-test';
import { fulfillAnalysisWithCharts, fulfillAnalysisWithZeros } from './analysis-dashboard-fixtures';

const SECTIONS = ['12 个月收发趋势', '期间收发对比', 'Top 排行', '库存库龄', '库存周转', '作业节奏', '单据时效'];

function analysisResponse(page: Page, range?: string, basis?: string) {
  return page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname.endsWith('/web/analysis') &&
      (!range || `${url.searchParams.get('fromDay')}/${url.searchParams.get('toDay')}` === range) &&
      (!basis || url.searchParams.get('basis') === basis)
    );
  });
}

async function expectDashboardSections(page: Page) {
  const content = page.getByTestId('analysis-content');
  await expect(content.locator('section[data-testid^="analysis-"]')).toHaveCount(SECTIONS.length);
  for (const section of SECTIONS) await expect(page.getByTestId(`analysis-${section}`)).toBeVisible();
  await expect(page.getByTestId('analysis-kpis').locator('.an-kpi')).toHaveCount(4);
  await expect(page.getByTestId('analysis-kpi-inbound')).toContainText('1.00');
  await expect(page.getByTestId('analysis-kpi-outbound')).toContainText('2.00');
  await expect(page.getByTestId('analysis-kpi-net')).toContainText('-1.00');
  await expect(page.getByTestId('analysis-kpi-closing')).toContainText('4.00');
  await expect(page.getByTestId('analysis-kpi-closing')).toContainText('75.00%');
  await expect(page.getByTestId('analysis-conclusion')).toContainText('本期净流出 1.00 吨');
  await expect(page.getByTestId('analysis-conclusion')).toContainText('入库、出库均高于上期');
  await expect(page.getByTestId('analysis-conclusion')).toContainText('截止库存 4.00 吨，库龄已核验');
  await expect(page.getByTestId('analysis-12 个月收发趋势')).toContainText('12 个月合计');
  await expect(page.getByTestId('analysis-12 个月收发趋势')).toContainText('按入账日期');
  await expect(page.locator('a[href*="/reports/monthly"]')).toHaveCount(0);
  await expect(page.getByTestId('analysis-期间收发对比')).toContainText('等长窗口');
  await expect(page.getByTestId('analysis-Top 排行')).toContainText('客户 Top 10');
  await expect(page.getByTestId('analysis-Top 排行').locator('.an-top-row')).toHaveCount(7);
  await expect(page.getByTestId('analysis-Top 排行').locator('.an-top-col').first().locator('.an-top-row')).toHaveCount(5);
  await expect(page.getByTestId('analysis-Top 排行')).not.toContainText('合成商品6');
  await expect(page.getByTestId('analysis-Top 排行')).toContainText('查看全部');
  await expect(page.getByTestId('analysis-Top 排行').getByRole('link', { name: '查看全部' }).first()).toHaveAttribute(
    'href',
    /movement=outbound/,
  );
  await expect(page.getByTestId('analysis-作业节奏')).toContainText('已核验 84/84 日');
  await expect(page.getByTestId('analysis-作业节奏')).toContainText('最忙 周二');
  await expect(page.getByTestId('analysis-作业节奏').getByTestId('chart')).toHaveAttribute('data-state', 'ready');
  await expect(page.getByTestId('analysis-12 个月收发趋势').getByTestId('chart')).toHaveAttribute(
    'data-state',
    'ready',
  );
  await expect(page.getByTestId('analysis-单据时效')).toContainText('最长滞留');
  await expect(page.getByTestId('analysis-单据时效')).toContainText('排除项说明');
}

async function captureDashboard(page: Page) {
  await mkdir('.local/evidence/p7-2', { recursive: true });
  const metrics: Record<string, number> = {};
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    metrics[`height${width}`] = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.screenshot({
      path: `.local/evidence/p7-2/dashboard-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await writeFile('.local/evidence/p7-2/metrics.json', JSON.stringify(metrics, null, 2));
  expect(metrics.height1440).toBeLessThanOrEqual(2400);
}

async function expandHeatmap(page: Page) {
  await page.getByRole('button', { name: '完整热力（183 日）' }).click();
  await expect(page.getByTestId('analysis-heatmap')).toBeVisible();
}

test('analysis dashboard renders the P7-2 final state from one snapshot', async ({ page }) => {
  const calls: string[] = [];
  await page.clock.setFixedTime(new Date('2026-04-07T04:00:00Z'));
  await page.route('**/api/v1/web/analysis?**', fulfillAnalysisWithCharts);
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith('/web/analysis')) calls.push(request.url());
  });
  const responsePromise = analysisResponse(page, '2026-01-01/2026-03-31', 'posted');
  await page.goto('/dashboard?fromDay=2026-01-01&toDay=2026-03-31&basis=posted');
  const response = await responsePromise;
  expect(response.status()).toBe(200);
  const data = analysisSchema.parse((await response.json()).data);
  expect(data.heatmap.data?.days).toHaveLength(183);
  await expectDashboardSections(page);
  await expect(page.getByRole('link', { name: '合成商品', exact: true })).toHaveAttribute('href', /productCode=RPT-P1/);
  await expect(page.getByRole('link', { name: '合成客户', exact: true })).toHaveAttribute(
    'href',
    '/outbound?customer=RPT-C1',
  );
  await page.getByText('包数', { exact: true }).click();
  await expect(page.getByTestId('analysis-12 个月收发趋势').getByTestId('chart')).toHaveAttribute(
    'data-state',
    'ready',
  );
  await page.getByText('吨数', { exact: true }).click();
  await captureDashboard(page);
  await page.setViewportSize({ width: 1440, height: 960 });
  await expandHeatmap(page);
  await expect(page.getByTestId('analysis-heatmap').getByTestId('chart')).toHaveAttribute('data-state', 'ready');
  await page.screenshot({
    path: '.local/evidence/p7-2/dashboard-1440-heatmap.png',
    fullPage: true,
    animations: 'disabled',
  });
  expect(calls).toHaveLength(1);
});

test('analysis dashboard presets and basis update the URL and query key', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-04-07T04:00:00Z'));
  const initial = analysisResponse(page, '2026-04-01/2026-04-07', 'posted');
  await page.goto('/dashboard');
  expect((await initial).status()).toBe(200);

  const previousMonth = analysisResponse(page, '2026-03-01/2026-03-31', 'posted');
  const periodSelect = page.getByRole('combobox', { name: '期间' });
  await periodSelect.click();
  await periodSelect.press('ArrowDown');
  await periodSelect.press('Enter');
  await expect(page).toHaveURL(/fromDay=2026-03-01.*toDay=2026-03-31/);
  expect((await previousMonth).status()).toBe(200);

  const restated = analysisResponse(page, '2026-03-01/2026-03-31', 'restated');
  await page.getByText('按重述后', { exact: true }).click();
  expect((await restated).status()).toBe(200);
  await expect(page).toHaveURL(/basis=restated/);
  await expect(page.getByTestId('analysis-12 个月收发趋势')).toContainText('按重述后');
  await periodSelect.click();
  await page.getByText('自定义', { exact: true }).click();
  await expect(page).toHaveURL(/preset=custom/);
  await expect(page).toHaveURL(/fromDay=2026-03-01.*toDay=2026-03-31/);
});

test('analysis dashboard refresh keeps the URL and filters while refetching once', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-04-07T04:00:00Z'));
  const calls: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith('/web/analysis')) calls.push(request.url());
  });
  const source = '/dashboard?fromDay=2026-01-01&toDay=2026-03-31&basis=posted';
  await page.goto(source);
  await expect(page.getByTestId('analysis-kpis')).toBeVisible();
  expect(calls).toHaveLength(1);
  const refreshed = analysisResponse(page, '2026-01-01/2026-03-31', 'posted');
  await page.getByRole('button', { name: '刷新' }).click();
  expect((await refreshed).status()).toBe(200);
  await expect(page).toHaveURL(source);
  expect(calls).toHaveLength(2);
});

test('P7-2 filters use one row at 1440, two rows at 1280, and Top switches 3 to 2 columns', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-04-07T04:00:00Z'));
  await page.route('**/api/v1/web/analysis?**', fulfillAnalysisWithCharts);
  await page.goto('/dashboard?fromDay=2026-01-01&toDay=2026-03-31&basis=posted');
  await expect(page.getByTestId('analysis-kpis')).toBeVisible();

  async function rowCount(selector: string) {
    const tops = await page
      .locator(selector)
      .evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().top)));
    return new Set(tops).size;
  }

  await page.setViewportSize({ width: 1440, height: 960 });
  await expect.poll(() => rowCount('.an-field')).toBe(1);
  await expect.poll(() => rowCount('.an-top-col')).toBe(1);
  await page.setViewportSize({ width: 1280, height: 960 });
  await expect.poll(() => rowCount('.an-field')).toBe(2);
  await expect.poll(() => rowCount('.an-top-col')).toBe(2);
});

test('verified zero analysis data shows empty states without chart axes', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-04-07T04:00:00Z'));
  await page.route('**/api/v1/web/analysis?**', fulfillAnalysisWithZeros);
  await page.goto('/dashboard?fromDay=2026-04-01&toDay=2026-04-07&basis=posted');
  for (const section of ['12 个月收发趋势', '期间收发对比', '作业节奏']) {
    const chart = page.getByTestId(`analysis-${section}`).getByTestId('chart');
    await expect(chart).toHaveAttribute('data-state', 'empty');
    await expect(chart.locator('div[role="img"]')).toBeHidden();
  }
  await expect(page.getByTestId('analysis-Top 排行')).toContainText('本期暂无有效收发');
  await expandHeatmap(page);
  const heatmap = page.getByTestId('analysis-heatmap').getByTestId('chart');
  await expect(heatmap).toHaveAttribute('data-state', 'empty');
  await expect(heatmap.locator('div[role="img"]')).toBeHidden();
});

test('B7d dashboard Top links navigate in place, preserve range on back, and allow native new tabs', async ({
  page,
}) => {
  await page.route('**/api/v1/web/analysis?**', fulfillAnalysisWithCharts);
  await page.goto('/dashboard?fromDay=2026-01-01&toDay=2026-03-31&basis=posted');
  const source = page.url(),
    pages = page.context().pages().length;
  for (const name of ['合成商品', '合成客户']) {
    const link = page.getByRole('link', { name, exact: true });
    await expect(link).not.toHaveAttribute('target', '_blank');
    const destination = await link.getAttribute('href');
    await link.click();
    await expect(page).toHaveURL(new URL(destination!, source).href);
    expect(page.context().pages()).toHaveLength(pages);
    await page.goBack();
    await expect(page).toHaveURL(source);
    const pending = page.context().waitForEvent('page');
    await link.click({ modifiers: ['ControlOrMeta'] });
    const tab = await pending;
    await expect(tab).toHaveURL(new URL(destination!, source).href);
    await expect(page).toHaveURL(source);
    await tab.close();
  }
});
