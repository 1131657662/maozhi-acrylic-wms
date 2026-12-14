import { readFile } from 'node:fs/promises';
import { expect, type Locator, type Page } from '@playwright/test';
import { shanghaiToday, stockOverviewSchema, tonnes, webStockQueryListSchema } from '@wms/contracts';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';
import { insertStockCell, stockTable } from '../../scripts/stock-fixture';
import { stockBusinessDate } from '../../apps/web/src/features/stock/stock-copy';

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

async function chooseMaster(page: Page, scope: Locator, label: string, text: string) {
  const input = scope.getByLabel(label, { exact: true });
  await input.click();
  await input.fill(text);
  const option = page.locator('.ant-select-item-option').filter({ hasText: text }).first();
  await expect(option).toBeVisible();
  await option.click();
  await page.keyboard.press('Escape');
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
    await db.run(`DELETE FROM ${await stockTable(db)} WHERE warehouse_code LIKE 'P61-WH-%'`);
    for (const suffix of ['A', 'B', 'C', 'D', 'E', 'F']) {
      const warehouseCode = `P61-WH-${suffix}`;
      await db.run(
        `INSERT IGNORE INTO master_warehouses(code,name,active,created_at,updated_at)
         VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
        [warehouseCode, `P6-1 仓库 ${suffix}`],
      );
      await insertStockCell(db, {
        warehouseCode,
        ownerCode: owner,
        productCode: 'WL-P000000',
        packages: 1,
        tonnes: '0.1000',
      });
    }
    await db.run(
      `INSERT IGNORE INTO master_products(code,name,model,active,created_at,updated_at,source_kind,origin_kind,inventory_eligible,owner_code)
       VALUES('P61-FILTER-P','筛选规格验收商品','1.2dtex*38mm',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product','legacy',1,?)`,
      [owner],
    );
    await db.run(`DELETE FROM ${await stockTable(db)} WHERE product_code='P61-FILTER-P'`);
    await insertStockCell(db, {
      warehouseCode: 'DEMO-WH',
      ownerCode: owner,
      productCode: 'P61-FILTER-P',
      packages: 1,
      tonnes: '0.1000',
    });
  } finally {
    await db.close();
  }
});

// 共享 E2E 库：本 spec 的额外仓/商品必须在结束时清理，避免污染后续 240 行导出断言。
test.afterAll(async () => {
  const db = e2eDatabase();
  try {
    const table = await stockTable(db);
    await db.run(`DELETE FROM ${table} WHERE warehouse_code LIKE 'P61-WH-%' OR product_code='P61-FILTER-P'`);
    await db.run(`DELETE FROM master_warehouses WHERE code LIKE 'P61-WH-%'`);
    await db.run(`DELETE FROM master_products WHERE code='P61-FILTER-P'`);
  } finally {
    await db.close();
  }
});

test('P61 路由计数：40 path / 15 hideInMenu / 23 侧栏 / 报表 7 项，库存组 6 项且顺序固定', async ({ page }) => {
  const routes = await readFile('apps/web/config/routes.ts', 'utf8');
  const paths = [...routes.matchAll(/path: '([^']+)'/g)].map((match) => match[1]!);
  const hidden = [...routes.matchAll(/hideInMenu: true/g)].length;
  const reportPaths = paths.filter((path) => path.startsWith('/reports/'));
  expect(paths).toHaveLength(40);
  expect(new Set(paths).size).toBe(paths.length);
  expect(hidden).toBe(15);
  expect(reportPaths).toEqual(
    expect.arrayContaining([
      '/reports/details',
      '/reports/stock-summary',
      '/reports/stock-ledger',
      '/reports/monthly',
    '/reports/aging',
    '/reports/turnover',
    '/reports/count-variance',
  ]),
  );
  expect(reportPaths).toHaveLength(7);
  expect(paths).not.toContain('/stock/journal');
  expect(paths).toContain('/statements');
  expect(paths.length - hidden - 2).toBe(23);
  for (const path of [
    '/stock',
    '/stock/query',
    '/stock/as-of',
    '/stock/warehouses/:code',
    '/stock/products/:code',
  ])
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
  // P12-6：默认只展开当前组，库存组 6 项；22/23 项计数由 routes 断言与 sidebar-ia 覆盖。
  expect(hrefs).toHaveLength(INVENTORY_ITEMS.length);
  await expect(page.getByRole('heading', { name: '库存概览', exact: true })).toBeVisible();
});

test('P61 侧栏高亮：/stock→概览、query→查询、as-of→截止，各只高亮一项', async ({ page }) => {
  const cases = [
    ['/stock', '库存概览'],
    ['/stock/query', '库存查询'],
    ['/stock/as-of', '截止库存'],
  ] as const;
  for (const [path, expected] of cases) {
    await page.goto(path);
    await expect(page.locator('aside.ant-layout-sider a[href="/stock"]')).toBeVisible();
    const selected = page.locator('aside.ant-layout-sider .ant-menu-item-selected');
    await expect(selected).toHaveCount(1);
    await expect(selected).toHaveText(expected);
  }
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
  await page.goto('/stock?view=warehouse');
  await expect(page.getByTestId('overview-kpi')).toBeVisible();
  const overview = stockOverviewSchema.parse(
    ((await (await page.request.get('/api/v1/web/stock/overview')).json()) as { data: unknown }).data,
  );
  const list = webStockQueryListSchema.parse(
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
  await expect(page.getByTestId('overview-updated')).toContainText('当前库存');
  await expect(page.getByTestId('overview-warehouses')).toContainText(overview.warehouses[0]!.warehouseName);
  if (overview.warehouses.length <= 6)
    await expect(page.getByTestId('overview-warehouse-card')).toHaveCount(overview.warehouses.length);
  const movements = page.getByTestId('overview-recent-movements').locator('tbody tr[data-row-key]');
  await expect(movements).not.toHaveCount(0);
  expect(await movements.count()).toBeLessThanOrEqual(6);
  await expect(
    page.getByTestId('overview-recent-movements').locator('a[href^="/reports/stock-ledger?"]').first(),
  ).toBeVisible();
  await expect(page.getByTestId('stock-list')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '截止日查询' })).toHaveCount(0);
  await expect(page.getByTestId('overview-composition')).toBeVisible();
  await expect(page.getByTestId('overview-reconciliation')).toContainText('上月末对账');
  if (overview.alerts.pendingInboundCount > 0 || overview.alerts.pendingOutboundCount > 0)
    await expect(page.getByTestId('overview-pending')).toBeVisible();
  if (overview.alerts.planGapRows > 0) {
    await expect(page.getByTestId('overview-gap-notice')).toContainText('待发超过在库');
    await page.getByTestId('overview-gap-link').click();
    await expect(page).toHaveURL(/\/stock\/query\?planGap=1/);
    await page.goBack();
  }

  if (overview.totals.pending.packages > 0) {
    await page.getByTestId('overview-kpi-pending').click();
    await expect(page).toHaveURL(/\/stock\/as-of\?date=.*tab=pending-outbound/);
  }
  await widths(page, '/stock', 'overview-kpi');
  const evidence = page.getByTestId('overview-recent-movements').locator('tbody tr[data-row-key] a').first();
  await expect(evidence).toHaveAttribute('href', /^\/reports\/stock-ledger\?/);
  await expect(page.locator('a[href^="/stock/journal"]')).toHaveCount(0);
  await evidence.click();
  await expect(page).toHaveURL(/\/reports\/stock-ledger\?/);
  await expect(page.getByRole('heading', { name: '库存流水', exact: true })).toBeVisible();
});

test('P17 概览双视角：默认按货主，切到按仓库写 URL，卡片与构成/上月末同响应', async ({ page }) => {
  await page.goto('/stock');
  const overview = stockOverviewSchema.parse(
    ((await (await page.request.get('/api/v1/web/stock/overview?view=owner')).json()) as { data: unknown }).data,
  );
  await expect(page.getByTestId('overview-view-switch')).toBeVisible();
  await expect(page.getByTestId('overview-owners')).toContainText(overview.owners[0]!.ownerName);
  if (overview.owners.length <= 6)
    await expect(page.getByTestId('overview-owner-card')).toHaveCount(overview.owners.length);
  if (overview.composition.length)
    await expect(page.getByTestId('overview-composition-row').first()).toBeVisible();
  await expect(page.getByTestId('overview-reconciliation-value')).toContainText('包 /');
  await page.getByTestId('overview-view-switch').getByText('按仓库', { exact: true }).click();
  await expect(page).toHaveURL(/view=warehouse/);
  if (overview.warehouses.length <= 6)
    await expect(page.getByTestId('overview-warehouse-card')).toHaveCount(overview.warehouses.length);
  await page.getByTestId('overview-view-switch').getByText('按货主', { exact: true }).click();
  await expect(page).not.toHaveURL(/view=/);
  // 货主卡片的构成入口只读展示同组数据，不重算、不调账。
  if (overview.owners.length <= 6) {
    await page.getByTestId('overview-compose-link').first().click();
    await expect(page.getByTestId('overview-compose-drawer')).toBeVisible();
    await expect(page.getByTestId('overview-compose-aging')).toContainText('不可归龄');
  }
});

test('P61 概览加载与失败：保留页头、骨架/错误重试，不用 0 冒充', async ({ page }) => {
  await page.route('**/api/v1/web/stock/overview*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
  await page.goto('/stock');
  await expect(page.getByTestId('overview-loading')).toBeVisible();
  await expect(page.getByRole('heading', { name: '库存概览', exact: true })).toBeVisible();
  await expect(page.getByTestId('overview-kpi')).toBeVisible({ timeout: 10000 });
  await page.unroute('**/api/v1/web/stock/overview*');

  await page.route('**/api/v1/web/stock/overview*', (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'TEST', message: '概览读取失败', traceId: 'p6-1', data: null }),
    }),
  );
  const refreshed = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/v1/web/stock/overview');
  await page.reload();
  await refreshed;
  await expect(page.getByText('系统出错了，已记录')).toBeVisible();
  await expect(page.getByRole('button', { name: /重\s*试/ })).toBeVisible();
  await expect(page.getByTestId('overview-kpi')).toHaveCount(0);
});

test('P61 概览仓库布局：>6 仓紧凑表 1440/1280 无页面横滚；≤6 仓固定 3 列', async ({ page }) => {
  await page.goto('/stock?view=warehouse');
  await expect(page.getByTestId('overview-kpi')).toBeVisible();
  const overview = stockOverviewSchema.parse(
    ((await (await page.request.get('/api/v1/web/stock/overview')).json()) as { data: unknown }).data,
  );
  expect(overview.warehouses.length).toBeGreaterThan(6);
  await expect(page.getByTestId('overview-warehouse-compact')).toBeVisible();
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
  }

  const few = {
    ...overview,
    totals: { ...overview.totals, warehouseCount: 3 },
    warehouses: overview.warehouses.slice(0, 3),
  };
  await page.route('**/api/v1/web/stock/overview*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'OK', message: '', traceId: 'p61-grid', data: few }),
    }),
  );
  await page.reload();
  await expect(page.getByTestId('overview-warehouse-grid')).toBeVisible();
  await expect(page.getByTestId('overview-warehouse-card')).toHaveCount(3);
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    expect(
      await page.getByTestId('overview-warehouse-grid').evaluate((node) =>
        getComputedStyle(node).gridTemplateColumns.split(' ').filter(Boolean).length,
      ),
    ).toBe(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  }
  await page.unroute('**/api/v1/web/stock/overview*');
});

test('P61 查询页承接：全筛选汇总/仓库条/层视图标层/当前页合计/Peek/规格列，1280 表内滚动', async ({ page }) => {
  await page.goto('/stock/query?product=WL-P&pageSize=20');
  await expect(page.getByTestId('stock-list')).toBeVisible();
  await expect(page.getByTestId('stock-filter-summary')).toContainText('全筛选合计');
  await expect(page.getByTestId('stock-warehouse-bar')).toBeVisible();
  // P2-01：型号/业务编码并入商品列分行（默认不再单独占「商品规格」列；列 key 保留在列设置）。
  await expect(page.getByRole('columnheader', { name: '商品规格', exact: true })).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: '商品编码', exact: true })).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: '仓库', exact: true })).toBeVisible();
  await expect(page.locator('th[data-column-key="warehouseCode"]')).not.toHaveClass(/ant-table-cell-fix-left/);
  await expect(page.getByRole('columnheader', { name: '最近变动', exact: true })).toHaveCount(0);
  await expect(page.getByTestId('stock-recent-movements')).toHaveCount(0);
  await expect(page.getByTestId('stock-all-movements')).toBeVisible();
  await expect(page.getByTestId('list-filters').getByLabel('仓库', { exact: true })).toBeVisible();
  await expect(page.getByTestId('list-filters').getByLabel('商品', { exact: true })).toBeVisible();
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
  await expect(first.locator('td[data-export-field="warehouseCode"]')).not.toContainText('（');
  await first.getByRole('button', { name: '展开最近流水' }).click();
  await expect(page.getByTestId('stock-peek')).toBeVisible();
  await expect(page.getByRole('button', { name: '导出', exact: true })).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 900 });
  await pageHasNoHorizontalScroll(page);
  const peekRows = page.getByTestId('stock-peek').locator('tbody tr[data-row-key]');
  await expect(peekRows).not.toHaveCount(0);
  const peekEvidence = peekRows.first().locator('a').first();
  await expect(peekEvidence).toHaveAttribute('href', /^\/reports\/stock-ledger\?/);
  await expect(page.locator('a[href^="/stock/journal"]')).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: '商品名称', exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /可发（合计）/ })).toBeVisible();
  await expect(page.getByTestId('stock-list').locator('.ant-table-body')).toBeVisible();
  await peekEvidence.click();
  await expect(page).toHaveURL(/\/reports\/stock-ledger\?/);
  await expect(page.getByRole('heading', { name: '库存流水', exact: true })).toBeVisible();
});

test('P61 查询主数据筛选：选中写 warehouseCodes/productCode，chips 显示名称+规格，旧文本参数仍兼容', async ({ page }) => {
  await page.goto('/stock/query');
  const filters = page.getByTestId('list-filters');
  await expect(page.getByTestId('stock-list')).toBeVisible();
  await expect(filters.getByRole('button', { name: /^查\s*询$/ })).toHaveClass(/ant-btn-primary/);
  await chooseMaster(page, filters, '仓库', '合成仓库');
  await chooseMaster(page, filters, '商品', '筛选规格验收商品');
  const response = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/v1/web/lists/stock');
  await filters.getByRole('button', { name: /^查\s*询$/ }).click();
  await response;
  await expect.poll(() => new URL(page.url()).searchParams.get('warehouseCodes')).toBe('DEMO-WH');
  await expect.poll(() => new URL(page.url()).searchParams.get('productCode')).toBe('P61-FILTER-P');
  await expect(new URL(page.url()).searchParams.get('warehouse')).toBeNull();
  await expect(new URL(page.url()).searchParams.get('product')).toBeNull();
  const chips = page.getByTestId('stock-query-chips');
  await expect(chips).toContainText('仓库：合成仓库');
  await expect(chips).toContainText('商品：筛选规格验收商品 · 1.2dtex*38mm');

  await chips.locator('.ant-tag').filter({ hasText: '仓库：合成仓库' }).locator('.ant-tag-close-icon').click();
  await chips.locator('.ant-tag').filter({ hasText: '商品：筛选规格验收商品' }).locator('.ant-tag-close-icon').click();
  await expect.poll(() => new URL(page.url()).searchParams.get('warehouseCodes')).toBeNull();
  await expect.poll(() => new URL(page.url()).searchParams.get('productCode')).toBeNull();
  await filters.getByRole('button', { name: /^查\s*询$/ }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('warehouseCodes')).toBeNull();
  await expect.poll(() => new URL(page.url()).searchParams.get('productCode')).toBeNull();

  // 仓库条内联最多 5 项，全量数据下合成仓库可能落入「更多仓库」下拉；两条路径都按仓库条选择同一条件。
  const bar = page.getByTestId('stock-warehouse-bar');
  await expect(bar).toBeVisible();
  const inlineFacet = bar.getByTestId('stock-warehouse-facet').filter({ hasText: '合成仓库' });
  if (await inlineFacet.count()) {
    await inlineFacet.first().click();
  } else {
    await bar.getByRole('button', { name: /更多仓库/ }).click();
    await page
      .locator('.ant-dropdown:visible .ant-dropdown-menu-item')
      .filter({ hasText: '合成仓库' })
      .first()
      .click();
  }
  await expect.poll(() => new URL(page.url()).searchParams.get('warehouseCodes')).toBe('DEMO-WH');
  await filters.getByRole('button', { name: /^查\s*询$/ }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('warehouseCodes')).toBe('DEMO-WH');

  await page.goto('/stock/query?warehouse=DEMO-WH&product=ACR-032');
  await expect(page.getByTestId('stock-list')).toBeVisible();
  const legacy = new URL(page.url());
  expect(legacy.searchParams.get('warehouse')).toBe('DEMO-WH');
  expect(legacy.searchParams.get('product')).toBe('ACR-032');
  await expect(page.getByTestId('stock-query-chips')).toContainText('仓库筛选：DEMO-WH');
  await expect(page.getByTestId('stock-query-chips')).toContainText('商品：ACR-032');
});

test('P61 查询空态：普通/商品两类文案与清空/查看全部动作', async ({ page }) => {
  const filters = page.getByTestId('list-filters');
  await page.goto('/stock/query?productCode=NO-SUCH-PRODUCT');
  await expect(page.getByText('未找到该商品', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '清空条件' })).toBeVisible();
  await page.getByRole('button', { name: '查看全部库存' }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('productCode')).toBeNull();
  await expect(page.getByTestId('stock-list').locator('tbody tr[data-row-key]').first()).toBeVisible();

  await page.goto('/stock/query?warehouse=NO-SUCH-WAREHOUSE');
  await expect(page.getByText('没有符合条件的库存', { exact: true })).toBeVisible();
  await expect(filters.getByRole('button', { name: /^查\s*询$/ })).toHaveClass(/ant-btn-primary/);
});

test('P17 查询：组合搜索/清单找货/视图切换/跨搜索已选/客户图', async ({ page }) => {
  await page.goto('/stock/query?pageSize=20');
  await expect(page.getByTestId('stock-list')).toBeVisible();
  const viewGroup = page.getByRole('radiogroup', { name: '结果视图' });
  await expect(viewGroup).toBeVisible();
  await viewGroup.getByText('按商品汇总', { exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('view')).toBe('by-product');
  await expect(page.getByTestId('stock-list')).toBeVisible();
  await viewGroup.getByText('按仓库汇总', { exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('view')).toBe('by-warehouse');
  await expect(page.getByTestId('stock-warehouse-product-count').first()).toBeVisible();
  await viewGroup.getByText('分仓明细', { exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('view')).toBeNull();

  // 跨仓缺口：净额之外仍提示缺口行，并可在分仓核对里看到本仓缺口。
  const gapResponse = await page.request.get('/api/v1/web/lists/stock?scope=inventory&page=1&pageSize=20&planGap=1');
  expect(gapResponse.ok()).toBeTruthy();
  const gapData = webStockQueryListSchema.parse((await gapResponse.json()).data);
  if (gapData.items.length) {
    await page.goto('/stock/query?planGap=1');
    await expect(page.getByTestId('stock-row-gap-inline').first()).toBeVisible();
    await page.getByRole('button', { name: '核对', exact: true }).first().click();
    await expect(page.getByTestId('stock-gap-drawer')).toBeVisible();
    await expect(page.getByTestId('stock-gap-net')).toContainText('净可发');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('stock-gap-drawer')).toHaveCount(0);
  }

  // 缺口分支会带 planGap=1；进入综合搜索前回到干净条件，避免与精确搜索 AND 成 0 行。
  await page.goto('/stock/query?pageSize=20');
  await expect.poll(() => new URL(page.url()).searchParams.has('planGap')).toBe(false);
  await expect(page.getByTestId('stock-list')).toBeVisible();

  // 综合搜索：整值精确写 searchText/searchExact，chips 可单个移除。
  // 使用可搜索字段（型号整值）作样本：WL-P000000 是内部商品编码，按 P19 规则不参与搜索。
  const searchable = '1.2dtex*38mm';
  const filters = page.getByTestId('list-filters');
  await filters.getByLabel('综合搜索').fill(searchable);
  await filters.getByLabel('匹配方式').click();
  await page.locator('.ant-select-item-option').filter({ hasText: '精确' }).first().click();
  const response = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/v1/web/lists/stock');
  await filters.getByRole('button', { name: /^查\s*询$/ }).click();
  await response;
  await expect.poll(() => new URL(page.url()).searchParams.get('searchText')).toBe(searchable);
  await expect.poll(() => new URL(page.url()).searchParams.get('searchExact')).toBe('1');
  await expect(page.getByTestId('stock-query-chips')).toContainText(`综合搜索：${searchable}（精确）`);

  // 清单找货：逐项状态、去重提示；未找到未解决时阻止「加入已选/预览客户图片」，排除后开放。
  await page.getByTestId('stock-list-search-open').click();
  await page.getByRole('textbox', { name: '按清单找货' }).fill(`${searchable}\n${searchable}\nNO-SUCH-ITEM`);
  await page.getByTestId('stock-list-check').click();
  await expect(page.getByTestId('stock-list-summary')).toContainText('已匹配 1');
  await expect(page.getByTestId('stock-list-summary')).toContainText('未找到 1');
  await expect(page.getByText('重复已去重')).toBeVisible();
  await expect(page.getByTestId('stock-list-blocked')).toBeVisible();
  await expect(page.getByTestId('stock-list-apply')).toBeDisabled();
  await expect(page.getByTestId('stock-list-preview-image')).toBeDisabled();
  await page
    .getByTestId('stock-list-search')
    .locator('tr')
    .filter({ hasText: 'NO-SUCH-ITEM' })
    .getByTestId('stock-list-exclude')
    .click();
  await expect(page.getByTestId('stock-list-apply')).toBeEnabled();
  await page.getByTestId('stock-list-apply').click();
  // Drawer 关闭（保留隐藏 DOM 以便再次打开）；断言不可见而非从 DOM 移除。
  await expect(page.getByTestId('stock-list-search')).toBeHidden();
  await expect(page.getByTestId('stock-selection-bar')).toContainText('跨搜索已选');
  await expect(page.getByTestId('stock-selection-totals')).toContainText('包');

  // 跨搜索已选：换条件/重置后计数仍在（含筛选外），清空需确认。
  const barText = await page.getByTestId('stock-selection-bar').innerText();
  const selectedCount = barText.match(/跨搜索已选 (\d+) 行/)?.[1];
  expect(selectedCount).toBeTruthy();
  await filters.getByRole('button', { name: /^重\s*置$/ }).click();
  await expect(page.getByTestId('stock-selection-bar')).toContainText(`跨搜索已选 ${selectedCount} 行`);
  await page.getByTestId('stock-selection-clear').click();
  await page.getByRole('dialog').getByRole('button', { name: '清空已选' }).click();
  await expect(page.getByTestId('stock-selection-bar')).toHaveCount(0);

  // 统一选择：行尾「加入已选」后左侧勾选同步为已选（表格勾选与已选集合是同一状态）。
  const row = page.getByTestId('stock-list').locator('tbody tr[data-row-key]').first();
  await expect(row).toBeVisible();
  await row.getByTestId('stock-row-more').click();
  await page.getByRole('menuitem', { name: '加入已选' }).click();
  await expect(page.getByTestId('stock-selection-bar')).toContainText('跨搜索已选 1 行');
  await expect(row.locator('input[type="checkbox"]')).toBeChecked();

  // 客户图：前端 Canvas、单货主、PNG 下载。
  await page.getByTestId('stock-customer-image-open').click();
  await expect(page.getByTestId('stock-customer-image')).toBeVisible();
  const ownerSelect = page.getByLabel('出图货主');
  await expect(ownerSelect).toBeVisible();
  if (await ownerSelect.isEnabled()) {
    await ownerSelect.click();
    const option = page.locator('.ant-select-item-option').first();
    await expect(option).toBeVisible();
    await option.click();
  }
  const canvas = page.getByTestId('stock-customer-image').locator('canvas');
  await expect.poll(() => canvas.evaluate((node) => (node as HTMLCanvasElement).width)).toBeGreaterThan(0);
  await expect(page.getByTestId('stock-customer-image-save')).toBeEnabled();
  const download = page.waitForEvent('download');
  const dayBeforeSave = stockBusinessDate();
  await page.getByTestId('stock-customer-image-save').click();
  const filename = (await download).suggestedFilename();
  expect(filename).toMatch(/\.png$/);
  // F-05：保存文件名日期与客户图截至口径一致，均取上海业务日。
  expect([dayBeforeSave, stockBusinessDate()].some((day) => filename.includes(day))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('stock-customer-image')).toHaveCount(0);

  // 显示与分行：切显示项写 URL 并即时生效。
  await page.getByTestId('stock-display-open').click();
  await expect(page.getByTestId('stock-display-settings')).toBeVisible();
  await page.getByTestId('stock-display-settings').getByText('最近变动', { exact: true }).click();
  await page.getByRole('button', { name: /^应\s*用$/ }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('show')).toContain('lastMovement');
  await expect(page.getByRole('columnheader', { name: '最近变动', exact: true })).toBeVisible();

  // P19 搜索字段 chip：综合(all) 不加「（综合）」，指定字段显示字段名；精确/字段语义保持。
  await filters.getByLabel('搜索项').click();
  await page.locator('.ant-select-item-option').filter({ hasText: '品名' }).first().click();
  await filters.getByLabel('综合搜索').fill('丝束');
  const fieldResponse = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/v1/web/lists/stock');
  await filters.getByRole('button', { name: /^查\s*询$/ }).click();
  await fieldResponse;
  await expect.poll(() => new URL(page.url()).searchParams.get('searchText')).toBe('丝束');
  await expect.poll(() => new URL(page.url()).searchParams.get('searchField')).toBe('name');
  await expect(page.getByTestId('stock-query-chips')).toContainText('综合搜索（品名）：丝束');
});

test('P19 客户图：上海业务日与 26A-101 批号+等级分行款数/合计（F-05/F-06）', async ({ page }) => {
  // F-05 纯函数：UTC 2026-12-14 16:44 属于上海 2026-12-15 00:44（不是 UTC 12-14）。
  expect(stockBusinessDate('2026-12-14T16:44:00.000Z')).toBe('2026-12-15');
  expect(stockBusinessDate('2026-12-15T00:00:00+08:00')).toBe('2026-12-15');
  expect(stockBusinessDate('2026-12-14T15:59:59.999Z')).toBe('2026-12-14');

  await page.goto('/stock/query?pageSize=20');
  await expect(page.getByTestId('stock-list')).toBeVisible();
  const row = page.getByTestId('stock-list').locator('tbody tr[data-row-key]').first();
  await expect(row).toBeVisible();
  await row.getByTestId('stock-row-more').click();
  await page.getByRole('menuitem', { name: '加入已选' }).click();
  await expect(page.getByTestId('stock-selection-bar')).toContainText('跨搜索已选 1 行');
  // 稳定夹具：加成 26A-101 批号+等级跨两仓 15 包/4.9720 吨 + 6 包/1.9884 吨 = 21 包/6.9604 吨。
  const base = {
    ownerCode: 'S-FX26',
    ownerName: '加成',
    productCode: 'P-26A-101',
    productName: '腈纶短纤',
    productModel: '26A-101',
    batchNo: '26A-101',
    grade: '优等',
    pieceWeightGrams: null,
    inventoryLayer: 'aggregate',
    pending: null,
    available: null,
    zeroStock: false,
    hasGap: false,
    fields: { externalCode: '003' },
  };
  const rows = [
    { ...base, warehouseCode: 'W-LS', warehouseName: '龙山库', packages: 15, weightGrams: 4_972_000, onHand: { packages: 15, weightGrams: 4_972_000 } },
    { ...base, warehouseCode: 'W-HA', warehouseName: '海安库', packages: 6, weightGrams: 1_988_400, onHand: { packages: 6, weightGrams: 1_988_400 } },
  ];
  await page.route('**/api/v1/web/stock/customer-image?**', async (route) => {
    const response = await route.fetch();
    const json = (await response.json()) as { data: Record<string, unknown> };
    json.data = {
      ...json.data,
      asOf: '2026-12-14T16:44:00.000Z',
      split: 'batch-grade',
      stockBasis: 'onHand',
      fields: ['externalCode'],
      rowCount: 2,
      total: 2,
      truncated: false,
      batchWarning: null,
      rows,
    };
    await route.fulfill({ response, json });
  });
  try {
    await page.getByTestId('stock-customer-image-open').click();
    await expect(page.getByTestId('stock-customer-image')).toBeVisible();
    const dialog = page.getByRole('dialog');
    // F-06①：2 行同款（同一货主+商品）→ 1 款，不按行数计。
    await expect(dialog).toContainText('本次仅含 1 款商品');
    // F-05：截至日期取上海业务日 2026/12/15（不是 UTC 的 2026/12/14）。
    await expect(page.getByTestId('stock-customer-image-date')).toContainText('2026/12/15');
    // F-06②：跨仓同批号+等级行给出合计 21 包 / 6.9604 吨（并自动用仓库区分）。
    await expect(page.getByTestId('stock-customer-image-total')).toContainText('21 包 / 6.9604 吨');
    await expect(page.getByTestId('stock-customer-image-group-note')).toContainText('21 包 / 6.9604 吨');
    const canvas = page.getByTestId('stock-customer-image').locator('canvas');
    await expect.poll(() => canvas.evaluate((node) => (node as HTMLCanvasElement).width)).toBe(1920);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('stock-customer-image')).toHaveCount(0);
  } finally {
    await page.unroute('**/api/v1/web/stock/customer-image?**');
  }
});

test('P17 查询分行口径：未按批分配/可发不推断/库龄只标不可归龄', async ({ page }) => {
  const list = webStockQueryListSchema.parse(
    (
      (await (await page.request.get('/api/v1/web/lists/stock?scope=inventory&page=1&pageSize=20')).json()) as {
        data: unknown;
      }
    ).data,
  );
  const source = list.items[0];
  expect(source).toBeTruthy();
  await page.goto(
    `/stock/query?owner=${encodeURIComponent(source!.ownerCode)}&productCode=${encodeURIComponent(source!.productCode)}&split=batch`,
  );
  await expect(page.getByTestId('stock-list')).toBeVisible();
  await expect(page.getByRole('columnheader', { name: '批号', exact: true })).toBeVisible();
  const rows = page.getByTestId('stock-list').locator('tbody tr[data-row-key]');
  if (await rows.count()) {
    const first = rows.first();
    await expect(first.getByTestId('stock-pending')).toContainText('未按批分配');
    await expect(first.getByTestId('stock-available')).toHaveText('—');
  }
  await expect(page.getByTestId('stock-view-hint')).toContainText('不支持待发/库龄筛选');
});

test('P17 查询包含模式：空格乱序片段命中、部分缺失不命中、chips/刷新一致', async ({ page }) => {
  await page.goto('/stock/query?pageSize=20');
  const filters = page.getByTestId('list-filters');
  await expect(page.getByTestId('stock-list')).toBeVisible();
  const search = async (text: string, predicate: (url: URL) => boolean) => {
    await filters.getByLabel('综合搜索').fill(text);
    const request = page.waitForRequest(
      (req) =>
        new URL(req.url()).pathname === '/api/v1/web/lists/stock' && predicate(new URL(req.url())),
    );
    await filters.getByRole('button', { name: /^查\s*询$/ }).click();
    return request;
  };

  // 空格分隔的片段在服务端按 AND 匹配；顺序无关，部分缺失不命中（统一走 searchText）。
  const first = await search('1.2dtex 38mm', (url) => url.searchParams.get('searchText') === '1.2dtex 38mm');
  expect(new URL(first.url()).searchParams.get('keyword')).toBeNull();
  await expect(page.getByTestId('stock-list')).toContainText('筛选规格验收商品');
  await expect(page.getByTestId('stock-query-chips')).toContainText('综合搜索：1.2dtex 38mm');

  await page.reload();
  await expect(page.getByTestId('stock-list')).toContainText('筛选规格验收商品');
  await expect(page.getByTestId('stock-query-chips')).toContainText('综合搜索：1.2dtex 38mm');

  const reversed = await search('38mm 1.2dtex', (url) => url.searchParams.get('searchText') === '38mm 1.2dtex');
  expect(new URL(reversed.url()).searchParams.get('keyword')).toBeNull();
  await expect(page.getByTestId('stock-list')).toContainText('筛选规格验收商品');

  await filters.getByLabel('综合搜索').fill('1.2dtex NOPE');
  const missRequest = page.waitForRequest(
    (req) => new URL(req.url()).pathname === '/api/v1/web/lists/stock',
  );
  await filters.getByRole('button', { name: /^查\s*询$/ }).click();
  await missRequest;
  await expect(page.getByTestId('stock-list').locator('tbody tr[data-row-key]')).toHaveCount(0);
  await expect(page.getByText('没有符合条件的库存', { exact: true })).toBeVisible();

  // 清除综合搜索后 URL 与请求都不再带 searchText/searchField/searchExact。
  await page
    .getByTestId('stock-query-chips')
    .locator('.ant-tag')
    .filter({ hasText: '综合搜索' })
    .first()
    .locator('.ant-tag-close-icon')
    .click();
  await expect.poll(() => new URL(page.url()).searchParams.get('keyword')).toBeNull();
  await expect.poll(() => new URL(page.url()).searchParams.get('fragments')).toBeNull();
  await expect.poll(() => new URL(page.url()).searchParams.get('searchText')).toBeNull();
  await expect.poll(() => new URL(page.url()).searchParams.get('searchField')).toBeNull();
  await expect(page.getByTestId('stock-list')).toBeVisible();

  // 单段搜索走 searchText，不产生旧 fragments/keyword。
  const single = await search(
    '筛选规格',
    (url) => url.searchParams.get('searchText') === '筛选规格' && !url.searchParams.has('fragments'),
  );
  expect(new URL(single.url()).searchParams.get('fragments')).toBeNull();
  expect(new URL(single.url()).searchParams.get('searchField')).toBeNull();
  await expect(page.getByTestId('stock-list')).toContainText('筛选规格验收商品');
});

test('P17 概览详情入口：仓库/商品详情返回来源保留 /stock 原视角，查询页仍回查询页', async ({ page }) => {
  await page.goto('/stock?view=warehouse');
  await expect(page.getByTestId('overview-warehouses')).toBeVisible();
  const warehouseDetail = page.getByTestId('overview-warehouses').getByRole('link', { name: /详情/ }).first();
  await expect(warehouseDetail).toBeVisible();
  await warehouseDetail.click();
  await expect(page).toHaveURL(/\/stock\/warehouses\//);
  await page.getByTestId('warehouse-detail-return').click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/stock');
  await expect.poll(() => new URL(page.url()).searchParams.get('view')).toBe('warehouse');

  // 货主卡 Top 2 商品可进商品详情，返回仍回概览（不落到查询页）。
  await page.goto('/stock');
  const productDetail = page.getByTestId('overview-top-product').getByRole('link').first();
  await expect(productDetail).toBeVisible();
  await productDetail.click();
  await expect(page).toHaveURL(/\/stock\/products\//);
  await page.getByTestId('product-detail-return').click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/stock');

  // 查询页进入的详情仍回查询页并保留筛选。
  await page.goto('/stock/query?warehouseCodes=DEMO-WH&pageSize=20');
  await page.getByTestId('stock-warehouse-detail-link').click();
  await expect(page).toHaveURL(/\/stock\/warehouses\/DEMO-WH/);
  await page.getByTestId('warehouse-detail-return').click();
  await expect(page).toHaveURL(/\/stock\/query\?warehouseCodes=DEMO-WH&pageSize=20$/);
});

test('P19 查询：批号/等级高级筛选透传列表请求与标签，聚合层忽略并明确提示', async ({ page }) => {
  await page.goto('/stock/query?pageSize=20');
  await page.getByTestId('stock-advanced-open').click();
  const drawer = page.getByTestId('stock-advanced-filters');
  await expect(drawer).toBeVisible();
  await drawer.getByLabel('批号').fill('LOT-901');
  await drawer.getByLabel('等级').fill('AA');
  const request = page.waitForRequest(
    (req) =>
      new URL(req.url()).pathname === '/api/v1/web/lists/stock' &&
      new URL(req.url()).searchParams.get('batchNo') === 'LOT-901' &&
      new URL(req.url()).searchParams.get('grade') === 'AA',
  );
  await page.getByTestId('stock-advanced-apply').click();
  await request;
  await expect.poll(() => new URL(page.url()).searchParams.get('batchNo')).toBe('LOT-901');
  await expect.poll(() => new URL(page.url()).searchParams.get('grade')).toBe('AA');
  await expect(page.getByTestId('stock-query-chips')).toContainText('批号：LOT-901');
  await expect(page.getByTestId('stock-query-chips')).toContainText('等级：AA');
  await expect(page.getByTestId('stock-aggregate-batch-blocked')).toHaveCount(0);

  // 聚合层没有批号/等级：不提交条件（避免 422），并明确提示已忽略。
  const aggregateRequest = page.waitForRequest(
    (req) =>
      new URL(req.url()).pathname === '/api/v1/web/lists/stock' &&
      new URL(req.url()).searchParams.get('layer') === 'aggregate',
  );
  await page.goto('/stock/query?layer=aggregate&batchNo=LOT-901&grade=AA');
  const aggregateUrl = new URL((await aggregateRequest).url());
  expect(aggregateUrl.searchParams.has('batchNo')).toBe(false);
  expect(aggregateUrl.searchParams.has('grade')).toBe(false);
  await expect(page.getByTestId('stock-aggregate-batch-blocked')).toBeVisible();
  await expect(page.getByTestId('stock-list')).toBeVisible();
});

test('P17 查询首屏密度：1440 筛选两行内/首条数据行完整可见/默认列无横滚，1280 页不横滚', async ({ page }) => {
  // 稳定夹具样本：默认排序（warehouseCode asc）的第一条，用于校验商品列型号/编码分行可读。
  const fixture = webStockQueryListSchema.parse(
    (
      (await (
        await page.request.get('/api/v1/web/lists/stock?scope=inventory&page=1&pageSize=20&sortBy=warehouseCode&direction=asc')
      ).json()) as { data: unknown }
    ).data,
  );
  const sample = fixture.items[0]!;
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/stock/query?pageSize=20');
  await expect(page.getByTestId('stock-list')).toBeVisible();
  const filters = page.getByTestId('list-filters');
  const rows = await filters.locator('.ant-form-item').evaluateAll((nodes) =>
    [...new Set(nodes.filter((node) => node.offsetParent !== null).map((node) => Math.round(node.getBoundingClientRect().top)))],
  );
  expect(rows.length).toBeLessThanOrEqual(2);

  const firstRow = page.getByTestId('stock-list').locator('tbody tr[data-row-key]').first();
  await expect(firstRow).toBeVisible();
  // 全量多仓时统计条允许换行；密度以「首条数据行在 1440×960 视口内完整可见」为准，
  // 不用固定像素阈值（隔离夹具 9 仓/全量 32 仓均可容纳）。
  const wideViewport = page.viewportSize()!;
  const wideRow = (await firstRow.boundingBox())!;
  expect(wideRow.y).toBeGreaterThanOrEqual(0);
  expect(wideRow.y + wideRow.height).toBeLessThanOrEqual(wideViewport.height);
  // P19 P2-01：1440×960 首屏完整可见 ≥7 行（优化目标 9），首行 y ≤ 480；不写死脆弱像素。
  const fullyVisibleRows = () =>
    page
      .getByTestId('stock-list')
      .locator('tbody tr[data-row-key]')
      .evaluateAll((nodes) =>
        nodes.filter((node) => {
          const rect = node.getBoundingClientRect();
          return rect.top >= 0 && rect.bottom <= window.innerHeight;
        }).length,
      );
  expect(wideRow.y).toBeLessThanOrEqual(480);
  const wideVisibleRows = await fullyVisibleRows();
  expect(wideVisibleRows).toBeGreaterThanOrEqual(7);
  // F-04：行高与动作收拢（详情/加入已选收进「更多」菜单，行内默认为紧凑链接）。
  // 行高上限按正常长度/换行夹具校准：长仓库/货主换行实测 75px（T7 量测），
  // 验收线是首屏完整可见行数（1440≥7 / 1280≥5），不是固定 60px；上限 80 仅防止行高回归到 89px 旧值。
  expect(wideRow.height).toBeLessThanOrEqual(80);
  await expect(firstRow.getByTestId('stock-row-more')).toBeVisible();
  await expect(firstRow.getByRole('button', { name: '加入已选' })).toHaveCount(0);
  // F-04 可读：品名/完整型号/业务编码集中商品列分行展示（正常长度不无提示截断）。
  await expect(firstRow.getByTestId('stock-product-cell')).toContainText(sample.productName);
  if (sample.productModel) await expect(firstRow.getByTestId('stock-product-model')).toContainText(sample.productModel);
  if (sample.externalCode) await expect(firstRow.getByTestId('stock-product-model')).toContainText(sample.externalCode);

  for (const header of ['仓库', '商品名称', '货主', '库存包数（合计）', '库存重量（吨，合计）', '待发（合计）', '可发（合计）', '操作'])
    await expect(page.getByRole('columnheader', { name: header, exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: '商品规格', exact: true })).toHaveCount(0);
  // §4.2：本批新增列默认隐藏，经列设置/显示方案开启；库龄为 P6-1 既有默认列，继续显示。
  await expect(page.getByRole('columnheader', { name: '业务编码', exact: true })).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: '提示', exact: true })).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: '库龄', exact: true })).toBeVisible();

  const body = page.getByTestId('stock-list').locator('.ant-table-body').first();
  expect(await body.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBeTruthy();
  await page.screenshot({ path: '.local/evidence/p17/t24-query-1440.png' });

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(firstRow).toBeVisible();
  const narrowViewport = page.viewportSize()!;
  const narrowRow = (await firstRow.boundingBox())!;
  expect(narrowRow.y).toBeGreaterThanOrEqual(0);
  expect(narrowRow.y + narrowRow.height).toBeLessThanOrEqual(narrowViewport.height);
  // P19 P2-01：1280×800 首屏完整可见 ≥5 行（优化目标 6），首行 y ≤ 540，关键词与匹配方式不重叠。
  expect(narrowRow.y).toBeLessThanOrEqual(540);
  expect(await fullyVisibleRows()).toBeGreaterThanOrEqual(5);
  const keywordBox = await filters.getByLabel('综合搜索').boundingBox();
  const matchBox = await filters.getByLabel('匹配方式').boundingBox();
  expect(keywordBox).toBeTruthy();
  expect(matchBox).toBeTruthy();
  expect(matchBox!.x - (keywordBox!.x + keywordBox!.width)).toBeGreaterThan(0);
  // F-04 遮挡：1280 下「可发（合计）」列完整落在滚动区可视范围内且未被固定操作列覆盖（页面零横滚已在上方断言）。
  const availableCell = firstRow.locator('td[data-export-field="available"]');
  await expect(availableCell).toBeVisible();
  const availableBox = (await availableCell.boundingBox())!;
  const topmostField = await page.evaluate(
    ({ x, y }) => {
      const element = document.elementFromPoint(x, y);
      return element?.closest('td')?.getAttribute('data-export-field') ?? null;
    },
    { x: availableBox.x + availableBox.width / 2, y: availableBox.y + availableBox.height / 2 },
  );
  expect(topmostField).toBe('available');
  const bodyBox = (await body.boundingBox())!;
  expect(availableBox.x).toBeGreaterThanOrEqual(bodyBox.x - 1);
  expect(availableBox.x + availableBox.width).toBeLessThanOrEqual(bodyBox.x + bodyBox.width + 1);
  console.log(
    'P19_QUERY_DENSITY',
    JSON.stringify({
      viewport: [narrowViewport.width, narrowViewport.height],
      firstRowTop: Math.round(narrowRow.y),
      rowHeight: Math.round(narrowRow.height),
      wideFirstRowTop: Math.round(wideRow.y),
      wideRowHeight: Math.round(wideRow.height),
      wideVisibleRows,
      narrowVisibleRows: await fullyVisibleRows(),
      bodyScrollWidth: await body.evaluate((node) => node.scrollWidth),
      bodyClientWidth: await body.evaluate((node) => node.clientWidth),
    }),
  );
  await page.screenshot({ path: '.local/evidence/p17/t24-query-1280.png' });

  // 新增列可通过显示方案/列设置开启，旧列 key 不变。
  await page.goto('/stock/query?pageSize=20&show=gap,externalCode,aging');
  await expect(page.getByRole('columnheader', { name: '提示', exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: '业务编码', exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: '库龄', exact: true })).toBeVisible();
});

test('P17 gap 分仓抽屉：关闭与 Esc 后不可见（destroyOnHidden）', async ({ page }) => {
  await page.goto('/stock/query?pageSize=20');
  const row = page.getByTestId('stock-list').locator('tbody tr[data-row-key]').first();
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: '核对', exact: true }).first().click();
  await expect(page.getByTestId('stock-gap-drawer')).toBeVisible();
  await expect(page.getByTestId('stock-gap-net')).toContainText('净可发');
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(page.getByTestId('stock-gap-drawer')).toHaveCount(0);

  await row.getByRole('button', { name: '核对', exact: true }).first().click();
  await expect(page.getByTestId('stock-gap-drawer')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('stock-gap-drawer')).toHaveCount(0);
});

test('P17 查询→截止：只带 as-of 声明条件，不可映射条件显式提示', async ({ page }) => {
  await page.goto(
    '/stock/query?pageSize=20&ownerCodes=DEMO-SUPPLIER&warehouseCodes=DEMO-WH&productModel=1.2dtex&keyword=169&layer=aggregate&packagesMin=1&negativeStock=1&productCodes=P61-FILTER-P',
  );
  const link = page.getByTestId('stock-as-of-link');
  await expect(link).toBeVisible();
  const href = new URL((await link.getAttribute('href')) ?? '', 'http://e2e.local');
  expect(href.pathname).toBe('/stock/as-of');
  expect(href.searchParams.get('ownerCodes')).toBe('DEMO-SUPPLIER');
  expect(href.searchParams.get('warehouseCodes')).toBe('DEMO-WH');
  expect(href.searchParams.get('productModel')).toBe('1.2dtex');
  expect(href.searchParams.get('keyword')).toBe('169');
  expect(href.searchParams.get('layer')).toBe('aggregate');
  expect(href.searchParams.get('packagesMin')).toBe('1');
  expect(href.searchParams.get('negativeOnly')).toBe('1');
  // P19：精确商品按 productCodes 带入；批号/等级/逐桶/单层/不可映射条件转为 from 标记并给出提示。
  expect(href.searchParams.get('productCodes')).toBe('P61-FILTER-P');
  expect(href.searchParams.get('productMode')).toBeNull();
  expect(href.searchParams.get('from')).toBe('layer');
  await expect(page.getByTestId('stock-as-of-scope-note')).toBeVisible();
  await expect(page.getByTestId('stock-as-of-scope-note')).toHaveAttribute('aria-label', /无法带入截止库存/);

  await page.goto('/stock/query?pageSize=20&ownerCodes=DEMO-SUPPLIER&warehouseCodes=DEMO-WH');
  await expect(page.getByTestId('stock-as-of-scope-note')).toHaveCount(0);
  const clean = new URL((await page.getByTestId('stock-as-of-link').getAttribute('href')) ?? '', 'http://e2e.local');
  expect(clean.searchParams.get('ownerCodes')).toBe('DEMO-SUPPLIER');
  expect(clean.searchParams.get('warehouseCodes')).toBe('DEMO-WH');
  expect(clean.searchParams.get('from')).toBeNull();
  await page.getByTestId('stock-as-of-link').click();
  await expect(page).toHaveURL(/\/stock\/as-of\?.*ownerCodes=DEMO-SUPPLIER/);
});

test('P17 概览卡片库龄：分母含不可归龄并给出提示说明', async ({ page }) => {
  const response = await page.request.get('/api/v1/web/stock/overview?view=owner');
  const payload = (await response.json()) as {
    data: { aging: { buckets: number[]; unagingGrams: number }; owners: Array<{ aging: { buckets: number[]; unagingGrams: number } }> };
  };
  const aging = { buckets: [1_000_000, 0, 0, 0, 0], unagingGrams: 1_000_000 };
  payload.data.aging = aging;
  payload.data.owners[0]!.aging = aging;
  let current = payload;
  await page.route('**/api/v1/web/stock/overview*', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify(current) }),
  );
  await page.goto('/stock');
  const card = page.getByTestId('overview-card-aging').first();
  await expect(card).toBeVisible();
  const bar = card.getByTestId('overview-aging-bar');
  const widths = await bar.evaluate((node) => [...node.children].map((child) => (child as HTMLElement).style.width));
  expect(widths).toEqual(['50%', '0%', '0%', '0%', '0%', '50%']);
  await card.hover();
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toContainText('不可归龄：1.0000 吨');
  await expect(tooltip).toContainText('分母：在库合计（含不可归龄）');
});

test('P17 概览卡片库龄不可验证：显示破折号与原因，不填 0', async ({ page }) => {
  const response = await page.request.get('/api/v1/web/stock/overview?view=owner');
  const payload = (await response.json()) as {
    data: { aging: { buckets: number[]; unagingGrams: number }; owners: Array<{ aging: { buckets: number[]; unagingGrams: number } }> };
  };
  const zeroAged = { buckets: [0, 0, 0, 0, 0], unagingGrams: 1_000_000 };
  payload.data.aging = zeroAged;
  payload.data.owners[0]!.aging = zeroAged;
  await page.route('**/api/v1/web/stock/overview*', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify(payload) }),
  );
  await page.goto('/stock');
  await expect(page.getByTestId('overview-aging-unknown').first()).toBeVisible();
  await expect(page.getByTestId('overview-aging-unknown').first()).toHaveText('—');
  await page.getByTestId('overview-aging-unknown').first().hover();
  await expect(page.getByRole('tooltip').filter({ hasText: '不填 0' })).toBeVisible();
});

test('P17 概览停用有库存：KPI 合计旁标示停用数量并解释跨页差异', async ({ page }) => {
  const response = await page.request.get('/api/v1/web/stock/overview?view=owner');
  const payload = (await response.json()) as {
    data: {
      owners: Array<{ ownerName: string; active: boolean }>;
      warehouses: Array<{ active: boolean }>;
    };
  };
  payload.data.owners[0]!.active = false;
  payload.data.warehouses[0]!.active = false;
  await page.route('**/api/v1/web/stock/overview*', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify(payload) }),
  );
  await page.goto('/stock');
  const note = page.getByTestId('overview-inactive-note');
  await expect(note).toBeVisible();
  await expect(note).toContainText('停用但有库存的货主 1 个、仓库 1 个');
  await expect(note).toContainText('库存查询默认只查启用货主');
  await expect(note).toContainText('跨页核对会少计这些库存');
  const card = page.getByTestId('overview-owner-card').filter({ hasText: payload.data.owners[0]!.ownerName });
  await expect(card).toContainText('已停用');
  await page.screenshot({ path: '.local/evidence/p17/t35-overview-inactive-1440.png' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(note).toBeVisible();
  await page.screenshot({ path: '.local/evidence/p17/t35-overview-inactive-1280.png' });
});

test('P17 高级筛选多选商品：发送 productCodes/productMode 且不再 422', async ({ page }) => {
  await page.goto('/stock/query?pageSize=20');
  await page.getByTestId('stock-advanced-open').click();
  const drawer = page.getByTestId('stock-advanced-filters');
  await expect(drawer).toBeVisible();
  await drawer.getByTestId('stock-multi-product').click();
  const options = page.locator('.ant-select-item-option');
  await expect(options.first()).toBeVisible();
  await options.nth(0).click();
  await options.nth(1).click();
  const response = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/v1/web/lists/stock');
  await page.getByTestId('stock-advanced-apply').click();
  const result = await response;
  expect(result.status()).toBe(200);
  const url = new URL(result.request().url());
  expect(url.searchParams.get('productMode')).toBe('any');
  expect((url.searchParams.get('productCodes') ?? '').split(',').filter(Boolean)).toHaveLength(2);
  await expect(page.getByTestId('stock-query-chips')).toContainText('多选商品：2 个');
});

test('P17 分行导出：导出前提示「未按批分配」且不把待发/可发写 0', async ({ page }) => {
  const list = webStockQueryListSchema.parse(
    (
      (await (await page.request.get('/api/v1/web/lists/stock?scope=inventory&page=1&pageSize=20')).json()) as {
        data: unknown;
      }
    ).data,
  );
  const source = list.items[0]!;
  await page.goto(
    `/stock/query?owner=${encodeURIComponent(source.ownerCode)}&productCode=${encodeURIComponent(source.productCode)}&split=batch`,
  );
  const note = page.getByTestId('stock-split-export-note');
  await expect(note).toBeVisible();
  await expect(note).toContainText('未按批分配');
  const rows = page.getByTestId('stock-list').locator('tbody tr[data-row-key]');
  if (await rows.count()) {
    await expect(rows.first().getByTestId('stock-pending')).toContainText('未按批分配');
    await expect(rows.first().getByTestId('stock-available')).toHaveText('—');
  }
  await expect(page.getByRole('button', { name: '导出', exact: true })).toBeEnabled();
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
