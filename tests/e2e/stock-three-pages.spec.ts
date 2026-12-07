import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { shanghaiToday, stockOverviewSchema, tonnes, webStockListSchema } from '@wms/contracts';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';

const INVENTORY_ITEMS = ['/stock', '/stock/query', '/stock/as-of', '/stocktakes', '/cycle-counts', '/exceptions'];

async function pageHasNoHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
}

async function widths(page: Page, path: string, marker: string) {
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.goto(path);
    await expect(page.getByTestId(marker)).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await pageHasNoHorizontalScroll(page);
  }
}

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
    const owner = String((await db.get('SELECT code FROM master_owners WHERE is_default=1'))?.code);
    await db.run(
      `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,created_at,source_business_type,effective_date,effective_date_source)
       SELECT 'DEMO-WH',?, 'WL-P000000',2,'0.6000',UTC_TIMESTAMP(3),'inbound.confirm',?,'business_date'
       WHERE NOT EXISTS (SELECT 1 FROM stock_journal WHERE source_business_type='inbound.confirm' AND product_code='WL-P000000')`,
      [owner, shanghaiToday()],
    );
  } finally {
    await db.close();
  }
});

test('P61 路由计数：34 path / 12 hideInMenu / 20 侧栏 / 报表 5 项，库存组 6 项且顺序固定', async ({ page }) => {
  const routes = await readFile('apps/web/config/routes.ts', 'utf8');
  const paths = [...routes.matchAll(/path: '([^']+)'/g)].map((match) => match[1]!);
  const hidden = [...routes.matchAll(/hideInMenu: true/g)].length;
  const reportPaths = paths.filter((path) => path.startsWith('/reports/'));
  expect(paths).toHaveLength(34);
  expect(new Set(paths).size).toBe(paths.length);
  expect(hidden).toBe(12);
  expect(paths.filter((path) => path === '/reports/details' || path === '/reports/monthly' || path === '/reports/turnover' || path === '/reports/aging' || path === '/statements')).toHaveLength(
    reportPaths.length + 1,
  );
  expect(reportPaths).toHaveLength(4);
  expect(paths.length - hidden - 2).toBe(20);
  for (const path of ['/stock', '/stock/query', '/stock/as-of', '/stock/journal'])
    expect(paths).toContain(path);

  await page.goto('/stock');
  await expect(page.locator('aside.ant-layout-sider a[href="/stock"]')).toBeVisible();
  const hrefs = await page
    .locator('aside.ant-layout-sider .ant-menu a:visible')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')));
  const start = hrefs.indexOf('/stock');
  expect(start).toBeGreaterThanOrEqual(0);
  expect(hrefs.slice(start, start + INVENTORY_ITEMS.length)).toEqual(INVENTORY_ITEMS);
  await expect(page.locator('aside.ant-layout-sider a[href="/stock/journal"]')).toHaveCount(0);
  expect(hrefs).toHaveLength(20);
  await expect(page.getByRole('heading', { name: '库存概览', exact: true })).toBeVisible();
});

test('P61 旧链接：/stock?... 以 replace 跳到 /stock/query 且条件不丢，返回不回到旧链接', async ({ page }) => {
  await page.goto('/inbound');
  await expect(page.getByTestId('inbound-list')).toBeVisible({ timeout: 120000 });
  const legacy =
    '/stock?warehouse=DEMO-WH&owner=DEMO-SUPPLIER&layer=aggregate&page=2&pageSize=50&sortBy=productCode&direction=asc';
  const list = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/v1/web/lists/stock');
  await page.goto(legacy);
  await list;
  await expect(page).toHaveURL(/\/stock\/query\?/);
  const url = new URL(page.url());
  expect(url.pathname).toBe('/stock/query');
  for (const [key, value] of Object.entries({
    warehouse: 'DEMO-WH',
    owner: 'DEMO-SUPPLIER',
    layer: 'aggregate',
    page: '2',
    pageSize: '50',
    sortBy: 'productCode',
    direction: 'asc',
  }))
    expect(url.searchParams.get(key)).toBe(value);
  await expect(page.getByRole('heading', { name: '库存查询', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/inbound');
});

test('P61 概览：4 KPI/每仓卡/最近 6 变动/提示与查询同快照，无明细表与截止抽屉', async ({ page }) => {
  await page.goto('/stock');
  await expect(page.getByTestId('overview-kpi')).toBeVisible();
  const overview = stockOverviewSchema.parse(
    ((await (await page.request.get('/api/v1/web/stock/overview')).json()) as { data: unknown }).data,
  );
  const list = webStockListSchema.parse(
    (
      (await (await page.request.get('/api/v1/web/lists/stock?scope=inventory&page=1&pageSize=20')).json()) as {
        data: unknown;
      }
    ).data,
  );
  expect(overview.totals.onHand).toEqual(list.summary.onHand);
  expect(overview.totals.pending).toEqual(list.summary.pending);
  expect(overview.totals.available).toEqual(list.summary.available);
  expect(overview.totals.productCount).toBe(list.summary.productCount);
  const aged = overview.aging.buckets.reduce((sum, grams) => sum + grams, 0) + overview.aging.unagingGrams;
  expect(aged).toBe(overview.totals.onHand.weightGrams);

  await expect(page.getByTestId('overview-kpi-onhand-value')).toHaveText(
    `${tonnes(overview.totals.onHand.weightGrams)} 吨`,
  );
  await expect(page.getByTestId('overview-kpi-pending-value')).toBeVisible();
  await expect(page.getByTestId('overview-kpi-available-value')).toBeVisible();
  await expect(page.getByTestId('overview-kpi-aging-value')).toBeVisible();
  await expect(page.getByTestId('overview-as-of')).toContainText('数据截至');
  await expect(page.getByTestId('overview-warehouses')).toContainText(overview.warehouses[0]!.warehouseName);
  if (overview.warehouses.length <= 6)
    await expect(page.getByTestId('overview-warehouse-card')).toHaveCount(overview.warehouses.length);
  const movements = page.getByTestId('overview-recent-movements').locator('tbody tr[data-row-key]');
  await expect(movements).not.toHaveCount(0);
  expect(await movements.count()).toBeLessThanOrEqual(6);
  await expect(page.locator('a[href="/stock/journal"]').first()).toBeVisible();
  await expect(page.getByTestId('stock-list')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '截止日查询' })).toHaveCount(0);

  if (overview.totals.pending.packages > 0) {
    await page.getByTestId('overview-kpi-pending').click();
    await expect(page).toHaveURL(/\/stock\/as-of\?date=.*tab=pending-outbound/);
  }
  await widths(page, '/stock', 'overview-kpi');
});

test('P61 概览加载与失败：保留页头、骨架/错误重试，不用 0 冒充', async ({ page }) => {
  await page.route('**/api/v1/web/stock/overview', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
  await page.goto('/stock');
  await expect(page.getByTestId('overview-loading')).toBeVisible();
  await expect(page.getByRole('heading', { name: '库存概览', exact: true })).toBeVisible();
  await expect(page.getByTestId('overview-kpi')).toBeVisible({ timeout: 10000 });
  await page.unroute('**/api/v1/web/stock/overview');

  await page.route('**/api/v1/web/stock/overview', (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'TEST', message: '概览读取失败', traceId: 'p6-1', data: null }),
    }),
  );
  await page.reload();
  await expect(page.getByText('系统出错了，已记录')).toBeVisible();
  await expect(page.getByRole('button', { name: /重\s*试/ })).toBeVisible();
  await expect(page.getByTestId('overview-kpi')).toHaveCount(0);
});

test('P61 查询页承接：全筛选汇总/仓库条/层视图标层/当前页合计/Peek/规格列，1280 表内滚动', async ({ page }) => {
  await page.goto('/stock/query?product=WL-P&pageSize=20');
  await expect(page.getByTestId('stock-list')).toBeVisible();
  await expect(page.getByTestId('stock-filter-summary')).toContainText('全筛选合计');
  await expect(page.getByTestId('stock-warehouse-bar')).toBeVisible();
  await expect(page.getByRole('columnheader', { name: '商品规格', exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: '最近变动', exact: true })).toHaveCount(0);
  await expect(page.locator('[data-summary-field="productName"]')).toHaveText('当前页合计');
  const layers = page.getByRole('radiogroup', { name: '库存层视图' });
  await expect(page.getByRole('columnheader', { name: /库存包数（合计）/ })).toBeVisible();
  await layers.getByText('聚合层', { exact: true }).click();
  await expect(page).toHaveURL(/layer=aggregate/);
  await expect(page.getByRole('columnheader', { name: '库存包数', exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /库存包数（合计）/ })).toHaveCount(0);
  await layers.getByText('全部层', { exact: true }).click();
  await expect(page).not.toHaveURL(/layer=/);
  await expect(page.getByRole('columnheader', { name: /库存包数（合计）/ })).toBeVisible();

  const first = page.getByTestId('stock-list').locator('tbody tr[data-row-key]').first();
  await first.getByRole('button', { name: '展开最近流水' }).click();
  await expect(page.getByTestId('stock-peek')).toBeVisible();
  await expect(page.getByRole('button', { name: '导出', exact: true })).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 900 });
  await pageHasNoHorizontalScroll(page);
  await expect(page.getByRole('columnheader', { name: '商品名称', exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /可发（合计）/ })).toBeVisible();
  await expect(page.getByTestId('stock-list').locator('.ant-table-body')).toBeVisible();
});

test('P61 三页 1440/1280 无页面横滚，截止页独立 URL 可刷新', async ({ page }) => {
  await widths(page, '/stock/query?pageSize=20', 'stock-list');
  await widths(page, '/stock/as-of', 'as-of-kpi');
  await page.goto('/stock/as-of');
  await expect(page.getByTestId('as-of-cutoff-line')).toContainText('统计至');
  expect(new URL(page.url()).searchParams.get('date')).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId('as-of-kpi')).toBeVisible();
  await expect(page.getByRole('link', { name: '返回库存查询' })).toBeVisible();
});
