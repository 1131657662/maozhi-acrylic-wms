import { mkdir, writeFile } from 'node:fs/promises';
import { expect, type Locator, type Page } from '@playwright/test';
import { analysisSchema } from '@wms/contracts';
import { test } from './list-test';
import {
  ANALYSIS_ROUTE,
  SELECTED_OWNERS,
  fulfillAnalysisWithCharts,
  fulfillAnalysisWithZeros,
  longOwnerNames,
  sampleAnalysis,
} from './analysis-dashboard-fixtures';

const SOURCE = '/dashboard?fromDay=2026-01-01&toDay=2026-03-31&basis=posted';
const EVIDENCE = '.local/evidence/p14/fixtures';
const TREND = 'analysis-12 个月收发趋势';
const WEEK = 'analysis-近 12 周作业节奏';
const TOP = 'analysis-本期收发排行';
const AGE = 'analysis-库存库龄';
const TURN = 'analysis-库存周转';
const TIME = 'analysis-单据时效';
const SECTIONS = [TREND, WEEK, TOP, AGE, TURN, TIME];

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-04-07T04:00:00Z'));
});

function watchAnalysis(page: Page) {
  const calls: URL[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith('/web/analysis')) calls.push(url);
  });
  return calls;
}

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

async function openDialog(page: Page, trigger: Locator, name: string) {
  await trigger.press('Enter');
  const dialog = page.getByRole('dialog', { name, exact: true });
  await expect(dialog).toBeVisible();
  return {
    dialog,
    close: async () => {
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
    },
  };
}

async function expectLink(link: Locator, path: string, params: Record<string, string>) {
  await expect(link).toHaveAttribute('href', /^\//);
  const url = new URL((await link.getAttribute('href'))!, link.page().url());
  expect(url.pathname).toBe(path);
  for (const [key, value] of Object.entries(params)) expect(url.searchParams.getAll(key), key).toEqual([value]);
}

test('P14 six sections, four KPIs, two conclusions and the two-period reconciliation share one snapshot', async ({
  page,
}) => {
  const calls = watchAnalysis(page);
  await page.route(ANALYSIS_ROUTE, fulfillAnalysisWithCharts);
  const pending = analysisResponse(page, '2026-01-01/2026-03-31', 'posted');
  await page.goto(SOURCE);
  const response = await pending;
  expect(response.status()).toBe(200);
  expect(analysisSchema.parse((await response.json()).data).heatmap.data?.days).toHaveLength(183);
  const content = page.getByTestId('analysis-content');
  await expect(content.locator('section.an-section')).toHaveCount(SECTIONS.length);
  for (const id of SECTIONS) await expect(page.getByTestId(id)).toBeVisible();
  await expect(page.getByTestId('analysis-footer')).toContainText('数据截至');
  await expect(page.getByTestId('analysis-kpis').locator('.an-kpi')).toHaveCount(4);
  for (const [kind, value] of Object.entries({
    inbound: '1.0000',
    outbound: '2.0000',
    net: '-1.0000',
    closing: '4.0000',
  }))
    await expect(page.getByTestId('analysis-kpi-' + kind).locator('.an-kpi-readout strong')).toHaveText(value);
  for (const kind of ['inbound', 'outbound'])
    await expect(page.getByTestId('analysis-sparkline-' + kind)).toBeVisible();
  const summary = page.getByTestId('analysis-conclusion');
  await expect(summary.locator('.an-conclusion-row')).toHaveCount(2);
  for (const text of ['本期净流出 1.0000 吨', '入库、出库均高于上期', '75.0%'])
    await expect(summary).toContainText(text);
  await expect(summary).not.toContainText('库龄待核验');
  await expect(page.getByTestId(TREND)).toContainText('12 个月合计');
  await expect(page.getByTestId(TREND)).toContainText('按入账日期');
  await expect(page.locator('a[href*="/reports/monthly"]')).toHaveCount(0);
  await expect(page.getByTestId(WEEK)).toContainText('已核验 84/84 日');
  await expect(page.getByTestId(WEEK)).toContainText('最忙 周二');
  for (const id of [TREND, WEEK, AGE, TURN])
    await expect(page.getByTestId(id).getByTestId('chart')).toHaveAttribute('data-state', 'ready');
  await expect(page.getByTestId(TIME)).toContainText('最长滞留');
  await expect(page.getByTestId(TIME)).toContainText('排除项说明');
  const { dialog, close } = await openDialog(
    page,
    page.getByTestId('analysis-kpi-inbound').getByRole('button', { name: /核对收发/ }),
    '核对收发',
  );
  await expect(dialog).toContainText('等长窗口');
  await expect(dialog.getByRole('row').filter({ hasText: '本期报表' })).toContainText(/1\.0000.*2\.0000.*-1\.0000/);
  await expect(dialog.getByRole('row').filter({ hasText: '上期报表' })).toContainText(/0\.5000.*0\.8000.*-0\.3000/);
  for (const [name, fromDay, toDay] of [
    ['本期报表', '2026-01-01', '2026-03-31'],
    ['上期报表', '2025-10-03', '2025-12-31'],
  ] as const) {
    await expect(dialog).toContainText(fromDay + ' 至 ' + toDay);
    await expectLink(dialog.getByRole('link', { name }), '/reports/stock-summary', { fromDay, toDay, basis: 'posted' });
  }
  await close();
  expect(calls).toHaveLength(1);
});

test('P14 chart units and keyboard drilldowns keep the selected month, day, band and period', async ({ page }) => {
  const calls = watchAnalysis(page);
  await page.route(ANALYSIS_ROUTE, fulfillAnalysisWithCharts);
  await page.goto(SOURCE);
  const trend = page.getByTestId(TREND);
  await trend.getByText('包数', { exact: true }).click();
  await expect(trend.getByTestId('chart')).toHaveAttribute('data-state', 'ready');
  await expect(trend).toContainText(/1,500\s*包.*2,800\s*包/);
  const months = await openDialog(page, trend.getByRole('button', { name: '逐月核对' }), '近 12 个月收发明细');
  await expect(months.dialog.getByRole('link', { name: '查看汇总' })).toHaveCount(12);
  const march = months.dialog.getByRole('row').filter({ hasText: '2026-03' });
  await expect(march).toContainText(/1,000.*2,000.*-1,000/);
  await expectLink(march.getByRole('link'), '/reports/stock-summary', { fromDay: '2026-03-01', toDay: '2026-03-31' });
  await months.close();
  await trend.getByText('吨数', { exact: true }).click();
  await expect(trend).toContainText(/1\.5000\s*吨.*2\.8000\s*吨/);
  const heat = await openDialog(page, page.getByRole('button', { name: '打开 183 日热力' }), '近 183 日收发热力');
  const heatmap = page.getByTestId('analysis-heatmap');
  await expect(heatmap.getByTestId('chart')).toHaveAttribute('data-state', 'ready');
  await expect(heatmap.locator('button[aria-current]')).toHaveCount(183);
  await heatmap.getByRole('button', { name: /2026-03-31/ }).press('ArrowUp');
  await expect(heatmap.getByRole('button', { name: /2026-03-30/ })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(heatmap.getByRole('button', { name: /2026-03-23/ })).toBeFocused();
  await expectLink(heatmap.getByRole('link', { name: '查看该日收发明细' }), '/reports/details', {
    fromDay: '2026-03-23',
    toDay: '2026-03-23',
    basis: 'posted',
  });
  await page.screenshot({ path: EVIDENCE + '/dashboard-1440-heatmap.png', animations: 'disabled' });
  await heat.close();
  const aging = await openDialog(page, page.getByRole('button', { name: '按库龄段核对' }), '各库龄段库存');
  await expectLink(aging.dialog.locator('a[href*="band=age91To180Grams"]'), '/reports/aging', {
    cutoffDay: '2026-03-31',
    basis: 'posted',
  });
  await aging.close();
  const turnover = await openDialog(page, page.getByRole('button', { name: '逐月周转' }), '逐月库存周转');
  await expect(turnover.dialog.getByRole('link')).toHaveCount(6);
  await expectLink(
    turnover.dialog.getByRole('row').filter({ hasText: '2026-02' }).getByRole('link'),
    '/reports/turnover',
    { fromDay: '2026-02-01', toDay: '2026-02-28' },
  );
  await turnover.close();
  expect(calls).toHaveLength(1);
});

test('analysis dashboard presets and basis update the URL and query key', async ({ page }) => {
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
  await page.getByTestId('analysis-filters').getByText('按更正后的业务日期', { exact: true }).click();
  expect((await restated).status()).toBe(200);
  await expect(page).toHaveURL(/basis=restated/);
  await expect(page.getByTestId('analysis-12 个月收发趋势')).toContainText('按更正后的业务日期');
  await periodSelect.click();
  await page.getByText('自定义', { exact: true }).click();
  await expect(page).toHaveURL(/preset=custom/);
  await expect(page).toHaveURL(/fromDay=2026-03-01.*toDay=2026-03-31/);
});

test('analysis dashboard refresh keeps the URL and filters while refetching once', async ({ page }) => {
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

test('P14 ordinary filters wrap 2×2 at 1280 while rankings stay on one row at both desktop widths with no page overflow', async ({
  page,
}) => {
  await page.route(ANALYSIS_ROUTE, fulfillAnalysisWithCharts);
  await page.goto(SOURCE);
  await mkdir(EVIDENCE, { recursive: true });
  const metrics: Record<string, unknown> = {};
  await expect(page.getByTestId(TOP)).toContainText('当前档案名，历史名称未记录');
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width !== 390) {
      await expect(page.locator('.an-field')).toHaveCount(4);
      // P02（用户批准）：≤1366 dashboard 筛选区 2×2；1440 仍四字段单行。
      await expect
        .poll(() =>
          page.locator('.an-field').evaluateAll((nodes) => {
            const counts = new Map<number, number>();
            for (const node of nodes) {
              const top = Math.round(node.getBoundingClientRect().top);
              counts.set(top, (counts.get(top) ?? 0) + 1);
            }
            return [...counts.values()].sort((a, b) => a - b);
          }),
        )
        .toEqual(width === 1440 ? [4] : [2, 2]);
      for (const [selector, count] of [
        ['.an-kpi', 4],
        ['.an-top-col', 3],
        ['.an-row-2-1 .an-section', 2],
      ] as const) {
        const cells = page.locator(selector);
        await expect(cells).toHaveCount(count);
        await expect
          .poll(() =>
            cells.evaluateAll(
              (nodes) => new Set(nodes.map((node) => Math.round(node.getBoundingClientRect().top))).size,
            ),
          )
          .toBe(1);
      }
      const cards = await page.locator('.an-kpi').evaluateAll((nodes) =>
        nodes.map((node) => ({
          height: node.getBoundingClientRect().height,
          radius: getComputedStyle(node).borderRadius,
          size: getComputedStyle(node.querySelector('.an-kpi-readout strong')!).fontSize,
        })),
      );
      expect(cards).toEqual(Array(4).fill({ height: 108, radius: '8px', size: '28px' }));
      for (const id of [TREND, WEEK])
        await expect(page.getByTestId(id).getByTestId('chart')).toHaveAttribute('data-state', 'ready');
    }
    const measure = await page.evaluate(() => ({
      pageHeight: document.documentElement.scrollHeight,
      overflow: document.documentElement.scrollWidth - innerWidth,
      chartBottoms: Array.from(
        document.querySelectorAll('.an-row-2-1 .an-section'),
        (node) => node.getBoundingClientRect().bottom,
      ),
    }));
    metrics[width] = measure;
    if (width === 1440) expect(measure.pageHeight).toBeLessThanOrEqual(2400);
    await page.screenshot({ path: EVIDENCE + '/dashboard-' + width + '.png', animations: 'disabled' });
    if (width !== 390)
      await page.screenshot({
        path: EVIDENCE + '/dashboard-' + width + '-full.png',
        animations: 'disabled',
        fullPage: true,
      });
  }
  await writeFile(EVIDENCE + '/metrics.json', JSON.stringify(metrics, null, 2));
});

test('P14 valid preset-only and explicit dates each fetch just the displayed period, invalid dates never fetch', async ({
  page,
}) => {
  const calls = watchAnalysis(page);
  for (const [search, fromDay, toDay, label] of [
    ['preset=previousMonth', '2026-03-01', '2026-03-31', '上月'],
    ['preset=previousMonth&fromDay=2026-01-01&toDay=2026-01-12', '2026-01-01', '2026-01-12', '自定义'],
  ] as const) {
    await page.goto('/dashboard?' + search);
    await expect(page.getByTestId('analysis-content')).toBeVisible();
    await expect(page.getByTestId('analysis-filters')).toContainText(label);
    expect(calls.map((url) => Object.fromEntries(url.searchParams))).toEqual([{ fromDay, toDay, basis: 'posted' }]);
    calls.length = 0;
  }
  for (const search of [
    'fromDay=2026-01-01',
    'fromDay=2026-02-30&toDay=2026-03-01',
    'fromDay=2026-04-07&toDay=2026-04-06',
    'fromDay=2026-04-01&toDay=2026-04-08',
    'fromDay=2025-01-01&toDay=2026-04-07',
  ]) {
    await page.goto('/dashboard?' + search);
    await expect(page.getByTestId('analysis-filters').getByRole('alert')).toContainText('请选择有效的统计日期');
    await expect(page.getByRole('button', { name: '刷新' })).toBeDisabled();
    expect(calls, search).toHaveLength(0);
  }
});

test('P14 repeated, comma and mixed owners share the exact cold request and drilldown scope, including inactive long tags', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const calls = watchAnalysis(page);
  await longOwnerNames(page);
  await page.route(ANALYSIS_ROUTE, fulfillAnalysisWithCharts);
  for (const search of [
    'owner=' + SELECTED_OWNERS,
    'owner=DEMO-SUPPLIER&owner=S7802&owner=S7803',
    'owner=DEMO-SUPPLIER,S7802&owner=S7802,S7803',
  ]) {
    await page.goto(SOURCE + '&' + search);
    const filters = page.getByTestId('analysis-filters');
    await expect(filters).toContainText('已停用');
    await expect(filters.locator('.owner-filter-tag')).toHaveCount(3);
    await expect(filters.locator('.owner-filter-tag .ant-tag-close-icon')).toHaveCount(3);
    await expectLink(page.getByRole('link', { name: '合成商品', exact: true }), '/reports/details', {
      owner: SELECTED_OWNERS,
      productCode: 'RPT-P1',
      fromDay: '2026-01-01',
      toDay: '2026-03-31',
    });
    await expectLink(page.getByRole('link', { name: '合成客户', exact: true }), '/outbound', {
      owner: SELECTED_OWNERS,
      customer: 'RPT-C1',
    });
    expect(calls.map((url) => url.searchParams.getAll('owner'))).toEqual([[SELECTED_OWNERS]]);
    calls.length = 0;
    const overlap = await filters.evaluate((root) => {
      const basis = root.querySelector('.ant-segmented')!.getBoundingClientRect();
      return Array.from(root.querySelectorAll('.owner-filter-tag, .owner-filter-tag .ant-tag-close-icon'), (node) =>
        node.getBoundingClientRect(),
      ).some(
        (tag) => tag.right > basis.left && tag.left < basis.right && tag.bottom > basis.top && tag.top < basis.bottom,
      );
    });
    expect(overlap).toBe(false);
  }
  for (const id of [TREND, WEEK])
    await expect(page.getByTestId(id).getByTestId('chart')).toHaveAttribute('data-state', 'ready');
  await page.screenshot({ path: EVIDENCE + '/long-owners-1280.png', animations: 'disabled' });
});

test('P14 three independent rankings expand to ten, with real reports and unlabelled owners protected', async ({
  page,
}) => {
  await page.route(ANALYSIS_ROUTE, fulfillAnalysisWithCharts);
  await page.goto(SOURCE);
  const top = page.getByTestId(TOP);
  await expect(top).toContainText('客户出库');
  await expect(top.locator('.an-top-row')).toHaveCount(15);
  await expect(top).not.toContainText('合成商品6');
  await expect(top).toContainText('历史未记录');
  await expect(top).toContainText('当前档案名，历史名称未记录');
  await expect(top).not.toContainText(/S7801|DEMO-SUPPLIER/);
  await expect(page.getByRole('link', { name: '合成商品', exact: true })).toHaveAttribute('href', /productCode=RPT-P1/);
  await expect(page.getByRole('link', { name: '合成客户', exact: true })).toHaveAttribute(
    'href',
    '/outbound?customer=RPT-C1',
  );
  for (const [i, direction] of ['出库', '出库', '入库'].entries()) {
    const col = top.locator('.an-top-col').nth(i);
    await expect(col.locator('.an-top-row')).toHaveCount(5);
    await expect(col).toContainText('75.0%');
    await expectLink(col.getByRole('link', { name: '查看' + direction + '明细' }), '/reports/details', {
      movement: direction === '出库' ? 'outbound' : 'inbound',
    });
    await col.getByRole('button', { name: '展开前 10 项' }).click();
    await expect(col.locator('.an-top-row')).toHaveCount(10);
    await expect(top.locator('.an-top-row')).toHaveCount(20);
    await col.getByRole('button', { name: '收起排行' }).click();
    await expect(col.locator('.an-top-row')).toHaveCount(5);
  }
});

test('verified zero analysis data shows empty states without chart axes', async ({ page }) => {
  await page.route(ANALYSIS_ROUTE, fulfillAnalysisWithZeros);
  await page.goto('/dashboard?fromDay=2026-04-01&toDay=2026-04-07&basis=posted');
  for (const id of [TREND, WEEK]) {
    const chart = page.getByTestId(id).getByTestId('chart');
    await expect(chart).toHaveAttribute('data-state', 'empty');
    await expect(chart.locator('div[role="img"]')).toBeHidden();
  }
  await expect(page.getByTestId(TOP)).toContainText('本期暂无可排名的收发记录');
  await expect(page.getByTestId('analysis-conclusion')).toContainText('本期入库、出库净量均为零');
  await expect(page.getByTestId('analysis-conclusion')).toContainText('截止库存为零');
  await expect(page.getByTestId('analysis-conclusion')).not.toContainText('%');
  await expect(page.locator('[data-testid^="analysis-sparkline-"]')).toHaveCount(0);
  const comparison = await openDialog(page, page.getByRole('button', { name: '核对收发', exact: true }), '核对收发');
  await expect(comparison.dialog.getByRole('cell', { name: '0.0000', exact: true })).toHaveCount(6);
  await expect(comparison.dialog.locator('canvas')).toHaveCount(0);
  await comparison.close();
  await openDialog(page, page.getByRole('button', { name: '打开 183 日热力' }), '近 183 日收发热力');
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

test('P14 known balances survive unknown aging, restated movements still reconcile and the stock reason is reachable', async ({
  page,
}) => {
  await page.route(
    ANALYSIS_ROUTE,
    sampleAnalysis((data) => {
      Object.assign(data.comparison.data!.current, { inboundGrams: 72_334_000, outboundGrams: 105_755_100 });
      data.aging.verification = 'unverifiable';
      data.aging.reason = '部分库存缺少入库日期';
      data.aging.data = {
        closingGrams: 4_000_000,
        unagedGrams: 1_832_000,
        buckets: [2_168_000, null, null, null, null],
      };
    }),
  );
  await page.goto(SOURCE.replace('posted', 'restated'));
  for (const [kind, text] of Object.entries({
    inbound: '72.3340',
    outbound: '105.7551',
    net: '-33.4211',
    closing: '4.0000',
  }))
    await expect(page.getByTestId('analysis-kpi-' + kind)).toContainText(text);
  const summary = page.getByTestId('analysis-conclusion');
  await expect(summary).toContainText('本期净流出 33.4211 吨');
  await expect(summary).toContainText('库龄待核验');
  await expect(summary).toContainText('45.8%');
  await expect(page.locator('[data-testid^="analysis-sparkline-"]')).toHaveCount(0);
  await expect(page.getByTestId(TREND)).toContainText('按更正后的业务日期');
  const age = page.getByTestId(AGE);
  await expect(age).toContainText('按入账日期');
  await expect(age.getByTestId('chart')).toHaveCount(0);
  await expect.poll(() => age.evaluate((node) => node.getBoundingClientRect().height)).toBeLessThanOrEqual(160);
  await expect(page.getByTestId(TURN).getByTestId('chart')).toHaveAttribute('data-state', 'ready');
  const stock = await openDialog(page, summary.getByRole('button', { name: '查看原因', exact: true }), '库存数据说明');
  await expect(stock.dialog).toContainText('部分库存缺少入库日期');
  await expect(stock.dialog.locator('dd')).toHaveText(['4.0000 吨', '1.8320 吨 · 45.8%', '—']);
  await expectLink(stock.dialog.getByRole('link', { name: '核对库龄' }), '/reports/aging', {
    basis: 'posted',
    cutoffDay: '2026-03-31',
  });
  await stock.close();
});

test('P14 reversals, invalid rankings and conflicting aging buckets cannot produce unsupported shares', async ({
  page,
}) => {
  await page.route(
    ANALYSIS_ROUTE,
    sampleAnalysis((data) => {
      data.aging.data!.buckets[0] = 1_000_000;
      data.tops.data!.owners[0]!.rankedGrams = 1_500_000;
      const days = data.heatmap.data!.days;
      // Direction is in stock terms. A positive outbound movement offsets a later issue.
      Object.assign(days.at(-2)!, { outboundGrams: 100_000, netGrams: 100_000, throughputGrams: 100_000 });
      Object.assign(days.at(-1)!, { outboundGrams: -2_100_000, netGrams: -1_100_000, throughputGrams: 3_100_000 });
    }),
  );
  await page.goto(SOURCE);
  await expect(page.getByTestId('analysis-sparkline-inbound')).toBeVisible();
  await expect(page.getByTestId('analysis-sparkline-outbound')).toHaveCount(0);
  await expect(page.getByTestId(TOP)).not.toContainText('%');
  await expect(page.getByTestId('analysis-conclusion')).not.toContainText('%');
  await expect(page.getByTestId('analysis-conclusion')).toContainText('库龄待核验');
});

test('P14 duration distinguishes a short positive average from no sample, and separates undated exclusions', async ({
  page,
}) => {
  await page.route(
    ANALYSIS_ROUTE,
    sampleAnalysis((data) => {
      Object.assign(data.duration.data!, {
        inboundCompleted: 0,
        inboundAverageHours: null,
        outboundCompleted: 1,
        outboundAverageHours: 0.00001033,
      });
      Object.assign(data.duration.data!.exclusions[0]!, { reason: '缺少确认时间', count: 0, undatedCount: 2 });
      data.duration.verification = 'unverifiable';
      data.duration.reason = '有单据无法归期';
      data.turnover.verification = 'unverifiable';
      data.turnover.reason = '周转数据不完整';
    }),
  );
  await page.goto(SOURCE);
  const time = page.getByTestId(TIME);
  await expect(time).toContainText('不足 1 分钟');
  await expect(time).toContainText('暂无完成单据');
  await expect(time).toContainText('数据截至');
  await expect(page.getByTestId(AGE).getByTestId('chart')).toHaveAttribute('data-state', 'ready');
  const turn = page.getByTestId(TURN);
  await expect(turn.getByTestId('chart')).toHaveCount(0);
  await expect.poll(() => turn.evaluate((node) => node.getBoundingClientRect().height)).toBeLessThanOrEqual(160);
  await expectLink(turn.getByRole('link', { name: '核对周转' }), '/reports/turnover', { basis: 'posted' });
  const { dialog, close } = await openDialog(page, time.getByRole('button', { name: '排除项说明' }), '单据时效排除项');
  await expect(dialog.getByRole('columnheader', { name: '本期排除' })).toBeVisible();
  await expect(dialog.getByRole('columnheader', { name: '无法归期' })).toBeVisible();
  await expect(dialog.getByRole('row').filter({ hasText: '缺少确认时间' }).getByRole('cell')).toHaveText([
    /入库|出库/,
    '缺少确认时间',
    '0 单',
    '2 单',
  ]);
  await close();
});

test('P14 loading, failed snapshot, partial recovery, retry and stale refresh retain their own evidence', async ({
  page,
}) => {
  const calls = watchAnalysis(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(ANALYSIS_ROUTE, async (route) => {
    if (calls.length === 1) await gate;
    if (calls.length === 1 || calls.length === 4)
      return route.fulfill({ status: 503, json: { message: '服务暂不可用' } });
    return sampleAnalysis((data) => {
      if (calls.length === 2) Object.assign(data.tops, { verification: 'failed', reason: '排行读取失败', data: null });
    })(route);
  });
  await page.goto(SOURCE, { waitUntil: 'domcontentloaded' });
  try {
    await expect(page.getByTestId('analysis-loading')).toBeVisible();
  } finally {
    release();
  }
  const retry = page.getByRole('button', { name: '重试' });
  await retry.click();
  const top = page.getByTestId(TOP);
  await expect(top).toContainText('排行读取失败');
  await expect(top).not.toContainText('本期暂无可排名的收发记录');
  await expect(page.getByTestId('analysis-kpi-inbound')).toContainText('1.0000');
  await top.getByRole('button', { name: '重试' }).click();
  await expect(top).toContainText('合成商品');
  const time = page.getByTestId('analysis-footer');
  const previous = await time.innerText();
  await page.getByRole('button', { name: '刷新' }).click();
  await expect(time).toContainText('刷新失败，保留' + previous.trim());
  await expect(top).toContainText('合成商品');
  await retry.click();
  await expect(time).not.toContainText('刷新失败');
  await expect(top).toContainText('合成商品');
  await expect(page).toHaveURL(SOURCE);
  expect(calls).toHaveLength(5);
  expect(new Set(calls.map((url) => url.search))).toHaveProperty('size', 1);
});

test('P14 an invalid owner keeps the selected month and makes no request before explicit clearing', async ({
  page,
}) => {
  const calls = watchAnalysis(page);
  await page.goto('/dashboard?preset=previousMonth&basis=restated&owner=,');
  const alert = page.getByTestId('owner-filter-error');
  await expect(alert).toContainText('未识别的货主筛选');
  const dates = page.getByTestId('analysis-filters').locator('.ant-picker input');
  await expect(dates.nth(0)).toHaveValue('2026-03-01');
  await expect(dates.nth(1)).toHaveValue('2026-03-31');
  expect(calls).toHaveLength(0);
  await alert.getByRole('button', { name: '清除货主筛选' }).click();
  await expect(page.getByTestId('analysis-content')).toBeVisible();
  expect(calls.map((url) => Object.fromEntries(url.searchParams))).toEqual([
    { fromDay: '2026-03-01', toDay: '2026-03-31', basis: 'restated' },
  ]);
});

test('P14 one conflicting customer invalidates both outbound shares and an empty owner column keeps its report', async ({
  page,
}) => {
  await page.route(
    ANALYSIS_ROUTE,
    sampleAnalysis((data) => {
      const { customers } = data.tops.data!;
      Object.assign(customers[0]!, { rankedGrams: 2_000_100, outboundGrams: 2_000_100 });
      data.tops.data!.owners = [];
    }),
  );
  await page.goto(SOURCE);
  const top = page.getByTestId(TOP);
  await expect(top).toContainText('暂无可排名的入库货主');
  await expect(top).not.toContainText('本期暂无可排名的收发记录');
  await expect(top.locator('.an-top-row')).toHaveCount(10);
  await expect(top).not.toContainText('%');
  await expect(page.getByTestId('analysis-conclusion').locator('.an-conclusion-row').first()).not.toContainText('%');
  await expectLink(top.getByRole('link', { name: '查看入库明细' }), '/reports/details', { movement: 'inbound' });
});
