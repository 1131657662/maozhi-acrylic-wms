import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import { shanghaiToday, stockOverviewSchema, tonnes, webStockQueryListSchema } from '@wms/contracts';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';
import { insertStockCell, stockTable } from '../../scripts/stock-fixture';
import {
  customerImageEffectiveFont,
  customerImageLayout,
  stockBusinessDate,
} from '../../apps/web/src/features/stock/stock-copy';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { signInAs } from './session';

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

test('P61 路由计数：45 path / 15 hideInMenu / 28 侧栏 / 报表 7 项，库存组 6 项且顺序固定', async ({ page }) => {
  const routes = await readFile('apps/web/config/routes.ts', 'utf8');
  const paths = [...routes.matchAll(/path: '([^']+)'/g)].map((match) => match[1]!);
  const hidden = [...routes.matchAll(/hideInMenu: true/g)].length;
  const reportPaths = paths.filter((path) => path.startsWith('/reports/'));
  expect(paths).toHaveLength(45);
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
  expect(paths.length - hidden - 2).toBe(28);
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
  // P12-6：默认只展开当前组，库存组 6 项；28 项计数由 routes 断言与 sidebar-ia 覆盖。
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
  // P20 独立审查 02/V09：概览待发/可发 KPI 吨主包副。
  const pendingEmpty = overview.totals.pending.packages === 0 && overview.totals.pending.weightGrams === 0;
  await expect(page.getByTestId('overview-kpi-pending-value')).toHaveText(
    pendingEmpty ? '无待发' : `${tonnes(overview.totals.pending.weightGrams)} 吨`,
  );
  if (!pendingEmpty)
    await expect(page.getByTestId('overview-kpi-pending-sub')).toContainText(
      `${overview.totals.pending.packages} 包 · 涉及 ${overview.totals.pendingDocumentCount} 张出库单`,
    );
  const availableNegative =
    overview.totals.available.packages < 0 || overview.totals.available.weightGrams < 0;
  await expect(page.getByTestId('overview-kpi-available-value')).toHaveText(
    `${availableNegative ? '计划缺口 ' : ''}${tonnes(overview.totals.available.weightGrams)} 吨`,
  );
  await expect(page.getByTestId('overview-kpi-available-sub')).toContainText(
    `${overview.totals.available.packages} 包 · 可发 = 在库 − 待发`,
  );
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

test('P20 F-02 概览 1280：长货主/型号/数量完整可读且无页面横向溢出', async ({ page }) => {
  test.setTimeout(60000);
  const overview = stockOverviewSchema.parse(
    ((await (await page.request.get('/api/v1/web/stock/overview?view=owner')).json()) as { data: unknown }).data,
  );
  const base = overview.owners[0];
  if (!base) throw new Error('缺少货主概览夹具');
  const longOwner = {
    ...base,
    ownerName: '宁波加成腈纶纺织有限公司（长名称视觉验收合成样本·第二生产基地）',
    topProducts: [
      {
        productCode: base.topProducts[0]?.productCode ?? 'LONG-MODE-P20',
        productName: '腈纶短纤（长名称视觉验收合成样本·高收缩异形截面）',
        productModel: 'H815B1.7RE38-LONG-MODE',
        packages: 27,
        weightGrams: 8_986_000,
      },
    ],
  };
  await page.route('**/api/v1/web/stock/overview*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'OK',
        message: '',
        traceId: 'p20-f02',
        data: { ...overview, owners: [longOwner, ...overview.owners.slice(1)] },
      }),
    }),
  );
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.goto('/stock');
    const card = page.getByTestId('overview-owner-card').filter({ hasText: longOwner.ownerName });
    await expect(card).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    const box = await card.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
    await expect(card).toContainText(longOwner.ownerName);
    await expect(card).toContainText('8.9860 吨');
    // V09：概览 Top 商品紧凑行只显示吨/占比（P20_SPEC V09 未要求该摘要显示包数）；保留长名/型号/吨/占比与溢出断言。
    await expect(card).toContainText(
      `${tonnes(8_986_000)} 吨 · ${((8_986_000 / base.weightGrams) * 100).toFixed(1)}%`,
    );
    await expect(card).toContainText('H815B1.7RE38-LONG-MODE');
    await expect(card).toContainText('高收缩异形截面');
    expect(await card.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  }
  await page.unroute('**/api/v1/web/stock/overview*');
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
  await expect(page.getByText('暂时无法读取', { exact: true })).toBeVisible();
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
  // V03：商品单选移入高级筛选；主行保留多选商品入口。
  await expect(page.getByTestId('list-filters').getByLabel('商品', { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('stock-multi-product-open')).toBeVisible();
  // P25 §3.7.2：表底补齐当前页条数；精确条数在同 spec 的 P25 A02/A09 用例与响应对照断言。
  await expect(page.locator('[data-summary-field="productName"]')).toHaveText(/^当前页合计（本页 \d+ 条）$/);
    const layers = page.getByRole('radiogroup', { name: '库存计量方式视图' });
  await expect(page.getByRole('columnheader', { name: /库存包数（合计）/ })).toBeVisible();
  await layers.getByText('按包数和吨数登记', { exact: true }).click();
  await expect(page).toHaveURL(/layer=aggregate/);
  await expect(page.getByRole('columnheader', { name: '库存包数', exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /库存包数（合计）/ })).toHaveCount(0);
  await layers.getByText('全部库存', { exact: true }).click();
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
  const warehouseResponse = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/v1/web/lists/stock');
  await filters.getByRole('button', { name: /^查\s*询$/ }).click();
  await warehouseResponse;
  await expect.poll(() => new URL(page.url()).searchParams.get('warehouseCodes')).toBe('DEMO-WH');
  // V03：商品单选在高级筛选内；URL 回填后选择商品并应用，保留旧 productCode 语义。
  await page.getByTestId('stock-advanced-open').click();
  const advanced = page.getByTestId('stock-advanced-filters');
  await expect(advanced).toBeVisible();
  const productInput = advanced.getByLabel('商品', { exact: true });
  await productInput.click();
  await productInput.fill('筛选规格验收商品');
  await page.locator('.ant-select-item-option').filter({ hasText: '筛选规格验收商品' }).first().click();
  // antd 6 单选已选值在 .ant-select-content（真实 DOM）；保留名称+型号断言。
  const selectedProduct = advanced.locator('.ant-select-content').filter({ hasText: '筛选规格验收商品' });
  await expect(selectedProduct).toBeVisible();
  await expect(selectedProduct).toContainText('1.2dtex*38mm');
  const response = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/v1/web/lists/stock');
  await page.getByTestId('stock-advanced-apply').click();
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
  // FL-27：本用例串行覆盖视图切换、缺口核对、综合搜索、清单找货、跨搜索已选、客户图、显示项与搜索字段等多段流程，
  // 正常情况下已耗时 22–24s、高负载下可超过默认 30s。这里的 60s 仅是该长用例的累计执行预算（与文件内其它长用例一致），
  // 不放宽任何产品/性能阈值或断言，也不改变用例流程与覆盖。
  // FL-28（P25 T16）：该旧长用例链路约 27–34s，负载下会越过 Playwright 默认 30s 单测超时；
  // 仅本条用例显式 60s，不改全局配置、不改断言、不加 retries/sleep/性能阈值。
  test.setTimeout(60_000);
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
    // V09：摘要计划缺口吨主包副；统计方式弹层按包数和吨数登记吨/包、件重桶吨/件（区分包与件）。
    const density = page.getByTestId('stock-density-summary');
    await expect(density).toContainText('计划缺口');
    const densityText = await density.innerText();
    expect(densityText).not.toMatch(/计划缺口[^·]*·[^·]*\d+\s*包\s*\/\s*[0-9.]+\s*吨/);
    if (/计划缺口[^·]*·/.test(densityText)) {
      expect(densityText).toMatch(/计划缺口\s*\d+\s*行\s*·\s*[0-9.]+\s*吨\s*\/\s*\d+\s*包/);
    }
    await page.getByTestId('stock-summary-scope').focus();
    // OVR-8（A18）：只读统计口径由 Popover 改为 Tooltip（role=tooltip），文案与顺序断言保留。
    const scopeTooltip = page.locator('.ant-tooltip:not(.ant-tooltip-hidden)');
    await expect(scopeTooltip).toContainText(/按包数和吨数登记\s*[0-9.]+\s*吨\s*\/\s*\d+\s*包/);
    await expect(scopeTooltip).toContainText(/按件重登记\s*[0-9.]+\s*吨\s*\/\s*\d+\s*件/);
    await expect(scopeTooltip).not.toContainText(/按包数和吨数登记\s*\d+\s*包\s*\/\s*[0-9.]+\s*吨/);
    await expect(scopeTooltip).not.toContainText(/按件重登记\s*\d+\s*件\s*\/\s*[0-9.]+\s*吨/);
    await page.getByTestId('stock-summary-scope').blur();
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
  // O3b/A20：清空已选改为锚定 Popconfirm（不再是 dialog 角色）；确认后才清空。
  const clearConfirm = page.locator('.ant-popconfirm:visible').filter({ hasText: '清空已选？' });
  await expect(clearConfirm).toBeVisible();
  await expect(page.getByRole('dialog').filter({ hasText: '清空已选？' })).toHaveCount(0);
  await clearConfirm.getByRole('button', { name: '清空已选', exact: true }).click();
  await expect(clearConfirm).toBeHidden();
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
  // P20 独立审查 05：1280 下底部复制/保存按钮完整可见（模态主体可滚动，不挤掉 footer）。
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByTestId('stock-customer-image-save')).toBeInViewport();
  await expect(page.getByTestId('stock-customer-image-copy')).toBeInViewport();
  await page.setViewportSize({ width: 1440, height: 960 });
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
  await expect(page.getByTestId('stock-customer-image-open')).toBeFocused();

  // 显示与分行：切显示项写 URL 并即时生效。
  await page.getByTestId('stock-display-open').click();
  await expect(page.getByTestId('stock-display-settings')).toBeVisible();
  await page.getByTestId('stock-display-settings').getByText('最近变动', { exact: true }).click();
  await page.getByRole('button', { name: /^应\s*用$/ }).click();
  // O3b/A7：显示方案 Drawer 应用后关闭并回焦；等抽屉真正关闭再做下一步筛选交互（避免关闭动画/回焦竞态）。
  await expect(page.getByTestId('stock-display-settings')).toBeHidden();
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
    // T24 F-DR-06：逻辑宽 480 × 2x = 960px PNG；390px 宽显示时最小正文有效字号 ≥10px。
    await expect.poll(() => canvas.evaluate((node) => (node as HTMLCanvasElement).width)).toBe(customerImageLayout.width * customerImageLayout.ratio);
    for (const px of Object.values(customerImageLayout.fonts))
      expect(customerImageEffectiveFont(px)).toBeGreaterThanOrEqual(10);
    // 实际 PNG 回读：2x 物理宽 960，高度与画布一致（不是仅看 canvas 声明）。
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('stock-customer-image-save').click();
    const download = await downloadPromise;
    const file = await download.path();
    expect(file).toBeTruthy();
    const pngBytes = await readFile(file!);
    expect(pngBytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(pngBytes.readUInt32BE(16)).toBe(customerImageLayout.width * customerImageLayout.ratio);
    const canvasHeight = await canvas.evaluate((node) => (node as HTMLCanvasElement).height);
    expect(pngBytes.readUInt32BE(20)).toBe(canvasHeight);
    // 390px 模拟显示：实际渲染宽度下所有字体有效字号仍 ≥10px，并留截图证据。
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => (await canvas.boundingBox())?.width ?? 0).toBeGreaterThan(0);
    const displayedWidth = (await canvas.boundingBox())!.width;
    for (const px of Object.values(customerImageLayout.fonts))
      expect((px * displayedWidth) / customerImageLayout.width).toBeGreaterThanOrEqual(10);
    await page.screenshot({ path: '.local/evidence/p19/t24-image-390.png' });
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

test('P19 查询：批号/等级高级筛选透传列表请求与标签，按包数和吨数登记忽略并明确提示', async ({ page }) => {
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

  // 按包数和吨数登记没有批号/等级：不提交条件（避免 422），并明确提示已忽略。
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

  for (const header of ['仓库', '商品名称', '货主', '库存包数（合计）', '重量（吨，合计）', '待发（合计）', '可发（合计）', '操作'])
    await expect(page.getByRole('columnheader', { name: header, exact: true })).toBeVisible();
  // T24 F-DR-01：表头完整换行显示（不省略成「库存…」「待发（…」「可发（…」），包/吨列身份可辨。
  const expectHeadersReadable = async () => {
    for (const header of ['库存包数（合计）', '重量（吨，合计）', '待发（合计）', '可发（合计）']) {
      const th = page.getByRole('columnheader', { name: header, exact: true });
      await expect(th).toBeVisible();
      const metrics = await th.evaluate((node) => ({
        text: (node.textContent ?? '').replace(/\s+/g, ''),
        scrollWidth: node.scrollWidth,
        clientWidth: node.clientWidth,
        scrollHeight: node.scrollHeight,
        clientHeight: node.clientHeight,
        whiteSpace: getComputedStyle(node).whiteSpace,
      }));
      expect(metrics.text).toContain(header);
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
      // 字体度量可能比 line-height 多 1–2px（非截断）；只需确保没有明显纵向裁切。
      expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.clientHeight + 2);
      expect(metrics.whiteSpace).toBe('normal');
    }
  };
  await expectHeadersReadable();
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
  await expectHeadersReadable();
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
  // P25 §3.4：view=rows 的「核对」打开行级库存明细抽屉（含分仓核对页签），用抽屉关闭按钮关闭。
  await expect(page.getByTestId('stock-row-detail-drawer')).toBeVisible();
  await page
    .locator('.ant-drawer')
    .filter({ has: page.getByTestId('stock-row-detail-drawer') })
    .locator('.ant-drawer-close')
    .click();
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
  const multiProduct = drawer.getByTestId('stock-multi-product');
  await multiProduct.click();
  const options = page.locator('.ant-select-item-option');
  await expect(options.first()).toBeVisible();
  const searchInput = multiProduct.locator('input').first();
  // FL-30：首次打开/浮层定位期间，鼠标点选项即使被 Playwright 判定 visible/stable 并完成 click，仍可能未提交选中
  // （曾出现 productCodes 只收到 1 项 SRC-LOCAL，或首项 5s 内都未进入 selected）。改用 rc-select 的键盘选择通路
  // （ArrowDown 定位 + Enter 提交），每次提交后断言已选选项数真实增加再继续，不依赖点击浮层坐标。
  await searchInput.press('ArrowDown');
  await searchInput.press('Enter');
  const selectedOptions = page.locator('.ant-select-item-option-selected');
  await expect(selectedOptions).toHaveCount(1);
  await searchInput.press('ArrowDown');
  await searchInput.press('Enter');
  await expect(selectedOptions).toHaveCount(2);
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

test('P19 F-01/F-07：只看已选页头查截止保留同一 cells、单层范围写入来源并在刷新后保持', async ({ page }) => {
  const openAsOfFromOnlySelected = async (query: string, expectedFrom: string) => {
    await page.goto(`/stock/query?pageSize=20&productCode=WL-P000000&warehouseCodes=DEMO-WH${query}`);
    await expect(page.getByTestId('stock-list')).toBeVisible();
    const row = page.getByTestId('stock-list').locator('tbody tr[data-row-key]').first();
    await expect(row).toBeVisible();
    await row.getByTestId('stock-row-more').dispatchEvent('click');
    await page.getByRole('menuitem', { name: '加入已选' }).click();
  await expect(page.getByTestId('stock-selection-bar')).toContainText('跨搜索已选 1 行');
  // P20 独立审查 04：只看已选栏在 1440/1280 返回原查询/清空选择可见且可操作。
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.getByTestId('stock-selection-only')).toBeInViewport();
    await expect(page.getByTestId('stock-selection-clear')).toBeInViewport();
    await expect(page.getByTestId('stock-selection-only')).toBeEnabled();
    await expect(page.getByTestId('stock-selection-clear')).toBeEnabled();
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.getByTestId('stock-selection-only').click();
  await expect(page.getByTestId('stock-only-selected-hint')).toBeVisible();
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.getByTestId('stock-selection-only')).toContainText('返回原查询');
    await expect(page.getByTestId('stock-selection-only')).toBeInViewport();
    await expect(page.getByTestId('stock-selection-clear')).toBeInViewport();
  }
  await page.setViewportSize({ width: 1440, height: 960 });
    const asOfLink = page.getByTestId('stock-as-of-link');
    await expect
      .poll(async () => new URL((await asOfLink.getAttribute('href')) ?? '', 'http://x').searchParams.get('from'))
      .toBe(expectedFrom);
    const href = new URL((await asOfLink.getAttribute('href')) ?? '', 'http://x');
    const cells = JSON.parse(href.searchParams.get('cells') ?? '[]') as string[][];
    expect(cells).toHaveLength(1);
    await asOfLink.click();
    if (expectedFrom !== 'selection') {
      const confirm = page.getByRole('dialog').getByRole('button', { name: '按整款查截止' });
      await expect(confirm).toBeVisible();
      await confirm.click();
    }
    await expect.poll(() => new URL(page.url()).pathname).toBe('/stock/as-of');
    const asOfUrl = new URL(page.url());
    expect(asOfUrl.searchParams.get('from')).toBe(expectedFrom);
    expect(JSON.parse(asOfUrl.searchParams.get('cells') ?? '[]')).toEqual(cells);
    await expect(page.getByTestId('as-of-table').locator('tbody tr[data-row-key]')).toHaveCount(1);
    if (expectedFrom === 'layer') await expect(page.getByTestId('as-of-batch-warning')).toBeVisible();
    const apiParams = new URLSearchParams(asOfUrl.searchParams);
    if (!apiParams.get('date')) apiParams.set('date', shanghaiToday());
    const api = await page.request.get(`/api/v1/stock/as-of?${apiParams.toString()}`);
    expect(api.ok()).toBeTruthy();
    const payload = (await api.json()) as {
      data: { rows: unknown[]; batchWarning: string | null };
    };
    expect(payload.data.rows).toHaveLength(1);
    expect(Boolean(payload.data.batchWarning)).toBe(expectedFrom === 'layer');
    await page.reload();
    await expect(page.getByTestId('as-of-table').locator('tbody tr[data-row-key]')).toHaveCount(1);
    if (expectedFrom === 'layer') await expect(page.getByTestId('as-of-batch-warning')).toBeVisible();
    await page.goBack();
    await expect.poll(() => new URL(page.url()).pathname).toBe('/stock/query');
  };

  // F-01：普通筛选下「只看已选」页头查截止仍为同一 cells/1 行（from=selection，不弹范围确认）。
  await openAsOfFromOnlySelected('', 'selection');
  // F-07：单层选择的整款的全部库存范围变化标记进入可恢复 from=layer，服务端 batchWarning 在刷新后保持。
  await openAsOfFromOnlySelected('&layer=aggregate', 'layer');
});

test('P19 F-02：当前筛选货主集合取全范围，多货主首页仅一家时仍要求显式选择', async ({ page }) => {
  const db = e2eDatabase();
  const defaultOwner = String((await db.get('SELECT code FROM master_owners WHERE is_default=1'))?.code);
  try {
    await db.run(
      `INSERT IGNORE INTO master_owners(code,name,active,is_default,created_at,updated_at,source_del_flag)
       VALUES('S0199','P19 第二货主',1,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
    );
    await db.run(
      `INSERT IGNORE INTO master_warehouses(code,name,active,created_at,updated_at)
       VALUES('P19-W2','P19 第二仓',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    );
    await db.run(
      `INSERT IGNORE INTO master_products(code,name,model,active,created_at,updated_at,source_kind,origin_kind,inventory_eligible,owner_code)
       VALUES('P19-OWN2-P','第二货主筛选商品','1.2dtex*38mm',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product','legacy',1,'S0199')`,
    );
    for (let index = 0; index < 20; index += 1) {
      await insertStockCell(db, {
        warehouseCode: `AAA-WH-${String(index).padStart(2, '0')}`,
        ownerCode: defaultOwner,
        productCode: 'P61-FILTER-P',
        packages: 1,
        tonnes: '0.1000',
      });
    }
    await insertStockCell(db, {
      warehouseCode: 'P19-W2',
      ownerCode: 'S0199',
      productCode: 'P19-OWN2-P',
      packages: 2,
      tonnes: '0.2000',
    });
  } finally {
    await db.close();
  }
  try {
    await page.goto('/stock/query?pageSize=20&searchText=1.2dtex*38mm&searchExact=1');
    const rows = page.getByTestId('stock-list').locator('tbody tr[data-row-key]');
    await expect(rows).toHaveCount(20);
    await expect(rows.first()).toContainText('合成货主');
    // 首页只有默认货主，但全筛选范围跨两个货主：打开客户图（当前筛选）不得自动选中第一家出图。
    await page.getByTestId('stock-customer-image-open').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('stock-customer-image-owner-required')).toBeVisible();
    const ownerSelect = page.getByLabel('出图货主');
    await expect(ownerSelect).toBeVisible();
    // 显式选择第二货主后才出图，且只含该货主 1 款 2 包/0.2000 吨。
    await ownerSelect.click();
    await page.locator('.ant-select-item-option').filter({ hasText: 'P19 第二货主' }).first().click();
    await expect(page.getByTestId('stock-customer-image-total')).toContainText('2 包 / 0.2000 吨');
    await expect(dialog).toContainText('本次仅含 1 款商品');
  await expect.poll(() => page.getByTestId('stock-customer-image').locator('canvas').evaluate((node) => (node as HTMLCanvasElement).width)).toBe(960);
    await page.keyboard.press('Escape');
  } finally {
    const cleanup = e2eDatabase();
    try {
      const table = await stockTable(cleanup);
      await cleanup.run(`DELETE FROM ${table} WHERE warehouse_code LIKE 'AAA-WH-%' OR warehouse_code='P19-W2'`);
      await cleanup.run("DELETE FROM master_warehouses WHERE code LIKE 'AAA-WH-%' OR code='P19-W2'");
      await cleanup.run("DELETE FROM master_products WHERE code='P19-OWN2-P'");
      await cleanup.run("DELETE FROM master_owners WHERE code='S0199'");
    } finally {
      await cleanup.close();
    }
  }
});

test('P19 F-03/F-04：精确含空格与逗号多组；即时刷新、组合输入保护与唯一结果 Enter 加入已选', async ({ page }) => {
  await page.goto('/stock/query?pageSize=20');
  const filters = page.getByTestId('list-filters');
  const input = filters.getByLabel('综合搜索');
  // F-03：精确模式整组与含空格品名整体相等（不按空格拆片段）。
  await filters.getByLabel('搜索项').click();
  await page.locator('.ant-select-item-option').filter({ hasText: '品名' }).first().click();
  await filters.getByLabel('匹配方式').click();
  await page.locator('.ant-select-item-option').filter({ hasText: '精确' }).first().click();
  const spacedName = '列表验收腈纶长规格名称 000001';
  await input.fill(spacedName);
  await expect.poll(() => new URL(page.url()).searchParams.get('searchText')).toBe(spacedName);
  await expect.poll(() => new URL(page.url()).searchParams.get('searchExact')).toBe('1');
  const rows = page.getByTestId('stock-list').locator('tbody tr[data-row-key]');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('列表验收腈纶长规格名称 000001');
  // F-03：逗号多组精确（组间 OR），整组含空格仍不拆。
  const secondName = '列表验收腈纶长规格名称 000002';
  await input.fill(`${spacedName}, ${secondName}`);
  await expect.poll(() => new URL(page.url()).searchParams.get('searchText')).toBe(`${spacedName}, ${secondName}`);
  await expect(rows).toHaveCount(2);
  await expect(page.getByTestId('stock-list')).toContainText('列表验收腈纶长规格名称 000001');
  await expect(page.getByTestId('stock-list')).toContainText('列表验收腈纶长规格名称 000002');
  // F-04：即时刷新 + 唯一结果 Enter 加入统一已选。
  await input.fill('筛选规格验收商品');
  await expect.poll(() => new URL(page.url()).searchParams.get('searchText')).toBe('筛选规格验收商品');
  await expect(rows).toHaveCount(1);
  await input.press('Enter');
  await expect(page.getByTestId('stock-selection-bar')).toContainText('跨搜索已选 1 行');
  await page.getByTestId('stock-selection-clear').click();
  // O3b/A20：Popconfirm 确认后才清空已选（非 dialog）。
  const clearConfirm = page.locator('.ant-popconfirm:visible').filter({ hasText: '清空已选？' });
  await expect(clearConfirm).toBeVisible();
  await expect(page.getByRole('dialog').filter({ hasText: '清空已选？' })).toHaveCount(0);
  await clearConfirm.getByRole('button', { name: '清空已选', exact: true }).click();
  await expect(clearConfirm).toBeHidden();
  await expect(page.getByTestId('stock-selection-bar')).toHaveCount(0);
  // 多结果 Enter 不误加；只刷新查询。
  await filters.getByLabel('匹配方式').click();
  await page.locator('.ant-select-item-option').filter({ hasText: '包含' }).first().click();
  await input.fill('列表验收腈纶');
  await expect.poll(() => new URL(page.url()).searchParams.get('searchText')).toBe('列表验收腈纶');
  await expect.poll(async () => rows.count()).toBeGreaterThan(1);
  await input.press('Enter');
  await expect(page.getByTestId('stock-selection-bar')).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).searchParams.get('searchText')).toBe('列表验收腈纶');
  // 组合输入保护：composition 期间不触发查询，结束后恢复即时刷新。
  await input.click();
  await input.evaluate((element, value) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(element, value);
    element.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
    element.dispatchEvent(
      new InputEvent('input', { bubbles: true, data: value, inputType: 'insertCompositionText', isComposing: true }),
    );
  }, '组合输入');
  await expect(input).toHaveValue('组合输入');
  expect(new URL(page.url()).searchParams.get('searchText')).not.toBe('组合输入');
  await input.evaluate((element) => {
    element.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '组合输入' }));
  });
  await expect.poll(() => new URL(page.url()).searchParams.get('searchText')).toBe('组合输入');
});

test('P19 F-08/F-09/F-06/A8：清单分隔符、并排核对方案字段、显示方案通用/覆盖/恢复/操作员临时不落库', async ({ page }) => {
  test.setTimeout(120000);
  const seedDb = e2eDatabase();
  try {
    // 清理上次可能中断留下的同一测试货主（含能力版本），保证本用例始终从未配置状态开始。
    await seedDb.run("DELETE FROM owner_capability_heads WHERE owner_code='A0000'");
    await seedDb.run("DELETE FROM owner_capability_versions WHERE owner_code='A0000'");
    await seedDb.run("DELETE FROM master_owners WHERE code='A0000'");
    await seedDb.run(
      // T40：第三方货主用排序最前的编码，避免完整套件中主数据累积超过货主目录首 200 条导致选项不可见。
      `INSERT IGNORE INTO master_owners(code,name,active,is_default,created_at,updated_at,source_del_flag)
       VALUES('A0000','P19 未配置货主',1,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
    );
  } finally {
    await seedDb.close();
  }
  // F-08：分号/顿号/竖线/换行分隔 + 重复去重；未找到项阻断。
  await page.goto('/stock/query?pageSize=20');
  await page.getByTestId('stock-list-search-open').click();
  await page
    .getByRole('textbox', { name: '按清单找货' })
    .fill('1.2dtex*38mm；列表验收腈纶长规格名称 000000、1.2dtex*38mm|NO-SUCH-SEP');
  await page.getByTestId('stock-list-check').click();
  await expect(page.getByTestId('stock-list-summary')).toContainText('已匹配 2');
  await expect(page.getByTestId('stock-list-summary')).toContainText('未找到 1');
  await expect(page.getByText('重复已去重', { exact: true })).toBeVisible();
  await expect(page.getByTestId('stock-list-blocked')).toBeVisible();
  await page.keyboard.press('Escape');

  // F-08：>5000 行（5200 = 26 页×200）循环到 total，不静默截断；候选仍可加入已选。
  const template = (
    (await (await page.request.get('/api/v1/web/lists/stock?scope=inventory&page=1&pageSize=20')).json()) as {
      data: Record<string, unknown>;
    }
  ).data;
  const baseRow = (template.items as Array<Record<string, unknown>>)[0]!;
  await page.route('**/api/v1/web/lists/stock?**', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('searchText') !== 'PAGED-5000') return route.continue();
    const pageNo = Number(url.searchParams.get('page') ?? '1');
    const total = 5200;
    const items = Array.from({ length: Math.min(200, Math.max(0, total - (pageNo - 1) * 200)) }, (_, index) => ({
      ...baseRow,
      id: `paged-5000-${(pageNo - 1) * 200 + index}`,
    }));
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'OK',
        message: 'OK',
        data: { ...template, total, page: pageNo, pageSize: 200, items },
      }),
    });
  });
  try {
    await page.getByTestId('stock-list-search-open').click();
    await page.getByRole('textbox', { name: '按清单找货' }).fill('PAGED-5000');
    await page.getByTestId('stock-list-check').click();
    await expect(page.getByTestId('stock-list-summary')).toContainText('已匹配 1', { timeout: 30000 });
    await expect(page.getByTestId('stock-list-apply')).toBeEnabled();
    await page.keyboard.press('Escape');
  } finally {
    await page.unroute('**/api/v1/web/lists/stock?**');
  }

  // 捕获并恢复通用显示方案，避免影响其它 spec。
  const initialPlanRaw = (
    (await (await page.request.get('/api/v1/stock/display-plan')).json()) as {
      data: Record<string, unknown> & { revision: number };
    }
  ).data;
  const planConfigOf = (data: Record<string, unknown>) => ({
    viewFields: data.viewFields,
    shareFields: data.shareFields,
    groupMode: data.groupMode,
    stockBasis: data.stockBasis,
    imageSplit: data.imageSplit,
  });
  const initialPlan = { config: planConfigOf(initialPlanRaw), revision: initialPlanRaw.revision };
  try {
    // F-09：方案开启品类/包装后，并排核对渲染附加字段（按权限/方案，非硬编码）。
    const currentPlanRaw = (
      (await (await page.request.get('/api/v1/stock/display-plan')).json()) as {
        data: Record<string, unknown> & { revision: number };
      }
    ).data;
    const currentPlan = { config: planConfigOf(currentPlanRaw), revision: currentPlanRaw.revision };
    const saved = await page.request.put('/api/v1/stock/display-plan', {
      headers: { Origin: E2E_WEB_ORIGIN, 'Idempotency-Key': randomUUID() },
      data: {
        config: { ...currentPlan.config, viewFields: ['externalCode', 'categoryCode', 'packageType'] },
        baseRevision: currentPlan.revision,
      },
    });
    if (!saved.ok()) throw new Error(`display plan save failed: ${saved.status()} ${await saved.text()}`);
    await page.route('**/api/v1/web/lists/stock?**', async (route) => {
      const response = await route.fetch();
      const json = (await response.json()) as { data: { items: Array<Record<string, unknown>> } };
      // 首查与重核（cells）均返回同一显示字段，验证并排核对按方案/权限渲染（非只读当前页快照）。
      json.data.items = json.data.items.map((item) => ({
        ...item,
        categoryName: '腈纶短纤',
        packageType: '打包',
      }));
      await route.fulfill({ response, json });
    });
    try {
    await page.goto('/stock/query?pageSize=20&searchText=1.2dtex*38mm&searchExact=1');
      const row = page.getByTestId('stock-list').locator('tbody tr[data-row-key]').first();
      await expect(row).toBeVisible();
      await row.getByTestId('stock-row-more').click();
      await page.getByRole('menuitem', { name: '加入已选' }).click();
      await page.getByTestId('stock-selection-compare').click();
      await expect(page.getByTestId('stock-compare')).toBeVisible();
      await expect(page.getByTestId('stock-compare-field-categoryCode')).toContainText('腈纶短纤');
      await expect(page.getByTestId('stock-compare-field-packageType')).toContainText('打包');
      await page.keyboard.press('Escape');
    } finally {
      await page.unroute('**/api/v1/web/lists/stock?**');
    }

    // F-06：未配置货主（current=null）可覆盖保存并恢复继承。
    // 先等货主目录（首 200 条按 code 排序，A0000 稳定在首屏）返回，再打开货主覆盖下拉。
    const ownersDirectoryLoaded = page.waitForResponse(
      (res) => new URL(res.url()).pathname === '/api/v1/master/owners' && res.request().method() === 'GET',
    );
    await page.goto('/stock/query?pageSize=20&ownerCodes=A0000');
    await ownersDirectoryLoaded;
    await page.getByTestId('stock-display-open').click();
    const settings = page.getByTestId('stock-display-settings');
    await expect(settings).toBeVisible();
    // A0000 为排序最前的启用货主：勾选「货主覆盖」时 Radio 可能已自动选中它并发出能力概览请求，
    // 因此必须在任何选择动作前注册响应等待，避免漏接造成假超时。
    const overviewReady = page.waitForResponse(
      (res) =>
        new URL(res.url()).pathname === '/api/v1/master/owners/A0000/capability' &&
        res.request().method() === 'GET',
    );
    await settings.getByRole('radio', { name: '货主覆盖' }).check();
    await page.locator('input[aria-label="货主覆盖"]').click();
    await page.locator('.ant-select-item-option').filter({ hasText: 'P19 未配置货主' }).first().click();
    await overviewReady;
    await expect(page.getByTestId('stock-display-force-override')).toBeVisible();
    await page.getByTestId('stock-display-force-override').click();
    await settings.getByRole('checkbox', { name: /品类/ }).first().click();
    const putOverride = page.waitForResponse(
      (res) =>
        res.url().includes('/master/owners/A0000/capability/versions') && res.request().method() === 'POST',
    );
    await page.getByTestId('stock-display-save-owner').click();
    expect((await putOverride).status()).toBe(200);
    await expect.poll(async () => {
      const data = (await (await page.request.get('/api/v1/stock/display-plan?ownerCode=A0000')).json()) as {
        data: { ownerEffective: { source: string } | null };
      };
      return data.data.ownerEffective?.source;
    }).toBe('override');

    await expect(page.getByTestId('stock-display-restore-inherit')).toBeVisible();
    const putRestore = page.waitForResponse(
      (res) =>
        res.url().includes('/master/owners/A0000/capability/versions') && res.request().method() === 'POST',
    );
    await page.getByTestId('stock-display-restore-inherit').click();
    expect((await putRestore).status()).toBe(200);
    await expect.poll(async () => {
      const data = (await (await page.request.get('/api/v1/stock/display-plan?ownerCode=A0000')).json()) as {
        data: { ownerEffective: { source: string } | null };
      };
      return data.data.ownerEffective?.source;
    }).toBe('inherit');

    // 先恢复通用方案，再切换操作员会话（操作员不能写服务端方案）。
    const latestPlanRaw = (
      (await (await page.request.get('/api/v1/stock/display-plan')).json()) as {
        data: Record<string, unknown> & { revision: number };
      }
    ).data;
    const restoredPlan = await page.request.put('/api/v1/stock/display-plan', {
      headers: { Origin: E2E_WEB_ORIGIN, 'Idempotency-Key': randomUUID() },
      data: { config: initialPlan.config, baseRevision: latestPlanRaw.revision },
    });
    expect(restoredPlan.ok()).toBeTruthy();

    // A8：操作员只能在页面临时调整（不写服务端），刷新后恢复服务端方案。
    const username = `e2e-t22-op-${Date.now().toString(36)}`;
    const created = await page.request.post('/api/v1/accounts', {
      headers: { Origin: E2E_WEB_ORIGIN },
      data: { username, displayName: 'P19 临时方案操作员', password: 'Operator-password-123', role: 'operator' },
    });
    expect(created.ok()).toBeTruthy();
    await signInAs(page, username, 'Operator-password-123');
    await page.goto('/stock/query?pageSize=20');
    await page.getByTestId('stock-display-open').click();
    await expect(page.getByTestId('stock-display-settings')).toBeVisible();
    await expect(page.getByTestId('stock-display-save-common')).toHaveCount(0);
    await page.getByTestId('stock-display-settings').getByRole('checkbox', { name: /包装/ }).first().click();
    await page.getByTestId('stock-display-apply-temp').click();
    // O3b/A7：应用后 Display Drawer 关闭（destroyOnHidden），再断言列表与列变化。
    await expect(page.getByTestId('stock-display-settings')).toBeHidden();
    await expect(page.getByTestId('stock-list')).toBeVisible();
    await expect(page.getByRole('columnheader', { name: '包装', exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('stock-list')).toBeVisible();
    await expect(page.getByRole('columnheader', { name: '包装', exact: true })).toHaveCount(0);
  } finally {
    // 清理临时货主/能力版本（通用方案已在上方恢复；此处会话可能是操作员，不能再写方案）。
    const cleanup = e2eDatabase();
    try {
      await cleanup.run("DELETE FROM owner_capability_heads WHERE owner_code='A0000'");
      await cleanup.run("DELETE FROM owner_capability_versions WHERE owner_code='A0000'");
      await cleanup.run("DELETE FROM master_owners WHERE code='A0000'");
    } finally {
      await cleanup.close();
    }
  }
});

test('P19 F-05：包装特征在列表、截止与客户图使用同一匹配规则（指定字段/全部字段）', async ({ page }) => {
  const db = e2eDatabase();
  const owner = String((await db.get('SELECT code FROM master_owners WHERE is_default=1'))?.code);
  try {
    const table = await stockTable(db);
    await db.run(`UPDATE ${table} SET packaging_trait='防潮' WHERE warehouse_code='DEMO-WH' AND owner_code=? AND product_code='WL-P000000'`, [owner]);
  } finally {
    await db.close();
  }
  try {
    for (const field of ['packagingTrait', 'all']) {
      const list = (await (
        await page.request.get(
          `/api/v1/web/lists/stock?scope=inventory&pageSize=20&searchField=${field}&searchText=${encodeURIComponent('防潮')}&searchExact=1`,
        )
      ).json()) as { data: { items: Array<{ productCode: string; packagingTrait?: string }> } };
      expect(list.data.items.map((item) => item.productCode)).toEqual(['WL-P000000']);
      expect(list.data.items[0]!.packagingTrait).toBe('防潮');
      const asOf = (await (
        await page.request.get(
          `/api/v1/stock/as-of?date=${shanghaiToday()}&pageSize=50&searchField=${field}&searchText=${encodeURIComponent('防潮')}&searchExact=1`,
        )
      ).json()) as { data: { rows: Array<{ productCode: string }> } };
      expect(asOf.data.rows.map((row) => row.productCode)).toEqual(['WL-P000000']);
      const image = (await (
        await page.request.get(
          `/api/v1/web/stock/customer-image?owner=${encodeURIComponent(owner)}&split=product&searchField=${field}&searchText=${encodeURIComponent('防潮')}&searchExact=1`,
        )
      ).json()) as { data: { rows: Array<{ productCode: string }> } };
      expect(image.data.rows.map((row) => row.productCode)).toEqual(['WL-P000000']);
    }
  } finally {
    const cleanup = e2eDatabase();
    try {
      const table = await stockTable(cleanup);
      await cleanup.run(`UPDATE ${table} SET packaging_trait=NULL WHERE warehouse_code='DEMO-WH' AND owner_code=? AND product_code='WL-P000000'`, [owner]);
    } finally {
      await cleanup.close();
    }
  }
});

test('P19 T24 F-DR-02：首屏多选商品点选/换词连续勾选/键盘共选进入主查询与客户图同范围', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/stock/query?pageSize=20');
  const openButton = page.getByTestId('stock-multi-product-open');
  await openButton.click();
  await expect(page.getByTestId('stock-multi-product-popover')).toBeVisible();
  const input = page.getByTestId('stock-multi-product-quick').locator('input').first();
  // 点选第一款，Popover 不被 Select 下拉点击误关闭（F-DR-02 根因）。
  await input.fill('筛选规格验收商品');
  const firstOption = page.locator('.ant-select-item-option').filter({ hasText: '筛选规格验收商品' }).first();
  await expect(firstOption).toBeVisible();
  await firstOption.click();
  await expect(openButton).toContainText('多选商品 1');
  await expect(page.getByTestId('stock-multi-product-count')).toContainText('共选 1 款');
  // 换词继续勾选：已选保留并累计。
  await input.fill('列表验收腈纶长规格名称 000001');
  const secondOption = page.locator('.ant-select-item-option').filter({ hasText: '列表验收腈纶长规格名称 000001' }).first();
  await expect(secondOption).toBeVisible();
  await secondOption.click();
  await expect(openButton).toContainText('多选商品 2');
  await expect(page.getByTestId('stock-multi-product-count')).toContainText('共选 2 款');
  // 选中的 productCodes/productMode 真正进入主查询（不只在高级筛选内有效）。
  await expect.poll(() => new URL(page.url()).searchParams.get('productMode')).toBe('any');
  await expect.poll(() => (new URL(page.url()).searchParams.get('productCodes') ?? '').split(',').filter(Boolean).length).toBe(2);
  await expect(page.getByTestId('stock-query-chips')).toContainText('多选商品：2 个');
  // 键盘继续勾选第三款。
  await input.fill('列表验收腈纶长规格名称 000002');
  const thirdOption = page.locator('.ant-select-item-option').filter({ hasText: '列表验收腈纶长规格名称 000002' }).first();
  await expect(thirdOption).toBeVisible();
  await input.press('ArrowDown');
  await input.press('Enter');
  await expect(openButton).toContainText('多选商品 3');
  await expect(page.getByTestId('stock-multi-product-count')).toContainText('共选 3 款');
  await expect.poll(() => (new URL(page.url()).searchParams.get('productCodes') ?? '').split(',').filter(Boolean).length).toBe(3);
  // 查看已选库存：关闭浮层并保持同一范围；列表只剩共选 3 款。
  await page.getByTestId('stock-multi-product-view').click();
  await expect(page.getByTestId('stock-multi-product-popover')).toBeHidden();
  await expect(openButton).toContainText('多选商品 3');
  const list = page.getByTestId('stock-list');
  await expect(list).toContainText('筛选规格验收商品');
  await expect(list).toContainText('列表验收腈纶长规格名称 000001');
  await expect(list).toContainText('列表验收腈纶长规格名称 000002');
  await expect(list).not.toContainText('列表验收腈纶长规格名称 000000');
  // 客户图（当前筛选）沿用同一 productCodes 范围。
  const imageRequest = page.waitForRequest(
    (req) => new URL(req.url()).pathname === '/api/v1/web/stock/customer-image',
  );
  await page.getByTestId('stock-customer-image-open').click();
  const request = await imageRequest;
  expect((new URL(request.url()).searchParams.get('productCodes') ?? '').split(',').filter(Boolean)).toHaveLength(3);
  await expect(page.getByTestId('stock-customer-image')).toBeVisible();
  await page.keyboard.press('Escape');
});

test('P19 T32 L-03/F-DR-08：首次勾选/加入已选/清空/取消勾选前后结果表首行 y 不变，内部提示不再撑高', async ({ page }) => {
  test.setTimeout(90000);
  const assertStableAcross = async (width: number, height: number) => {
    await page.setViewportSize({ width, height });
    await page.goto('/stock/query?pageSize=20');
    const rows = page.getByTestId('stock-list').locator('tbody tr[data-row-key]');
    const row = rows.first();
    await expect(row).toBeVisible();
    // 以文档坐标（viewport y + scrollY）+ 表壳高度判断布局位移；菜单焦点可能滚动视口，不算布局位移。
    const yOf = async () =>
      Math.round((await row.boundingBox())!.y + (await page.evaluate(() => window.scrollY)));
    const shell = page.getByTestId('stock-table-shell');
    const shellHeight = async () => Math.round((await shell.boundingBox())!.height);
    const baseline = await yOf();
    const baselineShell = await shellHeight();
    // 内部选择提示（「已选择 N 条…」）不得出现在表壳内/不得撑高表体。
    await expect(page.getByTestId('stock-table-shell')).not.toContainText('变更筛选将清空选择');
    // 1) 行首勾选（统一选择）。
    await row.locator('input[type="checkbox"]').click();
    await expect(page.getByTestId('stock-selection-bar')).toBeVisible();
    await expect(page.getByTestId('stock-selection-bar')).toContainText(`已选择 1 条`);
    await expect(page.getByTestId('stock-selection-bar')).toContainText('换搜索、翻页仍保留已选');
    await expect(page.getByTestId('stock-selection-clear')).toHaveAttribute('aria-label', '清空选择');
    await expect(page.getByTestId('stock-table-shell')).not.toContainText('变更筛选将清空选择');
    expect(Math.abs((await yOf()) - baseline)).toBeLessThanOrEqual(1);
    expect(Math.abs((await shellHeight()) - baselineShell)).toBeLessThanOrEqual(1);
    // 2) 清空已选（固定栏消失但占位仍在）。
    await page.getByTestId('stock-selection-clear').click();
    // O3b/A20：清空已选改为锚定 Popconfirm（非 dialog），确认后固定栏消失、占位仍保留。
    const clearConfirm = page.locator('.ant-popconfirm:visible').filter({ hasText: '清空已选？' });
    await expect(clearConfirm).toBeVisible();
    await expect(page.getByRole('dialog').filter({ hasText: '清空已选？' })).toHaveCount(0);
    await clearConfirm.getByRole('button', { name: '清空已选', exact: true }).click();
    await expect(clearConfirm).toBeHidden();
    await expect(page.getByTestId('stock-selection-bar')).toHaveCount(0);
    expect(Math.abs((await yOf()) - baseline)).toBeLessThanOrEqual(1);
    expect(Math.abs((await shellHeight()) - baselineShell)).toBeLessThanOrEqual(1);
    // 3) 行尾菜单「加入已选」。
    // dispatchEvent 避免 Playwright 对固定操作列按钮的自动 scrollIntoView 干扰布局测量；
    // 用户点击菜单/选择后仍以文档坐标与表壳高度断言无布局位移。
    await row.getByTestId('stock-row-more').dispatchEvent('click');
    await expect(page.getByRole('menuitem', { name: '加入已选' })).toBeVisible();
    await page.getByRole('menuitem', { name: '加入已选' }).click();
    await expect(page.getByTestId('stock-selection-bar')).toContainText('已选择 1 条');
    expect(Math.abs((await yOf()) - baseline)).toBeLessThanOrEqual(1);
    expect(Math.abs((await shellHeight()) - baselineShell)).toBeLessThanOrEqual(1);
    // 4) 取消勾选。
    await row.locator('input[type="checkbox"]').click();
    await expect(page.getByTestId('stock-selection-bar')).toHaveCount(0);
    expect(Math.abs((await yOf()) - baseline)).toBeLessThanOrEqual(1);
    expect(Math.abs((await shellHeight()) - baselineShell)).toBeLessThanOrEqual(1);
    expect(baseline).toBeGreaterThanOrEqual(0);
  };
  await assertStableAcross(1440, 960);
  await assertStableAcross(1280, 800);
});

test('P19 T36：筛选级批号/等级选 2 行→按已选查截止 from=batch、整款提示、2 行 21 包/6.9604 吨', async ({ page }) => {
  test.setTimeout(90000);
  const db = e2eDatabase();
  const today = shanghaiToday();
  const productId = randomUUID();
  const batchId = randomUUID();
  let priorOwner: { name: string; active: number; is_default: number; source_del_flag: number } | undefined;
  const priorWarehouses: string[] = [];
  try {
    priorOwner = (await db.get(
      "SELECT name,active,is_default,source_del_flag FROM master_owners WHERE code='S9002'",
    )) as typeof priorOwner;
    for (const code of ['WH002', 'WH003']) {
      if (await db.get('SELECT code FROM master_warehouses WHERE code=?', [code])) priorWarehouses.push(code);
    }
    await db.run(
      `INSERT IGNORE INTO master_owners(code,name,active,is_default,created_at,updated_at,source_del_flag)
       VALUES('S9002','加成纺织（示例）',1,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
    );
    if (priorOwner)
      await db.run("UPDATE master_owners SET name='加成纺织（示例）',active=1,is_default=0 WHERE code='S9002'");
    for (const [code, name] of [
      ['WH002', '龙山库'],
      ['WH003', '海安库'],
    ] as const)
      await db.run(
        `INSERT IGNORE INTO master_warehouses(code,name,active,created_at,updated_at)
         VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
        [code, name],
      );
    await db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,origin_kind,inventory_eligible,model,external_code,source_del_flag,search_text)
       VALUES('JC-611',?,'S9002','半光 S611',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product','legacy',1,'6.67 × 102','S611',0,'jc-611半光 s6116.67 × 102')`,
      [productId],
    );
    await db.run(
      'INSERT INTO product_batches(id,owner_code,product_id,batch_no,active,created_at,updated_at) VALUES(?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))',
      [batchId, 'S9002', productId, '26A-101'],
    );
    for (const [wh, grams, pieces] of [
      ['WH002', 331400, 10],
      ['WH002', 331600, 5],
      ['WH003', 331400, 6],
    ] as const)
      await db.run(
        `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,last_inbound_at,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
        [wh, 'S9002', productId, batchId, '优等', grams, pieces],
      );
    // 与 clone 样本同口径：buckets 对应 journal 桶行（045 约束），供截止（只读流水）读取 2 仓 21 包。
    for (const [wh, grams, pieces] of [
      ['WH002', 331400, 10],
      ['WH002', 331600, 5],
      ['WH003', 331400, 6],
    ] as const)
      await db.run(
        `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,product_id,batch_id,grade,inventory_layer,
           packages_delta,tonnes_delta,pieces_delta,piece_weight_grams,pieces_before,pieces_after,
           packages_before,packages_after,tonnes_before,tonnes_after,created_at,source_business_type,source_del_flag,effective_date,effective_date_source)
         VALUES(?,?,?,?,?,?,'bucket',0,0,?,?,0,?,0,0,0,0,UTC_TIMESTAMP(3),'p19_t36_fixture',0,?,'business_date')`,
        [wh, 'S9002', 'JC-611', productId, batchId, '优等', pieces, grams, pieces, today],
      );
  } finally {
    await db.close();
  }
  try {
    await page.goto(
      `/stock/query?owner=S9002&layer=all&batchNo=26A-101&grade=${encodeURIComponent('优等')}&pageSize=20`,
    );
    const rows = page.getByTestId('stock-list').locator('tbody tr[data-row-key]');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('半光 S611');
    for (const checkbox of await rows.locator('input[type="checkbox"]').all()) await checkbox.click();
    await expect(page.getByTestId('stock-selection-bar')).toContainText('已选择 2 条');
    await expect(page.getByTestId('stock-selection-totals')).toContainText('21 包');
    await expect(page.getByTestId('stock-selection-totals')).toContainText('6.9604 吨');
    // 筛选级批号来源必须写 from=batch 并弹整款的全部库存确认（不能是 from=selection/无提示）。
    await page.getByTestId('stock-selection-asof').click();
    const confirm = page.getByRole('dialog').getByRole('button', { name: '按整款查截止' });
    await expect(confirm).toBeVisible();
    await confirm.click();
    await expect.poll(() => new URL(page.url()).pathname).toBe('/stock/as-of');
    const asOfUrl = new URL(page.url());
    expect(asOfUrl.searchParams.get('from')).toBe('batch');
    expect(JSON.parse(asOfUrl.searchParams.get('cells') ?? '[]')).toEqual([
      ['S9002', 'WH002', 'JC-611'],
      ['S9002', 'WH003', 'JC-611'],
    ]);
    await expect(page.getByTestId('as-of-batch-warning')).toBeVisible();
    await expect(page.getByTestId('as-of-table').locator('tbody tr[data-row-key]')).toHaveCount(2);
    await expect(page.getByTestId('as-of-table')).toContainText('龙山库');
    await expect(page.getByTestId('as-of-table')).toContainText('海安库');
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('6.9604 吨');
    await expect(page.getByTestId('as-of-kpi-onHand-sub')).toHaveText('21 包');
    // 单家（本页仅 S9002）：预览同样显示整款提示与 2 行；关闭后刷新保持。
    await expect(page.getByTestId('as-of-export-primary')).toContainText('1 家');
    await page.getByTestId('as-of-export-primary').click();
    await expect(page.getByTestId('as-of-export-dialog')).toBeVisible();
    await expect(page.getByTestId('as-of-export-batch-warning')).toBeVisible();
    await expect(page.getByTestId('as-of-export-counts')).toContainText('2 行');
    await page.getByTestId('as-of-export-close').click();
    const apiParams = new URLSearchParams(asOfUrl.searchParams);
    if (!apiParams.get('date')) apiParams.set('date', today);
    const api = await page.request.get(`/api/v1/stock/as-of?${apiParams.toString()}`);
    expect(api.ok()).toBeTruthy();
    const payload = (await api.json()) as {
      data: {
        rows: Array<{ packages: number; weightGrams: number }>;
        batchWarning: string | null;
        total: number;
      };
    };
    expect(payload.data.total).toBe(2);
    expect(payload.data.rows.reduce((sum, row) => sum + row.packages, 0)).toBe(21);
    expect(payload.data.rows.reduce((sum, row) => sum + row.weightGrams, 0)).toBe(6_960_400);
    expect(payload.data.batchWarning).toBeTruthy();
    await page.reload();
    await expect(page.getByTestId('as-of-batch-warning')).toBeVisible();
    await expect(page.getByTestId('as-of-table').locator('tbody tr[data-row-key]')).toHaveCount(2);
    await expect(page.getByTestId('as-of-kpi-onHand-value')).toHaveText('6.9604 吨');
    expect(new URL(page.url()).searchParams.get('from')).toBe('batch');
    expect(JSON.parse(new URL(page.url()).searchParams.get('cells') ?? '[]')).toHaveLength(2);
  } finally {
    const cleanup = e2eDatabase();
    try {
      await cleanup.run(
        "DELETE FROM stock_journal WHERE owner_code='S9002' AND product_code='JC-611' AND source_business_type='p19_t36_fixture'",
      );
      await cleanup.run("DELETE FROM stock_buckets WHERE owner_code='S9002' AND product_id=?", [productId]);
      await cleanup.run("DELETE FROM product_batches WHERE owner_code='S9002' AND product_id=?", [productId]);
      await cleanup.run("DELETE FROM master_products WHERE code='JC-611' AND owner_code='S9002'");
      for (const code of ['WH002', 'WH003']) if (!priorWarehouses.includes(code))
        await cleanup.run('DELETE FROM master_warehouses WHERE code=?', [code]);
      if (priorOwner)
        await cleanup.run('UPDATE master_owners SET name=?,active=?,is_default=?,source_del_flag=? WHERE code=?', [
          priorOwner.name,
          priorOwner.active,
          priorOwner.is_default,
          priorOwner.source_del_flag,
          'S9002',
        ]);
      else await cleanup.run("DELETE FROM master_owners WHERE code='S9002'");
    } finally {
      await cleanup.close();
    }
  }
});

test('P20 V03：商品单选移入高级筛选，综合搜索占主宽，1440/1280 无横向溢出', async ({ page }) => {
  test.setTimeout(90000);
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/stock/query?pageSize=20');
    await expect(page.getByTestId('stock-list')).toBeVisible();
    const main = page.getByTestId('stock-query-filter');
    const filters = page.getByTestId('list-filters');
    await expect(main.getByLabel('综合搜索')).toBeVisible();
    await expect(main.getByLabel('商品', { exact: true })).toHaveCount(0);
    await expect(filters.getByTestId('stock-multi-product-open')).toBeVisible();
    const searchBox = await main.getByLabel('综合搜索').boundingBox();
    expect(searchBox?.width ?? 0).toBeGreaterThan(220);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    // V09：摘要缺口与统计方式弹层（按包数和吨数登记吨/包、件重桶吨/件）不出现旧包→吨顺序。
    const density = page.getByTestId('stock-density-summary');
    await expect(density).not.toContainText(/\d+\s*包\s*\/\s*[0-9.]+\s*吨/);
    const scopeButton = page.getByTestId('stock-summary-scope');
    await scopeButton.focus();
    // OVR-8（A18）：只读统计口径 Tooltip（focus 可达）保留吨/包与吨/件顺序断言。
    const scopeTooltip = page.locator('.ant-tooltip:not(.ant-tooltip-hidden)');
    await expect(scopeTooltip).toContainText(/按包数和吨数登记\s*[0-9.]+\s*吨\s*\/\s*\d+\s*包/);
    await expect(scopeTooltip).toContainText(/按件重登记\s*[0-9.]+\s*吨\s*\/\s*\d+\s*件/);
    await scopeButton.blur();
    await page.getByTestId('stock-advanced-open').click();
    const advanced = page.getByTestId('stock-advanced-filters');
    await expect(advanced).toBeVisible();
    await expect(advanced.getByLabel('商品', { exact: true })).toBeVisible();
    await expect(advanced.getByTestId('stock-multi-product')).toBeVisible();
    await page.keyboard.press('Escape');
  }
});

test('P20 IR03：异常 split 不回显内部原值，正常分行显示业务名；只看已选提示无 cells 技术词', async ({ page }) => {
  await page.goto('/stock/query?split=product&pageSize=20');
  const chips = page.getByTestId('stock-query-chips');
  await expect(chips).toBeVisible();
  await expect(chips).toContainText('分行：未识别的分行方式');
  await expect(chips).not.toContainText('分行：product');
  await page.goto('/stock/query?split=batch&pageSize=20');
  await expect(page.getByTestId('stock-query-chips')).toContainText('分行：按批号');
});
